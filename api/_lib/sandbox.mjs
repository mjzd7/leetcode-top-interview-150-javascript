import { getQuickJS, shouldInterruptAfterDeadline, isSuccess } from 'quickjs-emscripten';
import { PROBLEMS, isPilotProblem, buildBundle } from './problems.mjs';

let modulePromise = null;

function getModule() {
  if (!modulePromise) modulePromise = getQuickJS();
  return modulePromise;
}

export const ENVELOPE_PREFIX = '__VERDICT__';
const ENVELOPE_MAX_CHARS = 1024 * 1024; // 1MB: verdicts beyond this are a protocol error

function readStringProp(ctx, errHandle, prop) {
  let handle = null;
  try {
    handle = ctx.getProp(errHandle, prop);
    const dumped = ctx.dump(handle);
    return typeof dumped === 'string' ? dumped : '';
  } catch {
    return '';
  } finally {
    try {
      if (handle) handle.dispose();
    } catch {
      // ignore disposal errors
    }
  }
}

function extractErrorMessage(ctx, errHandle) {
  // ctx.dump() is inconsistent across error shapes (sometimes the object,
  // sometimes just the stack string), so read name/message/stack directly.
  const name = readStringProp(ctx, errHandle, 'name') || 'Error';
  const message = readStringProp(ctx, errHandle, 'message');
  const stack = readStringProp(ctx, errHandle, 'stack');
  const head = message ? `${name}: ${message}` : name;
  if (stack) return stack.includes(head) ? stack : `${head}\n${stack}`;
  if (message) return head;
  // Thrown primitives have no name/message/stack: dump the value itself.
  try {
    const dumped = ctx.dump(errHandle);
    if (typeof dumped === 'string' && dumped) return dumped;
  } catch {
    // fall through to head
  }
  return head;
}

/**
 * Parse a verdict envelope from the dedicated slot or a log scan.
 * Returns the envelope object or null.
 */
export function parseVerdictEnvelope(envelopeRaw, logs = []) {
  const candidates = [];
  if (typeof envelopeRaw === 'string' && envelopeRaw.startsWith(ENVELOPE_PREFIX)) {
    candidates.push(envelopeRaw.slice(ENVELOPE_PREFIX.length));
  }
  for (let i = logs.length - 1; i >= 0; i--) {
    const line = logs[i];
    if (typeof line === 'string' && line.startsWith(ENVELOPE_PREFIX)) {
      candidates.push(line.slice(ENVELOPE_PREFIX.length));
    }
  }
  for (const raw of candidates) {
    try {
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed.passed === 'number' &&
        typeof parsed.failed === 'number' &&
        Array.isArray(parsed.tests)
      ) {
        return parsed;
      }
    } catch {
      // Malformed envelope: try the next candidate.
    }
  }
  return null;
}

/**
 * Standard zero-dependency DSA polyfills injected into sandbox runs.
 */
