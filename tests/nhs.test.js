/* =====================================================================
   Unit tests for server/nhsParser.js & server/nhsClient.js
   Verifies Schema.org parsing, HTML sanitization, caching, and error messages.
   Run: node --test tests/nhs.test.js
   ===================================================================== */

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const {
  sanitizeHtml,
  parseIndexResponse,
  parseArticleResponse,
} = require('../server/nhsParser.js');
const nhsClient = require('../server/nhsClient.js');

describe('NHS Schema.org Parser & Sanitizer', () => {
  it('sanitizes dangerous tags and event handlers while preserving safe HTML', () => {
    const dirty =
      '<p>Asthma affects your <strong onclick="alert(1)">airways</strong>.</p>' +
      '<script>alert("xss")</script>' +
      '<a href="javascript:alert(1)">bad</a>' +
      '<a href="https://www.nhs.uk/conditions/asthma/">NHS link</a>';
    const clean = sanitizeHtml(dirty);
    assert.ok(!clean.includes('<script'));
    assert.ok(!clean.includes('onclick'));
    assert.ok(!clean.includes('javascript:'));
    assert.ok(clean.includes('<strong>airways</strong>'));
    assert.ok(clean.includes('href="https://www.nhs.uk/conditions/asthma/"'));
  });

  it('parses NHS index pages into deduplicated sorted items with slugs', () => {
    const sample = {
      name: 'Health A to Z',
      url: 'https://www.nhs.uk/conditions/',
      significantLink: [
        { name: 'Asthma', url: 'https://api.service.nhs.uk/nhs-website-content/conditions/asthma/', description: 'Long-term lung condition' },
        { name: 'Acne', url: 'https://api.service.nhs.uk/nhs-website-content/conditions/acne/', description: 'Skin condition' },
        { name: 'Asthma', url: 'https://api.service.nhs.uk/nhs-website-content/conditions/asthma/' },
      ],
    };
    const parsed = parseIndexResponse(sample, 'conditions');
    assert.equal(parsed.items.length, 2);
    assert.equal(parsed.items[0].name, 'Acne');
    assert.equal(parsed.items[1].slug, 'asthma');
  });

  it('parses full NHS Schema.org condition details and flags urgent sections', () => {
    const sample = {
      name: 'Asthma',
      description: 'Asthma is a common lung condition.',
      url: 'https://www.nhs.uk/conditions/asthma/',
      mainEntityOfPage: [
        {
          headline: 'Overview',
          hasPart: [{ text: '<p>Asthma causes occasional breathing difficulties.</p>' }],
        },
        {
          headline: 'When to get medical help',
          hasPart: [{ text: '<p>Call 999 if your symptoms get suddenly worse.</p>' }],
        },
      ],
      relatedLink: [
        { name: 'Wheezing', url: 'https://www.nhs.uk/symptoms/wheezing/' },
      ],
    };
    const parsed = parseArticleResponse(sample, 'asthma');
    assert.equal(parsed.title, 'Asthma');
    assert.equal(parsed.attribution.text, 'Information from the NHS website');
    assert.equal(parsed.sections.length, 2);
    assert.equal(parsed.sections[0].heading, 'Overview');
    assert.equal(parsed.sections[1].isUrgent, true);
    assert.equal(parsed.relatedLinks[0].slug, 'wheezing');
    assert.equal(parsed.relatedLinks[0].category, 'symptoms');
  });
});

describe('NHS Client Error Handling & 12h Caching', () => {
  beforeEach(() => {
    nhsClient.clearCache();
  });

  it('returns clear error when NHS_API_KEY is still the placeholder', async () => {
    process.env.NHS_API_KEY = 'PASTE_MY_NHS_API_KEY_HERE';
    await assert.rejects(
      () => nhsClient.getConditionsByLetter('a'),
      (err) => err instanceof nhsClient.NhsApiError && err.code === 'MISSING_API_KEY'
    );
  });

  it('maps 401/403 and 404 responses to clear messages and caches 200 responses', async () => {
    process.env.NHS_API_BASE_URL = 'https://service.nhs.uk';
    process.env.NHS_API_KEY = 'test-fake-key-for-unit-test';
    const originalFetch = global.fetch;

    try {
      // 401 test
      global.fetch = async () => ({ ok: false, status: 401, json: async () => ({}) });
      await assert.rejects(
        () => nhsClient.getConditionsByLetter('b'),
        (err) => err.code === 'UNAUTHORIZED' && err.message.includes('NHS_API_KEY')
      );

      // 404 test
      global.fetch = async () => ({ ok: false, status: 404, json: async () => ({}) });
      await assert.rejects(
        () => nhsClient.getTopicDetail('nonexistent-xyz'),
        (err) => err.code === 'NOT_FOUND' && err.message === 'Medical topic not found'
      );

      // 200 + 12h cache test
      let calls = 0;
      global.fetch = async () => {
        calls++;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            name: 'Conditions A',
            significantLink: [
              { name: 'Asthma', url: 'https://www.nhs.uk/conditions/asthma/', description: 'Lung condition' },
            ],
          }),
        };
      };

      const first = await nhsClient.getConditionsByLetter('a');
      const second = await nhsClient.getConditionsByLetter('a');
      assert.equal(calls, 1, 'Expected second call to be served from cache');
      assert.equal(first.cached, false);
      assert.equal(second.cached, true);
      assert.equal(second.items[0].name, 'Asthma');
    } finally {
      global.fetch = originalFetch;
      delete process.env.NHS_API_KEY;
    }
  });
});
