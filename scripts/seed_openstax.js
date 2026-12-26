/* =====================================================================
   CURIO — OpenStax CNXML Parser, Media Optimizer & Supabase Seeder
   Processes:
     - temp-books/entrepreneurship
     - temp-books/intro-business
   Commands:
     node scripts/seed_openstax.js parse           -> Parse collections + CNXML -> JSON + stats
     node scripts/seed_openstax.js optimize-media  -> Convert referenced media/ to crisp WebP
     node scripts/seed_openstax.js upload-media    -> Upload WebP images to Supabase textbook-media
     node scripts/seed_openstax.js gen-sql         -> Generate chunked SQL files for safe MCP seeding
   ===================================================================== */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { XMLParser } = require('fast-xml-parser');
const sharp = require('sharp');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const ROOT = path.resolve(__dirname, '..');
const TEMP_BOOKS = path.join(ROOT, 'temp-books');
const PARSED_DIR = path.join(TEMP_BOOKS, 'parsed');
const OPT_DIR = path.join(TEMP_BOOKS, 'optimized');
const SQL_DIR = path.join(TEMP_BOOKS, 'sql');

const SUPABASE_URL = (process.env.VITE_SUPABASE_URL || 'https://cncielddmovetqpvnizb.supabase.co').replace(/\/+$/, '');
const SUPABASE_KEY = process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_rZVSOnAQt0HervXNLyrnCQ_nFMlcwZG';
const STORAGE_BUCKET = 'textbook-media';
const STORAGE_PUBLIC_BASE = `${SUPABASE_URL}/storage/v1/object/public/${STORAGE_BUCKET}`;

const BOOKS_CONFIG = [
  {
    slug: 'entrepreneurship',
    folder: 'entrepreneurship',
    collectionFile: 'entrepreneurship.collection.xml',
    description:
      'A practical startup and venture-creation guide covering ideation, validation, pitching, entrepreneurial marketing, finance, growth, and business plans.',
    sourceUrl: 'https://openstax.org/details/books/entrepreneurship',
    licenseShort: 'CC BY-NC-SA 4.0',
    sortOrder: 1,
  },
  {
    slug: 'intro-business',
    folder: 'intro-business',
    collectionFile: 'introduction-business-2e.collection.xml',
    description:
      'A comprehensive foundation in modern business covering economics, ownership, management, operations, marketing, accounting, finance, and capital markets.',
    sourceUrl: 'https://openstax.org/details/books/introduction-to-business-2e',
    licenseShort: 'CC BY-NC-SA 4.0',
    sortOrder: 2,
  },
];

// Deterministic UUID v5-like helper so re-running never creates duplicates
function detUuid(namespace) {
  const hash = crypto.createHash('sha1').update(`curio-openstax:${namespace}`).digest('hex');
  return [
    hash.slice(0, 8),
    hash.slice(8, 12),
    `4${hash.slice(13, 16)}`,
    `${((parseInt(hash[16], 16) & 0x3) | 0x8).toString(16)}${hash.slice(17, 20)}`,
    hash.slice(20, 32),
  ].join('-');
}

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90) || 'item';
}

function normalizeText(str) {
  return String(str || '')
    .replace(/\r\n/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function stripNs(tagName) {
  if (!tagName) return '';
  const idx = tagName.indexOf(':');
  return idx === -1 ? tagName : tagName.slice(idx + 1);
}

function getAttrs(node) {
  return (node && node[':@']) || {};
}

function getTagAndChildren(node) {
  if (!node || typeof node !== 'object') return { tag: null, children: [] };
  for (const key of Object.keys(node)) {
    if (key === ':@') continue;
    return { tag: key, children: node[key] };
  }
  return { tag: null, children: [] };
}

const orderedParser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
  processEntities: true,
});

const plainParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  removeNSPrefix: true,
  parseTagValue: false,
  trimValues: true,
  processEntities: true,
});

function extractInlineText(nodes) {
  if (!Array.isArray(nodes)) return '';
  let out = '';
  for (const n of nodes) {
    if (typeof n['#text'] === 'string') {
      out += n['#text'];
      continue;
    }
    const { tag, children } = getTagAndChildren(n);
    const name = stripNs(tag);
    if (!name || name === 'footnote') continue;
    out += extractInlineText(children);
  }
  return out.replace(/\s+/g, ' ').trim();
}

function formatNoteLabel(className) {
  const map = {
    'entrepreneurial-spotlight': 'Entrepreneurial Spotlight',
    'link-to-learning': 'Link to Learning',
    'what-can-do': 'What Can You Do?',
    'are-you-ready': 'Are You Ready?',
    'work-it-out': 'Work It Out',
    'managing-change': 'Managing Change',
    'ethics': 'Ethics in Practice',
    'concept-check': 'Concept Check',
    'exploring-business': 'Exploring Business Careers',
    'expanding-around-globe': 'Expanding Around the Globe',
    'catching-spirit': 'Catching the Entrepreneurial Spirit',
    'customer-satisfaction': 'Customer Satisfaction and Quality',
    'spotlight-on-technology': 'Spotlight on Technology',
  };
  if (map[className]) return map[className];
  if (!className) return 'Note';
  return className
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}

