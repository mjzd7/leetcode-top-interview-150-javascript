---
title: "02. Continuous Integration & GitHub Actions"
description: "Why relying on developers to run tests manually fails under fatigue, what Continuous Integration truly means (Martin Fowler), and how every line of .github/workflows/ci.yml spins up an ephemeral runner on push."
keywords: ["continuous integration", "GitHub Actions", "ci.yml", "YAML", "ephemeral runner", "ubuntu-latest", "Martin Fowler"]
tags: ["ci-cd", "github-actions", "continuous-integration"]
sidebar_position: 3
---

# 02. Continuous Integration & GitHub Actions

## Learning Objectives

By the end of this chapter, you will be able to:
1. Explain why *"I will just remember to run `node --test` before every push"* inevitably fails.
2. State **Martin Fowler's** two-part definition of **Continuous Integration** (frequent team merges + automated build-and-test verification).
3. Read and explain every keyword in a GitHub Actions workflow (`on`, `jobs`, `runs-on`, `steps`, `uses`, `with`, `run`) and why **ephemeral throwaway runners** eliminate hidden state bugs.

---

## 1. The Midnight Forgotten Test

Unit tests catch bugs reliably **only if someone executes them**. When Ben asks *"Why not just remember to run `node --test` before every push?"*, Sam tries doing exactly that—until one late night he appends a new excuse and forgets a single comma:

```javascript
const excuses = [
  "My cat ate my internet.",
  "My keyboard is on strike.",
  "I was debugging my coffee."        // MISSING COMMA!
  "My Wi-Fi was emotionally unavailable."
];
```

Tired, Sam skips running `node --test` and runs `git push`. Because a `SyntaxError` prevents the entire `excuse.js` file from parsing in the browser, **not a single button click works on the live site.** Had `node --test` executed, importing `excuse.js` would have failed cleanly in milliseconds.

![Sam skips running node --test once, pushing a SyntaxError; Martin Fowler's CI definition](./diagrams/cicd-02-forgotten-test-fowler.svg)

This incident illustrates why manual discipline is a broken control loop. **Software engineering replaces willpower with automation:** take the job of remembering away from humans and assign it to an always-on server—**Continuous Integration (CI)**.

In his foundational essay *"Continuous Integration"*, **Martin Fowler** defines the practice cleanly:

> *"Each member of a team integrates their work with colleagues at least daily — leading to multiple integrations per day. Each integration is verified by an automated build (including test) to detect integration errors as quickly as possible."*

Notice CI has **two halves**:
- **Automated build & test verification** on every change (which fixes Sam's forgotten test today).
- **Frequent small integrations onto a shared mainline** (which becomes critical in Chapter 04 when Ben joins the repo).

---

## 2. Dissecting `.github/workflows/ci.yml`

Because Sam's code is hosted on GitHub, **GitHub Actions** provides built-in cloud runners (`ubuntu-latest`, `windows`, `macOS`—free for standard public repositories) triggered automatically by placing one YAML file inside `.github/workflows/ci.yml`:

```yaml
name: CI

on:
  push:
    branches: [main]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - name: Get the code
        uses: actions/checkout@v6
      - name: Set up Node.js
        uses: actions/setup-node@v7
        with:
          node-version: 22
      - name: Run the tests
        run: node --test
```

![GitHub Actions workflow YAML mapped step-by-step to an ephemeral ubuntu-latest runner](./diagrams/cicd-02-github-actions-yaml-anatomy.svg)

Trace what happens under the hood the instant `git push` reaches `main`:

1. **`on: push: branches: [main]` (Event Trigger):** Tells GitHub which repository event wakes this workflow.
2. **`jobs: test:` (Execution Unit):** A workflow contains one or more **jobs**. Unless constrained with `needs:`, separate jobs run **in parallel** on separate machines.
3. **`runs-on: ubuntu-latest` (Fresh Ephemeral Runner):** GitHub boots a clean Linux virtual machine with zero pre-loaded repository files, runs the steps, and **destroys the VM immediately afterward**. Nothing cached in an engineer's global `~/.npm` or old build artifacts can contaminate the next run!
4. **`steps:` (Sequential To-Do List):** Inside that single runner, steps run strictly top-to-bottom:
   - `uses: actions/checkout@v6`: Runs a reusable community Action that clones Sam's repository onto the empty runner.
   - `uses: actions/setup-node@v7` + `with: node-version: 22`: Installs a deterministic Node.js `v22` runtime.
   - `run: node --test`: Executes the exact shell command Sam forgot at midnight.

On push, GitHub's **Actions** tab logs every step green (`Get the code ✓ → Set up Node.js ✓ → Run the tests ✓`). If that comma ever goes missing again—at 2:00 AM on a holiday—the Actions runner turns bright red without any human lifting a finger.

---

## 3. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> Why does GitHub Actions boot a brand-new throwaway `ubuntu-latest` VM on every run instead of keeping one warm server with the repository already checked out?</summary>

**Answer:** Persistent stateful build servers accumulate invisible drift over time—leftover environment variables, globally installed packages, stale `node_modules`, temp files in `/tmp`, or uncommitted local artifacts. A build that passes only because of a manual tweak made six months ago on a shared build box hides broken setup instructions. Ephemeral runners guarantee **reproducibility**: if your workflow passes, the repo builds cleanly from zero on a bare machine.
</details>

<details>
<summary><strong>Question 2:</strong> Suppose a workflow omits `- uses: actions/checkout@v6` and goes straight to `run: node --test`. What happens and why?</summary>

**Answer:** The step fails immediately (`No files found` / exit error) because a freshly booted GitHub runner starts with an **empty working directory**—unlike your laptop, it does not contain your source files until `actions/checkout` explicitly clones the triggering commit onto the runner.
</details>

---

## Chapter Navigation

- **Previous:** [01. Unit Tests & Automated Verification](#docs_ci-cd_01-unit-tests)
- **Next:** [03. Continuous Deployment: Gating Live Releases](#docs_ci-cd_03-continuous-deployment)
