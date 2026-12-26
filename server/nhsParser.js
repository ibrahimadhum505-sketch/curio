/* =====================================================================
   CURIO — NHS Website Content API v2 Schema.org Parser & HTML Sanitizer
   Safely converts raw NHS JSON responses into clean, structured objects
   for the frontend reader without risking XSS or broken HTML.
   ===================================================================== */

'use strict';

const ALLOWED_TAGS = new Set([
  'p',
  'br',
  'ul',
  'ol',
  'li',
  'strong',
  'b',
  'em',
  'i',
  'h3',
  'h4',
  'a',
  'div',
  'span',
]);

/**
 * Escapes plain text so it is safe to embed inside HTML text nodes.
 */
function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Decodes common HTML entities and strips all tags for plain-text excerpts.
 */
function stripHtml(raw) {
  return String(raw || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|div|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * Validates that a link URL uses http/https only (blocks javascript:, data:, etc.).
 */
function safeHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/')) {
    return `https://www.nhs.uk${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Extracts a clean condition/symptom/treatment slug and category from an NHS URL.
 * Example: "https://api.service.nhs.uk/nhs-website-content/conditions/asthma/"
 *   -> { slug: "asthma", category: "conditions" }
 */
function extractSlugInfo(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return { slug: null, category: 'conditions' };
  const match = rawUrl.match(/\/(conditions|symptoms|tests-and-treatments)\/([^/?#]+)\/?/i);
  if (match) {
    return {
      category: match[1].toLowerCase(),
      slug: match[2].toLowerCase(),
    };
  }
  const parts = rawUrl.replace(/\/+$/, '').split('/').filter(Boolean);
  const last = parts[parts.length - 1] || null;
  return {
    slug: last ? last.toLowerCase() : null,
    category: 'conditions',
  };
}

/**
 * Allowlist-based HTML sanitizer for NHS `text` and `description` snippets.
 * Strips dangerous elements/attributes (<script>, <iframe>, event handlers,
 * inline styles, javascript: URLs) while preserving readable formatting tags.
 */
function sanitizeHtml(rawHtml) {
  if (!rawHtml || typeof rawHtml !== 'string') return '';

  // Remove script/style/iframe/object/embed blocks entirely before tag pass
  let cleaned = rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<(object|embed|svg|math|form|input|button)[\s\S]*?<\/\1>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  // Rewrite every remaining tag strictly against our allowlist
  cleaned = cleaned.replace(/<\/?([a-zA-Z0-9-]+)([^>]*)>/g, (match, rawTag, attrs) => {
    const tag = rawTag.toLowerCase();
    const isClosing = match.startsWith('</');

    if (!ALLOWED_TAGS.has(tag)) {
      return '';
    }

    if (isClosing) {
      return `</${tag}>`;
    }

    if (tag === 'br') {
      return '<br>';
    }

    if (tag === 'a') {
      const hrefMatch = attrs.match(/href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const rawHref = hrefMatch ? (hrefMatch[1] || hrefMatch[2] || hrefMatch[3] || '') : '';
      const validHref = safeHttpUrl(rawHref);
      if (!validHref) return '<span>';
      return `<a href="${escapeHtml(validHref)}" target="_blank" rel="noopener noreferrer">`;
    }

    return `<${tag}>`;
  });

  return cleaned.trim();
}

/**
 * Detects urgent/emergency callout sections (e.g. "When to get medical help",
 * "Call 999", "Urgent advice") so the UI can highlight them clearly.
 */
function isUrgentSection(heading, text, node) {
  const haystack = `${heading || ''} ${text || ''}`.toLowerCase();
  const role = String((node && (node.name || node.alternateName)) || '').toLowerCase();
  return (
    role.includes('callout') ||
    role.includes('warning') ||
    haystack.includes('when to get medical help') ||
    haystack.includes('get urgent') ||
    haystack.includes('call 999') ||
    haystack.includes('call 111') ||
    haystack.includes('immediate action') ||
    haystack.includes('emergency')
  );
}

/**
 * Normalizes a human-readable section heading from NHS JSON fields.
 */
function normalizeHeading(node, fallback = '') {
  const headline = node && typeof node.headline === 'string' ? node.headline.trim() : '';
  const name = node && typeof node.name === 'string' ? node.name.trim() : '';

  // NHS sometimes uses generic technical names like "section heading" or "markdown"
  const candidate = headline || name || fallback;
  if (!candidate) return '';
  const clean = candidate.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(markdown|html|text|section heading|section|reveal|callout|primary care|non-urgent|urgent)$/i.test(clean)) {
    return '';
  }
  return clean;
}

/**
 * Parses an NHS index / listing JSON response (Conditions A-Z, Symptoms, Treatments).
 */
function parseIndexResponse(data, defaultCategory = 'conditions') {
  if (!data || typeof data !== 'object') {
    return { title: '', description: '', items: [], sourceUrl: null };
  }

  const rawItems = [];
  const collectLinks = (list) => {
    if (!Array.isArray(list)) return;
    for (const entry of list) {
      if (!entry || typeof entry !== 'object') continue;
      const entryUrl = safeHttpUrl(entry.url || entry['@id']);
      const name = typeof entry.name === 'string'
        ? entry.name.trim()
        : (typeof entry.headline === 'string' ? entry.headline.trim() : '');

      if (name && entryUrl) {
        const info = extractSlugInfo(entryUrl);
        rawItems.push({
          name,
          slug: info.slug || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
          category: info.category || defaultCategory,
          description: stripHtml(entry.description || ''),
          url: entryUrl,
        });
      }

      // Some NHS index responses nest items inside hasPart / mainEntityOfPage
      if (Array.isArray(entry.hasPart)) collectLinks(entry.hasPart);
      if (Array.isArray(entry.significantLink)) collectLinks(entry.significantLink);
    }
  };

  collectLinks(data.significantLink);
  if (rawItems.length === 0) collectLinks(data.hasPart);
  if (rawItems.length === 0) collectLinks(data.mainEntityOfPage);
  if (rawItems.length === 0 && Array.isArray(data.itemListElement)) {
    collectLinks(
      data.itemListElement.map((el) => (el && el.item ? el.item : el))
    );
  }

  // Deduplicate by category + slug (case-insensitive)
  const seen = new Set();
  const items = [];
  for (const item of rawItems) {
    const key = `${item.category}:${item.slug || item.name.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(item);
  }

  items.sort((a, b) => a.name.localeCompare(b.name));

  return {
    title: typeof data.name === 'string' ? data.name.trim() : '',
    description: stripHtml(data.description || ''),
    sourceUrl: safeHttpUrl(data.url),
    items,
  };
}

/**
 * Recursively extracts readable sections from NHS `mainEntityOfPage` and `hasPart`.
 */
function extractSectionsFromNode(node, sections, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 5) return;

  const heading = normalizeHeading(node);
  const rawText = typeof node.text === 'string'
    ? node.text
    : (typeof node.description === 'string' && !node.mainEntityOfPage && !node.hasPart ? node.description : '');

  const sanitizedHtml = sanitizeHtml(rawText);
  const plainText = stripHtml(sanitizedHtml);

  const childParts = [];
  if (Array.isArray(node.hasPart)) childParts.push(...node.hasPart);
  if (Array.isArray(node.mainEntityOfPage)) childParts.push(...node.mainEntityOfPage);

  // If this node holds actual body text, record it as a section
  if (plainText.length > 0) {
    const effectiveHeading =
      heading ||
      (sections.length === 0 ? 'Overview' : '');

    sections.push({
      heading: effectiveHeading,
      html: sanitizedHtml,
      text: plainText,
      isUrgent: isUrgentSection(effectiveHeading, plainText, node),
    });
  } else if (heading && childParts.length > 0 && depth <= 2) {
    // Emit a grouping heading only if it represents a meaningful section title
    const isGeneric = /^(overview|section|content|main)$/i.test(heading);
    if (!isGeneric) {
      sections.push({
        heading,
        html: '',
        text: '',
        isUrgent: isUrgentSection(heading, '', node),
      });
    }
  }

  // Recurse into nested parts
  for (const child of childParts) {
    extractSectionsFromNode(child, sections, depth + 1);
  }
}