export const DSA_POLYFILLS_SOURCE = `
function ListNode(val, next) {
  this.val = (val === undefined ? 0 : val);
  this.next = (next === undefined ? null : next);
}

function arrayToList(arr) {
  if (!Array.isArray(arr) || arr.length === 0) return null;
  var head = new ListNode(arr[0]);
  var curr = head;
  for (var i = 1; i < arr.length; i++) {
    curr.next = new ListNode(arr[i]);
    curr = curr.next;
  }
  return head;
}

function listToArray(head) {
  var out = [];
  var seen = new Set();
  var curr = head;
  while (curr && !seen.has(curr)) {
    seen.add(curr);
    out.push(curr.val);
    curr = curr.next;
  }
  return out;
}

function TreeNode(val, left, right) {
  this.val = (val === undefined ? 0 : val);
  this.left = (left === undefined ? null : left);
  this.right = (right === undefined ? null : right);
}

function arrayToTree(arr) {
  if (!Array.isArray(arr) || arr.length === 0 || arr[0] === null || arr[0] === undefined) return null;
  var root = new TreeNode(arr[0]);
  var queue = [root];
  var i = 1;
  while (queue.length > 0 && i < arr.length) {
    var node = queue.shift();
    if (i < arr.length && arr[i] !== null && arr[i] !== undefined) {
      node.left = new TreeNode(arr[i]);
      queue.push(node.left);
    }
    i++;
    if (i < arr.length && arr[i] !== null && arr[i] !== undefined) {
      node.right = new TreeNode(arr[i]);
      queue.push(node.right);
    }
    i++;
  }
  return root;
}

function treeToArray(root) {
  if (!root) return [];
  var result = [];
  var queue = [root];
  while (queue.length > 0) {
    var node = queue.shift();
    if (node) {
      result.push(node.val);
      queue.push(node.left);
      queue.push(node.right);
    } else {
      result.push(null);
    }
  }
  while (result.length > 0 && result[result.length - 1] === null) {
    result.pop();
  }
  return result;
}

class PriorityQueue {
  constructor(compare = (a, b) => a - b) {
    this.heap = [];
    this.compare = compare;
  }
  size() { return this.heap.length; }
  isEmpty() { return this.heap.length === 0; }
  peek() { return this.heap[0] ?? null; }
  push(val) {
    this.heap.push(val);
    this._bubbleUp(this.heap.length - 1);
  }
  pop() {
    if (this.isEmpty()) return null;
    const top = this.heap[0];
    const bottom = this.heap.pop();
    if (!this.isEmpty()) {
      this.heap[0] = bottom;
      this._sinkDown(0);
    }
    return top;
  }
  _bubbleUp(idx) {
    while (idx > 0) {
      const parentIdx = (idx - 1) >> 1;
      if (this.compare(this.heap[idx], this.heap[parentIdx]) >= 0) break;
      [this.heap[idx], this.heap[parentIdx]] = [this.heap[parentIdx], this.heap[idx]];
      idx = parentIdx;
    }
  }
  _sinkDown(idx) {
    const len = this.heap.length;
    while (true) {
      let smallest = idx;
      const left = 2 * idx + 1;
      const right = 2 * idx + 2;
      if (left < len && this.compare(this.heap[left], this.heap[smallest]) < 0) smallest = left;
      if (right < len && this.compare(this.heap[right], this.heap[smallest]) < 0) smallest = right;
      if (smallest === idx) break;
      [this.heap[idx], this.heap[smallest]] = [this.heap[smallest], this.heap[idx]];
      idx = smallest;
    }
  }
}

class FastQueue {
  constructor() {
    this.items = [];
    this.head = 0;
  }
  enqueue(val) { this.items.push(val); }
  dequeue() {
    if (this.isEmpty()) return null;
    const val = this.items[this.head++];
    if (this.head > 1000 && this.head * 2 >= this.items.length) {
      this.items = this.items.slice(this.head);
      this.head = 0;
    }
    return val;
  }
  peek() { return this.isEmpty() ? null : this.items[this.head]; }
  size() { return this.items.length - this.head; }
  isEmpty() { return this.size() === 0; }
}

class DisjointSetUnion {
  constructor(n) {
    this.parent = new Int32Array(n);
    this.rank = new Int32Array(n);
    this.count = n;
    for (let i = 0; i < n; i++) {
      this.parent[i] = i;
      this.rank[i] = 0;
    }
  }
  find(i) {
    if (this.parent[i] === i) return i;
    return (this.parent[i] = this.find(this.parent[i]));
  }
  union(i, j) {
    const rootI = this.find(i);
    const rootJ = this.find(j);
    if (rootI === rootJ) return false;
    if (this.rank[rootI] < this.rank[rootJ]) {
      this.parent[rootI] = rootJ;
    } else if (this.rank[rootI] > this.rank[rootJ]) {
      this.parent[rootJ] = rootI;
    } else {
      this.parent[rootJ] = rootI;
      this.rank[rootI]++;
    }
    this.count--;
    return true;
  }
  connected(i, j) { return this.find(i) === this.find(j); }
}

class TrieNode {
  constructor() {
    this.children = new Map();
    this.isEndOfWord = false;
  }
}

class Trie {
  constructor() { this.root = new TrieNode(); }
  insert(word) {
    let node = this.root;
    for (const char of word) {
      if (!node.children.has(char)) node.children.set(char, new TrieNode());
      node = node.children.get(char);
    }
    node.isEndOfWord = true;
  }
  search(word) {
    let node = this.root;
    for (const char of word) {
      if (!node.children.has(char)) return false;
      node = node.children.get(char);
    }
    return node.isEndOfWord;
  }
  startsWith(prefix) {
    let node = this.root;
    for (const char of prefix) {
      if (!node.children.has(char)) return false;
      node = node.children.get(char);
    }
    return true;
  }
}
`;

