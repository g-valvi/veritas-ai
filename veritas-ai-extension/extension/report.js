// Veritas AI Report Window Script
let reportData = null;

document.addEventListener('DOMContentLoaded', async () => {
  // Fetch report data from background script
  chrome.runtime.sendMessage({ type: 'GET_REPORT_DATA' }, (response) => {
    if (response && response.data) {
      reportData = response.data;
      renderReport(reportData);
    } else {
      showError('No report data available');
    }
  });

  // Setup PDF download button
  document.getElementById('downloadPdfBtn').addEventListener('click', downloadPDF);
});

function renderReport(data) {
  const loadingState = document.getElementById('loadingState');
  const emptyState = document.getElementById('emptyState');
  const reportContent = document.getElementById('reportContent');

  loadingState.classList.add('hidden');

  // Check if report has any findings
  const totalIssues = (data.bugs?.length || 0) + 
                      (data.suggestions?.length || 0) + 
                      (data.accessibility?.length || 0) + 
                      (data.visual?.length || 0);

  if (totalIssues === 0) {
    emptyState.classList.remove('hidden');
    return;
  }

  reportContent.classList.remove('hidden');

  // Render header metadata
  document.getElementById('reportUrl').textContent = data.metadata?.url || 'Unknown URL';
  document.getElementById('reportDate').textContent = new Date(data.timestamp || Date.now()).toLocaleString();

  // Render summary counts
  const criticalCount = countBySeverity(data, 'critical');
  const warningCount = countBySeverity(data, 'warning');
  const suggestionCount = data.suggestions?.length || 0;
  const passedCount = data.passed || 0;

  document.getElementById('criticalCount').textContent = criticalCount;
  document.getElementById('warningCount').textContent = warningCount;
  document.getElementById('suggestionCount').textContent = suggestionCount;
  document.getElementById('passedCount').textContent = passedCount;

  // Render scope badges
  renderScopeBadges(data.scopes || []);

  // Render findings by category
  renderFindings('bugsList', data.bugs || [], 'bugsSection');
  renderFindings('suggestionsList', data.suggestions || [], 'suggestionsSection');
  renderFindings('accessibilityList', data.accessibility || [], 'accessibilitySection');
  renderFindings('visualList', data.visual || [], 'visualSection');
}

function countBySeverity(data, severity) {
  let count = 0;
  ['bugs', 'accessibility', 'visual'].forEach(category => {
    if (data[category]) {
      count += data[category].filter(item => item.severity === severity).length;
    }
  });
  return count;
}

function renderScopeBadges(scopes) {
  const container = document.getElementById('scopeBadges');
  container.innerHTML = '';

  scopes.forEach(scope => {
    const badge = document.createElement('span');
    badge.className = 'scope-badge';
    badge.textContent = scope;
    container.appendChild(badge);
  });
}

function renderFindings(containerId, findings, sectionId) {
  const container = document.getElementById(containerId);
  const section = document.getElementById(sectionId);

  if (!findings || findings.length === 0) {
    section.classList.add('hidden');
    return;
  }

  section.classList.remove('hidden');
  container.innerHTML = '';

  findings.forEach(finding => {
    const card = createFindingCard(finding);
    container.appendChild(card);
  });
}

