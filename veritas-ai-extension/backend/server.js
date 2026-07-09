const express = require('express');
const cors = require('cors');
const axios = require('axios');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));

// Mesh API Configuration
const MESH_API_URL = 'https://api.meshapi.ai/v1/chat/completions';
const MESH_API_KEY = process.env.MESH_API_KEY;

if (!MESH_API_KEY) {
  console.error('ERROR: MESH_API_KEY environment variable is not set!');
  console.error('Please create a .env file with: MESH_API_KEY=your_key_here');
}

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    message: 'Veritas AI Backend is running',
    meshApiConfigured: !!MESH_API_KEY
  });
});

// Main audit endpoint
app.post('/api/audit', async (req, res) => {
  try {
    const { metadata, elementChunks, scopes, timestamp } = req.body;

    // Validation
    if (!metadata || !elementChunks || !scopes) {
      return res.status(400).json({ 
        error: 'Missing required fields: metadata, elementChunks, or scopes' 
      });
    }

    if (!Array.isArray(scopes) || scopes.length === 0) {
      return res.status(400).json({ 
        error: 'At least one audit scope must be selected' 
      });
    }

    if (!MESH_API_KEY) {
      return res.status(500).json({ 
        error: 'Mesh API key not configured. Please set MESH_API_KEY in .env file' 
      });
    }

    const elementCount = elementChunks.flat().length;
    console.log(`[Audit Request] URL: ${metadata.url}, Scopes: ${scopes.join(', ')}, Elements: ${elementCount}`);

    // Process chunks and analyze with Mesh API
    const results = await analyzeWithMeshAPI(metadata, elementChunks, scopes);

    console.log(`[Audit Complete] Found ${results.bugs.length} bugs, ${results.suggestions.length} suggestions`);

    res.json({
      success: true,
      metadata,
      scopes,
      timestamp: timestamp || new Date().toISOString(),
      ...results
    });

  } catch (error) {
    console.error('[Audit Error]', error.message);
    
    // Handle specific error types
    if (error.response?.status === 429) {
      return res.status(429).json({ 
        error: 'Rate limit exceeded. Please try again in a moment.',
        retryAfter: 60
      });
    }

    if (error.response?.status === 401 || error.response?.status === 403) {
      return res.status(500).json({ 
        error: 'API authentication failed. Please check your Mesh API key.' 
      });
    }

    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
      return res.status(504).json({ 
        error: 'Request timeout. The analysis took too long. Try reducing the audit scope.' 
      });
    }

    if (error.message.includes('JSON')) {
      return res.status(500).json({ 
        error: 'Invalid response from AI. Please try again.' 
      });
    }

    res.status(500).json({ 
      error: 'Failed to process audit',
      message: error.message 
    });
  }
});

