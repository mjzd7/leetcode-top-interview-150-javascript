/**
 * Test Suite B: Context-Scoped Semantic Cache.
 *
 * Verifies:
 * - CACHE-01: Exact repeat hit on same page ($O(1)$ Tier 1).
 * - CACHE-02: Paraphrased semantic hit on same page (Tier 2 cosine similarity >= 0.94).
 * - CACHE-03: Cross-page isolation & Anti-Poisoning (distinct scopeKey).
 * - CACHE-04: Discriminative variant guard (vetoes 3Sum vs 3Sum Closest, Jump Game vs Jump Game II).
 * - CACHE-05: Strict write-gate protection (length truncation, tool errors, short answers, web tools).
 * - CACHE-06: Corpus hash invalidation.
 */

import assert from 'node:assert/strict';
import {
  computeScopeKey,
  lookupCache,
  storeCache,
  resetSemanticCache,
  extractVariantTokens,
  areVariantTokensCompatible,
  shouldCache,
} from '../api/_lib/cache/semantic-cache.mjs';

let passed = 0;
let total = 0;

function test(name, fn) {
  total++;
  try {
    fn();
    passed++;
    console.log(`✅ [PASS] ${name}`);
  } catch (err) {
    console.error(`❌ [FAIL] ${name}`);
    console.error(err);
  }
}

async function asyncTest(name, fn) {
  total++;
  try {
    await fn();
    passed++;
    console.log(`✅ [PASS] ${name}`);
  } catch (err) {
    console.error(`❌ [FAIL] ${name}`);
    console.error(err);
  }
}

console.log('\n--- CACHE-01: Exact Repeat Hit ---');

await asyncTest('Tier 1 exact match returns cached answer with similarity 1.0', async () => {
  resetSemanticCache();
  const scopeKey = computeScopeKey({
    corpusHash: 'h1',
    pageTitle: 'Two Sum',
    pageCategory: 'HASHMAP',
    pageContext: 'nums = [2, 7, 11, 15], target = 9',
  });

  const query = 'How does the single-pass hash map work?';
  const answer = 'The single-pass hash map checks if complement exists in Map while iterating in O(N) time.';

  const saved = await storeCache(scopeKey, query, answer, { finishReason: 'stop' });
  assert.equal(saved, true);

  const hit = await lookupCache(scopeKey, query);
  assert.equal(hit.status, 'HIT');
  assert.equal(hit.tier, 'exact');
  assert.equal(hit.similarity, 1.0);
  assert.equal(hit.answer, answer);
});

console.log('\n--- CACHE-02: Paraphrased Semantic Hit ---');

await asyncTest('Tier 2 semantic match recognizes paraphrased query with same intent', async () => {
  resetSemanticCache();
  const scopeKey = computeScopeKey({
    corpusHash: 'h1',
    pageTitle: 'Two Sum',
    pageCategory: 'HASHMAP',
  });

  const query1 = 'two sum target hash map lookup';
  const query2 = 'two sum target complement hash map lookup';
  const answer = 'Use a hash map to store complements in O(N) time and O(N) space.';

  await storeCache(scopeKey, query1, answer, { finishReason: 'stop' });

  const hit = await lookupCache(scopeKey, query2, { threshold: 0.90 });
  assert.equal(hit.status, 'HIT');
  assert.equal(hit.tier, 'semantic');
  assert.ok(hit.similarity >= 0.90, `Similarity ${hit.similarity} must be >= 0.90`);
  assert.equal(hit.answer, answer);
});

console.log('\n--- CACHE-03: Cross-Page Isolation (Anti-Poisoning) ---');