/**
 * Execute untrusted JS in a QuickJS sandbox.
 *
 * Guarantees:
 * - No network, no fs, no process: the context exposes only a logging console.
 * - Timeout via interrupt handler: infinite loops surface as `timedOut: true`.
 * - Bounded memory via runtime.setMemoryLimit (breach -> error verdict).
 * - Stdout captured with a char cap; overflow sets `truncated: true`.
 *
 * Returns { ok, logs, truncated, error?, timedOut? }.
 * - ok=true: code ran; verdict envelope (if any) is in `logs`.
 * - ok=false, timedOut=true: interrupt fired (infinite loop / extreme compute).
 * - ok=false, error set: syntax error, thrown error, or OOM.
 */
export async function executeUserCode(
  source,
  { timeoutMs = 3000, memoryLimitBytes = 16 * 1024 * 1024, maxLogChars = 100000 } = {},
) {
  const QuickJS = await getModule();
  const runtime = QuickJS.newRuntime();
  runtime.setMemoryLimit(memoryLimitBytes);
  const deadline = Date.now() + timeoutMs;
  runtime.setInterruptHandler(shouldInterruptAfterDeadline(deadline));
  const ctx = runtime.newContext();

  const logs = [];
  let loggedChars = 0;
  let truncated = false;
  let envelopeRaw = null;
  const appendLog = (line) => {
    if (line.startsWith(ENVELOPE_PREFIX)) {
      if (line.length > ENVELOPE_MAX_CHARS) {
        truncated = true;
        return;
      }
      envelopeRaw = line;
      return;
    }
    if (loggedChars + line.length > maxLogChars) {
      truncated = true;
      const room = Math.max(0, maxLogChars - loggedChars);
      if (room > 0) {
        logs.push(line.slice(0, room));
        loggedChars = maxLogChars;
      }
      return;
    }
    logs.push(line);
    loggedChars += line.length;
  };
  const sink = (...args) => {
    appendLog(
      args
        .map((a) => {
          try {
            const d = ctx.dump(a);
            return typeof d === 'string' ? d : JSON.stringify(d);
          } catch {
            return '[unserializable]';
          }
        })
        .join(' '),
    );
  };

  const logFn = ctx.newFunction('log', sink);
  const errFn = ctx.newFunction('error', sink);
  const warnFn = ctx.newFunction('warn', sink);
  const consoleObj = ctx.newObject();
  ctx.setProp(consoleObj, 'log', logFn);
  ctx.setProp(consoleObj, 'error', errFn);
  ctx.setProp(consoleObj, 'warn', warnFn);
  ctx.setProp(ctx.global, 'console', consoleObj);
  logFn.dispose();
  errFn.dispose();
  warnFn.dispose();
  consoleObj.dispose();

  let outcome;
  try {
    const result = ctx.evalCode(source, 'submission.mjs');
    if (isSuccess(result)) {
      result.value.dispose();
      outcome = { ok: true };
    } else {
      const message = extractErrorMessage(ctx, result.error);
      result.error.dispose();
      const interrupted = /interrupted/i.test(message);
      const oom = /out of memory|memory limit/i.test(message);
      outcome = {
        ok: false,
        error: interrupted ? 'Time Limit Exceeded' : oom ? 'Memory Limit Exceeded' : message,
        timedOut: interrupted,
      };
    }
  } finally {
    ctx.dispose();
    runtime.dispose();
  }

  return { ...outcome, logs, truncated, envelopeRaw };
}

/**
 * Three-mode execution verification for agentic tools:
 * 1. Official pilot suite mode (if problemSlug is in PROBLEMS and no custom testCases).
 * 2. Custom testCases mode (custom harness with DSA polyfills and deep equality).
 * 3. Standalone script mode (preloaded DSA polyfills, returns console logs / runtime status).
 */
