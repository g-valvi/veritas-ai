// Veritas AI Background Service Worker
let reportData = null;

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'OPEN_REPORT') {
    openReportWindow(message.data);
  } else if (message.type === 'GET_REPORT_DATA') {
    sendResponse({ data: reportData });
  } else if (message.type === 'AUDIT_PROGRESS') {
    // Forward progress to popup
    forwardToPopup(message);
  } else if (message.type === 'AUDIT_COMPLETE') {
    // Forward completion to popup
    forwardToPopup(message);
  } else if (message.type === 'AUDIT_ERROR') {
    // Forward error to popup
    forwardToPopup(message);
  }
  return true;
});

function openReportWindow(data) {
  // Store report data for the new window to retrieve
  reportData = data;

  // Create a new window with the report
  const reportUrl = chrome.runtime.getURL('report.html');
  
  chrome.windows.create({
    url: reportUrl,
    type: 'popup',
    width: 1200,
    height: 800,
    focused: true
  }, (window) => {
    console.log('Report window opened:', window.id);
  });
}

function forwardToPopup(message) {
  chrome.runtime.sendMessage(message).catch(err => {
    // Popup might be closed, ignore error
    console.log('Could not forward message to popup:', err);
  });
}

// Handle installation
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    console.log('Veritas AI installed successfully');
  } else if (details.reason === 'update') {
    console.log('Veritas AI updated to version', chrome.runtime.getManifest().version);
  }
});