function mediaWebpName(originalFilename) {
  const base = path.basename(originalFilename);
  const noExt = base.replace(/\.[^.]+$/, '');
  const safe = noExt.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${safe}.webp`;
}

/**
 * Parses a single CNXML module into structured markdown, learning objectives,
 * glossary terms, summary, word count, and list of referenced media filenames.
 */
function parseCnxmlModule({ bookSlug, mediaDir, moduleCode, cnxmlPath, moduleTitleMap }) {
  const rawXml = fs.readFileSync(cnxmlPath, 'utf8');
  const tree = orderedParser.parse(rawXml);
  const docNode = tree.find((n) => stripNs(getTagAndChildren(n).tag) === 'document');
  if (!docNode) {
    throw new Error(`Missing <document> in ${cnxmlPath}`);
  }
  const docChildren = getTagAndChildren(docNode).children || [];

  let title = moduleCode;
  const learningObjectives = [];
  const glossaryTerms = [];
  const footnotes = [];
  const referencedMedia = new Set();
  let summary = '';

  const titleNode = docChildren.find((n) => stripNs(getTagAndChildren(n).tag) === 'title');
  if (titleNode) {
    title = normalizeText(extractInlineText(getTagAndChildren(titleNode).children));
  }

  function resolveMediaUrl(srcAttr, altText) {
    if (!srcAttr) return null;
    // CNXML references look like "../../media/filename.jpg" or "filename.jpg"
    const cleanRel = decodeURIComponent(srcAttr.trim());
    const baseName = path.basename(cleanRel);
    const localPath = path.join(mediaDir, baseName);
    if (!fs.existsSync(localPath)) {
      return null;
    }
    referencedMedia.add(baseName);
    const webp = mediaWebpName(baseName);
    const publicUrl = `${STORAGE_PUBLIC_BASE}/${bookSlug}/${encodeURIComponent(webp)}`;
    const safeAlt = normalizeText(altText || baseName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
    return `![${safeAlt.replace(/\]/g, '')}](${publicUrl})`;
  }

  function renderInline(nodes) {
    if (!Array.isArray(nodes)) return '';
    let out = '';
    for (const node of nodes) {
      if (typeof node['#text'] === 'string') {
        out += node['#text'];
        continue;
      }
      const { tag, children } = getTagAndChildren(node);
      const attrs = getAttrs(node);
      const name = stripNs(tag);
      if (!name) continue;

      if (name === 'emphasis') {
        const eff = (attrs['@_effect'] || 'bold').toLowerCase();
        const inner = renderInline(children).trim();
        if (!inner) continue;
        if (eff === 'italics' || eff === 'italic') out += `*${inner}*`;
        else if (eff === 'underline') out += `**${inner}**`;
        else out += `**${inner}**`;
      } else if (name === 'term') {
        const inner = renderInline(children).trim();
        const noEmph = String(attrs['@_class'] || '').includes('no-emphasis');
        out += inner ? (noEmph ? inner : `**${inner}**`) : '';
      } else if (name === 'link') {
        const inner = renderInline(children).trim();
        const url = attrs['@_url'];
        const docRef = attrs['@_document'];
        if (url && /^https?:\/\//i.test(url)) {
          out += `[${inner || url}](${url})`;
        } else if (docRef && moduleTitleMap[docRef]) {
          out += inner || moduleTitleMap[docRef];
        } else {
          out += inner || '';
        }
      } else if (name === 'sup') {
        const inner = renderInline(children).trim();
        if (inner) out += `^${inner}`;
      } else if (name === 'sub') {
        const inner = renderInline(children).trim();
        if (inner) out += inner;
      } else if (name === 'footnote') {
        const fnText = normalizeText(extractInlineText(children));
        if (fnText) {
          footnotes.push(fnText);
          out += ` [${footnotes.length}]`;
        }
      } else if (name === 'newline') {
        out += '\n';
      } else if (name === 'image') {
        const imgMd = resolveMediaUrl(attrs['@_src'], attrs['@_alt']);
        if (imgMd) out += `\n\n${imgMd}\n\n`;
      } else if (name === 'media') {
        const alt = attrs['@_alt'] || '';
        const imgChild = (children || []).find((c) => stripNs(getTagAndChildren(c).tag) === 'image');
        if (imgChild) {
          const imgAttrs = getAttrs(imgChild);
          const imgMd = resolveMediaUrl(imgAttrs['@_src'], imgAttrs['@_alt'] || alt);
          if (imgMd) out += `\n\n${imgMd}\n\n`;
        }
      } else if (name === 'equation') {
        out += normalizeText(extractInlineText(children));
      } else if (name === 'foreign' || name === 'span' || name === 'quote') {
        out += renderInline(children);
      } else {
        out += renderInline(children);
      }
    }
    return out;
  }

  function renderTable(tableNode) {
    const { children } = getTagAndChildren(tableNode);
    let tableTitle = '';
    const tgroups = [];

    for (const c of children || []) {
      const { tag, children: cc } = getTagAndChildren(c);
      const n = stripNs(tag);
      if (n === 'title') tableTitle = normalizeText(extractInlineText(cc));
      if (n === 'tgroup') tgroups.push(c);
    }

    const lines = [];
    if (tableTitle) {
      lines.push(`**${tableTitle}**`);
      lines.push('');
    }

    for (const tg of tgroups) {
      const tgChildren = getTagAndChildren(tg).children || [];
      const headRows = [];
      const bodyRows = [];

      const extractRowCells = (rowNode) => {
        const cells = [];
        for (const entry of getTagAndChildren(rowNode).children || []) {
          const { tag, children: ec } = getTagAndChildren(entry);
          if (stripNs(tag) !== 'entry') continue;
          const cellText = normalizeText(renderInline(ec))
            .replace(/\n+/g, ' ')
            .replace(/\|/g, '\\|');
          cells.push(cellText);
        }
        return cells;
      };

      for (const part of tgChildren) {
        const { tag, children: pc } = getTagAndChildren(part);
        const pn = stripNs(tag);
        if (pn === 'thead') {
          for (const r of pc || []) {
            if (stripNs(getTagAndChildren(r).tag) === 'row') headRows.push(extractRowCells(r));
          }
        } else if (pn === 'tbody') {
          for (const r of pc || []) {
            if (stripNs(getTagAndChildren(r).tag) === 'row') bodyRows.push(extractRowCells(r));
          }
        }
      }

      const allRows = [...headRows, ...bodyRows];
      if (allRows.length === 0) continue;
      const colCount = Math.max(...allRows.map((r) => r.length));
      if (colCount === 0) continue;

      const padRow = (r) => {
        const copy = r.slice();
        while (copy.length < colCount) copy.push('');
        return `| ${copy.join(' | ')} |`;
      };

      const header = headRows.length > 0 ? headRows[0] : allRows[0];
      const dataRows = headRows.length > 0 ? [...headRows.slice(1), ...bodyRows] : allRows.slice(1);

      lines.push(padRow(header));
      lines.push(`| ${Array(colCount).fill('---').join(' | ')} |`);
      for (const dr of dataRows) {
        lines.push(padRow(dr));
      }
      lines.push('');
    }

    return lines.join('\n');
  }

  function renderList(listNode, indent = 0) {
    const attrs = getAttrs(listNode);
    const listType = (attrs['@_list-type'] || 'bulleted').toLowerCase();
    const isOrdered = listType === 'enumerated' || listType === 'ordered';
    const { children } = getTagAndChildren(listNode);
    const lines = [];
    const pad = '  '.repeat(indent);
    let idx = 1;

    for (const c of children || []) {
      const { tag, children: cc } = getTagAndChildren(c);
      const n = stripNs(tag);
      if (n === 'title') {
        const lt = normalizeText(extractInlineText(cc));
        if (lt) lines.push(`${pad}**${lt}**`);
        continue;
      }
      if (n !== 'item') continue;

      const marker = isOrdered ? `${idx++}.` : '-';
      const parts = [];
      const nested = [];

      for (const ic of cc || []) {
        if (typeof ic['#text'] === 'string') {
          parts.push(ic['#text']);
          continue;
        }
        const { tag: itag } = getTagAndChildren(ic);
        if (stripNs(itag) === 'list') {
          nested.push(renderList(ic, indent + 1));
        } else {
          parts.push(renderInline([ic]));
        }
      }

      const itemText = normalizeText(parts.join(' ').replace(/\n+/g, ' '));
      if (itemText) lines.push(`${pad}${marker} ${itemText}`);
      for (const nl of nested) {
        if (nl) lines.push(nl);
      }
    }

    return lines.join('\n');
  }

  function renderBlocks(nodes, headingLevel = 2) {
    if (!Array.isArray(nodes)) return '';
    const blocks = [];

    for (const node of nodes) {
      if (typeof node['#text'] === 'string') {
        const t = normalizeText(node['#text']);
        if (t) blocks.push(t);
        continue;
      }

      const { tag, children } = getTagAndChildren(node);
      const attrs = getAttrs(node);
      const name = stripNs(tag);
      if (!name) continue;

      if (name === 'title') {
        const t = normalizeText(extractInlineText(children));
        if (t) blocks.push(`${'#'.repeat(Math.min(headingLevel, 4))} ${t}`);
      } else if (name === 'section') {
        const cls = String(attrs['@_class'] || '').toLowerCase();
        // Extract Learning Objectives cleanly into structured JSONB array
        if (cls.includes('learning-objectives')) {
          for (const sc of children || []) {
            const { tag: st, children: scc } = getTagAndChildren(sc);
            if (stripNs(st) === 'list') {
              for (const li of scc || []) {
                if (stripNs(getTagAndChildren(li).tag) === 'item') {
                  const objText = normalizeText(extractInlineText(getTagAndChildren(li).children));
                  if (objText) learningObjectives.push(objText);
                }
              }
            }
          }
          continue;
        }
        const md = renderBlocks(children, Math.min(headingLevel + 1, 4));
        if (md) blocks.push(md);
      } else if (name === 'para') {
        const text = normalizeText(renderInline(children));
        if (text) {
          if (!summary && text.length >= 40 && !text.startsWith('![')) {
            summary = text
              .replace(/\*\*|\*/g, '')
              .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
              .replace(/\s*\[\d+\]/g, '')
              .slice(0, 260)
              .trim();
          }
          blocks.push(text);
        }
      } else if (name === 'list') {
        const md = renderList(node);
        if (md) blocks.push(md);
      } else if (name === 'table') {
        const md = renderTable(node);
        if (md) blocks.push(md);
      } else if (name === 'figure') {
        let caption = '';
        const mediaBlocks = [];
        for (const fc of children || []) {
          const { tag: ft, children: fcc } = getTagAndChildren(fc);
          const fn = stripNs(ft);
          if (fn === 'caption') {
            caption = normalizeText(extractInlineText(fcc));
          } else if (fn === 'media') {
            const mAttrs = getAttrs(fc);
            const imgChild = (fcc || []).find((c) => stripNs(getTagAndChildren(c).tag) === 'image');
            if (imgChild) {
              const ia = getAttrs(imgChild);
              const imgMd = resolveMediaUrl(ia['@_src'], ia['@_alt'] || mAttrs['@_alt'] || caption);
              if (imgMd) mediaBlocks.push(imgMd);
            }
          } else if (fn === 'image') {
            const imgMd = resolveMediaUrl(getAttrs(fc)['@_src'], getAttrs(fc)['@_alt'] || caption);
            if (imgMd) mediaBlocks.push(imgMd);
          }
        }
        if (mediaBlocks.length > 0) {
          blocks.push(mediaBlocks.join('\n\n') + (caption ? `\n\n*${caption}*` : ''));
        }
      } else if (name === 'media') {
        const mAttrs = attrs;
        const imgChild = (children || []).find((c) => stripNs(getTagAndChildren(c).tag) === 'image');
        if (imgChild) {
          const ia = getAttrs(imgChild);
          const imgMd = resolveMediaUrl(ia['@_src'], ia['@_alt'] || mAttrs['@_alt']);
          if (imgMd) blocks.push(imgMd);
        }
      } else if (name === 'note' || name === 'example') {
        const cls = String(attrs['@_class'] || '').toLowerCase();
        const label = name === 'example' ? 'Example' : formatNoteLabel(cls);
        let noteTitle = '';
        const innerNodes = [];
        for (const nc of children || []) {
          const { tag: nt, children: ncc } = getTagAndChildren(nc);
          if (stripNs(nt) === 'title') {
            noteTitle = normalizeText(extractInlineText(ncc));
          } else {
            innerNodes.push(nc);
          }
        }
        const heading = noteTitle ? `**${label} — ${noteTitle}**` : `**${label}**`;
        const innerMd = renderBlocks(innerNodes, 4);
        const quoted = `${heading}\n\n${innerMd}`
          .split('\n')
          .map((line) => (line.trim() ? `> ${line}` : '>'))
          .join('\n');
        blocks.push(quoted);
      } else if (name === 'exercise') {
        const prob = (children || []).find((c) => stripNs(getTagAndChildren(c).tag) === 'problem');
        const sol = (children || []).find((c) => stripNs(getTagAndChildren(c).tag) === 'solution');
        const parts = [];
        if (prob) {
          const pm = renderBlocks(getTagAndChildren(prob).children, 4);
          if (pm) parts.push(`**Question:** ${pm}`);
        }
        if (sol) {
          const sm = renderBlocks(getTagAndChildren(sol).children, 4);
          if (sm) parts.push(`**Answer:** ${sm}`);
        }
        if (parts.length > 0) blocks.push(parts.join('\n\n'));
      } else if (name === 'equation') {
        const eq = normalizeText(extractInlineText(children));
        if (eq) blocks.push(`> ${eq}`);
      } else {
        const md = renderBlocks(children, headingLevel);
        if (md) blocks.push(md);
      }
    }

    return blocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  // Extract body <content>
  const contentNode = docChildren.find((n) => stripNs(getTagAndChildren(n).tag) === 'content');
  let contentMarkdown = contentNode
    ? renderBlocks(getTagAndChildren(contentNode).children, 2)
    : '';

  if (footnotes.length > 0) {
    contentMarkdown +=
      '\n\n---\n\n### References\n\n' +
      footnotes.map((fn, i) => `${i + 1}. ${fn}`).join('\n');
  }

  // Extract <glossary> terms & meanings
  const glossaryNode = docChildren.find((n) => stripNs(getTagAndChildren(n).tag) === 'glossary');
  if (glossaryNode) {
    for (const def of getTagAndChildren(glossaryNode).children || []) {
      if (stripNs(getTagAndChildren(def).tag) !== 'definition') continue;
      let term = '';
      let meaning = '';
      for (const dc of getTagAndChildren(def).children || []) {
        const { tag: dt, children: dcc } = getTagAndChildren(dc);
        const dn = stripNs(dt);
        if (dn === 'term') term = normalizeText(extractInlineText(dcc));
        if (dn === 'meaning') meaning = normalizeText(extractInlineText(dcc));
      }
      if (term && meaning) {
        glossaryTerms.push({ term, definition: meaning });
      }
    }
  }

  const plainWords = contentMarkdown
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/[#>*_`|\[\]()-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length;
  const estimatedReadMinutes = Math.max(1, Math.round(plainWords / 200));

  return {
    moduleCode,
    title,
    summary,
    learningObjectives,
    contentMarkdown,
    glossaryTerms,
    estimatedReadMinutes,
    referencedMedia: Array.from(referencedMedia),
  };
}

