/* =====================================================================
   CURIO — NHS Website Content API v2 Client
   Runs ONLY on the backend so NHS_API_KEY is never exposed in browsers.
   Includes:
     - 12-hour in-memory TTL cache to stay well within NHS rate limits
     - Clear error handling for missing API key, 401/403, 404, and timeouts
     - Automatic Schema.org JSON parsing via nhsParser.js
   ===================================================================== */

'use strict';

const { parseIndexResponse, parseArticleResponse } = require('./nhsParser');

const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const REQUEST_TIMEOUT_MS = 12000;
const cache = new Map();

class NhsApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'NhsApiError';
    this.status = status;
    this.code = code;
  }
}

function getConfig() {
  const baseUrl = String(process.env.NHS_API_BASE_URL || 'https://api.service.nhs.uk/nhs-website-content')
    .trim()
    .replace(/\/+$/, '');
  const apiKey = String(process.env.NHS_API_KEY || '').trim();
  return { baseUrl, apiKey };
}

function isApiKeyConfigured() {
  const { apiKey } = getConfig();
  return Boolean(apiKey && apiKey !== 'PASTE_MY_NHS_API_KEY_HERE');
}

function getCached(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function setCached(key, value) {
  cache.set(key, {
    value,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

function clearCache() {
  cache.clear();
}

function getCacheStats() {
  const now = Date.now();
  let active = 0;
  for (const [k, entry] of cache.entries()) {
    if (entry.expiresAt > now) active++;
    else cache.delete(k);
  }
  return { size: active, ttlHours: 12 };
}

/**
 * Performs a single authenticated GET request to the NHS Website Content API v2.
 */
async function nhsFetchJson(apiPath) {
  const { baseUrl, apiKey } = getConfig();

  if (!apiKey || apiKey === 'PASTE_MY_NHS_API_KEY_HERE') {
    throw new NhsApiError(
      503,
      'MISSING_API_KEY',
      'NHS_API_KEY is not set yet. Paste your key into the root .env file, confirm "NHS Website Content API v2" is added under Connected APIs in the NHS Developer Portal, and restart the server.'
    );
  }

  const normalizedPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  const url = `${baseUrl}${normalizedPath}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        apikey: apiKey,
      },
      signal: controller.signal,
    });

    clearTimeout(timer);

    if (response.status === 401 || response.status === 403) {
      let detail = '';
      try {
        const errBody = await response.json();
        if (errBody && errBody.error_description) {
          detail = ` (${errBody.error_description})`;
        }
      } catch {
        // Ignore non-JSON error body
      }
      throw new NhsApiError(
        response.status,
        'UNAUTHORIZED',
        `Access denied by NHS API (HTTP ${response.status})${detail}. Double-check NHS_API_KEY in .env and make sure "NHS Website Content API v2" is added under Connected APIs for your app in the NHS Developer Portal.`
      );
    }

    if (response.status === 404) {
      throw new NhsApiError(404, 'NOT_FOUND', 'Medical topic not found');
    }

    if (response.status === 429) {
      throw new NhsApiError(
        429,
        'RATE_LIMITED',
        'NHS API rate limit reached. Please wait a moment and try again.'
      );
    }

    if (!response.ok) {
      throw new NhsApiError(
        response.status,
        'HTTP_ERROR',
        `NHS API returned HTTP ${response.status}. Please check NHS_API_BASE_URL in .env (some NHS Developer Portal environments use https://api.service.nhs.uk/nhs-website-content) and try again.`
      );
    }

    return await response.json();
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof NhsApiError) throw err;

    if (err && err.name === 'AbortError') {
      throw new NhsApiError(
        504,
        'TIMEOUT',
        'The request to the NHS API timed out. Please try again.'
      );
    }

    const code = err && err.cause && err.cause.code ? ` (${err.cause.code})` : '';
    console.error(`[Curio NHS Proxy] Network error fetching ${url}${code}:`, err && err.message);
    throw new NhsApiError(
      502,
      'NETWORK_ERROR',
      `Could not reach the NHS API${code}. Check your internet connection and NHS_API_BASE_URL in .env.`
    );
  }
}

/**
 * Validates and sanitizes an A-Z letter parameter.
 */
function normalizeLetter(letter) {
  const cleaned = String(letter || 'a').trim().toLowerCase();
  if (!/^[a-z]$/.test(cleaned)) {
    throw new NhsApiError(400, 'INVALID_LETTER', 'Parameter "letter" must be a single letter from a to z.');
  }
  return cleaned;
}

/**
 * Validates a URL slug (only lowercase letters, digits, hyphens).
 */
function normalizeSlug(slug) {
  const cleaned = String(slug || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (!cleaned) {
    throw new NhsApiError(400, 'INVALID_SLUG', 'A valid medical topic slug is required.');
  }
  return cleaned;
}

/**
 * GET /conditions/?category=<letter>
 */
async function getConditionsByLetter(letter = 'a') {
  const l = normalizeLetter(letter);
  const cacheKey = `conditions:${l}`;
  const cached = getCached(cacheKey);
  if (cached) return { ...cached, cached: true };

  const raw = await nhsFetchJson(`/conditions/?category=${l}`);
  const parsed = parseIndexResponse(raw, 'conditions');
  const result = { letter: l, ...parsed };
  setCached(cacheKey, result);
  return { ...result, cached: false };
}

/**
 * GET /conditions/<slug>/ (also supports /symptoms/<slug>/ and /tests-and-treatments/<slug>/)
 */
async function getTopicDetail(slug, category = 'conditions') {
  const s = normalizeSlug(slug);
  const allowedCategories = new Set(['conditions', 'symptoms', 'tests-and-treatments']);
  const cat = allowedCategories.has(category) ? category : 'conditions';

  const cacheKey = `detail:${cat}:${s}`;
  const cached = getCached(cacheKey);
  if (cached) return { ...cached, cached: true };

  const raw = await nhsFetchJson(`/${cat}/${encodeURIComponent(s)}/`);
  const parsed = parseArticleResponse(raw, s);
  if (!parsed) {
    throw new NhsApiError(404, 'NOT_FOUND', 'Medical topic not found');
  }
  parsed.category = cat;
  setCached(cacheKey, parsed);
  return { ...parsed, cached: false };
}

/**
 * GET /symptoms/
 */
async function getSymptoms() {
  const cacheKey = 'symptoms:all';
  const cached = getCached(cacheKey);
  if (cached) return { ...cached, cached: true };

  const raw = await nhsFetchJson('/symptoms/');
  const parsed = parseIndexResponse(raw, 'symptoms');
  setCached(cacheKey, parsed);
  return { ...parsed, cached: false };
}

/**
 * GET /tests-and-treatments/
 */
async function getTreatments() {
  const cacheKey = 'treatments:all';
  const cached = getCached(cacheKey);
  if (cached) return { ...cached, cached: true };

  const raw = await nhsFetchJson('/tests-and-treatments/');
  const parsed = parseIndexResponse(raw, 'tests-and-treatments');
  setCached(cacheKey, parsed);
  return { ...parsed, cached: false };
}

/**
 * Searches across cached A-Z conditions, symptoms, and treatments.
 * When a term starts with a letter that hasn't been cached yet, fetches
 * that letter's conditions list (plus symptoms & treatments indexes) on demand.
 */
async function searchMedical(query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) {
    return { query: '', results: [], cached: true };
  }

  const cacheKey = `search:${q}`;
  const cached = getCached(cacheKey);
  if (cached) return { ...cached, cached: true };

  const firstLetter = /^[a-z]/.test(q) ? q[0] : null;
  const fetches = [];

  if (firstLetter && !getCached(`conditions:${firstLetter}`)) {
    fetches.push(getConditionsByLetter(firstLetter).catch(() => null));
  }
  if (!getCached('symptoms:all')) {
    fetches.push(getSymptoms().catch(() => null));
  }
  if (!getCached('treatments:all')) {
    fetches.push(getTreatments().catch(() => null));
  }

  if (fetches.length > 0) {
    const settled = await Promise.all(fetches);
    // If all fetches failed AND we have zero cached lists, surface the real error
    const hasAnyCachedList = Array.from(cache.keys()).some(
      (k) => k.startsWith('conditions:') || k === 'symptoms:all' || k === 'treatments:all'
    );
    if (!hasAnyCachedList && settled.every((item) => item === null)) {
      // Re-run one call to surface the authentic NHS error (e.g. missing API key / 401)
      await getConditionsByLetter(firstLetter || 'a');
    }
  }

  // Gather all cached items across conditions, symptoms, and treatments
  const seen = new Set();
  const pool = [];
  for (const [key, entry] of cache.entries()) {
    if (
      key.startsWith('conditions:') ||
      key === 'symptoms:all' ||
      key === 'treatments:all'
    ) {
      const items = (entry.value && entry.value.items) || [];
      for (const item of items) {
        const dedupeKey = `${item.category}:${item.slug}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        pool.push(item);
      }
    }
  }

  // Rank exact / prefix / substring matches clearly
  const scored = [];
  for (const item of pool) {
    const nameLower = item.name.toLowerCase();
    const descLower = (item.description || '').toLowerCase();
    let score = 0;

    if (nameLower === q) score = 100;
    else if (nameLower.startsWith(q)) score = 80;
    else if (nameLower.includes(q)) score = 60;
    else if (descLower.includes(q)) score = 30;

    if (score > 0) {
      scored.push({ score, item });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name));
  const results = scored.slice(0, 30).map((entry) => entry.item);

  const payload = { query: query.trim(), results };
  setCached(cacheKey, payload);
  return { ...payload, cached: false };
}

module.exports = {
  NhsApiError,
  isApiKeyConfigured,
  getConditionsByLetter,
  getTopicDetail,
  getSymptoms,
  getTreatments,
  searchMedical,
  clearCache,
  getCacheStats,
};
