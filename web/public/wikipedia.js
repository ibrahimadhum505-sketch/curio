/* =====================================================================
   CURIO — Zero-API-Key Wikipedia Lookup & Article Service
   Uses Wikipedia's public HTTP APIs:
     - Search / Resolve Title: MediaWiki Action API (with &origin=*)
     - Summary Metadata:       Wikimedia REST API v1 (/page/summary/)
     - Full Plain-Text Fetch:  MediaWiki Action API (prop=extracts&explaintext=1)
   Works identically in browsers (window.CurioWiki) and Node.js (module.exports).
   ===================================================================== */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CurioWiki = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const USER_AGENT = 'Curio/1.0 (contact@curio.app)';
  const ACTION_API_BASE = 'https://en.wikipedia.org/w/api.php';
  const REST_SUMMARY_BASE = 'https://en.wikipedia.org/api/rest_v1/page/summary';
  const DEFAULT_TIMEOUT_MS = 10000;
  const DEFAULT_SEARCH_LIMIT = 6;
  const CACHE_STORAGE_KEY = 'curio_wiki_cache_v1';
  const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
  const MAX_CACHE_ENTRIES = 60;

  const memoryCache = new Map();
  let storageLoaded = false;

  /* -------------------------------------------------------------------
     ERROR TYPE
     ------------------------------------------------------------------- */
  class WikipediaError extends Error {
    constructor(code, message, status = null) {
      super(message);
      this.name = 'WikipediaError';
      this.code = code;
      this.status = status;
    }
  }

  /* -------------------------------------------------------------------
     CACHE (In-Memory + localStorage persistence when available)
     ------------------------------------------------------------------- */
  function normalizeKey(value) {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/_/g, ' ')
      .replace(/\s+/g, ' ');
  }

  function makeCacheKey(kind, rawValue) {
    return `${kind}:${normalizeKey(rawValue)}`;
  }

  function hasLocalStorage() {
    try {
      return typeof localStorage !== 'undefined' && localStorage !== null;
    } catch {
      return false;
    }
  }

  function loadCacheFromStorage() {
    if (storageLoaded) return;
    storageLoaded = true;
    if (!hasLocalStorage()) return;

    try {
      const raw = localStorage.getItem(CACHE_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      const now = Date.now();
      Object.entries(parsed).forEach(([key, entry]) => {
        if (entry && typeof entry.expiresAt === 'number' && entry.expiresAt > now) {
          memoryCache.set(key, entry);
        }
      });
    } catch {
      // Ignore corrupt cache data
    }
  }

  function persistCacheToStorage() {
    if (!hasLocalStorage()) return;
    try {
      const obj = {};
      memoryCache.forEach((entry, key) => {
        obj[key] = entry;
      });
      localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(obj));
    } catch {
      // Ignore quota / privacy mode errors
    }
  }

  function getCached(key) {
    loadCacheFromStorage();
    const entry = memoryCache.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      memoryCache.delete(key);
      persistCacheToStorage();
      return null;
    }
    return entry.value;
  }

  function setCached(key, value) {
    loadCacheFromStorage();
    if (memoryCache.has(key)) {
      memoryCache.delete(key);
    }
    memoryCache.set(key, {
      value,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
    while (memoryCache.size > MAX_CACHE_ENTRIES) {
      const oldestKey = memoryCache.keys().next().value;
      memoryCache.delete(oldestKey);
    }
    persistCacheToStorage();
  }

  function clearWikipediaCache() {
    memoryCache.clear();
    storageLoaded = true;
    if (hasLocalStorage()) {
      try {
        localStorage.removeItem(CACHE_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
    }
  }

  function getWikipediaCacheStats() {
    loadCacheFromStorage();
    return {
      size: memoryCache.size,
      keys: Array.from(memoryCache.keys()),
    };
  }

  /* -------------------------------------------------------------------
     HTTP & COMPLIANCE HELPERS
     ------------------------------------------------------------------- */
  function isBrowserRuntime() {
    return typeof window !== 'undefined' && typeof window.document !== 'undefined';
  }

  function buildHeaders() {
    const headers = {
      Accept: 'application/json',
    };
    if (isBrowserRuntime()) {
      // Browser fetch cannot safely set forbidden "User-Agent" header;
      // Wikimedia explicitly supports & allows "Api-User-Agent" via CORS.
      headers['Api-User-Agent'] = USER_AGENT;
    } else {
      headers['User-Agent'] = USER_AGENT;
      headers['Api-User-Agent'] = USER_AGENT;
    }
    return headers;
  }

  function encodeWikiTitle(title) {
    return encodeURIComponent(
      String(title || '')
        .trim()
        .replace(/\s+/g, '_')
    );
  }

  function stripHtmlTags(raw) {
    return String(raw || '')
      .replace(/<[^>]*>/g, '')
      .replace(/&quot;/g, '"')
      .replace(/&#039;|&apos;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function cleanPlainText(raw) {
    return String(raw || '')
      .replace(/\r\n/g, '\n')
      .replace(/={2,}\s*(.*?)\s*={2,}/g, '$1')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  async function fetchJson(url, options = {}) {
    const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
    const retries = typeof options.retries === 'number' ? options.retries : 1;

    let lastError = null;

    for (let attempt = 0; attempt <= retries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const response = await fetch(url, {
          method: 'GET',
          headers: buildHeaders(),
          signal: controller.signal,
        });

        clearTimeout(timer);

        if (response.status === 404) {
          throw new WikipediaError(
            'NOT_FOUND',
            'No Wikipedia article was found for that topic.',
            404
          );
        }

        if (!response.ok) {
          // Retry transient 5xx / 429 errors once
          if ((response.status >= 500 || response.status === 429) && attempt < retries) {
            await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
            continue;
          }
          throw new WikipediaError(
            'HTTP_ERROR',
            `Wikipedia returned an error (HTTP ${response.status}). Please try again.`,
            response.status
          );
        }

        const data = await response.json();
        return data;
      } catch (err) {
        clearTimeout(timer);

        if (err instanceof WikipediaError) {
          if (err.code === 'NOT_FOUND' || attempt >= retries) throw err;
          lastError = err;
          continue;
        }

        if (err && err.name === 'AbortError') {
          lastError = new WikipediaError(
            'TIMEOUT',
            'The request to Wikipedia timed out. Check your connection and try again.'
          );
          if (attempt >= retries) throw lastError;
          continue;
        }

        lastError = new WikipediaError(
          'NETWORK_ERROR',
          'Could not reach Wikipedia. Check your internet connection and try again.'
        );
        if (attempt >= retries) throw lastError;
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
      }
    }

    throw lastError || new WikipediaError('NETWORK_ERROR', 'Unable to fetch from Wikipedia.');
  }

  /* -------------------------------------------------------------------
     1. SEARCH / RESOLVE TITLE (MediaWiki Action API)
     ------------------------------------------------------------------- */
  async function searchWikipedia(query, options = {}) {
    const cleaned = String(query || '').trim();
    if (!cleaned) {
      throw new WikipediaError('EMPTY_QUERY', 'Enter a word, phrase, or topic to search.');
    }

    const limit = Math.max(1, Math.min(20, options.limit || DEFAULT_SEARCH_LIMIT));
    const cacheKey = makeCacheKey(`search_${limit}`, cleaned);

    if (!options.bypassCache) {
      const cached = getCached(cacheKey);
      if (cached) return cached;
    }

    const url =
      `${ACTION_API_BASE}?action=query&list=search` +
      `&srsearch=${encodeURIComponent(cleaned)}` +
      `&srlimit=${limit}` +
      `&srinfo=suggestion` +
      `&format=json&origin=*`;

    const data = await fetchJson(url, options);
    const rawResults = data && data.query && Array.isArray(data.query.search)
      ? data.query.search
      : [];
    const suggestion =
      data && data.query && data.query.searchinfo && data.query.searchinfo.suggestion
        ? String(data.query.searchinfo.suggestion)
        : null;

    const results = rawResults.map((item) => ({
      title: String(item.title || '').trim(),
      pageId: typeof item.pageid === 'number' ? item.pageid : null,
      snippet: stripHtmlTags(item.snippet || ''),
      wordCount: typeof item.wordcount === 'number' ? item.wordcount : null,
    }));

    const payload = {
      query: cleaned,
      results,
      bestTitle: results.length > 0 ? results[0].title : null,
      suggestion,
    };

    setCached(cacheKey, payload);
    return payload;
  }

  /* -------------------------------------------------------------------
     2. SUMMARY FETCH (Wikimedia REST API v1)
     ------------------------------------------------------------------- */
  async function getArticleSummary(title, options = {}) {
    const cleaned = String(title || '').trim();
    if (!cleaned) {
      throw new WikipediaError('EMPTY_QUERY', 'Article title cannot be empty.');
    }

    const cacheKey = makeCacheKey('summary', cleaned);
    if (!options.bypassCache) {
      const cached = getCached(cacheKey);
      if (cached) return cached;
    }

    const encodedTitle = encodeWikiTitle(cleaned);
    const url = `${REST_SUMMARY_BASE}/${encodedTitle}`;
    const data = await fetchJson(url, options);

    if (!data || typeof data.title !== 'string') {
      throw new WikipediaError(
        'INVALID_RESPONSE',
        'Received an unexpected response from Wikipedia.'
      );
    }

    const canonicalUrl =
      (data.content_urls && data.content_urls.desktop && data.content_urls.desktop.page) ||
      `https://en.wikipedia.org/wiki/${encodeWikiTitle(data.title)}`;

    const isDisambiguation = data.type === 'disambiguation';

    const summary = {
      title: data.title,
      displayTitle: stripHtmlTags(data.displaytitle || data.title),
      description: data.description ? String(data.description).trim() : '',
      extract: data.extract ? String(data.extract).trim() : '',
      thumbnailUrl: (data.thumbnail && data.thumbnail.source) || null,
      originalImageUrl: (data.originalimage && data.originalimage.source) || null,
      pageUrl: canonicalUrl,
      pageId: typeof data.pageid === 'number' ? data.pageid : null,
      type: data.type || 'standard',
      isDisambiguation,
      disambiguationOptions: [],
    };

    // For disambiguation pages, attach clickable alternate article options
    if (isDisambiguation && !options.skipDisambiguationLookup) {
      try {
        const searchRes = await searchWikipedia(data.title, {
          limit: 8,
          timeoutMs: options.timeoutMs,
        });
        const normSelf = normalizeKey(data.title);
        summary.disambiguationOptions = searchRes.results
          .filter((item) => normalizeKey(item.title) !== normSelf)
          .slice(0, 6);
      } catch {
        // Leave empty if secondary lookup fails; summary extract still renders cleanly
      }
    }

    setCached(cacheKey, summary);
    // Also cache under canonical title if redirected/normalized
    const canonicalKey = makeCacheKey('summary', summary.title);
    if (canonicalKey !== cacheKey) {
      setCached(canonicalKey, summary);
    }

    return summary;
  }

  /* -------------------------------------------------------------------
     3. FULL PLAIN-TEXT FETCH (MediaWiki Action API)
     ------------------------------------------------------------------- */
  async function getFullArticleText(title, options = {}) {
    const cleaned = String(title || '').trim();
    if (!cleaned) {
      throw new WikipediaError('EMPTY_QUERY', 'Article title cannot be empty.');
    }

    const cacheKey = makeCacheKey('full', cleaned);
    if (!options.bypassCache) {
      const cached = getCached(cacheKey);
      if (cached) return cached;
    }

    const url =
      `${ACTION_API_BASE}?action=query&prop=extracts` +
      `&explaintext=1&exsectionformat=plain&redirects=1` +
      `&titles=${encodeURIComponent(cleaned)}` +
      `&format=json&origin=*`;

    const data = await fetchJson(url, options);
    const pagesObj = data && data.query && data.query.pages;
    if (!pagesObj || typeof pagesObj !== 'object') {
      throw new WikipediaError(
        'INVALID_RESPONSE',
        'Received an unexpected response from Wikipedia.'
      );
    }

    const pages = Object.values(pagesObj);
    const page = pages[0];
    if (!page || page.missing === '' || page.missing === true || page.pageid === -1) {
      throw new WikipediaError(
        'NOT_FOUND',
        `Could not find full text for "${cleaned}".`,
        404
      );
    }

    const extract = cleanPlainText(page.extract || '');
    const paragraphs = extract
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean);

    const words = extract ? extract.split(/\s+/).filter(Boolean).length : 0;
    const readingMinutes = Math.max(1, Math.round(words / 220));

    const result = {
      title: String(page.title || cleaned),
      pageId: typeof page.pageid === 'number' ? page.pageid : null,
      extract,
      paragraphs,
      wordCount: words,
      readingMinutes,
    };

    setCached(cacheKey, result);
    const canonicalKey = makeCacheKey('full', result.title);
    if (canonicalKey !== cacheKey) {
      setCached(canonicalKey, result);
    }

    return result;
  }

  /* -------------------------------------------------------------------
     4. CONVENIENCE ORCHESTRATOR (Search -> Best Title -> Summary)
     ------------------------------------------------------------------- */
  async function lookupWikipedia(query, options = {}) {
    const search = await searchWikipedia(query, options);
    if (!search.bestTitle) {
      return {
        query: search.query,
        search,
        summary: null,
        message: search.suggestion
          ? `No exact match found. Did you mean "${search.suggestion}"?`
          : `No Wikipedia articles found for "${search.query}".`,
      };
    }

    try {
      const summary = await getArticleSummary(search.bestTitle, options);
      return {
        query: search.query,
        search,
        summary,
        message: null,
      };
    } catch (err) {
      // Fallback: if the top search result somehow 404s, try the next result
      if (err instanceof WikipediaError && err.code === 'NOT_FOUND' && search.results.length > 1) {
        const fallbackTitle = search.results[1].title;
        const summary = await getArticleSummary(fallbackTitle, options);
        return { query: search.query, search, summary, message: null };
      }
      throw err;
    }
  }

  return {
    USER_AGENT,
    ACTION_API_BASE,
    REST_SUMMARY_BASE,
    WikipediaError,
    searchWikipedia,
    getArticleSummary,
    getFullArticleText,
    lookupWikipedia,
    clearWikipediaCache,
    getWikipediaCacheStats,
  };
});
