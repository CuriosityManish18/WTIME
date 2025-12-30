
// Focused Site Time Tracker - background logic

const STORAGE_KEYS = {
  TRACKED_HOSTS: 'trackedHosts',
  TRACKING_ENABLED: 'trackingEnabled',
  STATS: 'stats',
  CURRENT_SESSION: 'currentSession',
};

function initStorageDefaults() {
  chrome.storage.local.get(Object.values(STORAGE_KEYS), (data) => {
    const update = {};
    if (!Array.isArray(data[STORAGE_KEYS.TRACKED_HOSTS])) {
      update[STORAGE_KEYS.TRACKED_HOSTS] = [];
    }
    if (typeof data[STORAGE_KEYS.TRACKING_ENABLED] !== 'boolean') {
      update[STORAGE_KEYS.TRACKING_ENABLED] = true;
    }
    if (typeof data[STORAGE_KEYS.STATS] !== 'object' || data[STORAGE_KEYS.STATS] === null) {
      update[STORAGE_KEYS.STATS] = {};
    }
    if (typeof data[STORAGE_KEYS.CURRENT_SESSION] !== 'object') {
      update[STORAGE_KEYS.CURRENT_SESSION] = null;
    }
    if (Object.keys(update).length > 0) {
      chrome.storage.local.set(update);
    }
  });
}

function endSession(currentSession, stats, nextHost) {
  const now = Date.now();
  const updatedStats = Object.assign({}, stats);
  if (currentSession && currentSession.host && currentSession.startTime) {
    const elapsed = now - currentSession.startTime;
    if (elapsed > 0) {
      const key = currentSession.host;
      updatedStats[key] = (updatedStats[key] || 0) + elapsed;
    }
  }

  const update = {};
  update[STORAGE_KEYS.STATS] = updatedStats;
  if (nextHost) {
    update[STORAGE_KEYS.CURRENT_SESSION] = { host: nextHost, startTime: now };
  } else {
    update[STORAGE_KEYS.CURRENT_SESSION] = null;
  }

  chrome.storage.local.set(update);
}

function startSession(host, stats) {
  const now = Date.now();
  const update = {};
  update[STORAGE_KEYS.STATS] = stats || {};
  update[STORAGE_KEYS.CURRENT_SESSION] = { host, startTime: now };
  chrome.storage.local.set(update);
}

function handleActivityChange(reason) {
  chrome.storage.local.get(Object.values(STORAGE_KEYS), (data) => {
    const trackingEnabledRaw = data[STORAGE_KEYS.TRACKING_ENABLED];
    const trackingEnabled = trackingEnabledRaw !== false;
    const trackedHosts = Array.isArray(data[STORAGE_KEYS.TRACKED_HOSTS])
      ? data[STORAGE_KEYS.TRACKED_HOSTS]
      : [];
    const currentSession = data[STORAGE_KEYS.CURRENT_SESSION] || null;
    const stats = data[STORAGE_KEYS.STATS] || {};

    if (!trackingEnabled) {
      if (currentSession) {
        endSession(currentSession, stats, null);
      }
      return;
    }

    chrome.tabs.query({ active: true, lastFocusedWindow: true }, (tabs) => {
      let activeHost = null;

      if (tabs && tabs.length > 0) {
        const tab = tabs[0];
        const urlStr = tab.url || '';
        try {
          const url = new URL(urlStr);
          const host = url.hostname;
          if (trackedHosts.includes(host)) {
            activeHost = host;
          }
        } catch (e) {
          // ignore non-standard URLs
        }
      }

      if (!activeHost) {
        if (currentSession) {
          endSession(currentSession, stats, null);
        }
        return;
      }

      if (currentSession && currentSession.host === activeHost) {
        // already tracking this host
        return;
      }

      if (currentSession) {
        endSession(currentSession, stats, activeHost);
      } else {
        startSession(activeHost, stats);
      }
    });
  });
}

