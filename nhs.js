/* =====================================================================
   CURIO — Frontend NHS Medical Lookup Client
   Talks ONLY to our local/backend proxy (/api/medical/*).
   Never stores or sends NHS_API_KEY in browser code.
   ===================================================================== */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CurioNhs = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Optional hosted backend URL (e.g. "https://curio-api.onrender.com") when frontend
  // is deployed separately on Netlify. Leave empty for same-origin local dev.
  const HOSTED_BACKEND_URL = '';

  function getApiBase() {
    const envUrl =
      (typeof window !== 'undefined' &&
        window.__CURIO_ENV__ &&
        window.__CURIO_ENV__.apiBaseUrl) ||
      HOSTED_BACKEND_URL ||
      '';
    const clean = String(envUrl).trim().replace(/\/+$/, '');
    return clean ? `${clean}/api/medical` : '/api/medical';
  }

  class NhsClientError extends Error {
    constructor(status, code, message) {
      super(message);
      this.name = 'NhsClientError';
      this.status = status;
      this.code = code;
    }
  }

  async function requestJson(path) {
    const apiBase = getApiBase();
    let response;
    try {
      response = await fetch(`${apiBase}${path}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
    } catch {
      throw new NhsClientError(
        0,
        'BACKEND_OFFLINE',
        'Cannot reach the Curio backend server. Make sure the backend is running (or set your Render URL).'
      );
    }

    const body = await response.json().catch(() => null);

    if (!response.ok) {
      throw new NhsClientError(
        response.status,
        (body && body.code) || 'HTTP_ERROR',
        (body && body.error) ||
          (response.status === 404
            ? 'Medical topic not found'
            : `Request failed (HTTP ${response.status}).`)
      );
    }

    return body;
  }

  function fetchHealth() {
    return requestJson('/health');
  }

  function fetchConditionsByLetter(letter = 'a') {
    const clean = encodeURIComponent(String(letter || 'a').toLowerCase());
    return requestJson(`/conditions?letter=${clean}`);
  }

  function fetchTopicDetail(slug, category = 'conditions') {
    const cleanSlug = encodeURIComponent(String(slug || '').trim());
    const cleanCat = encodeURIComponent(String(category || 'conditions').trim());
    return requestJson(`/conditions/${cleanSlug}?category=${cleanCat}`);
  }

  function fetchSymptoms() {
    return requestJson('/symptoms');
  }

  function fetchTreatments() {
    return requestJson('/treatments');
  }

  function searchMedical(query) {
    const clean = encodeURIComponent(String(query || '').trim());
    return requestJson(`/search?q=${clean}`);
  }

  function searchMedlinePlus(query, retmax = 10) {
    const clean = encodeURIComponent(String(query || '').trim());
    const limit = encodeURIComponent(String(retmax));
    return requestJson(`/medlineplus/search?q=${clean}&retmax=${limit}`);
  }

  /**
   * Safely converts sanitized HTML into real DOM nodes using an explicit allowlist.
   * Ensures no unsafe tags, event handlers, or javascript: URLs can ever execute.
   */
  const SAFE_TAGS = new Set([
    'P', 'BR', 'UL', 'OL', 'LI', 'STRONG', 'B', 'EM', 'I', 'H3', 'H4', 'A', 'DIV', 'SPAN',
  ]);

  function sanitizeNodeInto(sourceNode, targetParent, doc) {
    sourceNode.childNodes.forEach((child) => {
      if (child.nodeType === 3) {
        targetParent.appendChild(doc.createTextNode(child.nodeValue || ''));
        return;
      }
      if (child.nodeType !== 1) return;

      const tag = child.tagName.toUpperCase();
      if (!SAFE_TAGS.has(tag)) {
        // Unwrap disallowed elements while keeping safe text children
        sanitizeNodeInto(child, targetParent, doc);
        return;
      }

      const el = doc.createElement(tag.toLowerCase());
      if (tag === 'A') {
        const href = child.getAttribute('href') || '';
        try {
          const parsed = new URL(href);
          if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            el.setAttribute('href', parsed.toString());
            el.setAttribute('target', '_blank');
            el.setAttribute('rel', 'noopener noreferrer');
          }
        } catch {
          // Leave link inert if URL is invalid
        }
      }

      if (tag !== 'BR') {
        sanitizeNodeInto(child, el, doc);
      }
      targetParent.appendChild(el);
    });
  }

  function appendSafeHtml(container, htmlString) {
    if (!container || !htmlString) return;
    const parser = new DOMParser();
    const parsedDoc = parser.parseFromString(String(htmlString), 'text/html');
    sanitizeNodeInto(parsedDoc.body, container, container.ownerDocument || document);
  }

  return {
    NhsClientError,
    fetchHealth,
    fetchConditionsByLetter,
    fetchTopicDetail,
    fetchSymptoms,
    fetchTreatments,
    searchMedical,
    searchMedlinePlus,
    appendSafeHtml,
  };
});
