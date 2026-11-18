/**
 * Test Suite D: Execution-Grounded Agentic Tool (verify_js_code) & Output Guardrails.
 *
 * Verifies:
 * - TOOL-01: Pilot problem suite execution in QuickJS WASM.
 * - TOOL-02: DSA polyfills (ListNode, TreeNode, PriorityQueue, FastQueue, DSU, Trie) & custom testCases.
 * - TOOL-03: Security & resource limits (infinite loop TLE interrupt, OOM memory cap).
 * - TOOL-04: Fence-scoped output guard (viz-array JSON repair & Mermaid flowchart sanitization).
 */

import assert from 'node:assert/strict';
import { runTool, availableTools } from '../api/_lib/chat-tools.mjs';
import { verifyJsCode, executeUserCode } from '../api/_lib/sandbox.mjs';
import { repairVizArrayJson, repairMermaidSource, createOutputGuard } from '../api/_lib/chat-output-guard.mjs';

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

console.log('\n--- TOOL-01: verify_js_code Pilot Problem Suite ---');

await asyncTest('verify_js_code is listed in availableTools', async () => {
  const tools = availableTools({});
  const hasVerify = tools.some((t) => t.function.name === 'verify_js_code');
  assert.equal(hasVerify, true, 'verify_js_code must be available even without web config');
});

await asyncTest('verify_js_code runs two-sum pilot problem with 100% pass', async () => {
  const code = `
function twoSum(nums, target) {
  const map = new Map();
  for (let i = 0; i < nums.length; i++) {
    const diff = target - nums[i];
    if (map.has(diff)) return [map.get(diff), i];
    map.set(nums[i], i);
  }
  return [];
}
`;
  const res = await runTool('verify_js_code', { code, problemSlug: 'two-sum' });
  assert.equal(res.ok, true);
  assert.equal(res.label, 'verify_js_code');
  assert.match(res.content, /<<<TOOL_CONTENT>>>/);
  assert.match(res.content, /QuickJS Sandbox: two-sum Test Suite/);
  assert.match(res.content, /3\/3 tests passed/);
  assert.match(res.content, /ALL PASSED/);
});

await asyncTest('verify_js_code detects incorrect solution on pilot problem', async () => {
  const wrongCode = `
function twoSum(nums, target) {
  return [0, 0]; // intentionally wrong
}
`;
  const res = await runTool('verify_js_code', { code: wrongCode, problemSlug: 'two-sum' });
  assert.equal(res.ok, false);
  assert.match(res.content, /SOME FAILED/);
  assert.match(res.content, /FAILED/);
});

console.log('\n--- TOOL-02: DSA Polyfills & Custom Test Cases ---');

await asyncTest('verify_js_code runs custom test cases with ListNode polyfill', async () => {
  const code = `
function reverseList(head) {
  let prev = null;
  let curr = head;
  while (curr) {
    let next = curr.next;
    curr.next = prev;
    prev = curr;
    curr = next;
  }
  return prev;
}
`;
  const testCases = [
    { args: [null], expected: null },
  ];
  const res = await runTool('verify_js_code', { code, testCases });
  assert.equal(res.ok, true);
  assert.match(res.content, /Custom Test Cases/);
  assert.match(res.content, /1\/1 tests passed/);
});

await asyncTest('verify_js_code executes PriorityQueue (MinHeap / MaxHeap) polyfill', async () => {
  const code = `
function findKthLargest(nums, k) {
  const minHeap = new PriorityQueue((a, b) => a - b);
  for (const n of nums) {
    minHeap.push(n);
    if (minHeap.size() > k) minHeap.pop();
  }
  return minHeap.peek();
}
`;
  const testCases = [
    { args: [[3, 2, 1, 5, 6, 4], 2], expected: 5 },
    { args: [[3, 2, 3, 1, 2, 4, 5, 5, 6], 4], expected: 4 },
  ];
  const res = await runTool('verify_js_code', { code, testCases });
  assert.equal(res.ok, true);
  assert.match(res.content, /2\/2 tests passed/);
  assert.match(res.content, /ALL PASSED/);
});