function parseAllBooks() {
  fs.mkdirSync(PARSED_DIR, { recursive: true });
  const allStats = [];

  for (const cfg of BOOKS_CONFIG) {
    const repoDir = path.join(TEMP_BOOKS, cfg.folder);
    const colPath = path.join(repoDir, 'collections', cfg.collectionFile);
    const mediaDir = path.join(repoDir, 'media');
    const colXml = fs.readFileSync(colPath, 'utf8');
    const col = plainParser.parse(colXml).collection;

    const bookTitle = col.metadata.title;
    const authors = String(col['@_authors'] || '')
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean)
      .join(', ');
    const licenseUrl = col.metadata.license && col.metadata.license['@_url']
      ? String(col.metadata.license['@_url'])
      : 'http://creativecommons.org/licenses/by-nc-sa/4.0/';

    const bookId = detUuid(`book:${cfg.slug}`);

    // Pre-pass: map every module code -> title for internal cross-references
    const moduleTitleMap = {};
    const modulesDir = path.join(repoDir, 'modules');
    for (const entry of fs.readdirSync(modulesDir)) {
      const idxPath = path.join(modulesDir, entry, 'index.cnxml');
      if (!fs.existsSync(idxPath)) continue;
      const head = fs.readFileSync(idxPath, 'utf8').slice(0, 1000);
      const m = head.match(/<title>([\s\S]*?)<\/title>/i);
      if (m) moduleTitleMap[entry] = normalizeText(m[1].replace(/<[^>]+>/g, ''));
    }

    // Walk ordered collection XML
    const colOrdered = orderedParser.parse(colXml);
    const colNode = colOrdered.find((n) => stripNs(getTagAndChildren(n).tag) === 'collection');
    const colContent = (getTagAndChildren(colNode).children || []).find(
      (n) => stripNs(getTagAndChildren(n).tag) === 'content'
    );

    const chapters = [];
    const lessons = [];
    const glossaryTerms = [];
    const mediaSet = new Set();
    const usedLessonSlugs = new Set();

    let chapterSort = 0;
    let lessonSort = 0;
    let regularChapterNum = 0;

    function addLessonToChapter(chapterObj, moduleCode) {
      const cnxmlPath = path.join(modulesDir, moduleCode, 'index.cnxml');
      if (!fs.existsSync(cnxmlPath)) return;

      const parsed = parseCnxmlModule({
        bookSlug: cfg.slug,
        mediaDir,
        moduleCode,
        cnxmlPath,
        moduleTitleMap,
      });

      let baseSlug = slugify(parsed.title);
      if (usedLessonSlugs.has(baseSlug)) {
        baseSlug = `${baseSlug}-${moduleCode.toLowerCase()}`;
      }
      usedLessonSlugs.add(baseSlug);

      const lessonId = detUuid(`lesson:${cfg.slug}:${moduleCode}`);
      lessonSort++;

      lessons.push({
        id: lessonId,
        chapter_id: chapterObj.id,
        book_id: bookId,
        module_code: moduleCode,
        title: parsed.title,
        slug: baseSlug,
        summary: parsed.summary,
        learning_objectives: parsed.learningObjectives,
        content_markdown: parsed.contentMarkdown,
        estimated_read_minutes: parsed.estimatedReadMinutes,
        sort_order: lessonSort,
      });

      for (const gt of parsed.glossaryTerms) {
        glossaryTerms.push({
          id: detUuid(`glossary:${cfg.slug}:${moduleCode}:${gt.term.toLowerCase()}`),
          book_id: bookId,
          lesson_id: lessonId,
          term: gt.term,
          definition: gt.definition,
        });
      }

      for (const img of parsed.referencedMedia) {
        mediaSet.add(img);
      }
    }

    function walkTopLevel(nodes) {
      for (const node of nodes || []) {
        const { tag, children } = getTagAndChildren(node);
        const name = stripNs(tag);
        const attrs = getAttrs(node);

        if (name === 'module') {
          const docCode = attrs['@_document'];
          const modTitle = moduleTitleMap[docCode] || docCode;
          chapterSort++;
          const chSlug = slugify(modTitle);
          const chapterObj = {
            id: detUuid(`chapter:${cfg.slug}:${chapterSort}:${chSlug}`),
            book_id: bookId,
            unit_title: 'Book Overview',
            chapter_number: 0,
            title: modTitle,
            slug: `${chSlug}-${chapterSort}`,
            sort_order: chapterSort,
          };
          chapters.push(chapterObj);
          addLessonToChapter(chapterObj, docCode);
        } else if (name === 'subcollection') {
          const titleEl = (children || []).find((c) => stripNs(getTagAndChildren(c).tag) === 'title');
          const subTitle = titleEl
            ? normalizeText(extractInlineText(getTagAndChildren(titleEl).children))
            : `Chapter ${regularChapterNum + 1}`;
          const contentEl = (children || []).find((c) => stripNs(getTagAndChildren(c).tag) === 'content');
          const contentChildren = contentEl ? getTagAndChildren(contentEl).children || [] : [];

          regularChapterNum++;
          chapterSort++;
          const chSlug = slugify(subTitle);
          const chapterObj = {
            id: detUuid(`chapter:${cfg.slug}:${regularChapterNum}:${chSlug}`),
            book_id: bookId,
            unit_title: null,
            chapter_number: regularChapterNum,
            title: subTitle,
            slug: `ch-${regularChapterNum}-${chSlug}`,
            sort_order: chapterSort,
          };
          chapters.push(chapterObj);

          for (const mc of contentChildren) {
            const { tag: mt } = getTagAndChildren(mc);
            if (stripNs(mt) === 'module') {
              addLessonToChapter(chapterObj, getAttrs(mc)['@_document']);
            }
          }
        }
      }
    }

    walkTopLevel(colContent ? getTagAndChildren(colContent).children : []);

    const bookRecord = {
      id: bookId,
      slug: cfg.slug,
      title: bookTitle,
      description: cfg.description,
      authors,
      license: cfg.licenseShort,
      license_url: licenseUrl,
      source_url: cfg.sourceUrl,
      sort_order: cfg.sortOrder,
    };

    const outObj = {
      book: bookRecord,
      chapters,
      lessons,
      glossaryTerms,
      referencedMedia: Array.from(mediaSet),
    };

    fs.writeFileSync(
      path.join(PARSED_DIR, `${cfg.slug}.json`),
      JSON.stringify(outObj, null, 2),
      'utf8'
    );

    const stats = {
      slug: cfg.slug,
      title: bookTitle,
      chapters: chapters.length,
      regularChapters: regularChapterNum,
      lessons: lessons.length,
      glossaryTerms: glossaryTerms.length,
      referencedImages: mediaSet.size,
      totalWords: lessons.reduce(
        (acc, l) => acc + l.content_markdown.split(/\s+/).filter(Boolean).length,
        0
      ),
    };
    allStats.push(stats);
    console.log('[PARSED]', JSON.stringify(stats));
  }

  return allStats;
}