await asyncTest('same query on different problems yields distinct scopeKey and MISS', async () => {
  resetSemanticCache();
  const scope1 = computeScopeKey({
    corpusHash: 'h1',
    pageTitle: 'Merge Sorted Array',
    pageCategory: 'ARRAY',
    pageContext: 'nums1, m, nums2, n',
  });
  const scope2 = computeScopeKey({
    corpusHash: 'h1',
    pageTitle: 'Candy',
    pageCategory: 'GREEDY',
    pageContext: 'ratings = [1, 0, 2]',
  });

  assert.notEqual(scope1, scope2, 'Scopes must be completely disjoint');

  const query = 'What is the time complexity of Level 3?';
  const answer1 = 'Level 3 runs in O(m + n) time using reverse three-pointer in-place.';

  await storeCache(scope1, query, answer1, { finishReason: 'stop' });

  // Lookup on Scope 1 -> HIT
  const hit1 = await lookupCache(scope1, query);
  assert.equal(hit1.status, 'HIT');
  assert.equal(hit1.answer, answer1);

  // Lookup on Scope 2 -> MISS (never leaks across problems)
  const hit2 = await lookupCache(scope2, query);
  assert.equal(hit2.status, 'MISS');
});

console.log('\n--- CACHE-04: Discriminative Variant Collision Guard ---');

test('extractVariantTokens extracts numeric and Roman qualifiers', () => {
  assert.deepEqual(extractVariantTokens('3Sum Closest optimal approach'), ['3', 'closest']);
  assert.deepEqual(extractVariantTokens('3Sum optimal approach'), ['3']);
  assert.deepEqual(extractVariantTokens('Jump Game II shortest jumps'), ['ii']);
  assert.deepEqual(extractVariantTokens('Jump Game greedy reach'), []);
});

test('areVariantTokensCompatible vetoes differing variant tokens', () => {
  assert.equal(areVariantTokensCompatible(['3'], ['3']), true);
  assert.equal(areVariantTokensCompatible(['3', 'closest'], ['3']), false);
  assert.equal(areVariantTokensCompatible(['ii'], []), false);
  assert.equal(areVariantTokensCompatible(['2'], ['3']), false);
});

await asyncTest('variant guard prevents false-positive hit on 3Sum vs 3Sum Closest', async () => {
  resetSemanticCache();
  const scopeKey = computeScopeKey({ pageTitle: '3Sum Problem Suite' });

  const query3Sum = '3Sum optimal solution time complexity';
  const answer3Sum = '3Sum is solved in O(N^2) using sort and two pointers.';
  await storeCache(scopeKey, query3Sum, answer3Sum, { finishReason: 'stop' });

  const queryClosest = '3Sum Closest optimal solution time complexity';
  const result = await lookupCache(scopeKey, queryClosest);
  assert.equal(result.status, 'MISS', 'Variant collision guard must veto match when variant tokens mismatch');
});

console.log('\n--- CACHE-05: Strict Write-Gate Protection ---');

test('shouldCache rejects length-truncated turns', () => {
  assert.equal(shouldCache({ finishReason: 'length', assistantContent: 'Valid long text over twenty characters here.' }), false);
});

test('shouldCache rejects turns flagged with truncatedAnswer', () => {
  assert.equal(shouldCache({ finishReason: 'stop', truncatedAnswer: true, assistantContent: 'Valid long text over twenty characters here.' }), false);
});

test('shouldCache rejects short answers under 20 chars', () => {
  assert.equal(shouldCache({ finishReason: 'stop', assistantContent: 'Too short' }), false);
});

test('shouldCache rejects turns with tool errors', () => {
  assert.equal(shouldCache({ finishReason: 'stop', assistantContent: 'Valid long text over twenty characters here.', toolErrors: 1 }), false);
});

test('shouldCache rejects turns that used web_search or fetch_page', () => {
  assert.equal(shouldCache({ finishReason: 'stop', assistantContent: 'Valid long text over twenty characters here.', usedWebTools: true }), false);
});

console.log('\n--- CACHE-06: Corpus Hash Invalidation ---');

test('modifying corpusHash invalidates scopeKey', () => {
  const keyV1 = computeScopeKey({ corpusHash: 'v1.0.0', pageTitle: 'Two Sum' });
  const keyV2 = computeScopeKey({ corpusHash: 'v2.0.0', pageTitle: 'Two Sum' });
  assert.notEqual(keyV1, keyV2);
});

console.log('\n========================================');
console.log(`Assertions: ${total} | Passed: ${passed} | Failures: ${total - passed}`);
console.log('========================================\n');

if (total !== passed) {
  process.exit(1);
}