async function analyzeWithMeshAPI(metadata, elementChunks, scopes) {
  const allElements = elementChunks.flat();
  
  // Build context-aware prompt for Mesh API
  const systemPrompt = buildSystemPrompt(scopes);
  const userPrompt = buildUserPrompt(metadata, allElements, scopes);

  let retries = 3;
  let lastError = null;

  while (retries > 0) {
    try {
      const response = await axios.post(
        MESH_API_URL,
        {
          model: 'gpt-4o-mini', // Fast and cost-effective model
          messages: [
            {
              role: 'system',
              content: systemPrompt
            },
            {
              role: 'user',
              content: userPrompt
            }
          ],
          temperature: 0.3, // Lower temperature for more consistent analysis
          max_tokens: 4000,
          response_format: { type: 'json_object' }
        },
        {
          headers: {
            'Authorization': `Bearer ${MESH_API_KEY}`,
            'Content-Type': 'application/json'
          },
          timeout: 60000 // 60 second timeout
        }
      );

      // Validate response structure
      if (!response.data || !response.data.choices || !response.data.choices[0]) {
        throw new Error('Invalid API response structure');
      }

      const content = response.data.choices[0].message.content;
      
      if (!content) {
        throw new Error('Empty response from AI');
      }

      let parsed;
      try {
        parsed = JSON.parse(content);
      } catch (parseError) {
        console.error('JSON parse error:', parseError);
        throw new Error('AI returned invalid JSON format');
      }

      // Validate and structure the response
      return validateAndStructureResponse(parsed);

    } catch (error) {
      lastError = error;
      retries--;

      console.log(`[API Error] ${error.message}. Retries left: ${retries}`);

      // Retry on rate limits or timeouts
      if (error.response?.status === 429 || error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
        if (retries > 0) {
          const backoffTime = 2000 * (4 - retries); // Exponential backoff
          console.log(`[Retry] Waiting ${backoffTime}ms before retry...`);
          await sleep(backoffTime);
          continue;
        }
      }
      
      // Don't retry on auth errors
      if (error.response?.status === 401 || error.response?.status === 403) {
        throw error;
      }

      // Retry on network errors
      if (retries > 0 && (error.code === 'ECONNRESET' || error.code === 'ENOTFOUND')) {
        await sleep(1000);
        continue;
      }

      // If no retries left, throw
      if (retries === 0) {
        throw lastError;
      }
    }
  }

  throw lastError || new Error('Max retries reached');
}

function buildSystemPrompt(scopes) {
  return `You are Veritas AI, an expert UI/UX auditor and senior QA consultant. Your role is to intelligently analyze web interfaces and provide actionable insights.

AUDIT SCOPES: ${scopes.join(', ')}

YOUR RESPONSIBILITIES:
- Identify genuine bugs and issues (broken links, missing labels, poor contrast, layout problems)
- Suggest UX improvements based on best practices
- Evaluate accessibility compliance (WCAG 2.1 AA standards)
- Analyze visual consistency and design patterns
- Act as a constructive consultant, not a destructive critic

IMPORTANT RULES:
- Only report real, verifiable issues
- Provide specific, actionable recommendations
- Prioritize issues by severity (critical, warning, info)
- Be concise but thorough
- Focus on user impact
- If no issues found, return empty arrays but set passed count

OUTPUT FORMAT:
Return a valid JSON object with this exact structure:
{
  "bugs": [
    {
      "title": "string",
      "description": "string",
      "severity": "critical|warning|info",
      "element": { "tagName": "string", "id": "string", "text": "string" },
      "recommendation": "string"
    }
  ],
  "suggestions": [
    {
      "title": "string",
      "description": "string",
      "element": { "tagName": "string", "text": "string" },
      "recommendation": "string"
    }
  ],
  "accessibility": [
    {
      "title": "string",
      "description": "string",
      "severity": "critical|warning|info",
      "element": { "tagName": "string", "text": "string" },
      "recommendation": "string"
    }
  ],
  "visual": [
    {
      "title": "string",
      "description": "string",
      "severity": "warning|info",
      "element": { "tagName": "string", "text": "string" },
      "recommendation": "string"
    }
  ],
  "passed": 0
}

CRITICAL: Your response must be valid JSON. Do not include any text outside the JSON object.`;
}

