/* =====================================================================
   Live & unit tests for wikipedia.js (uses Node's built-in assert/test)
   Run: node --test tests/wikipedia.test.js
   ===================================================================== */

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const wiki = require('../wikipedia.js');

describe('Curio Wikipedia Service', () => {
  beforeEach(() => {
    wiki.clearWikipediaCache();
  });

  it('rejects empty search queries cleanly', async () => {
    await assert.rejects(
      () => wiki.searchWikipedia('   '),
      (err) => err instanceof wiki.WikipediaError && err.code === 'EMPTY_QUERY'
    );
  });

  it('searches Wikipedia and resolves the closest article title', async () => {
    const res = await wiki.searchWikipedia('epistemology');
    assert.ok(Array.isArray(res.results) && res.results.length > 0, 'Expected search results');
    assert.equal(res.bestTitle, 'Epistemology');
    assert.ok(!/<[^>]+>/.test(res.results[0].snippet), 'Snippet should not contain raw HTML tags');
  });

  it('fetches clean summary metadata from the REST API', async () => {
    const summary = await wiki.getArticleSummary('Epistemology');
    assert.equal(summary.title, 'Epistemology');
    assert.ok(summary.description.length > 0, 'Expected short description');
    assert.ok(summary.extract.length > 40, 'Expected plain-text summary extract');
    assert.ok(summary.pageUrl.startsWith('https://en.wikipedia.org/wiki/'), 'Expected canonical URL');
    assert.equal(summary.isDisambiguation, false);
  });

  it('fetches clean plain-text full article content without HTML or wikitext', async () => {
    const full = await wiki.getFullArticleText('Serendipity');
    assert.equal(full.title, 'Serendipity');
    assert.ok(full.extract.length > 200, 'Expected substantial full text');
    assert.ok(full.paragraphs.length > 1, 'Expected multiple paragraphs');
    assert.ok(full.wordCount > 40, 'Expected word count');
    assert.ok(!/<[^>]+>/.test(full.extract), 'Full text must not contain HTML');
    assert.ok(!/==.+==/.test(full.extract), 'Full text must not contain wikitext headings');
  });

  it('caches repeated lookups in memory without duplicate network requests', async () => {
    const originalFetch = global.fetch;
    let calls = 0;
    global.fetch = async (...args) => {
      calls++;
      return originalFetch(...args);
    };

    try {
      const first = await wiki.searchWikipedia('Curiosity');
      const callsAfterFirst = calls;
      const second = await wiki.searchWikipedia('  curiosity  ');
      assert.equal(calls, callsAfterFirst, 'Second normalized lookup should hit cache');
      assert.deepEqual(second, first);
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('handles disambiguation pages with clickable alternate options', async () => {
    const summary = await wiki.getArticleSummary('Mercury');
    assert.equal(summary.isDisambiguation, true);
    assert.ok(
      Array.isArray(summary.disambiguationOptions) && summary.disambiguationOptions.length > 0,
      'Expected disambiguation alternate options'
    );
  });

  it('handles 404 not-found articles gracefully', async () => {
    await assert.rejects(
      () => wiki.getArticleSummary('ThisArticleDefinitelyDoesNotExistXYZ987654'),
      (err) => err instanceof wiki.WikipediaError && err.code === 'NOT_FOUND' && err.status === 404
    );
  });

  it('handles empty search results cleanly via lookupWikipedia', async () => {
    const res = await wiki.lookupWikipedia('zzzzqqqqxxxx9999nonexistent');
    assert.equal(res.summary, null);
    assert.deepEqual(res.search.results, []);
    assert.ok(typeof res.message === 'string' && res.message.length > 0);
  });
});
