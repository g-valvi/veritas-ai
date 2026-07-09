let isAuditing = false;
let currentTabId = null;

const elements = {
  startBtn: document.getElementById('startAuditBtn'),
  cancelBtn: document.getElementById('cancelAuditBtn'),
  statusSection: document.getElementById('statusSection'),
  statusMessage: document.getElementById('statusMessage'),
  progressFill: document.getElementById('progressFill'),
  errorSection: document.getElementById('errorSection'),
  errorMessage: document.getElementById('errorMessage'),
  visualCheckbox: document.getElementById('visual'),
  functionalCheckbox: document.getElementById('functional'),
  accessibilityCheckbox: document.getElementById('accessibility')
};

// Initialize popup
document.addEventListener('DOMContentLoaded', () => {
  elements.startBtn.addEventListener('click', startAudit);
  elements.cancelBtn.addEventListener('click', cancelAudit);
  
  // Listen for messages from background script
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'AUDIT_PROGRESS') {
      updateProgress(message.status, message.progress);
    } else if (message.type === 'AUDIT_COMPLETE') {
      handleAuditComplete(message.data);
    } else if (message.type === 'AUDIT_ERROR') {
      handleAuditError(message.error);
    }
  });
});

async function startAudit() {
  // Validate at least one scope is selected
  const scopes = getSelectedScopes();
  if (scopes.length === 0) {
    showError('Please select at least one audit scope.');
    return;
  }

  // Get current active tab
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) {
    showError('Unable to detect active tab. Please try again.');
    return;
  }

  currentTabId = tab.id;
  isAuditing = true;

  // Update UI
  elements.startBtn.disabled = true;
  elements.startBtn.textContent = 'Auditing...';
  elements.cancelBtn.classList.remove('hidden');
  elements.statusSection.classList.add('active');
  elements.errorSection.classList.add('hidden');
  updateProgress('Initializing audit...', 10);

  try {
    // Inject content script and start DOM scanning
    await chrome.scripting.executeScript({
      target: { tabId: currentTabId },
      func: initializeContentScript
    });

    // Send message to content script to start audit
    chrome.tabs.sendMessage(currentTabId, {
      type: 'START_AUDIT',
      scopes: scopes
    }, (response) => {
      if (chrome.runtime.lastError) {
        handleAuditError('Failed to communicate with page: ' + chrome.runtime.lastError.message);
      }
    });

  } catch (error) {
    handleAuditError('Failed to inject audit script: ' + error.message);
  }
}

function cancelAudit() {
  if (!currentTabId) return;

  chrome.tabs.sendMessage(currentTabId, { type: 'CANCEL_AUDIT' });
  resetUI();
}

function getSelectedScopes() {
  const scopes = [];
  if (elements.visualCheckbox.checked) scopes.push('visual');
  if (elements.functionalCheckbox.checked) scopes.push('functional');
  if (elements.accessibilityCheckbox.checked) scopes.push('accessibility');
  return scopes;
}

function updateProgress(status, progress) {
  elements.statusMessage.textContent = status;
  elements.progressFill.style.width = `${progress}%`;
}

function handleAuditComplete(data) {
  updateProgress('Audit complete! Opening report...', 100);
  
  setTimeout(() => {
    // Send message to background to open report window
    chrome.runtime.sendMessage({
      type: 'OPEN_REPORT',
      data: data
    });
    
    resetUI();
    showSuccess('Report opened successfully!');
  }, 500);
}

function handleAuditError(error) {
  console.error('Audit error:', error);
  showError(error || 'An unexpected error occurred during the audit.');
  resetUI();
}

function resetUI() {
  isAuditing = false;
  elements.startBtn.disabled = false;
  elements.startBtn.textContent = 'Start Audit';
  elements.cancelBtn.classList.add('hidden');
  elements.statusSection.classList.remove('active');
  elements.progressFill.style.width = '0%';
}

function showError(message) {
  elements.errorSection.classList.remove('hidden', 'success');
  elements.errorMessage.textContent = message;
}

function showSuccess(message) {
  elements.errorSection.classList.remove('hidden');
  elements.errorSection.classList.add('success');
  elements.errorMessage.textContent = message;
}

// Function to inject into page context
function initializeContentScript() {
  // This function runs in the page context
  // The actual content script is loaded via manifest
  console.log('Veritas AI content script initialized');
}