// Message handling from popup/content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) {
    return;
  }

  if (message.type === 'GET_STATE') {
    chrome.storage.local.get(Object.values(STORAGE_KEYS), (data) => {
      const trackedHosts = Array.isArray(data[STORAGE_KEYS.TRACKED_HOSTS])
        ? data[STORAGE_KEYS.TRACKED_HOSTS]
        : [];
      const trackingEnabledRaw = data[STORAGE_KEYS.TRACKING_ENABLED];
      const trackingEnabled = trackingEnabledRaw !== false;
      const stats = data[STORAGE_KEYS.STATS] || {};
      const currentSession = data[STORAGE_KEYS.CURRENT_SESSION] || null;
      const now = Date.now();
      let currentSessionElapsed = 0;

      if (currentSession && currentSession.startTime) {
        currentSessionElapsed = Math.max(0, now - currentSession.startTime);
      }

      sendResponse({
        trackedHosts,
        trackingEnabled,
        stats,
        currentSession,
        currentSessionElapsed,
      });
    });
    return true;
  }

  if (message.type === 'ADD_HOST') {
    const host = typeof message.host === 'string' ? message.host.trim() : '';
    if (!host) {
      return;
    }
    chrome.storage.local.get([STORAGE_KEYS.TRACKED_HOSTS], (data) => {
      const trackedHosts = Array.isArray(data[STORAGE_KEYS.TRACKED_HOSTS])
        ? data[STORAGE_KEYS.TRACKED_HOSTS]
        : [];
      if (!trackedHosts.includes(host)) {
        trackedHosts.push(host);
        const update = {};
        update[STORAGE_KEYS.TRACKED_HOSTS] = trackedHosts;
        chrome.storage.local.set(update, () => {
          handleActivityChange('add-host');
        });
      }
    });
    return;
  }

  if (message.type === 'REMOVE_HOST') {
    const host = typeof message.host === 'string' ? message.host.trim() : '';
    if (!host) {
      return;
    }
    chrome.storage.local.get(Object.values(STORAGE_KEYS), (data) => {
      let trackedHosts = Array.isArray(data[STORAGE_KEYS.TRACKED_HOSTS])
        ? data[STORAGE_KEYS.TRACKED_HOSTS]
        : [];
      const currentSession = data[STORAGE_KEYS.CURRENT_SESSION] || null;
      const stats = data[STORAGE_KEYS.STATS] || {};

      trackedHosts = trackedHosts.filter((h) => h !== host);
      const update = {};
      update[STORAGE_KEYS.TRACKED_HOSTS] = trackedHosts;

      if (stats && Object.prototype.hasOwnProperty.call(stats, host)) {
        delete stats[host];
        update[STORAGE_KEYS.STATS] = stats;
      }

      if (currentSession && currentSession.host === host) {
        update[STORAGE_KEYS.CURRENT_SESSION] = null;
      }

      chrome.storage.local.set(update, () => {
        handleActivityChange('remove-host');
      });
    });
    return;
  }

  if (message.type === 'TOGGLE_TRACKING') {
    const enabled = Boolean(message.enabled);
    const update = {};
    update[STORAGE_KEYS.TRACKING_ENABLED] = enabled;
    chrome.storage.local.set(update, () => {
      handleActivityChange('toggle-tracking');
    });
    return;
  }

  if (message.type === 'RESET_STATS') {
    chrome.storage.local.get(Object.values(STORAGE_KEYS), (data) => {
      const currentSession = data[STORAGE_KEYS.CURRENT_SESSION] || null;
      const update = {};
      update[STORAGE_KEYS.STATS] = {};
      if (currentSession) {
        update[STORAGE_KEYS.CURRENT_SESSION] = {
          host: currentSession.host,
          startTime: Date.now(),
        };
      }
      chrome.storage.local.set(update);
    });
  }
});

// Initialize
initStorageDefaults();

chrome.runtime.onInstalled.addListener(() => {
  initStorageDefaults();
  handleActivityChange('installed');
});

chrome.runtime.onStartup.addListener(() => {
  initStorageDefaults();
  handleActivityChange('startup');
});

chrome.tabs.onActivated.addListener(() => {
  handleActivityChange('tab-activated');
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' || changeInfo.url) {
    handleActivityChange('tab-updated');
  }
});

chrome.tabs.onRemoved.addListener(() => {
  handleActivityChange('tab-removed');
});

// Pause timer when Chrome loses focus (user switches to other app)
chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    chrome.storage.local.get([STORAGE_KEYS.CURRENT_SESSION, STORAGE_KEYS.STATS], (data) => {
      const currentSession = data[STORAGE_KEYS.CURRENT_SESSION] || null;
      const stats = data[STORAGE_KEYS.STATS] || {};
      if (currentSession) {
        endSession(currentSession, stats, null);
      }
    });
  } else {
    handleActivityChange('window-focus');
  }
});

// Pause timer when the device is idle or locked (e.g. screen off / OS locked)
if (chrome.idle && chrome.idle.onStateChanged) {
  // Use a reasonable interval so quick pauses don't immediately stop the timer
  // You can tweak this (in seconds) if you want more or less sensitivity.
  chrome.idle.setDetectionInterval(60);

  chrome.idle.onStateChanged.addListener((newState) => {
    if (newState === 'active') {
      // Screen/session became active again -> resume based on current tab
      handleActivityChange('idle-active');
    } else if (newState === 'idle' || newState === 'locked') {
      // User is idle or the session is locked -> pause current session
      chrome.storage.local.get(
        [STORAGE_KEYS.CURRENT_SESSION, STORAGE_KEYS.STATS],
        (data) => {
          const currentSession = data[STORAGE_KEYS.CURRENT_SESSION] || null;
          const stats = data[STORAGE_KEYS.STATS] || {};
          if (currentSession) {
            endSession(currentSession, stats, null);
          }
        }
      );
    }
  });
}