/**
 * Extracts related links from NHS `relatedLink` / `significantLink` arrays.
 */
function extractRelatedLinks(data) {
  const candidates = [];
  if (Array.isArray(data.relatedLink)) candidates.push(...data.relatedLink);
  if (Array.isArray(data.significantLink)) candidates.push(...data.significantLink);

  const seen = new Set();
  const links = [];

  for (const item of candidates) {
    if (!item) continue;
    const rawUrl = typeof item === 'string' ? item : item.url;
    const url = safeHttpUrl(rawUrl);
    if (!url || seen.has(url)) continue;
    seen.add(url);

    const label =
      typeof item === 'object' && typeof item.name === 'string' && item.name.trim()
        ? item.name.trim()
        : extractSlugInfo(url).slug?.replace(/-/g, ' ') || url;

    const info = extractSlugInfo(url);
    const isInternalNhsTopic =
      /nhs\.uk/i.test(url) &&
      ['conditions', 'symptoms', 'tests-and-treatments'].includes(info.category) &&
      Boolean(info.slug);

    links.push({
      name: label,
      url,
      slug: isInternalNhsTopic ? info.slug : null,
      category: isInternalNhsTopic ? info.category : null,
    });
  }

  return links.slice(0, 12);
}

function toPublicNhsWebUrl(rawUrl, fallbackSlug = '') {
  const url = safeHttpUrl(rawUrl);
  if (url) {
    return url.replace(
      /^https?:\/\/(?:sandbox\.|int\.)?api\.service\.nhs\.uk\/nhs-website-content/i,
      'https://www.nhs.uk'
    );
  }
  return fallbackSlug
    ? `https://www.nhs.uk/conditions/${encodeURIComponent(fallbackSlug)}/`
    : 'https://www.nhs.uk/';
}