async function optimizeMedia() {
  fs.mkdirSync(OPT_DIR, { recursive: true });
  for (const cfg of BOOKS_CONFIG) {
    const data = JSON.parse(fs.readFileSync(path.join(PARSED_DIR, `${cfg.slug}.json`), 'utf8'));
    const mediaDir = path.join(TEMP_BOOKS, cfg.folder, 'media');
    const outBookDir = path.join(OPT_DIR, cfg.slug);
    fs.mkdirSync(outBookDir, { recursive: true });

    let beforeBytes = 0;
    let afterBytes = 0;
    let converted = 0;

    for (const filename of data.referencedMedia) {
      const srcPath = path.join(mediaDir, filename);
      if (!fs.existsSync(srcPath)) continue;
      const outName = mediaWebpName(filename);
      const dstPath = path.join(outBookDir, outName);

      beforeBytes += fs.statSync(srcPath).size;
      if (!fs.existsSync(dstPath)) {
        await sharp(srcPath)
          .resize({ width: 1100, withoutEnlargement: true })
          .webp({ quality: 76 })
          .toFile(dstPath);
      }
      afterBytes += fs.statSync(dstPath).size;
      converted++;
    }

    console.log(
      `[OPTIMIZED] ${cfg.slug}: ${converted} images | ` +
        `${(beforeBytes / 1024 / 1024).toFixed(2)} MB -> ${(afterBytes / 1024 / 1024).toFixed(2)} MB`
    );
  }
}

