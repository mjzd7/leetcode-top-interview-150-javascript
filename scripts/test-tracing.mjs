/**
 * Test Suite E: Serverless Telemetry & Cost Attribution.
 *
 * Verifies:
 * - TRACE-01: Structured trace record creation & USD pricing calculations.
 * - TRACE-02: Bounded 200ms serverless flush with hanging sinks.
 * - TRACE-03: Salted SHA-256 IP anonymization & PII scrubbing.
 */

import assert from 'node:assert/strict';
import {
  hashClientIp,
  estimateCostUsd,
  createTraceRecord,
  flushTrace,
  MODEL_PRICING,
} from '../api/_lib/telemetry/tracing.mjs';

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

console.log('\n--- TRACE-01: Cost Estimation & Trace Records ---');

test('estimateCostUsd accurately calculates prompt and completion spend', () => {
  // 1,000 prompt tokens @ $0.15/1M = $0.00015
  // 500 completion tokens @ $0.60/1M = $0.00030
  // Total = $0.00045
  const cost = estimateCostUsd({
    model: 'gpt-4o-mini',
    promptTokens: 1000,
    completionTokens: 500,
  });
  assert.equal(cost, 0.00045);
});

test('createTraceRecord aggregates lifecycle spans and metadata', () => {
  const record = createTraceRecord({
    ip: '203.0.113.42',
    authenticated: true,
    pageScope: { title: 'Two Sum', category: 'HASHMAP' },
    cache: { status: 'MISS' },
    rag: { mode: 'hybrid-rrf', queries: ['two sum map'] },
    gateway: { provider: 'primary', model: 'gpt-4o-mini', attempts: 1 },
    tools: { count: 1, names: ['verify_js_code'], sandboxRuns: 1 },
    tokens: { promptTokens: 1200, completionTokens: 400 },
    startedAt: Date.now() - 500,
    endedAt: Date.now(),
  });

  assert.equal(typeof record.traceId, 'string');
  assert.equal(record.authenticated, true);
  assert.equal(record.pageScope.title, 'Two Sum');
  assert.equal(record.tokens.totalTokens, 1600);
  assert.ok(record.tokens.estimatedCostUsd > 0);
  assert.notEqual(record.ipHash, '203.0.113.42');
  assert.equal(record.ipHash.length, 16);
});

console.log('\n--- TRACE-02: Bounded 200ms Serverless Flush ---');

await asyncTest('flushTrace bounds slow remote sink to ~200ms', async () => {
  const record = createTraceRecord({ ip: '127.0.0.1' });
  const t0 = Date.now();

  // Hanging remote sink that never resolves
  const hangingSink = () => new Promise((resolve) => setTimeout(resolve, 2000));

  const result = await flushTrace(record, { timeoutMs: 150, sinkFn: hangingSink });
  const elapsed = Date.now() - t0;

  assert.equal(result, true);
  assert.ok(elapsed < 400, `Elapsed time ${elapsed}ms must be bounded under 400ms`);
});

console.log('\n--- TRACE-03: Salted SHA-256 IP Anonymization ---');

test('hashClientIp produces deterministic 16-hex digest and never leaks raw IP', () => {
  const rawIp = '203.0.113.88';
  const digest1 = hashClientIp(rawIp, 'salt-a');
  const digest2 = hashClientIp(rawIp, 'salt-a');
  const digest3 = hashClientIp(rawIp, 'salt-b');

  assert.equal(digest1, digest2, 'Same salt + IP must be deterministic');
  assert.notEqual(digest1, digest3, 'Different salt must yield different digest');
  assert.equal(digest1.includes('203'), false, 'Must not leak raw IP bytes');
  assert.equal(digest1.length, 16);
});

console.log('\n========================================');
console.log(`Assertions: ${total} | Passed: ${passed} | Failures: ${total - passed}`);
console.log('========================================\n');

if (total !== passed) {
  process.exit(1);
}
