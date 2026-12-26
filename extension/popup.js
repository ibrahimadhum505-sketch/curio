const toggleSettingsBtn = document.getElementById('toggleSettingsBtn');
const recentView = document.getElementById('recentView');
const settingsView = document.getElementById('settingsView');
const statusBar = document.getElementById('statusBar');
const notesList = document.getElementById('notesList');
const refreshBtn = document.getElementById('refreshBtn');
const openWebLink = document.getElementById('openWebLink');

const settingsForm = document.getElementById('settingsForm');
const supabaseUrlInput = document.getElementById('supabaseUrlInput');
const supabaseKeyInput = document.getElementById('supabaseKeyInput');
const userIdInput = document.getElementById('userIdInput');
const webAppUrlInput = document.getElementById('webAppUrlInput');
const testBtn = document.getElementById('testBtn');

let showingSettings = false;

function showStatus(text, type = 'ok') {
  statusBar.textContent = text;
  statusBar.className = `status-bar ${type}`;
}

function clearStatus() {
  statusBar.textContent = '';
  statusBar.className = 'status-bar hidden';
}

function formatTime(iso) {
  const diffSec = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (diffSec < 60) return `${Math.max(diffSec, 1)}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(iso).toLocaleDateString();
}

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

function renderNotes(notes) {
  notesList.innerHTML = '';

  if (!Array.isArray(notes) || notes.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'No notes yet. Highlight text on any page, right-click, and choose "Save to Note".';
    notesList.appendChild(li);
    return;
  }

  for (const note of notes) {
    const li = document.createElement('li');
    li.className = 'note-item';

    const textEl = document.createElement('div');
    textEl.className = 'note-text';
    textEl.textContent = note.selected_text;

    const metaEl = document.createElement('div');
    metaEl.className = 'note-meta';

    const time = document.createElement('span');
    time.textContent = formatTime(note.created_at);

    metaEl.appendChild(time);
    li.appendChild(textEl);
    li.appendChild(metaEl);
    notesList.appendChild(li);
  }
}

async function loadRecentNotes() {
  notesList.innerHTML = '<li class="empty">Loading recent notes...</li>';
  const config = await getConfig();
  openWebLink.href = config.webAppUrl || 'http://localhost:5173';

  try {
    const response = await fetch(
      `${config.supabaseUrl}/rest/v1/notes?select=id,selected_text,platform,created_at&order=created_at.desc&limit=5`,
      {
        headers: {
          apikey: config.supabaseAnonKey,
          Authorization: `Bearer ${config.supabaseAnonKey}`,
        },
      }
    );

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const notes = await response.json();
    renderNotes(notes);
  } catch (err) {
    notesList.innerHTML = '';
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = `Could not load notes: ${err instanceof Error ? err.message : 'Network error'}`;
    notesList.appendChild(li);
  }
}

function setView(settingsOpen) {
  showingSettings = settingsOpen;
  recentView.classList.toggle('hidden', settingsOpen);
  settingsView.classList.toggle('hidden', !settingsOpen);
  toggleSettingsBtn.textContent = settingsOpen ? 'Back' : 'Settings';
  clearStatus();
}

toggleSettingsBtn.addEventListener('click', () => {
  setView(!showingSettings);
  if (!showingSettings) loadRecentNotes();
});

refreshBtn.addEventListener('click', () => {
  clearStatus();
  loadRecentNotes();
});

testBtn.addEventListener('click', async () => {
  const url = supabaseUrlInput.value.trim().replace(/\/+$/, '');
  const key = supabaseKeyInput.value.trim();
  if (!url || !key) {
    showStatus('Enter both Supabase URL and API key.', 'err');
    return;
  }

  try {
    const res = await fetch(`${url}/rest/v1/notes?select=id&limit=1`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    showStatus('Connection verified!', 'ok');
  } catch (err) {
    showStatus(`Connection failed: ${err instanceof Error ? err.message : 'Error'}`, 'err');
  }
});

settingsForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const userId = userIdInput.value.trim();
  if (
    userId &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)
  ) {
    showStatus('Demo User ID must be a valid UUID (or leave blank).', 'err');
    return;
  }

  await chrome.storage.local.set({
    supabaseUrl: supabaseUrlInput.value.trim().replace(/\/+$/, ''),
    supabaseAnonKey: supabaseKeyInput.value.trim(),
    userId,
    webAppUrl: webAppUrlInput.value.trim().replace(/\/+$/, '') || 'http://localhost:5173',
  });

  showStatus('Settings saved.', 'ok');
  setTimeout(() => {
    setView(false);
    loadRecentNotes();
  }, 500);
});

(async function init() {
  const config = await getConfig();
  supabaseUrlInput.value = config.supabaseUrl;
  supabaseKeyInput.value = config.supabaseAnonKey;
  userIdInput.value = config.userId;
  webAppUrlInput.value = config.webAppUrl;
  await loadRecentNotes();
})();
