/* =====================================================================
   Unit & live integration tests for server/medlinePlusClient.js
   Run: node --test tests/medlineplus.test.js
   ===================================================================== */

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mpl = require('../server/medlinePlusClient.js');

describe('MedlinePlus XML Parser & Security', () => {
  beforeEach(() => {
    mpl.clearCache();
  });

  it('parses title, altTitles, groupName, sanitized FullSummary, and url cleanly', () => {
    const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
    <nlmSearchResult>
      <term>asthma</term>
      <count>1</count>
      <list num="1" start="0" per="1">
        <document rank="1" url="https://medlineplus.gov/asthma.html">
          <content name="title">&lt;span class="qt0"&gt;Asthma&lt;/span&gt;</content>
          <content name="altTitle">Bronchial &lt;span class="qt0"&gt;Asthma&lt;/span&gt;</content>
          <content name="altTitle">Reactive Airway Disease</content>
          <content name="groupName">Lungs and Breathing</content>
          <content name="FullSummary">What is &lt;span class="qt0"&gt;asthma&lt;/span&gt;?&lt;p&gt;A chronic lung disease.&lt;/p&gt;&lt;script&gt;alert(1)&lt;/script&gt;</content>
        </document>
      </list>
    </nlmSearchResult>`;

    const parsed = mpl.parseMedlinePlusXml(sampleXml);
    assert.equal(parsed.total, 1);
    assert.equal(parsed.results.length, 1);
    const doc = parsed.results[0];
    assert.equal(doc.title, 'Asthma');
    assert.deepEqual(doc.altTitles, ['Bronchial Asthma', 'Reactive Airway Disease']);
    assert.equal(doc.groupName, 'Lungs and Breathing');
    assert.equal(doc.url, 'https://medlineplus.gov/asthma.html');
    assert.ok(doc.summary.includes('<h3>What is asthma?</h3>'));
    assert.ok(!doc.summary.includes('qt0'), 'Highlight span should be stripped');
    assert.ok(!doc.summary.includes('<script'), 'Unsafe tags must be stripped');
    assert.equal(doc.attribution.text, 'Information from MedlinePlus, U.S. National Library of Medicine');
  });

  it('enforces 85 requests/minute rate-limit protection', () => {
    for (let i = 0; i < mpl.RATE_LIMIT_MAX_REQUESTS; i++) {
      mpl.consumeRateLimitSlot();
    }
    assert.throws(
      () => mpl.consumeRateLimitSlot(),
      (err) => err instanceof mpl.MedlinePlusError && err.status === 429 && err.code === 'RATE_LIMITED'
    );
  });

  it('caches repeated queries in memory without duplicate network requests', async () => {
    const originalFetch = global.fetch;
    let calls = 0;
    global.fetch = async () => {
      calls++;
      return {
        ok: true,
        status: 200,
        text: async () => `<?xml version="1.0" encoding="UTF-8"?>
          <nlmSearchResult><count>1</count><list>
            <document rank="1" url="https://medlineplus.gov/fever.html">
              <content name="title">Fever</content>
              <content name="FullSummary">&lt;p&gt;A fever is a high body temperature.&lt;/p&gt;</content>
            </document>
          </list></nlmSearchResult>`,
      };
    };

    try {
      const first = await mpl.searchMedlinePlus('Fever');
      const second = await mpl.searchMedlinePlus('  fever  ');
      assert.equal(calls, 1);
      assert.equal(first.cached, false);
      assert.equal(second.cached, true);
      assert.equal(second.results[0].title, 'Fever');
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('fetches and parses live MedlinePlus results for asthma', async () => {
    const data = await mpl.searchMedlinePlus('asthma', { retmax: 5 });
    assert.ok(data.results.length > 0, 'Expected live MedlinePlus results');
    const first = data.results[0];
    assert.ok(first.title.toLowerCase().includes('asthma'));
    assert.ok(first.url && first.url.startsWith('https://medlineplus.gov/'));
    assert.ok(first.summaryText.length > 40);
    assert.ok(!first.title.includes('<span'), 'Title must not contain raw highlight HTML');
  });
});
