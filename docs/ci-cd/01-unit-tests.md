---
title: "01. Unit Tests & Automated Verification"
description: "Why manual clicking misses probabilistic and off-by-one bugs like excuses[index + 1], and how writing a unit test with Node's built-in node:test and node:assert verifies behavior deterministically in milliseconds."
keywords: ["unit test", "node --test", "node:assert", "off-by-one bug", "automated testing", "JavaScript arrays"]
tags: ["ci-cd", "testing", "unit-tests"]
sidebar_position: 2
---

# 01. Unit Tests & Automated Verification

## Learning Objectives

By the end of this chapter, you will be able to:
1. Explain why **manual click-testing fails** systematically on randomized outputs, edge cases, and untouched code paths.
2. Construct a standalone **unit test** using Node.js's built-in `node:test` and `node:assert` modules with the universal three-part structure (*name · act · assert*).
3. Share pure logic safely between a browser script tag and Node's test runner using a guarded `module.exports` block.

---

## 1. Excuse-O-Matic 3000: Two Files, Zero Safety Net

Sam's web application **Excuse-O-Matic 3000** consists of two plain files—no frameworks, no build step—served straight from the `main` branch via **GitHub Pages**:

```html
<!-- index.html -->
<h1>Excuse-O-Matic 3000</h1>
<p>Your career-saving excuse machine.</p>
<h2 id="excuse">Click the button!</h2>
<button onclick="generateExcuse()">Generate Excuse</button>
<script src="excuse.js"></script>
```

```javascript
// excuse.js
const excuses = [
  "My cat ate my internet.",
  "My keyboard is on strike.",
  "I was debugging my coffee."
];

function getExcuse(index) {
  return excuses[index] || "No excuse found!";
}

function generateExcuse() {
  const index = Math.floor(Math.random() * excuses.length);
  document.getElementById("excuse").innerText = getExcuse(index);
}
```

![Excuse-O-Matic two-file architecture published directly from main branch](./diagrams/cicd-01-excuse-o-matic-app.svg)

Look at why GitHub Pages' default setup (*Deploy from branch `main`*) is dangerous even before teams grow: **every `git push` updates production live within seconds, whether the code works or not.**

---

## 2. The Off-By-One Bug That Passed a Manual Click

Late one night while cleaning up `excuse.js`, Sam mistakenly assumes arrays start counting from `1` and writes:

```javascript
function getExcuse(index) {
  return excuses[index + 1] || "No excuse found!";
}
```

Before pushing, Sam even opens the browser locally and clicks **Generate Excuse** once. It displays `"My keyboard is on strike."` Satisfied, Sam pushes—and the next morning Amy clicks the button and gets **`No excuse found!`**.

Why did Sam's manual check pass? Because JavaScript arrays are **0-indexed**, while `Math.floor(Math.random() * 3)` produces `{0, 1, 2}`:

![Off-by-one bug: 2 of 3 random clicks still look healthy while index 2 hits undefined](./diagrams/cicd-01-off-by-one-array-bug.svg)

- When `index = 0` (`1/3` chance): `excuses[1]` returns `"My keyboard is on strike."` — **looks valid!**
- When `index = 1` (`1/3` chance): `excuses[2]` returns `"I was debugging my coffee."` — **looks valid!**
- When `index = 2` (`1/3` chance): `excuses[3]` evaluates to `undefined` (in JavaScript, out-of-bounds array access does not throw; it returns `undefined`), so `||` substitutes **`"No excuse found!"`**!

**Core Principle:** *Manual clicking only samples what happened to appear on your screen once. A stochastic bug that fails `33%` of clicks looks completely green `67%` of the time.*

---

## 3. Writing Code That Checks Code (`node --test`)

To verify `getExcuse` deterministically across every index regardless of randomness, Sam writes a **unit test**—code that exercises **one isolated function**—in `excuse.test.js` using Node.js's built-in test runner (`node:test`) and assertion library (`node:assert`):

```javascript
// excuse.test.js
const test = require("node:test");
const assert = require("node:assert");
const { getExcuse } = require("./excuse.js");

test("returns the first excuse", () => {
  assert.strictEqual(getExcuse(0), "My cat ate my internet.");
});
```

So `require("./excuse.js")` works inside Node while `<script src="excuse.js">` still works cleanly in browsers (where `module` does not exist), Sam adds three lines at the bottom of `excuse.js`:

```javascript
if (typeof module !== "undefined") {
  module.exports = { getExcuse };
}
```

![Anatomy of a unit test: node --test failing on index + 1 then passing in 1.4ms](./diagrams/cicd-01-unit-test-anatomy.svg)

Running `node --test` inside the folder discovers every `*.test.js` file automatically:
- **With the `+ 1` bug still present:** `node --test` **fails immediately**, printing `expected: 'My cat ate my internet.'` vs `actual: 'My keyboard is on strike.'`. The exact bug that slipped past manual clicking is caught in milliseconds without opening a browser!
- **After removing `+ 1`:** `node --test` reports `tests 1 | pass 1 | fail 0`. From this second forward, any future regression touching line 8 instantly fails the suite.

Every unit test—whether written in Node (`node:test`), Python (`pytest`), Go (`testing`), or Java (`JUnit`)—has the exact same three-part anatomy:
1. **Name:** describes the contract (`"returns the first excuse"`).
2. **Execution:** calls the unit with controlled inputs (`getExcuse(0)`).
3. **Assertion:** proves expected equals actual (`assert.strictEqual(...)`).

---

## 4. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> Suppose Sam's single test checks `getExcuse(0) === "My cat ate my internet."`. Could `getExcuse(2)` still return `"No excuse found!"` if someone truncated the array or hardcoded index 2?</summary>

**Answer:** Yes! One test proves only the case it asserts (`getExcuse(0)`). A complete unit test suite tests boundary inputs: `getExcuse(0)`, `getExcuse(excuses.length - 1)` (the last item), and out-of-range inputs like `getExcuse(99)` → `"No excuse found!"`. Checking both the first element (`0`), last element (`N - 1`), and bounds catches off-by-one shifts at both ends.
</details>

<details>
<summary><strong>Question 2:</strong> Why did Sam test `getExcuse(index)` directly instead of calling `generateExcuse()` in his unit test?</summary>

**Answer:** Because `generateExcuse()` calls `Math.random()` (non-deterministic!) and touches `document.getElementById("excuse")` (a browser DOM object that does not exist in Node). Isolating the pure deterministic lookup (`getExcuse`) from DOM side effects makes unit testing instant and zero-dependency—while **Chapter 05** shows how missing DOM-to-JS integration leaves a blind spot that **End-to-End (E2E) tests** must cover!
</details>

---

## Chapter Navigation

- **Previous:** [00. Overview: From Manual Pushes to Self-Testing Code](#docs_ci-cd_00-overview)
- **Next:** [02. Continuous Integration & GitHub Actions](#docs_ci-cd_02-continuous-integration)