function createFindingCard(finding) {
  const card = document.createElement('div');
  card.className = `finding-card ${finding.severity || 'info'}`;

  // Header
  const header = document.createElement('div');
  header.className = 'finding-header';

  const titleDiv = document.createElement('div');
  const title = document.createElement('div');
  title.className = 'finding-title';
  title.textContent = finding.title || 'Issue Found';
  titleDiv.appendChild(title);

  const severity = document.createElement('span');
  severity.className = `finding-severity ${finding.severity || 'info'}`;
  severity.textContent = finding.severity || 'info';

  header.appendChild(titleDiv);
  header.appendChild(severity);
  card.appendChild(header);

  // Description
  if (finding.description) {
    const description = document.createElement('div');
    description.className = 'finding-description';
    description.textContent = finding.description;
    card.appendChild(description);
  }

  // Element info
  if (finding.element) {
    const elementDiv = document.createElement('div');
    elementDiv.className = 'finding-element';

    const label = document.createElement('div');
    label.className = 'element-label';
    label.textContent = 'Element';

    const value = document.createElement('div');
    value.className = 'element-value';
    value.textContent = formatElement(finding.element);

    elementDiv.appendChild(label);
    elementDiv.appendChild(value);
    card.appendChild(elementDiv);
  }

  // Recommendation
  if (finding.recommendation) {
    const recDiv = document.createElement('div');
    recDiv.className = 'finding-recommendation';

    const recLabel = document.createElement('div');
    recLabel.className = 'recommendation-label';
    recLabel.textContent = 'Recommendation';

    const recText = document.createElement('div');
    recText.className = 'recommendation-text';
    recText.textContent = finding.recommendation;

    recDiv.appendChild(recLabel);
    recDiv.appendChild(recText);
    card.appendChild(recDiv);
  }

  return card;
}

function formatElement(element) {
  if (typeof element === 'string') return element;
  
  if (element.selector) return element.selector;
  
  let formatted = element.tagName || 'element';
  if (element.id) formatted += `#${element.id}`;
  if (element.class) formatted += `.${element.class.split(' ').join('.')}`;
  if (element.text) formatted += ` "${element.text.substring(0, 50)}"`;
  
  return formatted;
}

function showError(message) {
  const loadingState = document.getElementById('loadingState');
  loadingState.innerHTML = `
    <div style="text-align: center; padding: 40px;">
      <h2 style="color: var(--error-text); margin-bottom: 12px;">Error Loading Report</h2>
      <p style="color: var(--text-secondary);">${message}</p>
    </div>
  `;
}

async function downloadPDF() {
  const button = document.getElementById('downloadPdfBtn');
  const originalText = button.textContent;
  
  button.disabled = true;
  button.textContent = 'Generating PDF...';

  try {
    // Wait for fonts and images to load
    await document.fonts.ready;
    await waitForImages();

    const element = document.getElementById('reportContainer');
    
    // Configure PDF options
    const opt = {
      margin: [10, 10, 10, 10],
      filename: `veritas-ai-report-${Date.now()}.pdf`,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { 
        scale: 2,
        useCORS: true,
        logging: false,
        letterRendering: true
      },
      jsPDF: { 
        unit: 'mm', 
        format: 'a4', 
        orientation: 'portrait' 
      },
      pagebreak: { mode: ['avoid-all', 'css', 'legacy'] }
    };

    // Hide download button temporarily for PDF
    button.style.display = 'none';

    // Generate PDF
    await html2pdf().set(opt).from(element).save();

    // Show button again
    button.style.display = 'flex';
    button.textContent = 'PDF Downloaded!';

    setTimeout(() => {
      button.textContent = originalText;
      button.disabled = false;
    }, 2000);

  } catch (error) {
    console.error('PDF generation error:', error);
    button.textContent = 'Download Failed';
    button.style.background = 'var(--critical-border)';

    setTimeout(() => {
      button.textContent = originalText;
      button.style.background = '';
      button.disabled = false;
    }, 2000);
  }
}

function waitForImages() {
  return new Promise((resolve) => {
    const images = Array.from(document.images);
    if (images.length === 0) {
      resolve();
      return;
    }

    let loadedCount = 0;
    const totalImages = images.length;

    const checkComplete = () => {
      loadedCount++;
      if (loadedCount === totalImages) {
        resolve();
      }
    };

    images.forEach(img => {
      if (img.complete) {
        checkComplete();
      } else {
        img.addEventListener('load', checkComplete);
        img.addEventListener('error', checkComplete);
      }
    });

    // Timeout after 5 seconds
    setTimeout(resolve, 5000);
  });
}
