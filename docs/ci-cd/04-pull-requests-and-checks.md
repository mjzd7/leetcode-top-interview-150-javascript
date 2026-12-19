---
title: "04. Pull Requests & Branch Protection"
description: "Why testing main after commits land still poisons shared development when teammates join, and how Pull Requests (on: pull_request + if: event_name == 'push') combined with Required Status Checks keep main permanently green."
keywords: ["pull request", "branch protection", "required status check", "pull_request trigger", "if github.event_name", "team CI"]
tags: ["ci-cd", "pull-requests", "branch-protection"]
sidebar_position: 5
---

# 04. Pull Requests & Branch Protection

## Learning Objectives

By the end of this chapter, you will be able to:
1. Explain why a failing push to `main` still damages a multi-developer team even when `needs: test` stops it from deploying live.
2. Add the **`pull_request`** trigger cleanly while guarding deployment with **`if: github.event_name == 'push'`**.
3. Configure **Branch Protection Rules** (requiring Pull Requests + Required Status Checks) so `main` physically refuses any untested or failing commit.

---

## 1. Two Developers, One Shared `main`

Notice we still only solved half of Martin Fowler's CI definition! When **Ben** joins the Excuse-O-Matic project, Sam and Ben now push into **one shared `main` branch**.

Ben writes a new excuse (`"My deployment pipeline needed emotional support."`), also forgets a trailing comma, and pushes straight to `main`:
- On Actions: `test` turns **red ✗**, and `deploy` is cleanly **skipped** (`live website stays safe!`).
- **But `main` itself is broken!** When Sam pulls `main` to continue his own feature, his tests fail on a syntax error he didn't write—**and until someone fixes Ben's comma on `main`, EVERY push by EVERY teammate goes red and nothing can ship!**

![When Ben pushes a missing comma directly to main, shared main breaks for the entire team](./diagrams/cicd-04-two-devs-broken-main.svg)

**The Timing Flaw:** Tests ran **too late**—*after* Ben's broken commit already entered `main`. We must force checks to pass **at the door before entering `main`**:
1. **A Pull Request (`pull_request`):** Holds Ben's branch outside `main` where tests run and humans inspect it.
2. **A Required Check (Branch Protection):** Keeps `main`'s door locked until `test` reports green (and optionally an approving reviewer signs off).

---

## 2. Two Triggers + Event Guard (`on: pull_request`)

To test Ben's branch *before* merge without deploying an unreviewed feature branch onto GitHub Pages, update `.github/workflows/ci.yml` with **two lines**:

```yaml
on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  test: ...
  deploy:
    needs: test
    if: github.event_name == 'push'   # Skip deploy during open PRs!
```

![Pull request event vs push event: PRs run test only; merging to main triggers push to run test + deploy](./diagrams/cicd-04-pull-request-two-events.svg)

Trace what happens on the two events cleanly:
- **Event 1 — `pull_request` (Ben opens/updates PR targeting `main`):** `test` runs on the merge preview of Ben's branch. `deploy` evaluates `if: github.event_name == 'push'` as `false` and **is skipped**, never publishing unmerged branch code!
- **Event 2 — `push` to `main` (PR gets merged into `main`):** Counts as a `push` event on `main`. Both `test` and `deploy` run—shipping the freshly integrated `main` live!

---

## 3. Enforcing the Lock: Branch Protection Rules

Wait: opening a workflow trigger for `pull_request` alone is still **only a polite suggestion**—nothing stops Ben from typing `git push origin main` directly and breaking `main` anyway!

In repository **Settings → Rules / Branches → Branch protection rule for `main`**, Sam flips the locks:
- **Require a pull request before merging** (blocks direct `git push origin main` completely; changes enter only via PR).
- **Require status checks to pass before merging** → Required check: **`test`** (disables the Merge button while `test` is running or failed red).
- *(Optional team scaling)* **Require approvals** (e.g., `1` teammate review before merge).

![Branch protection rules turning PRs and green checks into an enforced gate on main](./diagrams/cicd-04-branch-protection-required-checks.svg)

Now watch Ben's comma mistake replay safely:
1. Ben pushes his missing comma to `ben/add-excuse` and opens a PR.
2. GitHub runs `test` → turns **red ✗**. The Merge button stays **locked**; `main` and production stay 100% green and untouched for Sam.
3. Ben adds the missing comma, pushes to his PR branch → `test` turns **green ✓** → Merge button unlocks!
4. Clicking **Merge** creates a push on `main` → runs `test ✓ → deploy 🚀` → Ben's new excuse lands live!

---

## 4. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> Suppose Sam adds `if: github.event_name == 'push'` on `deploy:`, checks `Require a pull request before merging`, and forgets to add `test` to **Required status checks**. What can happen?</summary>

**Answer:** Anyone can open a PR whose tests fail red and **still click Merge immediately** (before waiting for `test` to finish or after seeing it fail!), pushing broken code directly onto `main`! Branch protection must name the exact job/check status (`test`) as *required* so GitHub blocks merging until that status arrives green.
</details>

<details>
<summary><strong>Question 2:</strong> Why does `pull_request` run tests right *after* a merge happens too (`on: push: branches: [main]`)? Isn't testing the PR enough?</summary>

**Answer:** Wait—think about **merge skew (concurrent PRs)**! Suppose PR #1 and PR #2 both pass independently against yesterday's `main`. PR #1 merges first (changing function signature `foo()`), and five minutes later PR #2 merges (still calling `foo()` cleanly against yesterday's copy) without re-running against updated `main`! Running `test` again on `push` to `main` (especially combined with `needs: test` on `deploy`, or **Merge Queues / Require branches to be up to date**) guarantees an incompatible combination of two passing PRs never silently deploys live!
</details>

---

## Chapter Navigation

- **Previous:** [03. Continuous Deployment: Gating Live Releases](#docs_ci-cd_03-continuous-deployment)
- **Next:** [05. Escaped Bugs, End-to-End Tests & Git Revert](#docs_ci-cd_05-rollbacks-and-e2e-tests)
