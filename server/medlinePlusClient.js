/* =====================================================================
   CURIO — MedlinePlus Web Service Client (U.S. National Library of Medicine)
   No API key required.
   Endpoint: https://wsearch.nlm.nih.gov/ws/query?db=healthTopics&term=<term>&retmax=10
   Includes:
     - fast-xml-parser XML-to-JSON parsing
     - HTML highlight tag stripping & safe allowlist sanitization
     - 12-hour in-memory TTL cache
     - Sliding-window rate-limit protection (max 85 requests/minute to NLM)
   ===================================================================== */

'use strict';

const { XMLParser } = require('fast-xml-parser');
const { sanitizeHtml, stripHtml, safeHttpUrl } = require('./nhsParser');

const MEDLINEPLUS_BASE_URL = 'https://wsearch.nlm.nih.gov/ws/query';
const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const RATE_LIMIT_MAX_REQUESTS = 85;        // NLM guideline: max 85 req/min
const RATE_LIMIT_WINDOW_MS = 60 * 1000;    // 1 minute
const REQUEST_TIMEOUT_MS = 12000;

const cache = new Map();
const requestTimestamps = [];

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  processEntities: true,
});

class MedlinePlusError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'MedlinePlusError';
    this.status = status;
    this.code = code;
  }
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
  requestTimestamps.length = 0;
}

function pruneRateWindow(now) {
  while (requestTimestamps.length > 0 && now - requestTimestamps[0] >= RATE_LIMIT_WINDOW_MS) {
    requestTimestamps.shift();
  }
}

function consumeRateLimitSlot() {
  const now = Date.now();
  pruneRateWindow(now);
  if (requestTimestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = requestTimestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - (now - oldest)) / 1000));
    throw new MedlinePlusError(
      429,
      'RATE_LIMITED',
      `MedlinePlus rate limit reached (max 85 requests/minute). Please wait ${retryAfterSec}s and try again.`
    );
  }
  requestTimestamps.push(now);
}

function getStats() {
  const now = Date.now();
  pruneRateWindow(now);
  let activeCache = 0;
  for (const [k, entry] of cache.entries()) {
    if (entry.expiresAt > now) activeCache++;
    else cache.delete(k);
  }
  return {
    cacheSize: activeCache,
    ttlHours: 12,
    requestsLastMinute: requestTimestamps.length,
    rateLimitPerMinute: RATE_LIMIT_MAX_REQUESTS,
  };
}

/**
 * Removes MedlinePlus search-term highlight wrappers (<span class="qt0">...</span>)
 * while keeping the highlighted words intact.
 */
function unwrapHighlightSpans(html) {
  return String(html || '').replace(
    /<span\s+class=(?:"qt\d+"|'qt\d+'|qt\d+)[^>]*>([\s\S]*?)<\/span>/gi,
    '$1'
  );
}

/**
 * MedlinePlus FullSummary sometimes places bare heading text directly before <p>/<ul>/<ol>
 * (e.g. "What is asthma?<p>Asthma is a...</p>"). Promoting those short labels to <h3>
 * makes the reading environment much clearer without altering content.
 */
function formatMedlineSummaryHtml(rawSummary) {
  let clean = unwrapHighlightSpans(rawSummary);
  clean = clean.replace(
    /(^|<\/(?:p|ul|ol|div|h3|h4)>)\s*([^<>]{2,90}?)\s*(?=<(?:p|ul|ol)\b)/gi,
    (match, prefix, headingText) => {
      const trimmed = headingText.trim();
      if (!trimmed) return prefix;
      return `${prefix}<h3>${trimmed}</h3>`;
    }
  );
  return sanitizeHtml(clean);
}

function toArray(value) {
  if (Array.isArray(value)) return value;
  if (value === undefined || value === null) return [];
  return [value];
}

function extractTextValue(node) {
  if (typeof node === 'string') return node;
  if (node && typeof node === 'object' && typeof node['#text'] === 'string') {
    return node['#text'];
  }
  return '';
}

/**
 * Parses raw MedlinePlus XML response into clean JSON objects.
 */
