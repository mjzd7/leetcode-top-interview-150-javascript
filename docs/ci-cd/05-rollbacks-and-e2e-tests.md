---
title: "05. Escaped Bugs, End-to-End Tests & Git Revert"
description: "Why green unit tests can still deploy broken browser wiring, why End-to-End (E2E) tests close DOM blind spots, and how rolling back with git revert / GitHub Revert recovers production fastest through CI/CD."
keywords: ["git revert", "rollback", "end-to-end test", "E2E test", "Playwright", "incident recovery", "ReferenceError"]
tags: ["ci-cd", "rollbacks", "e2e-testing", "git-revert"]
sidebar_position: 6
---

# 05. Escaped Bugs, End-to-End Tests & Git Revert

## Learning Objectives

By the end of this chapter, you will understand:
1. Why a **green CI suite** can still ship a broken site when unit tests check isolated helper functions rather than full-system wiring.
2. What an **End-to-End (E2E) browser test** covers that unit tests cannot—and why even E2E suites never catch every bug.
3. Why **rolling back with `git revert`** (creating a *new forward inverse commit* through the CI/CD pipeline) beats debugging blindly during a live outage.

---

## 1. A Green Run That Shipped a Dead Button

Even with `test`, `deploy`, PRs, and required checks wired up, **bugs will still escape tests.**

Suppose Sam refactors `excuse.js` cleanly by renaming `generateExcuse()` to a clearer name `showExcuse()`—and **forgets to update `<button onclick="generateExcuse()">` in `index.html`**:

![Green unit test misses HTML onclick mismatch, shipping a dead button; Playwright E2E test catches it](./diagrams/cicd-05-green-tests-dead-button.svg)

Look at why the entire safety pipeline passes green:
- `excuse.test.js` only imports and tests `getExcuse(0)`—which still passes!
- `test` turns **green ✓**; PR merges cleanly; `deploy` ships both files **green ✓**.
- Every live visitor clicking the button gets nothing, while DevTools prints: `Uncaught ReferenceError: generateExcuse is not defined`.

**Diagnosing the Testing Gap:** Unit tests verify one module in isolation (`getExcuse` in Node). Catching broken wiring between HTML, CSS, JavaScript, APIs, and browsers requires an **End-to-End (E2E) test** (e.g., Playwright or Cypress) that opens real `index.html` in headless Chromium, actually clicks `<button>Generate Excuse</button>`, and asserts that `#excuse` updates with zero `console`/`pageerror` exceptions.

---

## 2. Recover First, Debug Second: Rolling Back with `git revert`

Sam should add a browser E2E test afterward—**but Amy is on the phone right now and production is dead for every visitor.** In a multi-file incident, tracking down which line across twenty commits broke production takes valuable minutes or hours while users bounce.

**The Fastest Incident Response Rule:** *Do not debug live traffic—return immediately to the commit that already worked.*

![Rolling back a broken commit using git revert to emit a new inverse commit c3 through CI/CD](./diagrams/cicd-05-git-revert-rollback.svg)

Sam clicks **Revert** on the merged GitHub PR (or runs **`git revert <commit>`** locally and pushes):
1. Rather than rewriting shared history (`git reset --hard`, which breaks branch protection and teammates' clones), `git revert` creates a **brand-new commit `c3` (`PR #4 · Revert c2`)** whose diff is the exact inverse of broken commit `c2`.
2. Because it is just another normal commit/PR, **`test` checks it (`green ✓`), branch protection validates it, and `deploy` ships the clean old working button live within seconds!**

Once production stops bleeding (`incident resolved`), Sam investigates the browser `ReferenceError` calmly, fixes `<button onclick="showExcuse()">` alongside a new E2E test in a fresh PR, and merges cleanly.

---

## 3. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> Why must production incident rollbacks on protected `main` use **`git revert <sha>`** (a new forward commit) rather than rewriting branch pointers with `git reset --hard HEAD~1 && git push --force`?</summary>

**Answer:** Force-pushing (`--force`) is blocked by branch protection on `main`, bypasses audit trails, and corrupts git history on every teammate's laptop (who already pulled `c2`). More importantly in CI/CD, `git revert` enters the standard pipeline (`PR → test ✓ → deploy ✓`), ensuring the restored codebase still compiles, passes tests, and builds the exact `public/` bundle deterministically!
</details>

<details>
<summary><strong>Question 2:</strong> If End-to-End (E2E) tests catch HTML + JS + DB wiring bugs that unit tests miss, why don't teams replace all unit tests with E2E tests?</summary>

**Answer:** E2E tests boot browsers, servers, and databases—making them **$100\times$ slower** (minutes vs milliseconds) and far more sensitive to timing/network flakiness than pure function checks. Mature pipelines use the **Testing Pyramid**: hundreds of instant unit tests catching edge cases in milliseconds (`excuse.test.js`), backed by a focused set of critical-path E2E checks (login, checkout, button render) guarding full integration.
</details>

---

## Chapter Navigation

- **Previous:** [04. Pull Requests & Branch Protection](#docs_ci-cd_04-pull-requests-and-checks)
- **Next:** [06. The Complete Pipeline & Cheat Sheet](#docs_ci-cd_06-the-whole-pipeline)