function buildUserPrompt(metadata, elements, scopes) {
  // Limit element data to prevent token overflow
  const limitedElements = elements.slice(0, 200).map(el => ({
    tag: el.tagName,
    type: el.type,
    text: el.text?.substring(0, 100),
    id: el.attributes?.id,
    class: el.attributes?.class,
    role: el.attributes?.role,
    ariaLabel: el.attributes?.['aria-label'],
    alt: el.attributes?.alt,
    href: el.attributes?.href,
    disabled: el.attributes?.disabled,
    required: el.attributes?.required,
    isVisible: el.isVisible,
    isInteractive: el.isInteractive,
    hasTabIndex: el.hasTabIndex,
    position: el.position
  }));

  return `Analyze this webpage and provide a comprehensive audit report.

PAGE DETAILS:
- URL: ${metadata.url}
- Title: ${metadata.title}
- Viewport: ${metadata.viewport.width}x${metadata.viewport.height}
- Total Elements Scanned: ${elements.length}

AUDIT SCOPES: ${scopes.join(', ')}

ELEMENTS (showing first ${limitedElements.length}):
${JSON.stringify(limitedElements, null, 2)}

Perform a thorough analysis focusing on the selected scopes. Look for:
${scopes.includes('visual') ? '- Visual inconsistencies, layout issues, and design problems\n' : ''}
${scopes.includes('functional') ? '- Broken links, missing form labels, and functionality issues\n' : ''}
${scopes.includes('accessibility') ? '- WCAG 2.1 violations, missing alt text, poor contrast, and keyboard navigation issues\n' : ''}

Return your findings as a structured JSON object following the exact format specified in the system prompt.`;
}

function validateAndStructureResponse(parsed) {
  // Ensure all required arrays exist
  const result = {
    bugs: Array.isArray(parsed.bugs) ? parsed.bugs : [],
    suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [],
    accessibility: Array.isArray(parsed.accessibility) ? parsed.accessibility : [],
    visual: Array.isArray(parsed.visual) ? parsed.visual : [],
    passed: typeof parsed.passed === 'number' ? parsed.passed : 0
  };

  // Validate and sanitize each finding
  ['bugs', 'accessibility', 'visual'].forEach(category => {
    result[category] = result[category]
      .filter(item => item && typeof item === 'object')
      .filter(item => item.title && item.description && item.severity)
      .map(item => ({
        title: String(item.title).substring(0, 200),
        description: String(item.description).substring(0, 500),
        severity: ['critical', 'warning', 'info'].includes(item.severity) ? item.severity : 'info',
        element: sanitizeElement(item.element),
        recommendation: item.recommendation ? String(item.recommendation).substring(0, 500) : ''
      }));
  });

  result.suggestions = result.suggestions
    .filter(item => item && typeof item === 'object')
    .filter(item => item.title && item.description)
    .map(item => ({
      title: String(item.title).substring(0, 200),
      description: String(item.description).substring(0, 500),
      element: sanitizeElement(item.element),
      recommendation: item.recommendation ? String(item.recommendation).substring(0, 500) : ''
    }));

  return result;
}

function sanitizeElement(element) {
  if (!element || typeof element !== 'object') {
    return { tagName: 'unknown' };
  }

  return {
    tagName: element.tagName ? String(element.tagName).substring(0, 50) : 'unknown',
    id: element.id ? String(element.id).substring(0, 100) : null,
    class: element.class ? String(element.class).substring(0, 100) : null,
    text: element.text ? String(element.text).substring(0, 200) : null,
    selector: element.selector ? String(element.selector).substring(0, 200) : null
  };
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('[Server Error]', err);
  res.status(500).json({ 
    error: 'Internal server error',
    message: err.message 
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ 
    error: 'Endpoint not found',
    availableEndpoints: ['/health', '/api/audit']
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`\n${'='.repeat(50)}`);
  console.log(`Veritas AI Backend Server`);
  console.log(`${'='.repeat(50)}`);
  console.log(`Status: Running`);
  console.log(`Port: ${PORT}`);
  console.log(`Health Check: http://localhost:${PORT}/health`);
  console.log(`Audit Endpoint: http://localhost:${PORT}/api/audit`);
  console.log(`Mesh API: ${MESH_API_KEY ? 'Configured [OK]' : 'NOT CONFIGURED [ERROR]'}`);
  console.log(`${'='.repeat(50)}\n`);
  
  if (!MESH_API_KEY) {
    console.log('\x1b[33m%s\x1b[0m', 'WARNING: Mesh API key not set!');
    console.log('Copy .env.example to .env and add your API key\n');
  }
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n\nShutting down gracefully...');
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\n\nShutting down gracefully...');
  process.exit(0);
});

module.exports = app;
