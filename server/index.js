/* =====================================================================
   CURIO — Express Backend Server & Secure NHS Website Content API Proxy
   - Loads NHS_API_BASE_URL and NHS_API_KEY from root .env (never sent to browser)
   - Exposes /api/medical/* endpoints with 12-hour in-memory caching
   - Also serves Curio's frontend static files so one command runs everything
   ===================================================================== */

'use strict';

const path = require('path');
const express = require('express');
const dotenv = require('dotenv');

// Load environment variables from project root .env
dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

const {
  NhsApiError,
  isApiKeyConfigured,
  getConditionsByLetter,
  getTopicDetail,
  getSymptoms,
  getTreatments,
  searchMedical,
  getCacheStats,
} = require('./nhsClient');

const {
  MedlinePlusError,
  searchMedlinePlus,
  getStats: getMedlinePlusStats,
} = require('./medlinePlusClient');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json());

// Allow local Vite dev server (5173) to call this proxy cleanly during development
app.use('/api', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

function handleError(res, err) {
  if (err instanceof NhsApiError || err instanceof MedlinePlusError) {
    return res.status(err.status).json({
      error: err.message,
      code: err.code,
    });
  }
  console.error('[Curio Medical Proxy]', err);
  return res.status(500).json({
    error: 'Unexpected server error while contacting the medical API.',
    code: 'INTERNAL_ERROR',
  });
}

// Health check (never leaks API key value!)
app.get('/api/medical/health', (_req, res) => {
  res.json({
    ok: true,
    apiKeyConfigured: isApiKeyConfigured(),
    baseUrl: process.env.NHS_API_BASE_URL || 'https://api.service.nhs.uk/nhs-website-content',
    cache: getCacheStats(),
    medlinePlus: getMedlinePlusStats(),
  });
});

// 1. Conditions A-Z by starting letter
app.get('/api/medical/conditions', async (req, res) => {
  try {
    const letter = req.query.letter || 'a';
    const data = await getConditionsByLetter(letter);
    res.json(data);
  } catch (err) {
    handleError(res, err);
  }
});

// 2. Full condition detail by slug (e.g. /api/medical/conditions/asthma)
app.get('/api/medical/conditions/:slug', async (req, res) => {
  try {
    const category = typeof req.query.category === 'string' ? req.query.category : 'conditions';
    const data = await getTopicDetail(req.params.slug, category);
    res.json(data);
  } catch (err) {
    handleError(res, err);
  }
});

// 3. Symptoms A-Z
app.get('/api/medical/symptoms', async (_req, res) => {
  try {
    const data = await getSymptoms();
    res.json(data);
  } catch (err) {
    handleError(res, err);
  }
});

// 4. Tests & Treatments
app.get('/api/medical/treatments', async (_req, res) => {
  try {
    const data = await getTreatments();
    res.json(data);
  } catch (err) {
    handleError(res, err);
  }
});

// 5. Search across cached conditions, symptoms, and treatments
app.get('/api/medical/search', async (req, res) => {
  try {
    const q = String(req.query.q || '');
    const data = await searchMedical(q);
    res.json(data);
  } catch (err) {
    handleError(res, err);
  }
});

// 6. MedlinePlus Web Service search (no API key required, XML -> JSON, 12h cache, 85 req/min limit)
app.get('/api/medical/medlineplus/search', async (req, res) => {
  try {
    const q = String(req.query.q || '');
    const retmax = req.query.retmax ? Number(req.query.retmax) : 10;
    const data = await searchMedlinePlus(q, { retmax });
    res.json(data);
  } catch (err) {
    handleError(res, err);
  }
});

// Serve Curio frontend static files (root index.html, styles.css, app.js, imgs/, etc.)
const rootDir = path.resolve(__dirname, '..');
app.use(express.static(rootDir, {
  index: 'index.html',
  dotfiles: 'ignore', // Never serve .env or other dotfiles!
}));

// Keep API routes clean JSON 404s
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found', code: 'NOT_FOUND' });
});

app.listen(PORT, () => {
  const keyStatus = isApiKeyConfigured()
    ? 'NHS_API_KEY configured'
    : 'NHS_API_KEY NOT set yet (edit .env)';
  console.log(`Curio server running at http://localhost:${PORT} (${keyStatus})`);
});
