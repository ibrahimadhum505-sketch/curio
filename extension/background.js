importScripts('config.js');

const MENU_ID = 'save-to-note';
const NOTIFICATION_ID_PREFIX = 'curio-save-';

async function getConfig() {
  const stored = await chrome.storage.local.get([
    'supabaseUrl',
    'supabaseAnonKey',
    'userId',
    'webAppUrl',
  ]);

  return {
    supabaseUrl: (stored.supabaseUrl || DEFAULT_CONFIG.supabaseUrl).replace(/\/+$/, ''),
    supabaseAnonKey: stored.supabaseAnonKey || DEFAULT_CONFIG.supabaseAnonKey,
    userId: (stored.userId || DEFAULT_CONFIG.userId || '').trim(),
    webAppUrl: (stored.webAppUrl || DEFAULT_CONFIG.webAppUrl).replace(/\/+$/, ''),
  };
}

function registerContextMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: 'Save to Note',
      contexts: ['selection'],
    });
  });
}

chrome.runtime.onInstalled.addListener(() => {
  registerContextMenu();
});

chrome.runtime.onStartup.addListener(() => {
  registerContextMenu();
});

function showNotification(title, message) {
  chrome.notifications.create(`${NOTIFICATION_ID_PREFIX}${Date.now()}`, {
    type: 'basic',
    iconUrl: 'icons/icon-128.png',
    title,
    message: message.length > 140 ? `${message.slice(0, 137)}...` : message,
    priority: 0,
  });
}

function isValidUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID) return;

  const selectedText = (info.selectionText || '').trim();
  if (!selectedText) {
    showNotification('Nothing to save', 'Highlight some text and try again.');
    return;
  }

  const config = await getConfig();
  if (!config.supabaseUrl || !config.supabaseAnonKey) {
    showNotification('Setup required', 'Open the Curio extension popup to configure Supabase.');
    return;
  }

  const payload = {
    selected_text: selectedText,
    source_title: tab && tab.title ? tab.title.trim() : null,
    source_url: info.pageUrl || (tab && tab.url ? tab.url : null),
    platform: 'pc',
  };

  if (config.userId && isValidUuid(config.userId)) {
    payload.user_id = config.userId;
  }

  try {
    const response = await fetch(`${config.supabaseUrl}/rest/v1/notes`, {
      method: 'POST',
      headers: {
        apikey: config.supabaseAnonKey,
        Authorization: `Bearer ${config.supabaseAnonKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(`HTTP ${response.status}${errorText ? `: ${errorText.slice(0, 100)}` : ''}`);
    }

    showNotification('Saved to Note', selectedText);
  } catch (err) {
    console.error('[Curio] Failed to save note:', err);
    showNotification(
      'Failed to save',
      err instanceof Error ? err.message : 'Check your connection or API key.'
    );
  }
});