export async function verifyJsCode({
  code,
  problemSlug,
  testCases,
  timeoutMs = 1500,
  memoryLimitBytes = 16 * 1024 * 1024,
}) {
  if (!code || typeof code !== 'string') {
    return { ok: false, text: '[verify_js_code failed] No JavaScript code was provided.' };
  }

  // Mode 1: Official Judge Suite Mode
  if (problemSlug && isPilotProblem(problemSlug) && (!Array.isArray(testCases) || testCases.length === 0)) {
    const pilot = PROBLEMS[problemSlug];
    const bundle = buildBundle({
      userCode: code,
      fnName: pilot.fnName,
      codec: pilot.codec,
      tests: pilot.tests,
      equivalence: pilot.equivalence,
    });

    const res = await executeUserCode(bundle, { timeoutMs, memoryLimitBytes });
    const verdict = parseVerdictEnvelope(res.envelopeRaw, res.logs);

    if (verdict) {
      const allPassed = verdict.failed === 0;
      let text = `[QuickJS Sandbox: ${problemSlug} Test Suite]\n`;
      text += `Verdict: ${verdict.passed}/${verdict.passed + verdict.failed} tests passed (${allPassed ? 'ALL PASSED' : 'SOME FAILED'})\n\n`;

      if (Array.isArray(verdict.tests) && verdict.tests.length) {
        text += 'Test Cases:\n';
        for (let i = 0; i < verdict.tests.length; i++) {
          const t = verdict.tests[i];
          const status = t.passed ? 'PASSED' : 'FAILED';
          text += `  Test #${i + 1}: ${status}\n`;
          if (t.input !== undefined) text += `    Input:    ${JSON.stringify(t.input)}\n`;
          if (t.expected !== undefined) text += `    Expected: ${JSON.stringify(t.expected)}\n`;
          if (t.actual !== undefined) text += `    Got:      ${JSON.stringify(t.actual)}\n`;
          if (t.error) text += `    Error:    ${t.error}\n`;
        }
      }

      const userLogs = (res.logs || []).filter((l) => !l.startsWith(ENVELOPE_PREFIX));
      if (userLogs.length) {
        text += `\nConsole Logs:\n${userLogs.slice(0, 30).join('\n')}\n`;
      }
      return { ok: allPassed, text, verdict };
    }

    if (!res.ok) {
      return {
        ok: false,
        text: `[QuickJS Sandbox: ${problemSlug} Test Suite]\nExecution failed: ${res.error}\n${res.logs?.length ? `\nLogs:\n${res.logs.join('\n')}` : ''}`,
        error: res.error,
      };
    }
  }

  // Mode 2: Custom test cases mode
  if (Array.isArray(testCases) && testCases.length > 0) {
    const customHarness = `
var __JUDGE_LOG__ = console.log.bind(console);
${DSA_POLYFILLS_SOURCE}

${code}

;(function() {
  function __deepEqual(a, b) {
    if (a === b) return true;
    if (a == null || b == null) return a === b;
    if (typeof a !== typeof b) return false;
    if (typeof a === 'number') return Math.abs(a - b) < 1e-7;
    if (Array.isArray(a) || Array.isArray(b)) {
      if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
      for (var i = 0; i < a.length; i++) {
        if (!__deepEqual(a[i], b[i])) return false;
      }
      return true;
    }
    if (typeof a === 'object') {
      var ak = Object.keys(a);
      var bk = Object.keys(b);
      if (ak.length !== bk.length) return false;
      for (var j = 0; j < ak.length; j++) {
        var k = ak[j];
        if (!__deepEqual(a[k], b[k])) return false;
      }
      return true;
    }
    return false;
  }

  var __TESTS__ = ${JSON.stringify(testCases)};
  var __PASSED__ = 0;
  var __FAILED__ = 0;
  var __RESULTS__ = [];

  // Locate callable function
  var __FN__ = null;
  var __fnCandidates = [];
  try {
    if (typeof twoSum === 'function') __fnCandidates.push(twoSum);
    if (typeof isValid === 'function') __fnCandidates.push(isValid);
    if (typeof searchInsert === 'function') __fnCandidates.push(searchInsert);
    if (typeof invertTree === 'function') __fnCandidates.push(invertTree);
    if (typeof climbStairs === 'function') __fnCandidates.push(climbStairs);
    if (typeof solve === 'function') __fnCandidates.push(solve);
    if (typeof solution === 'function') __fnCandidates.push(solution);
  } catch (e) {}

  // Look for any declared function in globalThis
  if (__fnCandidates.length > 0) {
    __FN__ = __fnCandidates[0];
  } else {
    // Attempt eval of first function found
    var match = ${JSON.stringify(code)}.match(/function\\s+([a-zA-Z0-9_$]+)/);
    if (match && match[1]) {
      try { __FN__ = eval(match[1]); } catch (e) {}
    }
  }

  for (var i = 0; i < __TESTS__.length; i++) {
    var tc = __TESTS__[i];
    var args = Array.isArray(tc.args) ? tc.args.slice() : [tc.args];
    var expected = tc.expected;
    try {
      if (typeof __FN__ !== 'function') {
        throw new Error('Could not automatically determine solution function name. Please declare a named function.');
      }
      var got = __FN__.apply(null, args);
      // In-place mutator check if function returns undefined
      if (got === undefined && args.length > 0 && expected !== undefined) {
        got = args[0];
      }
      var pass = expected !== undefined ? __deepEqual(got, expected) : true;
      if (pass) __PASSED__++; else __FAILED__++;
      __RESULTS__.push({
        passed: pass,
        input: tc.args,
        expected: expected,
        actual: got
      });
    } catch (err) {
      __FAILED__++;
      __RESULTS__.push({
        passed: false,
        input: tc.args,
        expected: expected,
        error: String(err && err.message ? err.message : err)
      });
    }
  }

  __JUDGE_LOG__("${ENVELOPE_PREFIX}" + JSON.stringify({
    passed: __PASSED__,
    failed: __FAILED__,
    tests: __RESULTS__
  }));
})();
`;

    const res = await executeUserCode(customHarness, { timeoutMs, memoryLimitBytes });
    const verdict = parseVerdictEnvelope(res.envelopeRaw, res.logs);

    if (verdict) {
      const allPassed = verdict.failed === 0;
      let text = `[QuickJS Sandbox: Custom Test Cases]\n`;
      text += `Verdict: ${verdict.passed}/${verdict.passed + verdict.failed} tests passed (${allPassed ? 'ALL PASSED' : 'SOME FAILED'})\n\n`;

      for (let i = 0; i < verdict.tests.length; i++) {
        const t = verdict.tests[i];
        const status = t.passed ? 'PASSED' : 'FAILED';
        text += `  Test #${i + 1}: ${status}\n`;
        if (t.input !== undefined) text += `    Input:    ${JSON.stringify(t.input)}\n`;
        if (t.expected !== undefined) text += `    Expected: ${JSON.stringify(t.expected)}\n`;
        if (t.actual !== undefined) text += `    Got:      ${JSON.stringify(t.actual)}\n`;
        if (t.error) text += `    Error:    ${t.error}\n`;
      }

      const userLogs = (res.logs || []).filter((l) => !l.startsWith(ENVELOPE_PREFIX));
      if (userLogs.length) {
        text += `\nConsole Logs:\n${userLogs.slice(0, 30).join('\n')}\n`;
      }
      return { ok: allPassed, text, verdict };
    }

    if (!res.ok) {
      return {
        ok: false,
        text: `[QuickJS Sandbox: Custom Test Cases]\nExecution failed: ${res.error}\n${res.logs?.length ? `\nLogs:\n${res.logs.join('\n')}` : ''}`,
        error: res.error,
      };
    }
  }

  // Mode 3: Standalone script mode
  const scriptSource = `
var __JUDGE_LOG__ = console.log.bind(console);
${DSA_POLYFILLS_SOURCE}

${code}
`;

  const res = await executeUserCode(scriptSource, { timeoutMs, memoryLimitBytes });
  if (!res.ok) {
    return {
      ok: false,
      text: `[QuickJS Sandbox: Script Execution Error]\nError: ${res.error}\n${res.logs?.length ? `\nLogs:\n${res.logs.join('\n')}` : ''}`,
      error: res.error,
    };
  }

  let text = `[QuickJS Sandbox: Script Executed Successfully]\n`;
  if (res.logs && res.logs.length) {
    text += `Output:\n${res.logs.join('\n')}\n`;
  } else {
    text += `(Code executed with 0 errors and no console output)\n`;
  }

  return { ok: true, text };
}
