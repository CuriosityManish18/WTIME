
// Popup logic

function parseHostFromInput(raw) {
  if (!raw) return null;
  let value = raw.trim();
  if (!value) return null;

  if (!value.includes('.') && !value.includes('://')) {
    return null;
  }

  if (!value.startsWith('http://') && !value.startsWith('https://')) {
    value = 'https://' + value;
  }

  try {
    const url = new URL(value);
    return url.hostname;
  } catch (e) {
    return null;
  }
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

function renderState(state) {
  const trackedHosts = state.trackedHosts || [];
  const stats = state.stats || {};
  const trackingEnabled = state.trackingEnabled;
  const currentSession = state.currentSession || null;
  const currentSessionElapsed = state.currentSessionElapsed || 0;

  const toggleSwitch = document.querySelector('.toggle-switch');
  const statusIndicator = document.querySelector('.status-indicator');
  const toggleText = document.querySelector('.toggle-text');
  const sitesList = document.getElementById('sitesList');
  const emptyState = document.getElementById('emptyState');

  if (!toggleSwitch || !statusIndicator || !toggleText || !sitesList || !emptyState) {
    return;
  }

  if (trackingEnabled) {
    toggleSwitch.classList.add('active');
    statusIndicator.classList.remove('inactive');
  } else {
    toggleSwitch.classList.remove('active');
    statusIndicator.classList.add('inactive');
  }

  let text = 'Tracking is paused.';
  if (trackingEnabled) {
    if (currentSession && currentSession.host) {
      const base = stats[currentSession.host] || 0;
      const total = base + currentSessionElapsed;
      text = `Tracking ${currentSession.host} — ${formatDuration(total)}`;
    } else {
      text = 'Tracking is on. Switch to a tracked site.';
    }
  }
  toggleText.textContent = text;

  sitesList.innerHTML = '';

  trackedHosts.forEach((host) => {
    const item = document.createElement('div');
    item.className = 'site-item';

    const info = document.createElement('div');
    info.className = 'site-info';

    const domainEl = document.createElement('div');
    domainEl.className = 'site-domain';
    domainEl.textContent = host;

    const timeEl = document.createElement('div');
    timeEl.className = 'site-time';
    let value = stats[host] || 0;
    if (currentSession && currentSession.host === host) {
      value += currentSessionElapsed;
    }
    timeEl.textContent = formatDuration(value);

    info.appendChild(domainEl);
    info.appendChild(timeEl);

    const removeBtn = document.createElement('button');
    removeBtn.className = 'remove-button';
    removeBtn.textContent = '✕';
    removeBtn.title = 'Remove site';

    removeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      chrome.runtime.sendMessage({ type: 'REMOVE_HOST', host }, () => {
        refreshState();
      });
    });

    item.appendChild(info);
    item.appendChild(removeBtn);
    sitesList.appendChild(item);
  });

  emptyState.style.display = trackedHosts.length === 0 ? 'block' : 'block';
}

function refreshState() {
  chrome.runtime.sendMessage({ type: 'GET_STATE' }, (response) => {
    if (!response) return;
    renderState(response);
  });
}

document.addEventListener('DOMContentLoaded', () => {
  const form = document.querySelector('.input-section');
  const input = document.querySelector('.input-field');
  const toggleSwitch = document.querySelector('.toggle-switch');
  const resetLink = document.querySelector('.reset-link');

  if (form && input) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const raw = input.value;
      const host = parseHostFromInput(raw);
      if (!host) {
        alert('Enter a valid domain or URL (e.g. chat.openai.com).');
        return;
      }
      chrome.runtime.sendMessage({ type: 'ADD_HOST', host }, () => {
        input.value = '';
        refreshState();

        // notify active tab so overlay appears instantly
        if (chrome.tabs && chrome.tabs.query) {
          chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs && tabs[0]) {
              try {
                chrome.tabs.sendMessage(tabs[0].id, { type: 'FST_FORCE_REFRESH' });
              } catch (e) {}
            }
          });
        }
      });
    });
  }

  if (toggleSwitch) {
    toggleSwitch.addEventListener('click', () => {
      const willEnable = !toggleSwitch.classList.contains('active');
      chrome.runtime.sendMessage({ type: 'TOGGLE_TRACKING', enabled: willEnable }, () => {
        refreshState();
      });
    });
  }

  if (resetLink) {
    resetLink.addEventListener('click', (e) => {
      e.preventDefault();
      if (confirm('Reset all tracked time?')) {
        chrome.runtime.sendMessage({ type: 'RESET_STATS' }, () => {
          refreshState();
        });
      }
    });
  }

  refreshState();
});
