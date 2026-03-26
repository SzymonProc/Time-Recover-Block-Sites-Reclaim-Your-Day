// content.js — Time Recover Extension
// Runs inside every web page. Sends a heartbeat to background every INTERVAL seconds
// while the tab is visible. Background accumulates the time in storage.

const INTERVAL = 5; // seconds per heartbeat tick

let heartbeatTimer = null;

function sendHeartbeat() {
  // When the extension is reloaded/updated while a tab is open, Chrome throws
  // a *synchronous* "Extension context invalidated" error on any chrome.runtime
  // access. try-catch is the only reliable way to suppress it.
  try {
    chrome.runtime.sendMessage({ type: 'HEARTBEAT', interval: INTERVAL })
      .catch(() => stopHeartbeat()); // handles async rejection
  } catch (_) {
    stopHeartbeat(); // handles synchronous throw
  }
}

function startHeartbeat() {
  if (heartbeatTimer !== null) return; // already running
  sendHeartbeat(); // immediate first tick
  heartbeatTimer = setInterval(sendHeartbeat, INTERVAL * 1000);
}

function stopHeartbeat() {
  if (heartbeatTimer !== null) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

// Tab visibility change (handles switching tabs, minimising window on most OSes)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stopHeartbeat();
  } else {
    startHeartbeat();
  }
});

// Start immediately if the tab is already visible
if (!document.hidden) {
  startHeartbeat();
}