async function uploadMedia() {
  for (const cfg of BOOKS_CONFIG) {
    const outBookDir = path.join(OPT_DIR, cfg.slug);
    if (!fs.existsSync(outBookDir)) {
      throw new Error(`Missing optimized folder ${outBookDir}. Run optimize-media first.`);
    }
    const files = fs.readdirSync(outBookDir).filter((f) => f.endsWith('.webp'));
    let uploaded = 0;
    let failed = 0;

    const batchSize = 8;
    for (let i = 0; i < files.length; i += batchSize) {
      const slice = files.slice(i, i + batchSize);
      await Promise.all(
        slice.map(async (file) => {
          const objectPath = `${cfg.slug}/${file}`;
          const buf = fs.readFileSync(path.join(outBookDir, file));
          const url = `${SUPABASE_URL}/storage/v1/object/${STORAGE_BUCKET}/${encodeURIComponent(cfg.slug)}/${encodeURIComponent(file)}`;

          for (let attempt = 0; attempt < 3; attempt++) {
            try {
              const res = await fetch(url, {
                method: 'POST',
                headers: {
                  apikey: SUPABASE_KEY,
                  Authorization: `Bearer ${SUPABASE_KEY}`,
                  'Content-Type': 'image/webp',
                  'x-upsert': 'true',
                },
                body: buf,
              });
              if (res.ok) {
                uploaded++;
                return;
              }
              const txt = await res.text().catch(() => '');
              if (attempt === 2) {
                failed++;
                console.error(`[UPLOAD FAIL] ${objectPath}: HTTP ${res.status} ${txt}`);
              }
            } catch (err) {
              if (attempt === 2) {
                failed++;
                console.error(`[UPLOAD ERR] ${objectPath}:`, err.message);
              }
            }
          }
        })
      );
      if ((i + batchSize) % 40 === 0 || i + batchSize >= files.length) {
        console.log(`[UPLOAD] ${cfg.slug}: ${Math.min(i + batchSize, files.length)}/${files.length}`);
      }
    }

    console.log(`[UPLOAD DONE] ${cfg.slug}: uploaded=${uploaded}, failed=${failed}`);
    if (failed > 0) process.exitCode = 1;
  }
}

