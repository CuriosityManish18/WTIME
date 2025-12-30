
// Floating in-page timer widget using Geist fonts and the provided UI

(function () {
  const HOST = window.location.hostname;

  let widgetRoot = null;
  let timeEl = null;
  let domainEl = null;
  let pollIntervalId = null;

  function injectGeistFonts() {
    // Inject Google Fonts stylesheet into the page once
    if (document.getElementById('fst-geist-font-link')) return;
    const link = document.createElement('link');
    link.id = 'fst-geist-font-link';
    link.rel = 'stylesheet';
    link.href =
      'https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500;600;700&display=swap';
    document.head.appendChild(link);
  }

  function formatDuration(ms) {
    if (!ms || ms <= 0) return '00:00:00';
    const totalSeconds = Math.floor(ms / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const pad = (n) => (n < 10 ? '0' + n : '' + n);
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }

  function ensureWidget() {
    if (widgetRoot && document.body.contains(widgetRoot)) {
      return;
    }

    widgetRoot = document.createElement('div');
    widgetRoot.id = 'fst-timer-widget';

    widgetRoot.innerHTML = `
      <div class="timer-card" id="timerWidget">
        <div class="logo">
          <div class="logo-dot"></div>
        </div>
        <span class="domain"></span>
        <span class="time" id="elapsedTime">00:00:00</span>
        <button class="close-btn" id="closeBtn" aria-label="Close timer">&times;</button>
      </div>
    `;

    document.body.appendChild(widgetRoot);

    timeEl = widgetRoot.querySelector('#elapsedTime');
    domainEl = widgetRoot.querySelector('.domain');
    const closeBtn = widgetRoot.querySelector('#closeBtn');

    if (domainEl) {
      domainEl.textContent = HOST;
    }

    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        destroyWidget();
      });
    }
  }

  function destroyWidget() {
    if (pollIntervalId) {
      clearInterval(pollIntervalId);
      pollIntervalId = null;
    }
    if (widgetRoot && widgetRoot.parentNode) {
      widgetRoot.parentNode.removeChild(widgetRoot);
    }
    widgetRoot = null;
    timeEl = null;
    domainEl = null;
  }

  function applyState(state) {
    const trackedHosts = state.trackedHosts || [];
    const stats = state.stats || {};
    const trackingEnabled = state.trackingEnabled;
    const currentSession = state.currentSession || null;
    const currentSessionElapsed = state.currentSessionElapsed || 0;

    const isTrackedHere = trackingEnabled && trackedHosts.includes(HOST);

    if (!isTrackedHere) {
      destroyWidget();
      return;
    }

    injectGeistFonts();
    ensureWidget();

    const base = stats[HOST] || 0;
    const extra =
      currentSession && currentSession.host === HOST
        ? currentSessionElapsed
        : 0;
    const total = base + extra;

    if (timeEl) {
      timeEl.textContent = formatDuration(total);
    }
    if (domainEl) {
      domainEl.textContent = HOST;
    }
  }

  function poll() {
    try {
      chrome.runtime.sendMessage({ type: 'GET_STATE' }, (response) => {
        if (!response) {
          destroyWidget();
          return;
        }
        applyState(response);
      });
    } catch (e) {
      destroyWidget();
    }
  }

  function init() {
    if (pollIntervalId) {
      clearInterval(pollIntervalId);
    }
    poll();
    pollIntervalId = setInterval(poll, 1000);
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message && message.type === 'FST_FORCE_REFRESH') {
      init();
    }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.trackedHosts) {
      init();
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