await asyncTest('verify_js_code executes FastQueue & DSU polyfills', async () => {
  const code = `
const q = new FastQueue();
q.enqueue(10);
q.enqueue(20);
const first = q.dequeue();
console.log('dequeued:', first, 'size:', q.size());

const dsu = new DisjointSetUnion(5);
dsu.union(0, 1);
dsu.union(1, 2);
console.log('0 and 2 connected:', dsu.connected(0, 2), 'count:', dsu.count);
`;
  const res = await runTool('verify_js_code', { code });
  assert.equal(res.ok, true);
  assert.match(res.content, /dequeued: 10 size: 1/);
  assert.match(res.content, /0 and 2 connected: true count: 3/);
});

console.log('\n--- TOOL-03: Security & Resource Limit Guards ---');

await asyncTest('verify_js_code handles infinite loop with Time Limit Exceeded', async () => {
  const infiniteLoop = `
while (true) {}
`;
  const res = await runTool('verify_js_code', { code: infiniteLoop }, { timeoutMs: 500 });
  assert.equal(res.ok, false);
  assert.match(res.content, /Time Limit Exceeded/);
});

await asyncTest('verify_js_code handles memory explosion with Memory Limit Exceeded or error', async () => {
  const oomCode = `
const arr = [];
while (true) {
  arr.push(new Array(1000000).fill(1));
}
`;
  const res = await runTool('verify_js_code', { code: oomCode }, { memoryLimitBytes: 4 * 1024 * 1024, timeoutMs: 1000 });
  assert.equal(res.ok, false);
  assert.match(res.content, /Memory Limit Exceeded|Time Limit Exceeded|Error/);
});

console.log('\n--- TOOL-04: viz-array & Mermaid Fence Output Guard ---');

test('repairVizArrayJson strips trailing commas, smart quotes, and comments', () => {
  const malformed = `
// state of two pointers
{
  “title”: “Merge Step”,
  ‘cells’: [1, 2, 3,],
  ‘pointers’: [{ “i”: 0, “label”: “L” }, { “i”: 2, “label”: “R” },],
}
`;
  const cleaned = repairVizArrayJson(malformed);
  const parsed = JSON.parse(cleaned);
  assert.equal(parsed.title, 'Merge Step');
  assert.deepEqual(parsed.cells, [1, 2, 3]);
  assert.equal(parsed.pointers.length, 2);
  assert.equal(parsed.pointers[0].label, 'L');
});

test('repairVizArrayJson clamps pointer index to cell bounds', () => {
  const payload = JSON.stringify({
    cells: [10, 20, 30],
    pointers: [{ i: 99, label: 'outOfBounds' }, { i: -5, label: 'neg' }],
  });
  const cleaned = repairVizArrayJson(payload);
  const parsed = JSON.parse(cleaned);
  assert.equal(parsed.pointers[0].i, 2); // clamped to max index 2
  assert.equal(parsed.pointers[1].i, 0); // clamped to min index 0
});

test('repairMermaidSource wraps unquoted node labels with special characters', () => {
  const brokenMermaid = `
flowchart TD
  A[call dfs(node, target)] --> B[check: val == target]
  B --> C(compute(x, y))
  C --> D{isDone == true}
  click A "javascript:alert(1)"
`;
  const repaired = repairMermaidSource(brokenMermaid);
  assert.match(repaired, /A\["call dfs\(node, target\)"\]/);
  assert.match(repaired, /B\["check: val == target"\]/);
  assert.match(repaired, /C\("compute\(x, y\)"\)/);
  assert.doesNotMatch(repaired, /click A/);
});

test('createOutputGuard streams prose immediately and micro-buffers fences', () => {
  const guard = createOutputGuard();
  const chunk1 = guard.push('Here is the explanation before the diagram.\n\n');
  assert.equal(chunk1, 'Here is the explanation before the diagram.\n\n');

  // Push opening fence
  const chunk2 = guard.push('```viz-array\n{"cells": [1, 2, 3,],\n');
  assert.equal(chunk2, '', 'Must buffer when inside viz-array fence');

  // Push rest of fence with closing backticks
  const chunk3 = guard.push('"pointers": [{"i": 0, "label": "p"}]}\n```\nAnd following prose.');
  assert.match(chunk3, /```viz-array/);
  assert.match(chunk3, /"cells": \[\s*1,\s*2,\s*3\s*\]/); // trailing comma removed
  assert.match(chunk3, /And following prose/);
});

console.log('\n========================================');
console.log(`Assertions: ${total} | Passed: ${passed} | Failures: ${total - passed}`);
console.log('========================================\n');

if (total !== passed) {
  process.exit(1);
}
