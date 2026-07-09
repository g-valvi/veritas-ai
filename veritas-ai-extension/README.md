# Veritas AI - AI-Powered Website Auditing Extension

Veritas AI is a Chrome extension that performs intelligent, AI-driven audits of web pages. It scans for bugs, UX issues, accessibility violations, and visual inconsistencies using advanced language models.

## Features

- Comprehensive Auditing: Analyze visual design, functionality, and accessibility
- AI-Powered Analysis: Uses GPT-4o-mini via Mesh API for intelligent insights
- Selective Scopes: Choose which aspects to audit (visual, functional, accessibility)
- Detailed Reports: Get actionable findings with severity ratings and recommendations
- PDF Export: Download professional audit reports
- Real-time Feedback: Visual indicators show analysis progress

## Architecture

```
veritas-ai-extension/
+-- extension/          # Chrome extension frontend
|   +-- manifest.json   # Extension configuration
|   +-- popup.html/js   # Extension popup UI
|   +-- content.js      # DOM scanner
|   +-- background.js   # Service worker
|   +-- report.html/js  # Report viewer
+-- backend/            # Node.js backend
    +-- server.js       # Express API + Mesh AI integration
```

## Prerequisites

- Node.js 14+ and npm
- Chrome/Edge browser
- Mesh API key (get one at https://meshapi.ai)

## Setup Instructions

### 1. Backend Setup

```bash
# Navigate to backend directory
cd veritas-ai-extension/backend

# Install dependencies
npm install

# Create environment file
cp .env.example .env

# Edit .env and add your Mesh API key
# MESH_API_KEY=your_api_key_here
# PORT=3000

# Start the backend server
npm start
```

The backend will run on http://localhost:3000 by default.

### 2. Extension Installation

1. Open Chrome/Edge and navigate to chrome://extensions/
2. Enable "Developer mode" (toggle in top-right corner)
3. Click "Load unpacked"
4. Select the veritas-ai-extension/extension directory
5. The Veritas AI icon should appear in your browser toolbar

### 3. Configure Extension

1. Click the Veritas AI icon in the toolbar
2. The extension will automatically connect to http://localhost:3000
3. Select audit scopes (Visual, Functional, Accessibility)
4. Click "Start Audit" on any webpage

## Usage

### Running an Audit

1. Navigate to any website you want to audit
2. Click the Veritas AI extension icon
3. Select one or more audit scopes:
   - Visual Design: Layout, consistency, design patterns
   - Functional: Links, forms, interactive elements
   - Accessibility: WCAG 2.1 compliance, keyboard navigation
4. Click "Start Audit"
5. Wait for the analysis to complete (typically 10-30 seconds)
6. View the detailed report in a new window

### Understanding Reports

Reports are categorized by:

- Bugs: Critical issues affecting functionality
- Accessibility: WCAG violations and a11y concerns
- Visual Issues: Design inconsistencies and layout problems
- Suggestions: UX improvements and best practices

Each finding includes:
- Title: Brief description
- Severity: Critical, Warning, or Info
- Description: Detailed explanation
- Element: Affected DOM element
- Recommendation: How to fix it

### Exporting Reports

Click the "Download PDF" button in the report window to save a professional audit report.

## API Endpoints

### GET /health
Check server status and configuration.

Response:
```json
{
  "status": "ok",
  "message": "Veritas AI Backend is running",
  "meshApiConfigured": true
}
```

### POST /api/audit
Submit an audit request.

Request:
```json
{
  "metadata": {
    "url": "https://example.com",
    "title": "Page Title",
    "viewport": { "width": 1920, "height": 1080 }
  },
  "elementChunks": [[]],
  "scopes": ["visual", "functional", "accessibility"],
  "timestamp": "2026-07-09T20:00:00.000Z"
}
```

Response:
```json
{
  "success": true,
  "bugs": [],
  "suggestions": [],
  "accessibility": [],
  "visual": [],
  "passed": 0
}
```

## Troubleshooting

### Backend won't start
- Check if port 3000 is available: netstat -ano | findstr :3000
- Ensure Node.js 14+ is installed: node --version
- Verify dependencies are installed: npm install

### Extension can't connect to backend
- Ensure backend is running on http://localhost:3000
- Check console for CORS errors
- Verify manifest.json includes http://localhost:3000/* in permissions

### API errors
- Verify your Mesh API key is correct in .env
- Check API quota at https://meshapi.ai
- Review backend logs for detailed error messages

### Empty reports
- Ensure at least one audit scope is selected
- Check that the page has visible, interactive elements
- Try a different website

## Development

### Running in Development Mode

```bash
# Backend with auto-reload
cd backend
npm install -g nodemon
nodemon server.js

# Extension development
# Make changes and click "Reload" in chrome://extensions/
```

### Environment Variables

- MESH_API_KEY: Your Mesh API key (required)
- PORT: Backend port (default: 3000)

## Security & Privacy

- All analysis happens through your local backend
- DOM data is sent to Mesh API for AI analysis only
- No data is stored permanently
- No tracking or telemetry

## Technology Stack

- Frontend: Vanilla JavaScript, HTML5, CSS3
- Backend: Node.js, Express.js
- AI: Mesh API (GPT-4o-mini)
- Libraries: Axios, CORS, html2pdf.js

## License

MIT License - See LICENSE file for details

## Support

For issues, questions, or contributions:
- Report bugs via GitHub Issues
- Submit pull requests for improvements
- Check backend logs for debugging

## Credits

Built using Mesh API (https://meshapi.ai) for AI-powered insights.

---

Version: 1.0.0  
Last Updated: July 2026
