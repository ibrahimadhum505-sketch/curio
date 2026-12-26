/* =====================================================================
   CURIO — Smooth Interactive State Machine, Rich-Text Formatting & Storage
   ===================================================================== */

(() => {
  'use strict';

  const STORAGE_KEYS = {
    notes: 'curio_notes_v1',
    activeId: 'curio_active_note_id_v1',
    email: 'curio_preview_email_v1',
  };

  const SUPABASE_CONFIG = {
    url: (
      (window.__CURIO_ENV__ && window.__CURIO_ENV__.supabaseUrl) ||
      'https://cncielddmovetqpvnizb.supabase.co'
    ).replace(/\/+$/, ''),
    anonKey:
      (window.__CURIO_ENV__ && window.__CURIO_ENV__.supabaseAnonKey) ||
      'sb_publishable_rZVSOnAQt0HervXNLyrnCQ_nFMlcwZG',
  };

  const DEFAULT_COLOR = '#1b2233';

  // 80 rich curated swatches (10 cols × 8 rows) + custom 16M-color picker + hex input
  const COLOR_PALETTE = [
    // Row 1: Neutrals & inks
    '#000000', '#1b2233', '#374151', '#4b5563', '#6b7280', '#9ca3af', '#cbd5e1', '#e5e7eb', '#f3f4f6', '#ffffff',
    // Row 2: Deep / classic inks
    '#7f1d1d', '#7c2d12', '#78350f', '#365314', '#14532d', '#134e4a', '#1e3a8a', '#312e81', '#581c87', '#831843',
    // Row 3: Rich bold tones
    '#b91c1c', '#c2410c', '#b45309', '#4d7c0f', '#15803d', '#0f766e', '#1d4ed8', '#4338ca', '#7e22ce', '#be185d',
    // Row 4: Vibrant primaries
    '#dc2626', '#ea580c', '#d97706', '#65a30d', '#16a34a', '#0d9488', '#2563eb', '#4f46e5', '#9333ea', '#db2777',
    // Row 5: Bright energetic hues
    '#ef4444', '#f97316', '#f59e0b', '#84cc16', '#22c55e', '#14b8a6', '#3b82f6', '#6366f1', '#a855f7', '#ec4899',
    // Row 6: Soft mid-tones
    '#f87171', '#fb923c', '#fbbf24', '#a3e635', '#4ade80', '#2dd4bf', '#60a5fa', '#818cf8', '#c084fc', '#f472b6',
    // Row 7: Pastel accents
    '#fca5a5', '#fdba74', '#fcd34d', '#bef264', '#86efac', '#5eead4', '#93c5fd', '#a5b4fc', '#d8b4fe', '#f9a8d4',
    // Row 8: Earthy / aesthetic journal shades
    '#5c4033', '#8b5e3c', '#a98467', '#bc6c25', '#dda15e', '#606c38', '#457b9d', '#3558e0', '#6d597a', '#b56576',
  ];

  const ALIGN_ICONS = {
    left: `<line x1="3.5" y1="6" x2="20.5" y2="6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="3.5" y1="10.2" x2="15.5" y2="10.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="3.5" y1="14.4" x2="20.5" y2="14.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="3.5" y1="18.6" x2="13.5" y2="18.6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
    center: `<line x1="3.5" y1="6" x2="20.5" y2="6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="6.5" y1="10.2" x2="17.5" y2="10.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="3.5" y1="14.4" x2="20.5" y2="14.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="7.5" y1="18.6" x2="16.5" y2="18.6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
    right: `<line x1="3.5" y1="6" x2="20.5" y2="6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="8.5" y1="10.2" x2="20.5" y2="10.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="3.5" y1="14.4" x2="20.5" y2="14.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="10.5" y1="18.6" x2="20.5" y2="18.6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
    justify: `<line x1="3.5" y1="6" x2="20.5" y2="6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="3.5" y1="10.2" x2="20.5" y2="10.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="3.5" y1="14.4" x2="20.5" y2="14.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="3.5" y1="18.6" x2="20.5" y2="18.6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
  };

  const FONT_STACKS = {
    'Oswald': "'Oswald', sans-serif",
    'Dancing Script': "'Dancing Script', cursive",
    'Inter': "'Inter', sans-serif",
  };

  // Core elements
  const shell = document.getElementById('phoneShell');
  const appHeader = document.getElementById('appHeader');
  const brandHomeBtn = document.getElementById('brandHomeBtn');
  const brandIcon = document.getElementById('brandIcon');
  const brandName = document.getElementById('brandName');
  const switcherTray = document.getElementById('switcherTray');
  const switcherOptionCurio = document.getElementById('switcherOptionCurio');
  const switcherOptionWiki = document.getElementById('switcherOptionWiki');
  const switcherOptionNhs = document.getElementById('switcherOptionNhs');
  const switcherOptionMpl = document.getElementById('switcherOptionMpl');
  const skipBtn = document.getElementById('skipBtn');
  const lookoutBtn = document.getElementById('lookoutBtn');

  // NHS Medical Lookup
  const nhsSearchForm = document.getElementById('nhsSearchForm');
  const nhsSearchInput = document.getElementById('nhsSearchInput');
  const nhsClearBtn = document.getElementById('nhsClearBtn');
  const nhsTabBtns = Array.from(document.querySelectorAll('.nhs-tab'));
  const nhsAlphaBar = document.getElementById('nhsAlphaBar');
  const nhsBody = document.getElementById('nhsBody');

  // MedlinePlus Health Topics Reader
  const mplSearchForm = document.getElementById('mplSearchForm');
  const mplSearchInput = document.getElementById('mplSearchInput');
  const mplClearBtn = document.getElementById('mplClearBtn');
  const mplBody = document.getElementById('mplBody');
  const mplWelcome = document.getElementById('mplWelcome');
  const mplQuickTopics = document.getElementById('mplQuickTopics');
  const medSourceBtns = Array.from(document.querySelectorAll('.med-source-btn'));

  // Reader (MediaWiki / Wikipedia)
  const readerSearchForm = document.getElementById('readerSearchForm');
  const readerSearchInput = document.getElementById('readerSearchInput');
  const readerClearBtn = document.getElementById('readerClearBtn');
  const readerResultsStrip = document.getElementById('readerResultsStrip');
  const readerBody = document.getElementById('readerBody');
  const readerWelcome = document.getElementById('readerWelcome');
  const readerQuickTopics = document.getElementById('readerQuickTopics');

  // Onboarding
  const slidesWindow = document.getElementById('slidesWindow');
  const slidesTrack = document.getElementById('slidesTrack');
  const slides = Array.from(document.querySelectorAll('.slide'));
  const dots = Array.from(document.querySelectorAll('.dot'));
  const getStartedBtn = document.getElementById('getStartedBtn');
  const alreadyAccountBtn = document.getElementById('alreadyAccountBtn');

  // Auth (UI only)
  const googleLoginBtn = document.getElementById('googleLoginBtn');
  const emailVerifyForm = document.getElementById('emailVerifyForm');
  const emailPill = document.getElementById('emailPill');
  const emailInput = document.getElementById('emailInput');
  const emailInputWrap = emailInput.closest('.email-input-wrap');
  const authFeedback = document.getElementById('authFeedback');

  // Notes
  const addNoteBtn = document.getElementById('addNoteBtn');
  const noteSheet = document.getElementById('noteSheet');
  const noteEditor = document.getElementById('noteEditor');
  const saveIndicator = document.getElementById('saveIndicator');

  // Formatting toolbar & popovers
  const formatBarWrap = document.getElementById('formatBarWrap');
  const colorToolBtn = document.getElementById('colorToolBtn');
  const colorIndicatorBar = document.getElementById('colorIndicatorBar');
  const colorPopover = document.getElementById('colorPopover');
  const colorGrid = document.getElementById('colorGrid');
  const resetColorBtn = document.getElementById('resetColorBtn');
  const customColorInput = document.getElementById('customColorInput');
  const customColorPreview = document.getElementById('customColorPreview');
  const hexColorInput = document.getElementById('hexColorInput');

  const boldToolBtn = document.getElementById('boldToolBtn');
  const underlineToolBtn = document.getElementById('underlineToolBtn');

  const alignToolBtn = document.getElementById('alignToolBtn');
  const alignActiveIcon = document.getElementById('alignActiveIcon');
  const alignPopover = document.getElementById('alignPopover');
  const alignTiles = Array.from(document.querySelectorAll('.align-tile'));

  const listToolBtn = document.getElementById('listToolBtn');
  const listPopover = document.getElementById('listPopover');
  const listTiles = Array.from(document.querySelectorAll('.list-tile'));

  const fontToolBtn = document.getElementById('fontToolBtn');
  const fontPopover = document.getElementById('fontPopover');
  const fontOptions = Array.from(document.querySelectorAll('.font-option'));

  const formatToolbar = document.getElementById('formatToolbar');
  const sizeToolBtn = document.getElementById('sizeToolBtn');
  const sizePillValue = document.getElementById('sizePillValue');
  const sizePopover = document.getElementById('sizePopover');
  const resetSizeBtn = document.getElementById('resetSizeBtn');
  const sizeMinusBtn = document.getElementById('sizeMinusBtn');
  const sizePlusBtn = document.getElementById('sizePlusBtn');
  const sizeRangeInput = document.getElementById('sizeRangeInput');
  const sizeReadout = document.getElementById('sizeReadout');
  const sizePresetBtns = Array.from(document.querySelectorAll('.size-preset-btn'));

  // Look out drawer
  const drawerBackdrop = document.getElementById('drawerBackdrop');
  const lookoutDrawer = document.getElementById('lookoutDrawer');
  const drawerCloseBtn = document.getElementById('drawerCloseBtn');
  const drawerUserChip = document.getElementById('drawerUserChip');
  const notesList = document.getElementById('notesList');
  const replayOnboardingBtn = document.getElementById('replayOnboardingBtn');
  const signOutBtn = document.getElementById('signOutBtn');

  // Toast
  const toastEl = document.getElementById('toast');

  // App state
  let currentScreen = '0'; // '0' | '1' | '2' | 'auth' | 'notes' | 'reader' | 'nhs' | 'medlineplus'
  let currentSlide = 0;
  let readerLastQuery = '';
  let readerCurrentSummary = null;
  let readerFullTextCache = null;
  let readerSearchResults = [];
  let readerRequestToken = 0;
  let nhsActiveTab = 'conditions'; // 'conditions' | 'symptoms' | 'treatments'
  let nhsActiveLetter = 'a';
  let nhsLastListItems = [];
  let nhsSearchTimer = null;
  let nhsRequestToken = 0;
  let nhsHasLoadedOnce = false;
  let mplLastQuery = '';
  let mplLastResults = [];
  let mplRequestToken = 0;
  let notes = loadNotes();
  let activeNoteId = localStorage.getItem(STORAGE_KEYS.activeId) || null;
  let savedRange = null;
  let activeColor = DEFAULT_COLOR;
  let activeAlign = 'left';
  let activeListStyle = 'none';
  let activeFont = 'Oswald';
  let activeSize = 16;

  let toastTimer = null;
  let saveTimer = null;
  let indicatorTimer = null;
  let googleNavTimer = null;

  /* -------------------------------------------------------------------
     STORAGE HELPERS (supports rich HTML + plain text preview)
     ------------------------------------------------------------------- */
  function loadNotes() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.notes);
      const parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return [];
      return parsed.map((n) => ({
        id: n.id || createId(),
        content: typeof n.content === 'string' ? n.content : '',
        html: typeof n.html === 'string' ? n.html : plainToHtml(n.content || ''),
        createdAt: n.createdAt || Date.now(),
        updatedAt: n.updatedAt || n.createdAt || Date.now(),
        sourceTitle: n.sourceTitle || null,
        sourceUrl: n.sourceUrl || null,
        synced: Boolean(n.synced),
      }));
    } catch {
      return [];
    }
  }

  function plainToHtml(text) {
    if (!text) return '';
    return text
      .split('\n')
      .map((line) => (line ? `<div>${escapeHtml(line)}</div>` : '<div><br></div>'))
      .join('');
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function persistNotes() {
    try {
      localStorage.setItem(STORAGE_KEYS.notes, JSON.stringify(notes));
      if (activeNoteId) {
        localStorage.setItem(STORAGE_KEYS.activeId, activeNoteId);
      } else {
        localStorage.removeItem(STORAGE_KEYS.activeId);
      }
    } catch {
      // Ignore storage quota errors
    }
  }

  function createId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function isUuid(value) {
    return typeof value === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
  }

  function supabaseHeaders(extra) {
    return Object.assign(
      {
        apikey: SUPABASE_CONFIG.anonKey,
        Authorization: `Bearer ${SUPABASE_CONFIG.anonKey}`,
        'Content-Type': 'application/json',
      },
      extra || {}
    );
  }

  function mapRemoteNote(row) {
    const createdAt = row.created_at ? Date.parse(row.created_at) : Date.now();
    const updatedAt = row.updated_at ? Date.parse(row.updated_at) : createdAt;
    const text = typeof row.selected_text === 'string' ? row.selected_text : '';
    return {
      id: row.id,
      content: text,
      html: typeof row.html === 'string' && row.html.trim() ? row.html : plainToHtml(text),
      createdAt: Number.isNaN(createdAt) ? Date.now() : createdAt,
      updatedAt: Number.isNaN(updatedAt) ? createdAt : updatedAt,
      sourceTitle: row.source_title || null,
      sourceUrl: row.source_url || null,
      synced: true,
    };
  }

  const deletedRemoteIds = new Set();

  function sortNotesNewestFirst() {
    notes.sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
  }

  async function syncRemoteNotes() {
    if (!SUPABASE_CONFIG.url || !SUPABASE_CONFIG.anonKey) return;
    try {
      const res = await fetch(
        `${SUPABASE_CONFIG.url}/rest/v1/notes?select=id,selected_text,html,source_title,source_url,created_at,updated_at&order=updated_at.desc`,
        { headers: supabaseHeaders() }
      );
      if (!res.ok) return;
      const rows = await res.json();
      if (!Array.isArray(rows)) return;

      const remoteMap = new Map();
      rows.forEach((row) => {
        if (row && isUuid(row.id) && !deletedRemoteIds.has(row.id)) {
          remoteMap.set(row.id, mapRemoteNote(row));
        }
      });

      // Keep any local-only (non-UUID) notes so earlier notes are never lost,
      // and keep the newer version when a note exists in both places.
      const merged = [];
      const seen = new Set();

      notes.forEach((localNote) => {
        if (remoteMap.has(localNote.id)) {
          const remoteNote = remoteMap.get(localNote.id);
          const isEditingThis =
            currentScreen === 'notes' &&
            localNote.id === activeNoteId &&
            document.activeElement === noteEditor;
          if (isEditingThis || (localNote.updatedAt || 0) >= (remoteNote.updatedAt || 0)) {
            merged.push(Object.assign({}, remoteNote, localNote, { synced: true }));
          } else {
            merged.push(remoteNote);
          }
          seen.add(localNote.id);
        } else if (!localNote.synced) {
          merged.push(localNote);
          seen.add(localNote.id);
        }
      });

      remoteMap.forEach((remoteNote, id) => {
        if (!seen.has(id)) {
          merged.push(remoteNote);
        }
      });

      notes = merged;
      sortNotesNewestFirst();
      persistNotes();

      if (lookoutDrawer.classList.contains('is-open')) {
        renderNotesList();
      }
    } catch {
      // Offline — keep working with localStorage notes seamlessly
    }
  }

  async function upsertRemoteNote(note) {
    if (!SUPABASE_CONFIG.url || !SUPABASE_CONFIG.anonKey || !note || !isUuid(note.id)) return;
    if (!note.content || !note.content.trim()) return;
    try {
      const payload = {
        id: note.id,
        selected_text: note.content,
        html: note.html || plainToHtml(note.content),
        updated_at: new Date(note.updatedAt || Date.now()).toISOString(),
      };
      if (!note.synced) {
        payload.platform = 'web';
      }
      const res = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/notes?on_conflict=id`, {
        method: 'POST',
        headers: supabaseHeaders({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        note.synced = true;
      }
    } catch {
      // Will sync on next online save
    }
  }

  async function deleteRemoteNote(id) {
    if (!SUPABASE_CONFIG.url || !SUPABASE_CONFIG.anonKey || !isUuid(id)) return;
    deletedRemoteIds.add(id);
    try {
      await fetch(`${SUPABASE_CONFIG.url}/rest/v1/notes?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: supabaseHeaders({ Prefer: 'return=minimal' }),
      });
    } catch {
      // Ignore network errors while offline
    }
  }

  function getEditorPlainText() {
    return (noteEditor.innerText || '').replace(/\u200b/g, '').trim();
  }

  function isEditorEmpty() {
    return getEditorPlainText().length === 0 && !noteEditor.querySelector('li');
  }

  function ensureActiveNote() {
    if (!activeNoteId) {
      activeNoteId = createId();
    }
    const found = notes.find((n) => n.id === activeNoteId);
    noteEditor.innerHTML = found ? (found.html || plainToHtml(found.content)) : '';
    syncEditorFlags();
  }

  /* -------------------------------------------------------------------
     TOAST & FEEDBACK
     ------------------------------------------------------------------- */
  function showToast(message, duration = 2200) {
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('is-visible');
    }, duration);
  }

  function flashSaved() {
    saveIndicator.classList.add('is-visible');
    clearTimeout(indicatorTimer);
    indicatorTimer = setTimeout(() => {
      saveIndicator.classList.remove('is-visible');
    }, 1100);
  }

  /* -------------------------------------------------------------------
     HEADER MODE SWITCHER (Curio Notes <-> MediaWiki Reader)
     ------------------------------------------------------------------- */
  function closeSwitcher() {
    appHeader.classList.remove('is-switcher-open');
    brandHomeBtn.setAttribute('aria-expanded', 'false');
    switcherTray.setAttribute('aria-hidden', 'true');
  }

  function toggleSwitcher() {
    const willOpen = !appHeader.classList.contains('is-switcher-open');
    closeAllPopovers();
    appHeader.classList.toggle('is-switcher-open', willOpen);
    brandHomeBtn.setAttribute('aria-expanded', String(willOpen));
    switcherTray.setAttribute('aria-hidden', String(!willOpen));
  }

  function syncHeaderBrand() {
    if (currentScreen === 'reader') {
      brandIcon.src = 'imgs/MediaWiki-2020-logo.svg.webp';
      brandIcon.alt = 'MediaWiki logo';
      brandName.textContent = 'MediaWiki';
      brandHomeBtn.setAttribute('aria-label', 'Switch between MediaWiki, Curio, NHS, and MedlinePlus');
      switcherOptionCurio.hidden = false;
      switcherOptionWiki.hidden = true;
      switcherOptionNhs.hidden = false;
      switcherOptionMpl.hidden = false;
    } else if (currentScreen === 'nhs') {
      brandIcon.src = 'imgs/National_Health_Service_(England)_logo.svg.webp';
      brandIcon.alt = 'NHS logo';
      brandName.textContent = 'Health';
      brandHomeBtn.setAttribute('aria-label', 'Switch between NHS, Curio, MediaWiki, and MedlinePlus');
      switcherOptionCurio.hidden = false;
      switcherOptionWiki.hidden = false;
      switcherOptionNhs.hidden = true;
      switcherOptionMpl.hidden = false;
    } else if (currentScreen === 'medlineplus') {
      brandIcon.src = 'imgs/m_logo_primary.png';
      brandIcon.alt = 'MedlinePlus logo';
      brandName.textContent = 'MedlinePlus';
      brandHomeBtn.setAttribute('aria-label', 'Switch between MedlinePlus, Curio, MediaWiki, and NHS');
      switcherOptionCurio.hidden = false;
      switcherOptionWiki.hidden = false;
      switcherOptionNhs.hidden = false;
      switcherOptionMpl.hidden = true;
    } else {
      brandIcon.src = 'imgs/Notebook app.png';
      brandIcon.alt = 'Curio app icon';
      brandName.textContent = 'Curio';
      brandHomeBtn.setAttribute(
        'aria-label',
        currentScreen === 'notes' ? 'Switch between Curio, MediaWiki, NHS, and MedlinePlus' : 'Curio Home'
      );
      switcherOptionCurio.hidden = true;
      switcherOptionWiki.hidden = false;
      switcherOptionNhs.hidden = false;
      switcherOptionMpl.hidden = false;
    }
  }

  /* -------------------------------------------------------------------
     SCREEN & SLIDE NAVIGATION
     ------------------------------------------------------------------- */
  function setScreen(target) {
    clearTimeout(googleNavTimer);
    closeDrawer();
    closeAllPopovers();
    closeSwitcher();
    currentScreen = String(target);
    shell.setAttribute('data-screen', currentScreen);
    syncHeaderBrand();

    const viewOnboarding = document.getElementById('viewOnboarding');
    const viewAuth = document.getElementById('viewAuth');
    const viewNotes = document.getElementById('viewNotes');
    const viewReader = document.getElementById('viewReader');
    const viewNhs = document.getElementById('viewNhs');
    const viewMedlinePlus = document.getElementById('viewMedlinePlus');

    viewOnboarding.setAttribute('aria-hidden', String(!['0', '1', '2'].includes(currentScreen)));
    viewAuth.setAttribute('aria-hidden', String(currentScreen !== 'auth'));
    viewNotes.setAttribute('aria-hidden', String(currentScreen !== 'notes'));
    viewReader.setAttribute('aria-hidden', String(currentScreen !== 'reader'));
    viewNhs.setAttribute('aria-hidden', String(currentScreen !== 'nhs'));
    viewMedlinePlus.setAttribute('aria-hidden', String(currentScreen !== 'medlineplus'));

    if (currentScreen === '0' || currentScreen === '1' || currentScreen === '2') {
      setSlide(Number(currentScreen));
    } else if (currentScreen === 'auth') {
      clearAuthError();
    } else if (currentScreen === 'notes') {
      ensureActiveNote();
      renderDrawerUser();
    } else if (currentScreen === 'reader') {
      renderDrawerUser();
    } else if (currentScreen === 'nhs') {
      renderDrawerUser();
      if (!nhsHasLoadedOnce) {
        nhsHasLoadedOnce = true;
        loadNhsTab('conditions', nhsActiveLetter);
      }
    } else if (currentScreen === 'medlineplus') {
      renderDrawerUser();
    }

    if (window.location.hash !== `#${currentScreen}`) {
      history.replaceState(null, '', `#${currentScreen}`);
    }
  }

  function setSlide(index) {
    const clamped = Math.max(0, Math.min(2, index));
    currentSlide = clamped;
    slidesTrack.style.transform = `translate3d(-${clamped * 33.333333}%, 0, 0)`;

    slides.forEach((slide, i) => {
      const active = i === clamped;
      slide.classList.toggle('is-active', active);
      slide.setAttribute('aria-hidden', String(!active));
    });

    dots.forEach((dot, i) => {
      const active = i === clamped;
      dot.classList.toggle('is-active', active);
      dot.setAttribute('aria-selected', String(active));
    });

    if (currentScreen !== String(clamped)) {
      currentScreen = String(clamped);
      shell.setAttribute('data-screen', currentScreen);
      history.replaceState(null, '', `#${currentScreen}`);
    }
  }

  /* -------------------------------------------------------------------
     ONBOARDING EVENTS & SMOOTH SWIPE
     ------------------------------------------------------------------- */
  getStartedBtn.addEventListener('click', () => {
    if (currentSlide < 2) {
      setSlide(currentSlide + 1);
    } else {
      setScreen('auth');
    }
  });

  skipBtn.addEventListener('click', () => setScreen('auth'));
  alreadyAccountBtn.addEventListener('click', () => setScreen('auth'));

  dots.forEach((dot) => {
    dot.addEventListener('click', () => setSlide(Number(dot.dataset.dot)));
  });

  brandHomeBtn.addEventListener('click', () => {
    if (
      currentScreen === 'notes' ||
      currentScreen === 'reader' ||
      currentScreen === 'nhs' ||
      currentScreen === 'medlineplus'
    ) {
      toggleSwitcher();
    } else if (currentScreen === 'auth') {
      setScreen('0');
    } else {
      setSlide(0);
    }
  });

  switcherOptionCurio.addEventListener('click', () => {
    setScreen('notes');
  });

  switcherOptionWiki.addEventListener('click', () => {
    let selectedFromEditor = '';
    if (currentScreen === 'notes') {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && noteEditor.contains(sel.anchorNode)) {
        selectedFromEditor = sel.toString().trim();
      }
      saveCurrentNote(false);
    }
    setScreen('reader');
    if (selectedFromEditor && selectedFromEditor.length <= 120) {
      readerSearchInput.value = selectedFromEditor;
      readerClearBtn.hidden = false;
      runWikiLookup(selectedFromEditor);
    }
  });

  switcherOptionNhs.addEventListener('click', () => {
    let selectedFromEditor = '';
    if (currentScreen === 'notes') {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && noteEditor.contains(sel.anchorNode)) {
        selectedFromEditor = sel.toString().trim();
      }
      saveCurrentNote(false);
    }
    setScreen('nhs');
    if (selectedFromEditor && selectedFromEditor.length <= 80) {
      nhsSearchInput.value = selectedFromEditor;
      nhsClearBtn.hidden = false;
      runNhsSearch(selectedFromEditor);
    }
  });

  switcherOptionMpl.addEventListener('click', () => {
    let selectedFromEditor = '';
    if (currentScreen === 'notes') {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && noteEditor.contains(sel.anchorNode)) {
        selectedFromEditor = sel.toString().trim();
      }
      saveCurrentNote(false);
    }
    setScreen('medlineplus');
    if (selectedFromEditor && selectedFromEditor.length <= 80) {
      mplSearchInput.value = selectedFromEditor;
      mplClearBtn.hidden = false;
      runMedlinePlusSearch(selectedFromEditor);
    }
  });

  document.addEventListener('pointerdown', (e) => {
    if (appHeader.classList.contains('is-switcher-open') && !appHeader.contains(e.target)) {
      closeSwitcher();
    }
  });

  let dragStartX = 0;
  let dragStartY = 0;
  let dragDeltaX = 0;
  let isDragging = false;
  let isHorizontalSwipe = null;

  slidesWindow.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    isDragging = true;
    isHorizontalSwipe = null;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    dragDeltaX = 0;
    slidesWindow.classList.add('is-dragging');
  });

  window.addEventListener('pointermove', (e) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;
    if (isHorizontalSwipe === null && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      isHorizontalSwipe = Math.abs(dx) >= Math.abs(dy);
    }
    if (!isHorizontalSwipe) return;

    let effectiveDx = dx;
    if ((currentSlide === 0 && dx > 0) || (currentSlide === 2 && dx < 0)) {
      effectiveDx = dx * 0.28;
    }
    dragDeltaX = effectiveDx;
    const width = slidesWindow.clientWidth || 390;
    const basePct = -(currentSlide * 33.333333);
    const dragPct = (effectiveDx / (width * 3)) * 100;
    slidesTrack.style.transform = `translate3d(${basePct + dragPct}%, 0, 0)`;
  });

  function finishDrag() {
    if (!isDragging) return;
    isDragging = false;
    slidesWindow.classList.remove('is-dragging');
    const threshold = Math.max(48, (slidesWindow.clientWidth || 390) * 0.14);
    if (isHorizontalSwipe && Math.abs(dragDeltaX) > threshold) {
      if (dragDeltaX < 0 && currentSlide < 2) {
        setSlide(currentSlide + 1);
      } else if (dragDeltaX > 0 && currentSlide > 0) {
        setSlide(currentSlide - 1);
      } else {
        setSlide(currentSlide);
      }
    } else {
      setSlide(currentSlide);
    }
    dragDeltaX = 0;
  }

  window.addEventListener('pointerup', finishDrag);
  window.addEventListener('pointercancel', finishDrag);

  window.addEventListener('keydown', (e) => {
    if (currentScreen === '0' || currentScreen === '1' || currentScreen === '2') {
      if (e.key === 'ArrowRight' && currentSlide < 2) setSlide(currentSlide + 1);
      if (e.key === 'ArrowLeft' && currentSlide > 0) setSlide(currentSlide - 1);
    } else if (e.key === 'Escape') {
      closeAllPopovers();
      closeSwitcher();
      if (lookoutDrawer.classList.contains('is-open')) closeDrawer();
    }
  });

  /* -------------------------------------------------------------------
     SCREEN 4: AUTH (UI ONLY)
     ------------------------------------------------------------------- */
  function syncEmailFlags() {
    emailInputWrap.classList.toggle('has-value', emailInput.value.trim().length > 0);
  }

  function clearAuthError() {
    authFeedback.textContent = '';
    authFeedback.classList.remove('is-visible');
    emailPill.classList.remove('is-invalid');
  }

  emailInput.addEventListener('input', () => {
    syncEmailFlags();
    clearAuthError();
  });
  emailInput.addEventListener('focus', () => emailInputWrap.classList.add('is-focused'));
  emailInput.addEventListener('blur', () => emailInputWrap.classList.remove('is-focused'));

  googleLoginBtn.addEventListener('click', () => {
    localStorage.setItem(STORAGE_KEYS.email, 'Google preview account');
    showToast('Google login UI preview — auth will be added later', 1700);
    clearTimeout(googleNavTimer);
    googleNavTimer = setTimeout(() => setScreen('notes'), 650);
  });

  emailVerifyForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const value = emailInput.value.trim();
    if (value.length > 0) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        authFeedback.textContent = 'Please enter a valid email address';
        authFeedback.classList.add('is-visible');
        emailPill.classList.remove('is-invalid');
        void emailPill.offsetWidth;
        emailPill.classList.add('is-invalid');
        emailInput.focus();
        return;
      }
      localStorage.setItem(STORAGE_KEYS.email, value);
    } else {
      localStorage.removeItem(STORAGE_KEYS.email);
    }
    clearAuthError();
    setScreen('notes');
  });

  /* -------------------------------------------------------------------
     RICH-TEXT SELECTION & POPOVER MANAGEMENT
     ------------------------------------------------------------------- */
  function saveEditorSelection() {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      if (noteEditor.contains(range.commonAncestorContainer)) {
        savedRange = range.cloneRange();
      }
    }
  }

  function restoreEditorSelection() {
    noteEditor.focus();
    const sel = window.getSelection();
    if (!sel) return;
    if (savedRange && noteEditor.contains(savedRange.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(savedRange);
    } else {
      // Place caret at the end of editor if none saved
      const range = document.createRange();
      range.selectNodeContents(noteEditor);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
      savedRange = range.cloneRange();
    }
  }

  function closeAllPopovers() {
    const map = [
      [colorPopover, colorToolBtn],
      [alignPopover, alignToolBtn],
      [listPopover, listToolBtn],
      [fontPopover, fontToolBtn],
      [sizePopover, sizeToolBtn],
    ];
    map.forEach(([pop, btn]) => {
      if (pop) pop.hidden = true;
      if (btn) btn.setAttribute('aria-expanded', 'false');
    });
  }

  function togglePopover(pop, btn) {
    saveEditorSelection();
    const willOpen = pop.hidden;
    closeAllPopovers();
    if (willOpen) {
      pop.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
    }
  }

  // Prevent toolbar buttons from stealing selection focus
  document.getElementById('formatToolbar').addEventListener('mousedown', (e) => {
    if (e.target.closest('button')) e.preventDefault();
  });

  [colorPopover, alignPopover, listPopover, fontPopover, sizePopover].forEach((pop) => {
    pop.addEventListener('mousedown', (e) => {
      // Allow interacting with text hex input, color input & range slider normally
      if (e.target.tagName === 'INPUT') return;
      e.preventDefault();
    });
  });

  // Smooth horizontal drag-to-scroll & wheel-to-scroll on the toolbar (desktop friendly!)
  let tbDragging = false;
  let tbMoved = false;
  let tbStartX = 0;
  let tbStartScroll = 0;

  formatToolbar.addEventListener('pointerdown', (e) => {
    tbDragging = true;
    tbMoved = false;
    tbStartX = e.clientX;
    tbStartScroll = formatToolbar.scrollLeft;
    formatToolbar.classList.add('is-dragging');
  });

  window.addEventListener('pointermove', (e) => {
    if (!tbDragging) return;
    const dx = e.clientX - tbStartX;
    if (Math.abs(dx) > 4) tbMoved = true;
    formatToolbar.scrollLeft = tbStartScroll - dx;
  });

  window.addEventListener('pointerup', () => {
    if (!tbDragging) return;
    tbDragging = false;
    formatToolbar.classList.remove('is-dragging');
  });

  formatToolbar.addEventListener('click', (e) => {
    if (tbMoved) {
      e.stopPropagation();
      e.preventDefault();
      tbMoved = false;
    }
  }, true);

  formatToolbar.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      formatToolbar.scrollLeft += e.deltaY;
      e.preventDefault();
    }
  }, { passive: false });

  document.addEventListener('pointerdown', (e) => {
    if (currentScreen !== 'notes') return;
    if (!formatBarWrap.contains(e.target)) {
      closeAllPopovers();
    }
  });

  // Allow URL hash params for direct QA preview of open popovers (e.g. #notes?popover=size)
  function openPopoverFromQuery(rawHashString) {
    const src = rawHashString || window.location.hash || '';
    const q = window.location.search || (src.split('?')[1] ? '?' + src.split('?')[1] : '');
    const params = new URLSearchParams(q);
    const pop = params.get('popover');
    if (pop === 'color') togglePopover(colorPopover, colorToolBtn);
    if (pop === 'align') togglePopover(alignPopover, alignToolBtn);
    if (pop === 'list') togglePopover(listPopover, listToolBtn);
    if (pop === 'font') togglePopover(fontPopover, fontToolBtn);
    if (pop === 'size') {
      formatToolbar.scrollLeft = formatToolbar.scrollWidth;
      togglePopover(sizePopover, sizeToolBtn);
    }
    if (pop === 'slide-end') {
      formatToolbar.scrollLeft = formatToolbar.scrollWidth;
    }
  }

  /* -------------------------------------------------------------------
     1. TEXT COLOR (80 swatches + native 16M color picker + hex)
     ------------------------------------------------------------------- */
  function buildColorGrid() {
    colorGrid.innerHTML = '';
    COLOR_PALETTE.forEach((hex) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'color-swatch';
      btn.style.backgroundColor = hex;
      btn.dataset.color = hex.toLowerCase();
      btn.setAttribute('aria-label', `Color ${hex}`);
      btn.addEventListener('click', () => {
        applyTextColor(hex);
        closeAllPopovers();
      });
      colorGrid.appendChild(btn);
    });
  }

  function rgbToHex(rgb) {
    if (!rgb) return DEFAULT_COLOR;
    if (rgb.startsWith('#')) return rgb.toLowerCase();
    const m = rgb.match(/\d+/g);
    if (!m || m.length < 3) return DEFAULT_COLOR;
    return (
      '#' +
      m
        .slice(0, 3)
        .map((n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0'))
        .join('')
    );
  }

  function syncColorUI(hex) {
    const normalized = (hex || DEFAULT_COLOR).toLowerCase();
    activeColor = normalized;
    colorIndicatorBar.style.backgroundColor = normalized;
    hexColorInput.value = normalized;
    if (/^#[0-9a-f]{6}$/i.test(normalized)) {
      customColorInput.value = normalized;
      customColorPreview.style.background = normalized;
    }
    colorGrid.querySelectorAll('.color-swatch').forEach((sw) => {
      sw.classList.toggle('is-active', sw.dataset.color === normalized);
    });
  }

  function applyTextColor(hex) {
    const clean = /^#[0-9a-f]{6}$/i.test(hex) ? hex.toLowerCase() : DEFAULT_COLOR;
    restoreEditorSelection();
    document.execCommand('styleWithCSS', false, true);
    document.execCommand('foreColor', false, clean);
    syncColorUI(clean);
    saveEditorSelection();
    scheduleSave();
  }

  colorToolBtn.addEventListener('click', () => togglePopover(colorPopover, colorToolBtn));

  resetColorBtn.addEventListener('click', () => {
    applyTextColor(DEFAULT_COLOR);
    closeAllPopovers();
  });

  customColorInput.addEventListener('input', (e) => {
    const val = e.target.value;
    syncColorUI(val);
    restoreEditorSelection();
    document.execCommand('styleWithCSS', false, true);
    document.execCommand('foreColor', false, val);
    saveEditorSelection();
    scheduleSave();
  });

  hexColorInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      let val = hexColorInput.value.trim();
      if (!val.startsWith('#')) val = '#' + val;
      if (/^#[0-9a-f]{6}$/i.test(val)) {
        applyTextColor(val);
        closeAllPopovers();
      } else {
        showToast('Enter a valid hex color like #3558e0', 1800);
      }
    }
  });

  /* -------------------------------------------------------------------
     2. BOLD & 3. UNDERLINE
     ------------------------------------------------------------------- */
  boldToolBtn.addEventListener('click', () => {
    saveEditorSelection();
    restoreEditorSelection();
    document.execCommand('bold', false, null);
    saveEditorSelection();
    syncToolbarState();
    scheduleSave();
  });

  underlineToolBtn.addEventListener('click', () => {
    saveEditorSelection();
    restoreEditorSelection();
    document.execCommand('underline', false, null);
    saveEditorSelection();
    syncToolbarState();
    scheduleSave();
  });

  /* -------------------------------------------------------------------
     4. ALIGNMENT (4 types: Left, Center, Right, Justify)
     ------------------------------------------------------------------- */
  function syncAlignUI(align) {
    activeAlign = align;
    alignActiveIcon.innerHTML = ALIGN_ICONS[align] || ALIGN_ICONS.left;
    alignTiles.forEach((tile) => {
      tile.classList.toggle('is-active', tile.dataset.align === align);
    });
  }

  alignToolBtn.addEventListener('click', () => togglePopover(alignPopover, alignToolBtn));

  alignTiles.forEach((tile) => {
    tile.addEventListener('click', () => {
      const mode = tile.dataset.align;
      const cmdMap = {
        left: 'justifyLeft',
        center: 'justifyCenter',
        right: 'justifyRight',
        justify: 'justifyFull',
      };
      restoreEditorSelection();
      document.execCommand('styleWithCSS', false, true);
      document.execCommand(cmdMap[mode], false, null);
      syncAlignUI(mode);
      saveEditorSelection();
      closeAllPopovers();
      scheduleSave();
    });
  });

  /* -------------------------------------------------------------------
     5. LISTS (All 12 exact listing styles from Screenshot 2!)
     ------------------------------------------------------------------- */
  function findAncestorList(node) {
    let cur = node && node.nodeType === 3 ? node.parentElement : node;
    while (cur && cur !== noteEditor) {
      if (cur.tagName === 'UL' || cur.tagName === 'OL') return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  function syncListUI(style) {
    activeListStyle = style || 'none';
    listTiles.forEach((tile) => {
      tile.classList.toggle('is-active', tile.dataset.list === activeListStyle);
    });
  }

  function applyListStyle(style) {
    restoreEditorSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    const currentList = findAncestorList(sel.anchorNode);

    if (style === 'none') {
      if (currentList) {
        document.execCommand(currentList.tagName === 'OL' ? 'insertOrderedList' : 'insertUnorderedList', false, null);
      }
      syncListUI('none');
      saveEditorSelection();
      scheduleSave();
      return;
    }

    const wantOrdered = style === 'number';

    if (currentList) {
      const isCurrentlyOrdered = currentList.tagName === 'OL';
      if (wantOrdered && isCurrentlyOrdered) {
        currentList.classList.add('curio-list');
        currentList.setAttribute('data-list-style', 'number');
      } else if (!wantOrdered && !isCurrentlyOrdered) {
        currentList.classList.add('curio-list');
        currentList.setAttribute('data-list-style', style);
      } else {
        // Switch OL <-> UL cleanly
        document.execCommand(wantOrdered ? 'insertOrderedList' : 'insertUnorderedList', false, null);
        const newList = findAncestorList(window.getSelection().anchorNode);
        if (newList) {
          newList.classList.add('curio-list');
          newList.setAttribute('data-list-style', style);
        }
      }
    } else {
      document.execCommand(wantOrdered ? 'insertOrderedList' : 'insertUnorderedList', false, null);
      const newList = findAncestorList(window.getSelection().anchorNode);
      if (newList) {
        newList.classList.add('curio-list');
        newList.setAttribute('data-list-style', style);
      }
    }

    syncListUI(style);
    syncEditorFlags();
    saveEditorSelection();
    scheduleSave();
  }

  listToolBtn.addEventListener('click', () => togglePopover(listPopover, listToolBtn));

  listTiles.forEach((tile) => {
    tile.addEventListener('click', () => {
      applyListStyle(tile.dataset.list);
      closeAllPopovers();
    });
  });

  /* -------------------------------------------------------------------
     6. FONT FAMILY (Oswald, Dancing Script, Inter)
     ------------------------------------------------------------------- */
  function syncFontUI(fontName) {
    activeFont = FONT_STACKS[fontName] ? fontName : 'Inter';
    fontOptions.forEach((opt) => {
      opt.classList.toggle('is-active', opt.dataset.font === activeFont);
    });
  }

  function applyFontFamily(fontName) {
    const stack = FONT_STACKS[fontName];
    if (!stack) return;

    restoreEditorSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    if (!range.collapsed) {
      // Wrap highlighted selection cleanly in a styled span
      document.execCommand('styleWithCSS', false, true);
      document.execCommand('fontName', false, stack);
    } else {
      // Set typing font at cursor using a tiny zero-width-space span
      const span = document.createElement('span');
      span.style.fontFamily = stack;
      span.style.color = activeColor;
      const zws = document.createTextNode('\u200b');
      span.appendChild(zws);
      range.insertNode(span);
      const newRange = document.createRange();
      newRange.setStart(zws, 1);
      newRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(newRange);
    }

    syncFontUI(fontName);
    saveEditorSelection();
    scheduleSave();

  }

  fontToolBtn.addEventListener('click', () => togglePopover(fontPopover, fontToolBtn));

  fontOptions.forEach((opt) => {
    opt.addEventListener('click', () => {
      applyFontFamily(opt.dataset.font);
      closeAllPopovers();
    });
  });

  /* -------------------------------------------------------------------
     7. TEXT SIZE (10px – 64px slider, stepper, and presets)
     ------------------------------------------------------------------- */
  function syncSizeUI(px) {
    const clamped = Math.max(10, Math.min(64, Math.round(Number(px) || 16)));
    activeSize = clamped;
    sizePillValue.textContent = String(clamped);
    sizeRangeInput.value = String(clamped);
    sizeReadout.textContent = `${clamped}px`;
    sizePresetBtns.forEach((btn) => {
      btn.classList.toggle('is-active', Number(btn.dataset.size) === clamped);
    });
  }

  function applyFontSize(px) {
    const clamped = Math.max(10, Math.min(64, Math.round(Number(px) || 16)));
    restoreEditorSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    const selectedListItems = Array.from(noteEditor.querySelectorAll('li')).filter((item) => {
      try { return range.collapsed ? item.contains(range.startContainer) : range.intersectsNode(item); }
      catch { return false; }
    });
    selectedListItems.forEach((item) => { item.style.fontSize = `${clamped}px`; });
    if (!range.collapsed) {
      // Use sentinel fontSize 7 via execCommand so multi-line/block selections work cleanly,
      // then convert every generated <font size="7"> or font-size:-webkit-xxx-large into exact px
      document.execCommand('styleWithCSS', false, false);
      document.execCommand('fontSize', false, '7');
      noteEditor.querySelectorAll('font[size="7"]').forEach((node) => {
        const span = document.createElement('span');
        span.style.fontSize = `${clamped}px`;
        while (node.firstChild) span.appendChild(node.firstChild);
        node.parentNode.replaceChild(span, node);
      });
    } else {
      const span = document.createElement('span');
      span.style.fontSize = `${clamped}px`;
      span.style.color = activeColor;
      span.style.fontFamily = FONT_STACKS[activeFont] || FONT_STACKS.Inter;
      const zws = document.createTextNode('\u200b');
      span.appendChild(zws);
      range.insertNode(span);
      const newRange = document.createRange();
      newRange.setStart(zws, 1);
      newRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(newRange);
    }

    syncSizeUI(clamped);
    saveEditorSelection();
    scheduleSave();
  }

  sizeToolBtn.addEventListener('click', () => togglePopover(sizePopover, sizeToolBtn));

  resetSizeBtn.addEventListener('click', () => {
    applyFontSize(16);
  });

  sizeMinusBtn.addEventListener('click', () => {
    applyFontSize(activeSize - 1);
  });

  sizePlusBtn.addEventListener('click', () => {
    applyFontSize(activeSize + 1);
  });

  sizeRangeInput.addEventListener('input', (e) => {
    applyFontSize(Number(e.target.value));
  });

  sizePresetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      applyFontSize(Number(btn.dataset.size));
      closeAllPopovers();
    });
  });

  /* -------------------------------------------------------------------
     LIVE TOOLBAR STATE SYNC (reflects selection / caret formatting)
     ------------------------------------------------------------------- */
  function syncToolbarState() {
    if (currentScreen !== 'notes') return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !noteEditor.contains(sel.anchorNode)) return;

    // Bold & underline
    const isBold = document.queryCommandState('bold');
    const isUnderline = document.queryCommandState('underline');
    boldToolBtn.classList.toggle('is-active', isBold);
    boldToolBtn.setAttribute('aria-pressed', String(isBold));
    underlineToolBtn.classList.toggle('is-active', isUnderline);
    underlineToolBtn.setAttribute('aria-pressed', String(isUnderline));

    // Alignment
    if (document.queryCommandState('justifyCenter')) syncAlignUI('center');
    else if (document.queryCommandState('justifyRight')) syncAlignUI('right');
    else if (document.queryCommandState('justifyFull')) syncAlignUI('justify');
    else syncAlignUI('left');

    // List style
    const list = findAncestorList(sel.anchorNode);
    if (list) {
      const style = list.getAttribute('data-list-style') || (list.tagName === 'OL' ? 'number' : 'bullet');
      syncListUI(style);
    } else {
      syncListUI('none');
    }

    // Color & font from computed style at cursor
    const el = sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode;
    if (el && noteEditor.contains(el)) {
      const cs = window.getComputedStyle(el);
      syncColorUI(rgbToHex(cs.color));
      const fam = (cs.fontFamily || '').toLowerCase();
      if (fam.includes('dancing')) syncFontUI('Dancing Script');
      else if (fam.includes('oswald')) syncFontUI('Oswald');
      else syncFontUI('Inter');
      const parsedSize = parseFloat(cs.fontSize);
      if (!Number.isNaN(parsedSize)) syncSizeUI(parsedSize);
    }
  }

  document.addEventListener('selectionchange', () => {
    if (currentScreen !== 'notes') return;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && noteEditor.contains(sel.anchorNode)) {
      saveEditorSelection();
      syncToolbarState();
    }
  });

  /* -------------------------------------------------------------------
     SCREEN 5: NOTE EDITOR & AUTO-SAVE
     ------------------------------------------------------------------- */
  function syncEditorFlags() {
    noteSheet.classList.toggle('has-text', !isEditorEmpty());
  }

  function scheduleSave() {
    syncEditorFlags();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveCurrentNote(true), 420);
  }

  function saveCurrentNote(showBadge = false) {
    const plain = getEditorPlainText();
    const html = noteEditor.innerHTML.replace(/\u200b/g, '');
    const now = Date.now();
    const idx = notes.findIndex((n) => n.id === activeNoteId);

    if (plain.length === 0) {
      if (idx !== -1) {
        const removed = notes[idx];
        notes.splice(idx, 1);
        persistNotes();
        if (removed && removed.synced) deleteRemoteNote(removed.id);
      }
      return;
    }

    let savedNote;
    if (idx !== -1) {
      notes[idx].content = plain;
      notes[idx].html = html;
      notes[idx].updatedAt = now;
      const [updated] = notes.splice(idx, 1);
      notes.unshift(updated);
      savedNote = updated;
    } else {
      activeNoteId = isUuid(activeNoteId) ? activeNoteId : createId();
      savedNote = {
        id: activeNoteId,
        content: plain,
        html,
        createdAt: now,
        updatedAt: now,
        synced: false,
      };
      notes.unshift(savedNote);
    }

    persistNotes();
    upsertRemoteNote(savedNote);
    if (showBadge) flashSaved();
  }

  noteEditor.addEventListener('input', scheduleSave);

  noteEditor.addEventListener('focus', () => {
    noteSheet.classList.add('is-focused');
  });

  noteEditor.addEventListener('blur', () => {
    noteSheet.classList.remove('is-focused');
    saveCurrentNote(false);
  });

  function switchNoteWithAnimation(nextNoteId, nextHtml) {
    closeAllPopovers();
    noteSheet.classList.add('is-switching-out');
    setTimeout(() => {
      activeNoteId = nextNoteId;
      noteEditor.innerHTML = nextHtml || '';
      savedRange = null;
      syncEditorFlags();
      persistNotes();

      noteSheet.classList.remove('is-switching-out');
      noteSheet.classList.add('is-switching-in');
      void noteSheet.offsetWidth;
      requestAnimationFrame(() => {
        noteSheet.classList.remove('is-switching-in');
        noteEditor.focus();
      });
    }, 200);
  }

  addNoteBtn.addEventListener('click', () => {
    saveCurrentNote(false);
    closeAllPopovers();
    if (isEditorEmpty()) {
      noteEditor.focus();
      showToast('Start typing your note below', 1500);
      return;
    }
    switchNoteWithAnimation(createId(), '');
    showToast('New note ready', 1300);
  });

  /* -------------------------------------------------------------------
     LOOK OUT DRAWER (HISTORY / RECAP)
     ------------------------------------------------------------------- */
  function renderDrawerUser() {
    const email = localStorage.getItem(STORAGE_KEYS.email);
    if (email) {
      drawerUserChip.textContent = email;
      drawerUserChip.hidden = false;
    } else {
      drawerUserChip.hidden = true;
    }
  }

  function formatRelativeDate(ts) {
    const diff = Date.now() - ts;
    const min = Math.floor(diff / 60000);
    if (min < 1) return 'Just now';
    if (min < 60) return `${min}m ago`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr}h ago`;
    return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  function renderNotesList() {
    notesList.innerHTML = '';
    if (notes.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'drawer-empty';
      empty.textContent = 'No saved notes yet.\nWrite something and it will show up here to recap quickly.';
      notesList.appendChild(empty);
      return;
    }

    notes.forEach((note) => {
      const card = document.createElement('div');
      card.className = `note-card${note.id === activeNoteId ? ' is-current' : ''}`;
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');

      const top = document.createElement('div');
      top.className = 'note-card-top';

      const date = document.createElement('span');
      date.className = 'note-card-date';
      date.textContent = formatRelativeDate(note.updatedAt || note.createdAt);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'note-delete-btn';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        notes = notes.filter((n) => n.id !== note.id);
        if (activeNoteId === note.id) {
          activeNoteId = createId();
          noteEditor.innerHTML = '';
          syncEditorFlags();
        }
        persistNotes();
        deleteRemoteNote(note.id);
        renderNotesList();
      });

      const preview = document.createElement('p');
      preview.className = 'note-card-preview';
      preview.textContent = note.content.trim();

      top.appendChild(date);
      top.appendChild(delBtn);
      card.appendChild(top);
      card.appendChild(preview);

      const openNote = () => {
        closeDrawer();
        if (currentScreen !== 'notes') {
          activeNoteId = note.id;
          persistNotes();
          setScreen('notes');
          return;
        }
        if (note.id !== activeNoteId) {
          switchNoteWithAnimation(note.id, note.html || plainToHtml(note.content));
        } else {
          noteEditor.focus();
        }
      };

      card.addEventListener('click', openNote);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openNote();
        }
      });

      notesList.appendChild(card);
    });
  }

  function openDrawer() {
    closeAllPopovers();
    closeSwitcher();
    if (currentScreen === 'notes') {
      saveCurrentNote(false);
    }
    renderDrawerUser();
    renderNotesList();
    syncRemoteNotes();
    drawerBackdrop.classList.add('is-open');
    lookoutDrawer.classList.add('is-open');
    drawerBackdrop.setAttribute('aria-hidden', 'false');
    lookoutDrawer.setAttribute('aria-hidden', 'false');
    lookoutBtn.setAttribute('aria-expanded', 'true');
  }

  function closeDrawer() {
    drawerBackdrop.classList.remove('is-open');
    lookoutDrawer.classList.remove('is-open');
    drawerBackdrop.setAttribute('aria-hidden', 'true');
    lookoutDrawer.setAttribute('aria-hidden', 'true');
    lookoutBtn.setAttribute('aria-expanded', 'false');
  }

  lookoutBtn.addEventListener('click', openDrawer);
  drawerCloseBtn.addEventListener('click', closeDrawer);
  drawerBackdrop.addEventListener('click', closeDrawer);
  replayOnboardingBtn.addEventListener('click', () => setScreen('0'));
  signOutBtn.addEventListener('click', () => setScreen('auth'));

  /* -------------------------------------------------------------------
     SCREEN 6: MEDIAWIKI / WIKIPEDIA READING ENVIRONMENT
     ------------------------------------------------------------------- */
  function getWikiService() {
    return window.CurioWiki || null;
  }

  function renderReaderSkeleton() {
    readerBody.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'reader-skeleton';
    card.setAttribute('aria-busy', 'true');

    ['wiki-skel-line--img', 'wiki-skel-line--title', 'wiki-skel-line--sub', '', '', 'wiki-skel-line--short'].forEach((cls) => {
      const line = document.createElement('div');
      line.className = cls ? `wiki-skel-line ${cls}` : 'wiki-skel-line';
      card.appendChild(line);
    });

    readerBody.appendChild(card);
  }

  function renderReaderResultsStrip(activeTitle) {
    readerResultsStrip.innerHTML = '';
    if (!Array.isArray(readerSearchResults) || readerSearchResults.length <= 1) {
      readerResultsStrip.hidden = true;
      return;
    }

    readerSearchResults.forEach((item) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `reader-result-chip${item.title === activeTitle ? ' is-active' : ''}`;
      chip.textContent = item.title;
      chip.addEventListener('click', () => {
        readerSearchInput.value = item.title;
        readerClearBtn.hidden = false;
        loadWikiArticleByTitle(item.title);
      });
      readerResultsStrip.appendChild(chip);
    });

    readerResultsStrip.hidden = false;
  }

  function renderReaderStateCard(title, message, actionLabel, onAction) {
    readerBody.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'reader-state-card';

    const h = document.createElement('h2');
    h.className = 'reader-state-title';
    h.textContent = title;
    card.appendChild(h);

    const p = document.createElement('p');
    p.className = 'reader-state-message';
    p.textContent = message;
    card.appendChild(p);

    if (actionLabel && typeof onAction === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'reader-pill-btn reader-pill-btn--primary';
      btn.textContent = actionLabel;
      btn.addEventListener('click', onAction);
      card.appendChild(btn);
    }

    readerBody.appendChild(card);
  }

  function saveWikiArticleToNotes(summary) {
    if (!summary || !summary.title) return;
    const text = summary.extract
      ? `${summary.title} — ${summary.extract}`
      : summary.title;
    const now = Date.now();
    const newNote = {
      id: createId(),
      content: text,
      html:
        `<div><b>${escapeHtml(summary.title)}</b></div>` +
        (summary.description ? `<div>${escapeHtml(summary.description)}</div>` : '') +
        (summary.extract ? `<div><br></div><div>${escapeHtml(summary.extract)}</div>` : ''),
      createdAt: now,
      updatedAt: now,
      sourceTitle: summary.title,
      sourceUrl: summary.pageUrl || null,
      synced: false,
    };

    notes.unshift(newNote);
    sortNotesNewestFirst();
    persistNotes();
    upsertRemoteNote(newNote);
    showToast('Saved to Look out', 1800);
  }

  function renderWikiArticle(summary, fullTextData = null) {
    readerCurrentSummary = summary;
    readerFullTextCache = fullTextData;
    readerBody.innerHTML = '';
    readerBody.scrollTop = 0;

    const article = document.createElement('article');
    article.className = 'reader-article';

    if (summary.thumbnailUrl) {
      const img = document.createElement('img');
      img.className = 'reader-article-thumb';
      img.src = summary.thumbnailUrl;
      img.alt = summary.title;
      img.loading = 'lazy';
      img.addEventListener('error', () => img.remove());
      article.appendChild(img);
    }

    const head = document.createElement('div');
    head.className = 'reader-article-head';

    const titleEl = document.createElement('h1');
    titleEl.className = 'reader-article-title';
    titleEl.textContent = summary.title;
    head.appendChild(titleEl);

    if (summary.description) {
      const descEl = document.createElement('p');
      descEl.className = 'reader-article-desc';
      descEl.textContent = summary.description;
      head.appendChild(descEl);
    }

    article.appendChild(head);

    // Action row: Save note, Read full article / Show summary, Open Wikipedia
    const actionsRow = document.createElement('div');
    actionsRow.className = 'reader-actions-row';

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'reader-pill-btn reader-pill-btn--primary';
    saveBtn.textContent = 'Save note';
    saveBtn.addEventListener('click', () => saveWikiArticleToNotes(summary));
    actionsRow.appendChild(saveBtn);

    if (!summary.isDisambiguation) {
      const fullBtn = document.createElement('button');
      fullBtn.type = 'button';
      fullBtn.className = 'reader-pill-btn';
      fullBtn.textContent = fullTextData ? 'Show summary' : 'Read full article';
      fullBtn.addEventListener('click', async () => {
        if (fullTextData) {
          renderWikiArticle(summary, null);
          return;
        }
        const wiki = getWikiService();
        if (!wiki) return;
        fullBtn.disabled = true;
        fullBtn.textContent = 'Loading...';
        try {
          const fullData = await wiki.getFullArticleText(summary.title);
          if (readerCurrentSummary && readerCurrentSummary.title === summary.title) {
            renderWikiArticle(summary, fullData);
          }
        } catch (err) {
          fullBtn.disabled = false;
          fullBtn.textContent = 'Read full article';
          showToast(err && err.message ? err.message : 'Could not load full article', 2200);
        }
      });
      actionsRow.appendChild(fullBtn);
    }

    if (summary.pageUrl) {
      const extLink = document.createElement('a');
      extLink.className = 'reader-pill-btn';
      extLink.href = summary.pageUrl;
      extLink.target = '_blank';
      extLink.rel = 'noopener noreferrer';
      extLink.textContent = 'Wikipedia ↗';
      actionsRow.appendChild(extLink);
    }

    article.appendChild(actionsRow);

    // Disambiguation guidance & clickable topic choices
    if (summary.isDisambiguation) {
      const box = document.createElement('div');
      box.className = 'reader-disambig';

      const label = document.createElement('p');
      label.className = 'reader-disambig-label';
      label.textContent = `"${summary.title}" can refer to multiple topics:`;
      box.appendChild(label);

      if (Array.isArray(summary.disambiguationOptions) && summary.disambiguationOptions.length > 0) {
        const list = document.createElement('div');
        list.className = 'reader-disambig-list';
        summary.disambiguationOptions.forEach((opt) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'reader-disambig-btn';
          btn.textContent = opt.title;
          btn.addEventListener('click', () => {
            readerSearchInput.value = opt.title;
            readerClearBtn.hidden = false;
            loadWikiArticleByTitle(opt.title);
          });
          list.appendChild(btn);
        });
        box.appendChild(list);
      }

      article.appendChild(box);
    }

    // Content: Full Plain-Text or Clean Summary
    if (fullTextData && Array.isArray(fullTextData.paragraphs) && fullTextData.paragraphs.length > 0) {
      const meta = document.createElement('div');
      meta.className = 'reader-full-meta';
      meta.textContent = `Full article · ~${fullTextData.readingMinutes} min read (${fullTextData.wordCount.toLocaleString()} words)`;
      article.appendChild(meta);

      const fullWrap = document.createElement('div');
      fullWrap.className = 'reader-full-content';
      fullTextData.paragraphs.forEach((para) => {
        const p = document.createElement('p');
        p.className = 'reader-paragraph';
        p.textContent = para;
        fullWrap.appendChild(p);
      });
      article.appendChild(fullWrap);
    } else if (summary.extract) {
      const p = document.createElement('p');
      p.className = 'reader-extract';
      p.textContent = summary.extract;
      article.appendChild(p);
    }

    const attrib = document.createElement('p');
    attrib.className = 'reader-attribution';
    attrib.textContent = 'Source: Wikipedia (CC BY-SA 4.0) via Wikimedia public APIs';
    article.appendChild(attrib);

    readerBody.appendChild(article);
    renderReaderResultsStrip(summary.title);
  }

  async function loadWikiArticleByTitle(title) {
    const wiki = getWikiService();
    if (!wiki) {
      renderReaderStateCard('Service unavailable', 'Wikipedia helper failed to load.');
      return;
    }

    const myToken = ++readerRequestToken;
    renderReaderSkeleton();

    try {
      const summary = await wiki.getArticleSummary(title);
      if (myToken !== readerRequestToken) return;
      renderWikiArticle(summary, null);
    } catch (err) {
      if (myToken !== readerRequestToken) return;
      renderReaderStateCard(
        err && err.code === 'NOT_FOUND' ? 'Article not found' : 'Could not load article',
        (err && err.message) || 'Please try another term or check your connection.',
        'Retry',
        () => loadWikiArticleByTitle(title)
      );
    }
  }

  async function runWikiLookup(rawQuery) {
    const query = String(rawQuery || '').trim();
    if (!query) {
      readerSearchResults = [];
      readerResultsStrip.hidden = true;
      readerBody.innerHTML = '';
      readerBody.appendChild(readerWelcome);
      return;
    }

    const wiki = getWikiService();
    if (!wiki) {
      renderReaderStateCard('Service unavailable', 'Wikipedia helper failed to load.');
      return;
    }

    readerLastQuery = query;
    const myToken = ++readerRequestToken;
    renderReaderSkeleton();

    try {
      const result = await wiki.lookupWikipedia(query);
      if (myToken !== readerRequestToken) return;

      readerSearchResults = result.search ? result.search.results : [];

      if (!result.summary) {
        readerResultsStrip.hidden = true;
        const suggestion = result.search && result.search.suggestion;
        renderReaderStateCard(
          'No article found',
          result.message || `No Wikipedia articles matched "${query}".`,
          suggestion ? `Search "${suggestion}"` : 'Try again',
          suggestion
            ? () => {
                readerSearchInput.value = suggestion;
                readerClearBtn.hidden = false;
                runWikiLookup(suggestion);
              }
            : () => runWikiLookup(query)
        );
        return;
      }

      renderWikiArticle(result.summary, null);
    } catch (err) {
      if (myToken !== readerRequestToken) return;
      readerResultsStrip.hidden = true;
      renderReaderStateCard(
        err && err.code === 'TIMEOUT' ? 'Request timed out' : 'Connection issue',
        (err && err.message) || 'Unable to reach Wikipedia right now.',
        'Retry',
        () => runWikiLookup(readerLastQuery)
      );
    }
  }

  readerSearchInput.addEventListener('input', () => {
    readerClearBtn.hidden = readerSearchInput.value.length === 0;
  });

  readerClearBtn.addEventListener('click', () => {
    readerSearchInput.value = '';
    readerClearBtn.hidden = true;
    readerSearchResults = [];
    readerResultsStrip.hidden = true;
    readerCurrentSummary = null;
    readerFullTextCache = null;
    readerBody.innerHTML = '';
    readerBody.appendChild(readerWelcome);
    readerSearchInput.focus();
  });

  readerSearchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    runWikiLookup(readerSearchInput.value);
  });

  readerQuickTopics.querySelectorAll('.reader-topic-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const topic = chip.dataset.topic;
      readerSearchInput.value = topic;
      readerClearBtn.hidden = false;
      runWikiLookup(topic);
    });
  });

  /* -------------------------------------------------------------------
     SCREEN 7: NHS MEDICAL LOOKUP (via secure /api/medical/* proxy)
     ------------------------------------------------------------------- */
  function getNhsService() {
    return window.CurioNhs || null;
  }

  function buildNhsAlphaBar() {
    nhsAlphaBar.innerHTML = '';
    'abcdefghijklmnopqrstuvwxyz'.split('').forEach((letter) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `nhs-alpha-btn${letter === nhsActiveLetter ? ' is-active' : ''}`;
      btn.textContent = letter;
      btn.dataset.letter = letter;
      btn.setAttribute('aria-label', `Conditions starting with ${letter.toUpperCase()}`);
      btn.addEventListener('click', () => {
        nhsActiveLetter = letter;
        nhsSearchInput.value = '';
        nhsClearBtn.hidden = true;
        syncNhsAlphaUI();
        loadNhsTab('conditions', letter);
      });
      nhsAlphaBar.appendChild(btn);
    });
  }

  function syncNhsAlphaUI() {
    nhsAlphaBar.hidden = nhsActiveTab !== 'conditions';
    nhsAlphaBar.querySelectorAll('.nhs-alpha-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.letter === nhsActiveLetter);
    });
  }

  function syncNhsTabsUI() {
    nhsTabBtns.forEach((btn) => {
      const active = btn.dataset.tab === nhsActiveTab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    syncNhsAlphaUI();
  }

  function renderNhsSkeleton() {
    nhsBody.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'reader-skeleton';
    card.setAttribute('aria-busy', 'true');
    ['wiki-skel-line--title', 'wiki-skel-line--sub', '', '', 'wiki-skel-line--short'].forEach((cls) => {
      const line = document.createElement('div');
      line.className = cls ? `wiki-skel-line ${cls}` : 'wiki-skel-line';
      card.appendChild(line);
    });
    nhsBody.appendChild(card);
  }

  function renderNhsStateCard(title, message, actionLabel, onAction) {
    nhsBody.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'reader-state-card';

    const h = document.createElement('h2');
    h.className = 'reader-state-title';
    h.textContent = title;
    card.appendChild(h);

    const p = document.createElement('p');
    p.className = 'reader-state-message';
    p.textContent = message;
    card.appendChild(p);

    if (actionLabel && typeof onAction === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'nhs-pill-btn nhs-pill-btn--primary';
      btn.textContent = actionLabel;
      btn.addEventListener('click', onAction);
      card.appendChild(btn);
    }

    nhsBody.appendChild(card);
  }

  function renderNhsTopicList(items, headingText) {
    nhsLastListItems = Array.isArray(items) ? items : [];
    nhsBody.innerHTML = '';
    nhsBody.scrollTop = 0;

    if (nhsLastListItems.length === 0) {
      renderNhsStateCard(
        'No matching topics',
        'Try a different disease, symptom, or treatment keyword.'
      );
      return;
    }

    if (headingText) {
      const meta = document.createElement('div');
      meta.className = 'nhs-list-meta';
      meta.textContent = headingText;
      nhsBody.appendChild(meta);
    }

    nhsLastListItems.forEach((item) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'nhs-topic-card';

      const name = document.createElement('span');
      name.className = 'nhs-topic-name';
      name.textContent = item.name;
      card.appendChild(name);

      if (item.description) {
        const desc = document.createElement('span');
        desc.className = 'nhs-topic-desc';
        desc.textContent = item.description;
        card.appendChild(desc);
      }

      card.addEventListener('click', () => {
        openNhsArticle(item.slug, item.category || 'conditions');
      });

      nhsBody.appendChild(card);
    });
  }

  function saveNhsArticleToNotes(article) {
    if (!article || !article.title) return;
    const summaryText = article.description
      ? `${article.title} — ${article.description}`
      : article.title;
    const now = Date.now();
    const newNote = {
      id: createId(),
      content: summaryText,
      html:
        `<div><b>${escapeHtml(article.title)}</b></div>` +
        (article.description ? `<div>${escapeHtml(article.description)}</div>` : '') +
        `<div><br></div><div>Information from the NHS website</div>`,
      createdAt: now,
      updatedAt: now,
      sourceTitle: article.title,
      sourceUrl: article.url || null,
      synced: false,
    };

    notes.unshift(newNote);
    sortNotesNewestFirst();
    persistNotes();
    upsertRemoteNote(newNote);
    showToast('Saved to Look out', 1800);
  }

  function renderNhsArticle(article) {
    const nhs = getNhsService();
    nhsBody.innerHTML = '';
    nhsBody.scrollTop = 0;

    const wrap = document.createElement('article');
    wrap.className = 'nhs-article';

    const actions = document.createElement('div');
    actions.className = 'nhs-article-actions';

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'nhs-pill-btn';
    backBtn.textContent = '← Back';
    backBtn.addEventListener('click', () => {
      if (nhsLastListItems.length > 0) {
        renderNhsTopicList(nhsLastListItems, '');
      } else {
        loadNhsTab(nhsActiveTab, nhsActiveLetter);
      }
    });
    actions.appendChild(backBtn);

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'nhs-pill-btn nhs-pill-btn--primary';
    saveBtn.textContent = 'Save note';
    saveBtn.addEventListener('click', () => saveNhsArticleToNotes(article));
    actions.appendChild(saveBtn);

    wrap.appendChild(actions);

    const titleEl = document.createElement('h1');
    titleEl.className = 'nhs-article-title';
    titleEl.textContent = article.title;
    wrap.appendChild(titleEl);

    if (article.description) {
      const descEl = document.createElement('p');
      descEl.className = 'nhs-article-desc';
      descEl.textContent = article.description;
      wrap.appendChild(descEl);
    }

    if (article.lastUpdated) {
      const d = new Date(article.lastUpdated);
      if (!Number.isNaN(d.getTime())) {
        const updatedEl = document.createElement('p');
        updatedEl.className = 'nhs-article-updated';
        updatedEl.textContent = `Last reviewed: ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`;
        wrap.appendChild(updatedEl);
      }
    }

    // Structured sections (Overview, Symptoms, Causes, Diagnosis, Treatments, Urgent help)
    if (Array.isArray(article.sections) && article.sections.length > 0) {
      article.sections.forEach((sec) => {
        const secEl = document.createElement('section');
        secEl.className = `nhs-section${sec.isUrgent ? ' nhs-section--urgent' : ''}`;

        if (sec.heading) {
          const h = document.createElement('h2');
          h.className = 'nhs-section-heading';
          h.textContent = sec.heading;
          secEl.appendChild(h);
        }

        if (sec.html && nhs) {
          const bodyEl = document.createElement('div');
          bodyEl.className = 'nhs-section-body';
          nhs.appendSafeHtml(bodyEl, sec.html);
          secEl.appendChild(bodyEl);
        } else if (sec.text) {
          const p = document.createElement('p');
          p.className = 'nhs-section-body';
          p.textContent = sec.text;
          secEl.appendChild(p);
        }

        wrap.appendChild(secEl);
      });
    }

    // Related links
    if (Array.isArray(article.relatedLinks) && article.relatedLinks.length > 0) {
      const rel = document.createElement('div');
      rel.className = 'nhs-related';

      const relTitle = document.createElement('div');
      relTitle.className = 'nhs-related-title';
      relTitle.textContent = 'Related links';
      rel.appendChild(relTitle);

      const relList = document.createElement('div');
      relList.className = 'nhs-related-list';

      article.relatedLinks.forEach((link) => {
        if (link.slug && link.category) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'nhs-related-chip';
          btn.textContent = link.name;
          btn.addEventListener('click', () => openNhsArticle(link.slug, link.category));
          relList.appendChild(btn);
        } else {
          const a = document.createElement('a');
          a.className = 'nhs-related-chip';
          a.href = link.url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = `${link.name} ↗`;
          relList.appendChild(a);
        }
      });

      rel.appendChild(relList);
      wrap.appendChild(rel);
    }

    // Required NHS Attribution Notice
    const attrib = document.createElement('p');
    attrib.className = 'nhs-attribution';
    if (article.url) {
      const link = document.createElement('a');
      link.href = article.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'Information from the NHS website';
      attrib.appendChild(link);
    } else {
      attrib.textContent = 'Information from the NHS website';
    }
    wrap.appendChild(attrib);

    nhsBody.appendChild(wrap);
  }

  async function loadNhsTab(tab, letter = 'a') {
    const nhs = getNhsService();
    if (!nhs) {
      renderNhsStateCard('Unavailable', 'NHS client helper failed to load.');
      return;
    }

    const myToken = ++nhsRequestToken;
    renderNhsSkeleton();

    try {
      let data;
      let heading = '';
      if (tab === 'conditions') {
        data = await nhs.fetchConditionsByLetter(letter);
        heading = `Conditions starting with "${letter.toUpperCase()}" (${data.items.length})`;
      } else if (tab === 'symptoms') {
        data = await nhs.fetchSymptoms();
        heading = `Symptoms A–Z (${data.items.length})`;
      } else {
        data = await nhs.fetchTreatments();
        heading = `Tests & Treatments (${data.items.length})`;
      }

      if (myToken !== nhsRequestToken) return;
      renderNhsTopicList(data.items, heading);
    } catch (err) {
      if (myToken !== nhsRequestToken) return;
      renderNhsStateCard(
        err && err.code === 'MISSING_API_KEY' ? 'NHS API key needed' : 'Could not load NHS data',
        (err && err.message) || 'Please check your server and .env configuration.',
        'Retry',
        () => loadNhsTab(tab, letter)
      );
    }
  }

  async function openNhsArticle(slug, category = 'conditions') {
    const nhs = getNhsService();
    if (!nhs) return;

    const myToken = ++nhsRequestToken;
    renderNhsSkeleton();

    try {
      const article = await nhs.fetchTopicDetail(slug, category);
      if (myToken !== nhsRequestToken) return;
      renderNhsArticle(article);
    } catch (err) {
      if (myToken !== nhsRequestToken) return;
      renderNhsStateCard(
        err && err.status === 404 ? 'Medical topic not found' : 'Could not load topic',
        (err && err.message) || 'Please try another topic.',
        'Back',
        () => {
          if (nhsLastListItems.length > 0) renderNhsTopicList(nhsLastListItems, '');
          else loadNhsTab(nhsActiveTab, nhsActiveLetter);
        }
      );
    }
  }

  async function runNhsSearch(rawQuery) {
    const q = String(rawQuery || '').trim();
    if (!q) {
      loadNhsTab(nhsActiveTab, nhsActiveLetter);
      return;
    }

    const nhs = getNhsService();
    if (!nhs) return;

    const myToken = ++nhsRequestToken;
    renderNhsSkeleton();

    try {
      const data = await nhs.searchMedical(q);
      if (myToken !== nhsRequestToken) return;
      renderNhsTopicList(
        data.results,
        `${data.results.length} ${data.results.length === 1 ? 'match' : 'matches'} for "${q}"`
      );
    } catch (err) {
      if (myToken !== nhsRequestToken) return;
      renderNhsStateCard(
        err && err.code === 'MISSING_API_KEY' ? 'NHS API key needed' : 'Search unavailable',
        (err && err.message) || 'Unable to search NHS topics right now.',
        'Retry',
        () => runNhsSearch(q)
      );
    }
  }

  nhsTabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      nhsActiveTab = btn.dataset.tab;
      nhsSearchInput.value = '';
      nhsClearBtn.hidden = true;
      syncNhsTabsUI();
      loadNhsTab(nhsActiveTab, nhsActiveLetter);
    });
  });

  nhsSearchInput.addEventListener('input', () => {
    const val = nhsSearchInput.value;
    nhsClearBtn.hidden = val.length === 0;
    clearTimeout(nhsSearchTimer);
    nhsSearchTimer = setTimeout(() => {
      runNhsSearch(val);
    }, 320);
  });

  nhsClearBtn.addEventListener('click', () => {
    nhsSearchInput.value = '';
    nhsClearBtn.hidden = true;
    loadNhsTab(nhsActiveTab, nhsActiveLetter);
    nhsSearchInput.focus();
  });

  nhsSearchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    clearTimeout(nhsSearchTimer);
    runNhsSearch(nhsSearchInput.value);
  });

  /* -------------------------------------------------------------------
     SCREEN 8: MEDLINEPLUS HEALTH TOPICS READER (No API Key Needed)
     ------------------------------------------------------------------- */
  medSourceBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const source = btn.dataset.source;
      if (source === 'nhs' && currentScreen !== 'nhs') {
        const carryQuery = mplSearchInput.value.trim();
        setScreen('nhs');
        if (carryQuery) {
          nhsSearchInput.value = carryQuery;
          nhsClearBtn.hidden = false;
          runNhsSearch(carryQuery);
        }
      } else if (source === 'medlineplus' && currentScreen !== 'medlineplus') {
        const carryQuery = nhsSearchInput.value.trim();
        setScreen('medlineplus');
        if (carryQuery) {
          mplSearchInput.value = carryQuery;
          mplClearBtn.hidden = false;
          runMedlinePlusSearch(carryQuery);
        }
      }
    });
  });

  function renderMplSkeleton() {
    mplBody.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'reader-skeleton';
    card.setAttribute('aria-busy', 'true');
    ['wiki-skel-line--title', 'wiki-skel-line--sub', '', '', 'wiki-skel-line--short'].forEach((cls) => {
      const line = document.createElement('div');
      line.className = cls ? `wiki-skel-line ${cls}` : 'wiki-skel-line';
      card.appendChild(line);
    });
    mplBody.appendChild(card);
  }

  function renderMplStateCard(title, message, actionLabel, onAction) {
    mplBody.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'reader-state-card';

    const h = document.createElement('h2');
    h.className = 'reader-state-title';
    h.textContent = title;
    card.appendChild(h);

    const p = document.createElement('p');
    p.className = 'reader-state-message';
    p.textContent = message;
    card.appendChild(p);

    if (actionLabel && typeof onAction === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mpl-pill-btn mpl-pill-btn--primary';
      btn.textContent = actionLabel;
      btn.addEventListener('click', onAction);
      card.appendChild(btn);
    }

    mplBody.appendChild(card);
  }

  function saveMplArticleToNotes(item) {
    if (!item || !item.title) return;
    const summaryText = item.summaryText
      ? `${item.title} — ${item.summaryText}`
      : item.title;
    const now = Date.now();
    const newNote = {
      id: createId(),
      content: summaryText,
      html:
        `<div><b>${escapeHtml(item.title)}</b></div>` +
        (item.altTitles && item.altTitles.length > 0
          ? `<div>Also called: ${escapeHtml(item.altTitles.join(', '))}</div>`
          : '') +
        (item.summaryText ? `<div><br></div><div>${escapeHtml(item.summaryText)}</div>` : '') +
        `<div><br></div><div>Information from MedlinePlus, U.S. National Library of Medicine</div>`,
      createdAt: now,
      updatedAt: now,
      sourceTitle: item.title,
      sourceUrl: item.url || null,
      synced: false,
    };

    notes.unshift(newNote);
    sortNotesNewestFirst();
    persistNotes();
    upsertRemoteNote(newNote);
    showToast('Saved to Look out', 1800);
  }

  function renderMplArticle(item) {
    const nhs = getNhsService();
    mplBody.innerHTML = '';
    mplBody.scrollTop = 0;

    const wrap = document.createElement('article');
    wrap.className = 'mpl-article';

    const actions = document.createElement('div');
    actions.className = 'nhs-article-actions';

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'mpl-pill-btn';
    backBtn.textContent = '← Back';
    backBtn.addEventListener('click', () => {
      if (mplLastResults.length > 0) {
        renderMplResultsList(mplLastResults, mplLastQuery);
      } else {
        mplBody.innerHTML = '';
        mplBody.appendChild(mplWelcome);
      }
    });
    actions.appendChild(backBtn);

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'mpl-pill-btn mpl-pill-btn--primary';
    saveBtn.textContent = 'Save note';
    saveBtn.addEventListener('click', () => saveMplArticleToNotes(item));
    actions.appendChild(saveBtn);

    wrap.appendChild(actions);

    if (item.groupName) {
      const groupPill = document.createElement('span');
      groupPill.className = 'mpl-group-pill';
      groupPill.textContent = item.groupName;
      wrap.appendChild(groupPill);
    }

    const titleEl = document.createElement('h1');
    titleEl.className = 'mpl-article-title';
    titleEl.textContent = item.title;
    wrap.appendChild(titleEl);

    if (Array.isArray(item.altTitles) && item.altTitles.length > 0) {
      const altBox = document.createElement('div');
      altBox.className = 'mpl-alt-titles';
      const strong = document.createElement('strong');
      strong.textContent = 'Also called: ';
      altBox.appendChild(strong);
      altBox.appendChild(document.createTextNode(item.altTitles.join(', ')));
      wrap.appendChild(altBox);
    }

    if (item.summary && nhs) {
      const bodyEl = document.createElement('div');
      bodyEl.className = 'mpl-summary-body';
      nhs.appendSafeHtml(bodyEl, item.summary);
      wrap.appendChild(bodyEl);
    } else if (item.summaryText) {
      const p = document.createElement('p');
      p.className = 'mpl-summary-body';
      p.textContent = item.summaryText;
      wrap.appendChild(p);
    }

    // Required MedlinePlus attribution notice
    const attrib = document.createElement('p');
    attrib.className = 'mpl-attribution';
    if (item.url) {
      const link = document.createElement('a');
      link.href = item.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'Information from MedlinePlus, U.S. National Library of Medicine';
      attrib.appendChild(link);
    } else {
      attrib.textContent = 'Information from MedlinePlus, U.S. National Library of Medicine';
    }
    wrap.appendChild(attrib);

    mplBody.appendChild(wrap);
  }

  function renderMplResultsList(results, query) {
    mplLastResults = Array.isArray(results) ? results : [];
    mplBody.innerHTML = '';
    mplBody.scrollTop = 0;

    if (mplLastResults.length === 0) {
      renderMplStateCard(
        'No topics found',
        `No MedlinePlus health topics matched "${query}". Try a simpler word or spelling.`
      );
      return;
    }

    const meta = document.createElement('div');
    meta.className = 'nhs-list-meta';
    meta.textContent = `${mplLastResults.length} ${mplLastResults.length === 1 ? 'topic' : 'topics'} for "${query}"`;
    mplBody.appendChild(meta);

    mplLastResults.forEach((item) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'mpl-result-card';

      const title = document.createElement('span');
      title.className = 'mpl-result-title';
      title.textContent = item.title;
      card.appendChild(title);

      if (item.groupName) {
        const pill = document.createElement('span');
        pill.className = 'mpl-group-pill';
        pill.textContent = item.groupName;
        card.appendChild(pill);
      }

      if (Array.isArray(item.altTitles) && item.altTitles.length > 0) {
        const alt = document.createElement('span');
        alt.className = 'mpl-alt-preview';
        alt.textContent = `Also called: ${item.altTitles.slice(0, 3).join(', ')}`;
        card.appendChild(alt);
      }

      if (item.summaryText) {
        const desc = document.createElement('span');
        desc.className = 'mpl-result-desc';
        desc.textContent = item.summaryText;
        card.appendChild(desc);
      }

      card.addEventListener('click', () => renderMplArticle(item));
      mplBody.appendChild(card);
    });
  }

  async function runMedlinePlusSearch(rawQuery) {
    const q = String(rawQuery || '').trim();
    if (!q) {
      mplLastQuery = '';
      mplLastResults = [];
      mplBody.innerHTML = '';
      mplBody.appendChild(mplWelcome);
      return;
    }

    const service = getNhsService();
    if (!service || typeof service.searchMedlinePlus !== 'function') {
      renderMplStateCard('Unavailable', 'MedlinePlus helper failed to load.');
      return;
    }

    mplLastQuery = q;
    const myToken = ++mplRequestToken;
    renderMplSkeleton();

    try {
      const data = await service.searchMedlinePlus(q, 10);
      if (myToken !== mplRequestToken) return;
      renderMplResultsList(data.results, q);
    } catch (err) {
      if (myToken !== mplRequestToken) return;
      renderMplStateCard(
        'Could not load MedlinePlus',
        (err && err.message) || 'Please check your connection and try again.',
        'Retry',
        () => runMedlinePlusSearch(mplLastQuery)
      );
    }
  }

  mplSearchInput.addEventListener('input', () => {
    mplClearBtn.hidden = mplSearchInput.value.length === 0;
  });

  mplClearBtn.addEventListener('click', () => {
    mplSearchInput.value = '';
    mplClearBtn.hidden = true;
    mplLastQuery = '';
    mplLastResults = [];
    mplBody.innerHTML = '';
    mplBody.appendChild(mplWelcome);
    mplSearchInput.focus();
  });

  mplSearchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    runMedlinePlusSearch(mplSearchInput.value);
  });

  mplQuickTopics.querySelectorAll('.mpl-topic-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const topic = chip.dataset.topic;
      mplSearchInput.value = topic;
      mplClearBtn.hidden = false;
      runMedlinePlusSearch(topic);
    });
  });

  /* -------------------------------------------------------------------
     LIVE REMOTE SYNC (Supabase Realtime + focus/polling fallback)
     ------------------------------------------------------------------- */
  window.addEventListener('curio:remote-insert', (e) => {
    const row = e.detail;
    if (!row || !isUuid(row.id) || deletedRemoteIds.has(row.id)) return;
    if (notes.some((n) => n.id === row.id)) return;
    const remoteNote = mapRemoteNote(row);
    notes.unshift(remoteNote);
    sortNotesNewestFirst();
    persistNotes();
    if (lookoutDrawer.classList.contains('is-open')) {
      renderNotesList();
    }
    if (currentScreen === 'notes') {
      showToast('New note saved in Look out', 1800);
    }
  });

  window.addEventListener('curio:remote-update', (e) => {
    const row = e.detail;
    if (!row || !isUuid(row.id) || deletedRemoteIds.has(row.id)) return;
    const remoteNote = mapRemoteNote(row);
    const idx = notes.findIndex((n) => n.id === row.id);
    if (idx === -1) {
      notes.unshift(remoteNote);
    } else if (
      !(currentScreen === 'notes' && row.id === activeNoteId && document.activeElement === noteEditor)
    ) {
      notes[idx] = remoteNote;
    }
    sortNotesNewestFirst();
    persistNotes();
    if (lookoutDrawer.classList.contains('is-open')) {
      renderNotesList();
    }
  });

  window.addEventListener('curio:remote-delete', (e) => {
    const id = e.detail && e.detail.id;
    if (!id) return;
    notes = notes.filter((n) => n.id !== id);
    persistNotes();
    if (lookoutDrawer.classList.contains('is-open')) {
      renderNotesList();
    }
  });

  window.addEventListener('focus', () => {
    syncRemoteNotes();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      syncRemoteNotes();
    }
  });

  setInterval(() => {
    if (!window.__CURIO_REALTIME_ACTIVE__ && document.visibilityState === 'visible') {
      syncRemoteNotes();
    }
  }, 10000);

  /* -------------------------------------------------------------------
     BOOT
     ------------------------------------------------------------------- */
  buildColorGrid();
  buildNhsAlphaBar();
  syncNhsTabsUI();
  syncColorUI(DEFAULT_COLOR);
  syncAlignUI('left');
  syncListUI('none');
  syncFontUI('Oswald');
  syncSizeUI(16);

  const fullHash = window.location.hash;
  const rawHash = fullHash.replace('#', '').split('?')[0];
  if (['0', '1', '2', 'auth', 'notes', 'reader', 'nhs', 'medlineplus'].includes(rawHash)) {
    setScreen(rawHash);
    if (rawHash === 'notes') openPopoverFromQuery(fullHash);
  } else {
    setScreen('0');
  }
  syncEmailFlags();
  syncRemoteNotes();
})();