function sqlLit(val) {
  if (val === null || val === undefined) return 'NULL';
  return `'${String(val).replace(/'/g, "''")}'`;
}

function genSql() {
  fs.mkdirSync(SQL_DIR, { recursive: true });
  for (const old of fs.readdirSync(SQL_DIR)) {
    fs.unlinkSync(path.join(SQL_DIR, old));
  }

  let fileIdx = 1;
  const writeChunk = (label, sqlText) => {
    const fname = `${String(fileIdx++).padStart(3, '0')}_${label}.sql`;
    fs.writeFileSync(path.join(SQL_DIR, fname), sqlText, 'utf8');
  };

  for (const cfg of BOOKS_CONFIG) {
    const data = JSON.parse(fs.readFileSync(path.join(PARSED_DIR, `${cfg.slug}.json`), 'utf8'));
    const b = data.book;

    const bookSql =
      `insert into public.books (id, slug, title, description, authors, license, license_url, source_url, sort_order) values (\n` +
      `  ${sqlLit(b.id)}, ${sqlLit(b.slug)}, ${sqlLit(b.title)}, ${sqlLit(b.description)}, ${sqlLit(b.authors)}, ${sqlLit(b.license)}, ${sqlLit(b.license_url)}, ${sqlLit(b.source_url)}, ${b.sort_order}\n` +
      `) on conflict (slug) do update set\n` +
      `  title = excluded.title, description = excluded.description, authors = excluded.authors, license = excluded.license, license_url = excluded.license_url, source_url = excluded.source_url, sort_order = excluded.sort_order;\n`;

    const chVals = data.chapters
      .map(
        (c) =>
          `(${sqlLit(c.id)}, ${sqlLit(c.book_id)}, ${sqlLit(c.unit_title)}, ${c.chapter_number}, ${sqlLit(c.title)}, ${sqlLit(c.slug)}, ${c.sort_order})`
      )
      .join(',\n');
    const chSql =
      `\ninsert into public.chapters (id, book_id, unit_title, chapter_number, title, slug, sort_order) values\n${chVals}\n` +
      `on conflict (id) do update set title = excluded.title, unit_title = excluded.unit_title, chapter_number = excluded.chapter_number, sort_order = excluded.sort_order;\n`;

    writeChunk(`${cfg.slug}_book_chapters`, bookSql + chSql);

    // Chunk lessons cleanly (~5 lessons per SQL file so MCP execute_sql stays lightweight)
    const lessonChunkSize = 5;
    for (let i = 0; i < data.lessons.length; i += lessonChunkSize) {
      const slice = data.lessons.slice(i, i + lessonChunkSize);
      const vals = slice
        .map(
          (l) =>
            `(${sqlLit(l.id)}, ${sqlLit(l.chapter_id)}, ${sqlLit(l.book_id)}, ${sqlLit(l.module_code)}, ${sqlLit(l.title)}, ${sqlLit(l.slug)}, ${sqlLit(l.summary)}, ${sqlLit(JSON.stringify(l.learning_objectives))}::jsonb, ${sqlLit(l.content_markdown)}, ${l.estimated_read_minutes}, ${l.sort_order})`
        )
        .join(',\n');
      writeChunk(
        `${cfg.slug}_lessons_${i + 1}`,
        `insert into public.lessons (id, chapter_id, book_id, module_code, title, slug, summary, learning_objectives, content_markdown, estimated_read_minutes, sort_order) values\n${vals}\n` +
          `on conflict (id) do update set title = excluded.title, summary = excluded.summary, learning_objectives = excluded.learning_objectives, content_markdown = excluded.content_markdown, estimated_read_minutes = excluded.estimated_read_minutes, sort_order = excluded.sort_order;\n`
      );
    }

    // Chunk glossary terms cleanly (~150 terms per file)
    const gChunkSize = 150;
    for (let i = 0; i < data.glossaryTerms.length; i += gChunkSize) {
      const slice = data.glossaryTerms.slice(i, i + gChunkSize);
      const vals = slice
        .map(
          (g) =>
            `(${sqlLit(g.id)}, ${sqlLit(g.book_id)}, ${sqlLit(g.lesson_id)}, ${sqlLit(g.term)}, ${sqlLit(g.definition)})`
        )
        .join(',\n');
      writeChunk(
        `${cfg.slug}_glossary_${i + 1}`,
        `insert into public.glossary_terms (id, book_id, lesson_id, term, definition) values\n${vals}\n` +
          `on conflict (id) do update set term = excluded.term, definition = excluded.definition;\n`
      );
    }
  }

  console.log(`[SQL DONE] Generated ${fileIdx - 1} SQL files in ${SQL_DIR}`);
}

