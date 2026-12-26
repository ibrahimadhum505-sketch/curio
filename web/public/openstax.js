/* =====================================================================
   CURIO — OpenStax Business & Startup Education Platform Frontend Module
   Reads directly from public read-only Supabase Postgres tables:
     - books, chapters, lessons (with GIN search_vector), glossary_terms
     - Storage bucket: textbook-media (public WebP diagrams & charts)
   Zero secret keys. Uses public sb_publishable_ key.
   ===================================================================== */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CurioOpenStax = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PROGRESS_STORAGE_KEY = 'curio_openstax_progress_v1';

  const CATEGORY_MAP = [
    {
      id: 'starting-up',
      title: 'Starting Up & Ideation',
      subtitle: 'Mindset, opportunities, problem solving & validation',
      bookSlug: 'entrepreneurship',
      chapterNumbers: [1, 2, 4, 5, 6],
      accent: '#2f5be3',
    },
    {
      id: 'product-ops',
      title: 'Product & Operations',
      subtitle: 'Business models, launch, production & technology',
      bookSlug: 'intro-business',
      chapterNumbers: [10, 13],
      accent: '#0d7a64',
    },
    {
      id: 'finance-accounting',
      title: 'Finance & Accounting',
      subtitle: 'Financial statements, cash flow, margins & metrics',
      bookSlug: 'entrepreneurship',
      chapterNumbers: [9],
      accent: '#9a5b0a',
    },
    {
      id: 'capital-equity',
      title: 'Investors, Capital & Equity',
      subtitle: 'Pitching, funding rounds, securities & markets',
      bookSlug: 'intro-business',
      chapterNumbers: [15, 16],
      accent: '#6d3bb8',
    },
    {
      id: 'marketing-sales',
      title: 'Marketing & Sales',
      subtitle: 'Customer value, branding, pricing & growth channels',
      bookSlug: 'entrepreneurship',
      chapterNumbers: [7, 8],
      accent: '#b9384e',
    },
    {
      id: 'management-scaling',
      title: 'Management & Scaling',
      subtitle: 'Leadership, teams, structures & strategic growth',
      bookSlug: 'intro-business',
      chapterNumbers: [6, 7, 8, 9],
      accent: '#1b5e7a',
    },
  ];

  function getSupabaseConfig() {
    const env = (typeof window !== 'undefined' && window.__CURIO_ENV__) || {};
    return {
      url: String(env.supabaseUrl || 'https://cncielddmovetqpvnizb.supabase.co').replace(/\/+$/, ''),
      key: String(env.supabaseAnonKey || 'sb_publishable_rZVSOnAQt0HervXNLyrnCQ_nFMlcwZG'),
    };
  }

  async function sbGet(pathAndQuery) {
    const { url, key } = getSupabaseConfig();
    const res = await fetch(`${url}/rest/v1/${pathAndQuery}`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Database request failed (HTTP ${res.status})${txt ? `: ${txt.slice(0, 120)}` : ''}`);
    }
    return res.json();
  }

  // Lightweight in-memory caches so navigation feels instant
  let booksCache = null;
  const chaptersCache = new Map();
  const lessonListCache = new Map();
  const lessonDetailCache = new Map();
  let glossaryCache = null;

  async function fetchBooks() {
    if (booksCache) return booksCache;
    const rows = await sbGet(
      'books?select=id,slug,title,description,authors,license,license_url,source_url,sort_order&order=sort_order.asc'
    );
    booksCache = Array.isArray(rows) ? rows : [];
    return booksCache;
  }

  async function fetchChapters(bookId) {
    if (chaptersCache.has(bookId)) return chaptersCache.get(bookId);
    const rows = await sbGet(
      `chapters?book_id=eq.${encodeURIComponent(bookId)}&select=id,book_id,unit_title,chapter_number,title,slug,sort_order&order=sort_order.asc`
    );
    const list = Array.isArray(rows) ? rows : [];
    chaptersCache.set(bookId, list);
    return list;
  }

  async function fetchLessonsOutline(bookId) {
    if (lessonListCache.has(bookId)) return lessonListCache.get(bookId);
    const rows = await sbGet(
      `lessons?book_id=eq.${encodeURIComponent(bookId)}&select=id,chapter_id,book_id,module_code,title,slug,summary,estimated_read_minutes,sort_order&order=sort_order.asc`
    );
    const list = Array.isArray(rows) ? rows : [];
    lessonListCache.set(bookId, list);
    return list;
  }

  async function fetchLessonDetail(bookSlug, lessonSlug) {
    const cacheKey = `${bookSlug}:${lessonSlug}`;
    if (lessonDetailCache.has(cacheKey)) return lessonDetailCache.get(cacheKey);
    const books = await fetchBooks();
    const book = books.find((b) => b.slug === bookSlug);
    if (!book) throw new Error('Book not found.');
    const rows = await sbGet(
      `lessons?book_id=eq.${encodeURIComponent(book.id)}&slug=eq.${encodeURIComponent(lessonSlug)}&select=*&limit=1`
    );
    const lesson = Array.isArray(rows) && rows[0] ? rows[0] : null;
    if (!lesson) throw new Error('Lesson not found.');
    lessonDetailCache.set(cacheKey, lesson);
    return lesson;
  }

  async function fetchAllGlossaryTerms() {
    if (glossaryCache) return glossaryCache;
    // Fetch in pages of 1000 so nothing is truncated
    const all = [];
    let offset = 0;
    const pageSize = 1000;
    while (true) {
      const rows = await sbGet(
        `glossary_terms?select=id,book_id,lesson_id,term,definition&order=term.asc&limit=${pageSize}&offset=${offset}`
      );
      if (!Array.isArray(rows) || rows.length === 0) break;
      all.push(...rows);
      if (rows.length < pageSize) break;
      offset += pageSize;
    }
    glossaryCache = all;
    return glossaryCache;
  }

  async function searchPlatform(rawQuery) {
    const q = String(rawQuery || '').trim();
    if (!q) return { lessons: [], glossary: [] };

    const safeWebQuery = encodeURIComponent(q);
    const safeIlike = encodeURIComponent(`*${q.replace(/[,()*]/g, ' ').trim()}*`);

    const [lessonHits, glossaryHits] = await Promise.all([
      sbGet(
        `lessons?select=id,book_id,chapter_id,title,slug,summary,estimated_read_minutes&search_vector=wfts(english).${safeWebQuery}&limit=25`
      ).catch(() => []),
      sbGet(
        `glossary_terms?select=id,book_id,lesson_id,term,definition&or=(term.ilike.${safeIlike},definition.ilike.${safeIlike})&order=term.asc&limit=30`
      ).catch(() => []),
    ]);

    return {
      lessons: Array.isArray(lessonHits) ? lessonHits : [],
      glossary: Array.isArray(glossaryHits) ? glossaryHits : [],
    };
  }

  // Reading progress persisted in localStorage
  function loadProgress() {
    try {
      const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(parsed) ? parsed : []);
    } catch {
      return new Set();
    }
  }

  function saveProgress(set) {
    try {
      localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(Array.from(set)));
    } catch {
      // Ignore quota errors
    }
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function slugifyHeading(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'section';
  }

  function safeUrl(raw) {
    try {
      const u = new URL(String(raw || ''));
      return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
    } catch {
      return null;
    }
  }

  /**
   * Renders safe, inline Markdown (images, links, bold, italic, code) to HTML string.
   */
  function renderInlineMarkdown(text) {
    let html = escapeHtml(text);

    // Inline code
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');

    // Links [label](url)
    html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, label, url) => {
      const clean = safeUrl(url.replace(/&amp;/g, '&'));
      if (!clean) return label;
      return `<a href="${escapeHtml(clean)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    });

    // Bold **text**
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

    // Italic *text*
    html = html.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');

    // Superscript footnote marker ^1
    html = html.replace(/\^([a-zA-Z0-9]+)/g, '<sup>$1</sup>');

    return html;
  }

  /**
   * Converts textbook Markdown into clean semantic HTML + extracted ToC headings.
   * All untrusted characters are escaped before formatting; only safe tags are emitted.
   */
  function renderMarkdownWithToc(markdown) {
    const lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
    const out = [];
    const toc = [];
    const usedIds = new Set();

    const makeUniqueId = (text) => {
      const base = slugifyHeading(text);
      let id = base;
      let n = 2;
      while (usedIds.has(id)) {
        id = `${base}-${n++}`;
      }
      usedIds.add(id);
      return id;
    };

    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i++;
        continue;
      }

      // Horizontal rule
      if (/^---+$/.test(trimmed)) {
        out.push('<hr class="os-hr">');
        i++;
        continue;
      }

      // Headings (# .. ####)
      const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (hMatch) {
        const level = Math.min(4, Math.max(2, hMatch[1].length));
        const rawHeading = hMatch[2].replace(/\*\*/g, '').trim();
        const id = makeUniqueId(rawHeading);
        if (level <= 3 && !/^references$/i.test(rawHeading)) {
          toc.push({ id, text: rawHeading, level });
        }
        out.push(`<h${level} id="${id}" class="os-h os-h${level}">${renderInlineMarkdown(rawHeading)}</h${level}>`);
        i++;
        continue;
      }

      // Standalone image ![alt](url)
      const imgMatch = trimmed.match(/^!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)$/);
      if (imgMatch) {
        const cleanUrl = safeUrl(imgMatch[2]);
        if (cleanUrl) {
          out.push(
            `<figure class="os-figure"><img src="${escapeHtml(cleanUrl)}" alt="${escapeHtml(imgMatch[1])}" loading="lazy" class="os-img"></figure>`
          );
        }
        i++;
        continue;
      }

      // Blockquote / Callout Card (> ...)
      if (trimmed.startsWith('>')) {
        const quoteLines = [];
        while (i < lines.length && lines[i].trim().startsWith('>')) {
          quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
          i++;
        }
        const innerMd = quoteLines.join('\n');
        const innerRendered = renderMarkdownWithToc(innerMd).html;
        out.push(`<aside class="os-callout">${innerRendered}</aside>`);
        continue;
      }

      // Markdown Pipe Table
      if (
        trimmed.startsWith('|') &&
        i + 1 < lines.length &&
        /^\|[\s:|-]+\|/.test(lines[i + 1].trim())
      ) {
        const parseCells = (rowStr) =>
          rowStr
            .trim()
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split(/(?<!\\)\|/)
            .map((c) => c.replace(/\\\|/g, '|').trim());

        const headers = parseCells(trimmed);
        i += 2; // skip header + separator
        const bodyRows = [];
        while (i < lines.length && lines[i].trim().startsWith('|')) {
          bodyRows.push(parseCells(lines[i]));
          i++;
        }
        const thead = `<thead><tr>${headers.map((h) => `<th>${renderInlineMarkdown(h)}</th>`).join('')}</tr></thead>`;
        const tbody = `<tbody>${bodyRows
          .map((row) => `<tr>${headers.map((_, ci) => `<td>${renderInlineMarkdown(row[ci] || '')}</td>`).join('')}</tr>`)
          .join('')}</tbody>`;
        out.push(`<div class="os-table-wrap"><table class="os-table">${thead}${tbody}</table></div>`);
        continue;
      }

      // Unordered list
      if (/^[-*]\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
          items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
          i++;
        }
        out.push(`<ul class="os-list">${items.map((it) => `<li>${renderInlineMarkdown(it)}</li>`).join('')}</ul>`);
        continue;
      }

      // Ordered list
      if (/^\d+\.\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
          i++;
        }
        out.push(`<ol class="os-list os-list--ol">${items.map((it) => `<li>${renderInlineMarkdown(it)}</li>`).join('')}</ol>`);
        continue;
      }

      // Paragraph (accumulate consecutive plain lines)
      const pLines = [trimmed];
      i++;
      while (
        i < lines.length &&
        lines[i].trim() !== '' &&
        !/^(#{1,4}\s|>|\||[-*]\s|\d+\.\s|---+$|!\[)/.test(lines[i].trim())
      ) {
        pLines.push(lines[i].trim());
        i++;
      }
      const pText = pLines.join(' ');
      out.push(`<p class="os-p">${renderInlineMarkdown(pText)}</p>`);
    }

    return { html: out.join('\n'), toc };
  }

  function highlightMatch(text, query) {
    const safe = escapeHtml(text);
    const q = String(query || '').trim();
    if (!q || q.length < 2) return safe;
    const escapedRe = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    try {
      return safe.replace(new RegExp(`(${escapedRe})`, 'gi'), '<mark class="os-mark">$1</mark>');
    } catch {
      return safe;
    }
  }

  return {
    CATEGORY_MAP,
    fetchBooks,
    fetchChapters,
    fetchLessonsOutline,
    fetchLessonDetail,
    fetchAllGlossaryTerms,
    searchPlatform,
    loadProgress,
    saveProgress,
    renderMarkdownWithToc,
    highlightMatch,
    escapeHtml,
  };
});
