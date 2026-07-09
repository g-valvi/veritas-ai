// Veritas AI Content Script - DOM Scanner and Visual Feedback
(function() {
  'use strict';

  let isAuditActive = false;
  let auditScopes = [];
  let highlightedElements = [];
  let currentHighlightIndex = 0;
  let highlightInterval = null;
  const MAX_ELEMENTS = 500; // Limit for massive DOMs
  const CHUNK_SIZE = 100;

  // Listen for messages from popup
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'START_AUDIT') {
      startAudit(message.scopes);
      sendResponse({ success: true });
    } else if (message.type === 'CANCEL_AUDIT') {
      cancelAudit();
      sendResponse({ success: true });
    }
    return true;
  });

  async function startAudit(scopes) {
    if (isAuditActive) return;

    isAuditActive = true;
    auditScopes = scopes;

    try {
      // Step 1: Scan DOM and extract elements
      notifyProgress('Scanning DOM...', 20);
      const domData = await scanDOM();

      // Check for empty state
      if (!domData.elements || domData.elements.length === 0) {
        notifyComplete({
          metadata: domData.metadata,
          scopes: scopes,
          bugs: [],
          suggestions: [],
          accessibility: [],
          visual: [],
          passed: 0,
          emptyState: true
        });
        return;
      }

      // Step 2: Start visual feedback
      notifyProgress('Analyzing elements...', 40);
      startVisualFeedback(domData.elements);

      // Step 3: Send to backend for AI processing
      notifyProgress('Processing with AI...', 60);
      const auditResults = await sendToBackend(domData, scopes);

      // Step 4: Stop visual feedback
      stopVisualFeedback();

      // Step 5: Complete audit
      notifyProgress('Finalizing report...', 90);
      notifyComplete(auditResults);

    } catch (error) {
      console.error('Audit error:', error);
      stopVisualFeedback();
      
      // Provide user-friendly error messages
      let errorMessage = 'Failed to complete audit';
      
      if (error.message.includes('backend')) {
        errorMessage = 'Cannot connect to backend server. Please ensure the Node.js server is running on http://localhost:3000';
      } else if (error.message.includes('timeout')) {
        errorMessage = 'Request timed out. The page might be too complex. Try selecting fewer audit scopes.';
      } else if (error.message.includes('Rate limit')) {
        errorMessage = 'API rate limit exceeded. Please wait a moment and try again.';
      } else if (error.message) {
        errorMessage = error.message;
      }
      
      notifyError(errorMessage);
    } finally {
      isAuditActive = false;
    }
  }

  function cancelAudit() {
    isAuditActive = false;
    stopVisualFeedback();
    notifyError('Audit cancelled by user');
  }

  async function scanDOM() {
    const elements = [];
    const seen = new Set();

    // Scan for interactive elements
    const selectors = [
      'button',
      'a[href]',
      'input',
      'select',
      'textarea',
      '[role="button"]',
      '[role="link"]',
      '[onclick]',
      '[tabindex]',
      'img',
      'form'
    ];

    try {
      document.querySelectorAll(selectors.join(',')).forEach((el, index) => {
        // Limit for massive DOMs
        if (elements.length >= MAX_ELEMENTS) return;

        // Avoid duplicates
        const signature = getElementSignature(el);
        if (seen.has(signature)) return;
        seen.add(signature);

        try {
          const elementData = extractElementData(el, index);
          if (elementData) {
            elements.push(elementData);
          }
        } catch (err) {
          console.warn('Failed to extract element data:', err);
          // Continue with other elements
        }
      });
    } catch (err) {
      console.error('DOM scanning error:', err);
      throw new Error('Failed to scan page elements');
    }

    // Extract page metadata
    const metadata = {
      url: window.location.href,
      title: document.title || 'Untitled',
      viewport: {
        width: window.innerWidth || 1920,
        height: window.innerHeight || 1080
      },
      documentSize: {
        scrollWidth: document.documentElement.scrollWidth || 0,
        scrollHeight: document.documentElement.scrollHeight || 0
      }
    };

    return {
      metadata,
      elements,
      timestamp: new Date().toISOString()
    };
  }

  function extractElementData(el, index) {
    const rect = el.getBoundingClientRect();
    
    // Skip hidden or zero-size elements
    if (rect.width === 0 || rect.height === 0) return null;

    const computedStyle = window.getComputedStyle(el);
    if (computedStyle.display === 'none' || computedStyle.visibility === 'hidden') {
      return null;
    }

    const data = {
      id: index,
      tagName: el.tagName.toLowerCase(),
      type: el.type || null,
      text: getElementText(el),
      attributes: {
        id: el.id || null,
        class: el.className || null,
        role: el.getAttribute('role') || null,
        'aria-label': el.getAttribute('aria-label') || null,
        'aria-describedby': el.getAttribute('aria-describedby') || null,
        alt: el.getAttribute('alt') || null,
        title: el.getAttribute('title') || null,
        href: el.getAttribute('href') || null,
        placeholder: el.getAttribute('placeholder') || null,
        required: el.hasAttribute('required'),
        disabled: el.hasAttribute('disabled')
      },
      position: {
        x: Math.round(rect.left + window.scrollX),
        y: Math.round(rect.top + window.scrollY),
        width: Math.round(rect.width),
        height: Math.round(rect.height)
      },
      styles: {
        color: computedStyle.color,
        backgroundColor: computedStyle.backgroundColor,
        fontSize: computedStyle.fontSize,
        fontWeight: computedStyle.fontWeight,
        display: computedStyle.display
      },
      isVisible: isElementVisible(el, rect),
      hasTabIndex: el.hasAttribute('tabindex'),
      isInteractive: isInteractiveElement(el)
    };

    return data;
  }

  function getElementText(el) {
    if (el.tagName === 'IMG') {
      return el.alt || '';
    }
    
    // Get direct text content, limited to 200 chars
    let text = '';
    if (el.value) {
      text = el.value;
    } else if (el.textContent) {
      text = el.textContent.trim();
    }
    
    return text.substring(0, 200);
  }

  function isElementVisible(el, rect) {
    const style = window.getComputedStyle(el);
    return (
      style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      style.opacity !== '0' &&
      rect.top < window.innerHeight &&
      rect.bottom > 0 &&
      rect.left < window.innerWidth &&
      rect.right > 0
    );
  }

  function isInteractiveElement(el) {
    const interactiveTags = ['button', 'a', 'input', 'select', 'textarea'];
    if (interactiveTags.includes(el.tagName.toLowerCase())) return true;
    if (el.onclick || el.hasAttribute('onclick')) return true;
    if (el.getAttribute('role') === 'button' || el.getAttribute('role') === 'link') return true;
    return false;
  }

  function getElementSignature(el) {
    return `${el.tagName}:${el.id}:${el.className}:${el.textContent?.substring(0, 50)}`;
  }

  // Visual feedback - glowing borders
  function startVisualFeedback(elements) {
    if (elements.length === 0) return;

    try {
      // Create highlight style
      injectHighlightStyles();

      highlightedElements = elements.map(data => {
        return document.elementFromPoint(
          data.position.x - window.scrollX + data.position.width / 2,
          data.position.y - window.scrollY + data.position.height / 2
        );
      }).filter(el => el !== null);

      if (highlightedElements.length === 0) return;

      currentHighlightIndex = 0;

      // Highlight elements in sequence
      highlightInterval = setInterval(() => {
        // Remove previous highlight
        document.querySelectorAll('.veritas-ai-highlight').forEach(el => {
          el.classList.remove('veritas-ai-highlight');
        });

        // Add current highlight
        const current = highlightedElements[currentHighlightIndex];
        if (current && current.nodeType === 1) {
          current.classList.add('veritas-ai-highlight');
        }

        currentHighlightIndex = (currentHighlightIndex + 1) % highlightedElements.length;
      }, 300);
    } catch (err) {
      console.warn('Visual feedback failed:', err);
      // Continue without visual feedback
    }
  }

  function stopVisualFeedback() {
    if (highlightInterval) {
      clearInterval(highlightInterval);
      highlightInterval = null;
    }

    try {
      document.querySelectorAll('.veritas-ai-highlight').forEach(el => {
        el.classList.remove('veritas-ai-highlight');
      });
    } catch (err) {
      console.warn('Failed to remove highlights:', err);
    }

    highlightedElements = [];
    currentHighlightIndex = 0;
  }

  function injectHighlightStyles() {
    if (document.getElementById('veritas-ai-styles')) return;

    const style = document.createElement('style');
    style.id = 'veritas-ai-styles';
    style.textContent = `
      .veritas-ai-highlight {
        outline: 3px solid #3399ff !important;
        outline-offset: 2px !important;
        box-shadow: 0 0 15px rgba(51, 153, 255, 0.6) !important;
        animation: veritas-ai-pulse 1s infinite !important;
        position: relative !important;
        z-index: 999999 !important;
      }

      @keyframes veritas-ai-pulse {
        0%, 100% {
          outline-color: #3399ff;
          box-shadow: 0 0 15px rgba(51, 153, 255, 0.6);
        }
        50% {
          outline-color: #66b3ff;
          box-shadow: 0 0 25px rgba(51, 153, 255, 0.9);
        }
      }
    `;
    document.head.appendChild(style);
  }

  async function sendToBackend(domData, scopes) {
    const BACKEND_URL = 'http://localhost:3000/api/audit';

    // Implement chunking for massive DOMs
    const chunks = [];
    
    for (let i = 0; i < domData.elements.length; i += CHUNK_SIZE) {
      chunks.push(domData.elements.slice(i, i + CHUNK_SIZE));
    }

    const payload = {
      metadata: domData.metadata,
      elementChunks: chunks,
      scopes: scopes,
      timestamp: domData.timestamp
    };

    let retries = 2;
    let lastError = null;

    while (retries > 0) {
      try {
        const response = await fetch(BACKEND_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(90000) // 90 second timeout
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(errorData.error || `Backend returned ${response.status}: ${response.statusText}`);
        }

        const results = await response.json();
        
        // Validate response structure
        if (!results || typeof results !== 'object') {
          throw new Error('Invalid response format from backend');
        }

        return results;

      } catch (error) {
        lastError = error;
        retries--;

        if (error.name === 'AbortError') {
          throw new Error('Request timeout - the page might be too complex');
        }

        if (retries > 0 && (error.message.includes('fetch') || error.message.includes('network'))) {
          console.log(`[Retry] Attempting again... (${retries} left)`);
          await sleep(2000);
        } else {
          break;
        }
      }
    }

    // Handle connection errors
    if (lastError.message.includes('fetch') || lastError.message.includes('Failed to fetch')) {
      throw new Error('Failed to communicate with backend. Ensure the server is running on http://localhost:3000');
    }

    throw lastError || new Error('Failed to communicate with backend after retries');
  }

  function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  function notifyProgress(status, progress) {
    try {
      chrome.runtime.sendMessage({
        type: 'AUDIT_PROGRESS',
        status,
        progress
      });
    } catch (err) {
      console.warn('Failed to send progress:', err);
    }
  }

  function notifyComplete(data) {
    try {
      chrome.runtime.sendMessage({
        type: 'AUDIT_COMPLETE',
        data
      });
    } catch (err) {
      console.error('Failed to send completion:', err);
    }
  }

  function notifyError(error) {
    try {
      chrome.runtime.sendMessage({
        type: 'AUDIT_ERROR',
        error
      });
    } catch (err) {
      console.error('Failed to send error:', err);
    }
  }

})();