async function upsertBatch(table, rows, onConflict) {
  const url = `${SUPABASE_URL}/rest/v1/${table}?on_conflict=${encodeURIComponent(onConflict)}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify(rows),
    });
    if (res.ok) return;
    const txt = await res.text().catch(() => '');
    if (attempt === 2) {
      throw new Error(`Batch upsert ${table} failed (HTTP ${res.status}): ${txt.slice(0, 300)}`);
    }
    await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
  }
}

async function seedDb() {
  for (const cfg of BOOKS_CONFIG) {
    const data = JSON.parse(fs.readFileSync(path.join(PARSED_DIR, `${cfg.slug}.json`), 'utf8'));
    await upsertBatch('books', [data.book], 'id');
    await upsertBatch('chapters', data.chapters, 'id');

    const lessonBatch = 10;
    for (let i = 0; i < data.lessons.length; i += lessonBatch) {
      await upsertBatch('lessons', data.lessons.slice(i, i + lessonBatch), 'id');
    }

    const glossaryBatch = 150;
    for (let i = 0; i < data.glossaryTerms.length; i += glossaryBatch) {
      await upsertBatch('glossary_terms', data.glossaryTerms.slice(i, i + glossaryBatch), 'id');
    }

    console.log(
      `[SEEDED] ${cfg.slug}: 1 book, ${data.chapters.length} chapters, ${data.lessons.length} lessons, ${data.glossaryTerms.length} glossary terms`
    );
  }
}

async function main() {
  const cmd = process.argv[2] || 'parse';
  if (cmd === 'parse') parseAllBooks();
  else if (cmd === 'optimize-media') await optimizeMedia();
  else if (cmd === 'upload-media') await uploadMedia();
  else if (cmd === 'seed-db') await seedDb();
  else if (cmd === 'gen-sql') genSql();
  else {
    console.error(`Unknown command: ${cmd}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