function parseMedlinePlusXml(xmlString) {
  if (!xmlString || typeof xmlString !== 'string') {
    return { total: 0, results: [] };
  }

  let parsed;
  try {
    parsed = xmlParser.parse(xmlString);
  } catch {
    throw new MedlinePlusError(
      502,
      'XML_PARSE_ERROR',
      'Received malformed XML from MedlinePlus. Please try again.'
    );
  }

  const root = parsed && parsed.nlmSearchResult;
  if (!root || typeof root !== 'object') {
    return { total: 0, results: [] };
  }

  const total = Number(root.count) || 0;
  const rawDocs = toArray(root.list && root.list.document);
  const results = [];

  for (const doc of rawDocs) {
    if (!doc || typeof doc !== 'object') continue;
    const url = safeHttpUrl(doc['@_url']);
    const contents = toArray(doc.content);

    let title = '';
    let summaryHtml = '';
    let summaryText = '';
    const altTitles = [];
    const altSeen = new Set();
    const groupNames = [];
    const groupSeen = new Set();

    for (const field of contents) {
      if (!field || typeof field !== 'object') continue;
      const name = String(field['@_name'] || '').trim();
      const rawValue = extractTextValue(field);
      if (!rawValue) continue;

      if (name === 'title' && !title) {
        title = stripHtml(unwrapHighlightSpans(rawValue));
      } else if (name === 'FullSummary' && !summaryHtml) {
        summaryHtml = formatMedlineSummaryHtml(rawValue);
        summaryText = stripHtml(unwrapHighlightSpans(rawValue));
      } else if (name === 'altTitle') {
        const cleanAlt = stripHtml(unwrapHighlightSpans(rawValue));
        const key = cleanAlt.toLowerCase();
        if (cleanAlt && !altSeen.has(key)) {
          altSeen.add(key);
          altTitles.push(cleanAlt);
        }
      } else if (name === 'groupName') {
        const cleanGroup = stripHtml(unwrapHighlightSpans(rawValue));
        const key = cleanGroup.toLowerCase();
        if (cleanGroup && !groupSeen.has(key)) {
          groupSeen.add(key);
          groupNames.push(cleanGroup);
        }
      }
    }

    if (!title && !url) continue;

    results.push({
      title: title || 'Untitled health topic',
      summary: summaryHtml,
      summaryText,
      altTitles,
      groupName: groupNames.join(', '),
      url,
      attribution: {
        text: 'Information from MedlinePlus, U.S. National Library of Medicine',
        url,
      },
    });
  }

  return { total, results };
}

/**
 * Searches MedlinePlus healthTopics web service with caching and rate-limiting.
 */
async function searchMedlinePlus(query, options = {}) {
  const cleaned = String(query || '').trim();
  if (!cleaned) {
    return { query: '', total: 0, results: [], cached: true };
  }

  const retmax = Math.max(1, Math.min(20, Number(options.retmax) || 10));
  const cacheKey = `mpl:${retmax}:${cleaned.toLowerCase()}`;
  const cached = getCached(cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  consumeRateLimitSlot();

  const endpoint =
    `${MEDLINEPLUS_BASE_URL}?db=healthTopics` +
    `&term=${encodeURIComponent(cleaned)}` +
    `&retmax=${retmax}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Accept: 'application/xml, text/xml;q=0.9, */*;q=0.8',
      },
      signal: controller.signal,
    });

    clearTimeout(timer);

    if (response.status === 429) {
      throw new MedlinePlusError(
        429,
        'RATE_LIMITED',
        'MedlinePlus rate limit reached. Please wait a moment and try again.'
      );
    }

    if (!response.ok) {
      throw new MedlinePlusError(
        response.status,
        'HTTP_ERROR',
        `MedlinePlus returned HTTP ${response.status}. Please try again.`
      );
    }

    const xml = await response.text();
    const parsed = parseMedlinePlusXml(xml);
    const payload = {
      query: cleaned,
      total: parsed.total,
      results: parsed.results,
    };

    setCached(cacheKey, payload);
    return { ...payload, cached: false };
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof MedlinePlusError) throw err;

    if (err && err.name === 'AbortError') {
      throw new MedlinePlusError(
        504,
        'TIMEOUT',
        'The request to MedlinePlus timed out. Please try again.'
      );
    }

    throw new MedlinePlusError(
      502,
      'NETWORK_ERROR',
      'Could not reach MedlinePlus. Check your internet connection and try again.'
    );
  }
}

module.exports = {
  MEDLINEPLUS_BASE_URL,
  RATE_LIMIT_MAX_REQUESTS,
  MedlinePlusError,
  parseMedlinePlusXml,
  searchMedlinePlus,
  clearCache,
  getStats,
  consumeRateLimitSlot,
};