/**
 * Parses a full NHS Condition / Symptom / Treatment detail JSON payload.
 */
function parseArticleResponse(data, fallbackSlug = '') {
  if (!data || typeof data !== 'object') {
    return null;
  }

  const title = typeof data.name === 'string' && data.name.trim()
    ? data.name.trim()
    : fallbackSlug.replace(/-/g, ' ');
  const description = stripHtml(data.description || '');
  const descriptionHtml = sanitizeHtml(data.description || '');
  const sourceUrl = toPublicNhsWebUrl(data.url, fallbackSlug);

  const sections = [];

  if (Array.isArray(data.mainEntityOfPage)) {
    for (const entity of data.mainEntityOfPage) {
      extractSectionsFromNode(entity, sections, 0);
    }
  } else if (data.mainEntityOfPage && typeof data.mainEntityOfPage === 'object') {
    extractSectionsFromNode(data.mainEntityOfPage, sections, 0);
  }

  if (Array.isArray(data.hasPart)) {
    for (const part of data.hasPart) {
      extractSectionsFromNode(part, sections, 0);
    }
  }

  // Merge consecutive empty-body heading stubs into the next section if missing a heading
  const cleanedSections = [];
  for (let i = 0; i < sections.length; i++) {
    const curr = sections[i];
    if (!curr.text && i + 1 < sections.length && !sections[i + 1].heading) {
      sections[i + 1].heading = curr.heading;
      sections[i + 1].isUrgent = sections[i + 1].isUrgent || curr.isUrgent;
      continue;
    }
    if (curr.text || curr.heading) {
      cleanedSections.push(curr);
    }
  }

  return {
    title,
    slug: fallbackSlug || extractSlugInfo(sourceUrl).slug || '',
    description,
    descriptionHtml,
    url: sourceUrl,
    lastUpdated: data.dateModified || data.lastReviewed || null,
    sections: cleanedSections,
    relatedLinks: extractRelatedLinks(data),
    attribution: {
      text: 'Information from the NHS website',
      url: sourceUrl,
    },
  };
}

module.exports = {
  escapeHtml,
  stripHtml,
  sanitizeHtml,
  safeHttpUrl,
  extractSlugInfo,
  parseIndexResponse,
  parseArticleResponse,
};
