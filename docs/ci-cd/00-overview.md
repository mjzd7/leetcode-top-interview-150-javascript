---
title: "00. Overview: From Manual Pushes to Self-Testing Code"
description: "Why CI/CD configuration syntax feels intimidating when taught backwards, and the three concrete operational problems every automated delivery pipeline solves."
keywords: ["CI/CD overview", "pipeline architecture", "automation", "software engineering", "github actions"]
tags: ["ci-cd", "overview"]
sidebar_position: 1
---

# 00. Overview: From Manual Pushes to Self-Testing Code

## Learning Objectives

By the end of this introductory chapter, you will be able to:
1. Map the six core workflow keywords (`on:`, `jobs:`, `runs-on:`, `steps:`, `uses:`, `needs:`) directly to plain engineering questions.
2. Explain the three progressive layers of software delivery hygiene: **automated testing**, **gated deployment**, and **branch protection + fast rollback**.
3. Recognize why separating *verification* from *publishing* creates a silent security and reliability gap.

---

## 1. Why YAML Configs Look Like Gibberish

When engineers first try to add CI/CD to a project, they typically search online, copy a thirty-line `.github/workflows/ci.yml` file, and hope the green checkmark appears. Inside that file sit strange incantations: `on:`, `jobs:`, `runs-on:`, `steps:`, `uses:`, `needs:`, `id-token: write`.

In my experience teaching software engineering, **memorizing YAML syntax without first feeling the outage that caused each line is completely backwards.** Without the failure story, `needs: test` is just five random characters. Once you watch a red failing build push straight to live users because testing and deployment were running side by side without `needs: test`, you will never forget what that line means for the rest of your career.

![Excuse-O-Matic broken live site, six YAML keywords, and three progressive CI/CD goals](./diagrams/cicd-00-excuse-o-matic-bug.svg)

---

## 2. Three Questions That Build Any CI/CD Pipeline

Even the largest CI/CD systems at hyperscalers—spanning thousands of ephemeral Linux runners, browser suites, and staged production regions—follow the exact three-stage progression we construct for **Excuse-O-Matic 3000**:

1. **Part 1 — Catch bugs automatically before shipping (`CI`):**
   - Replace manual browser clicking with deterministic code assertions (**unit tests**).
   - Hand test execution to a dedicated machine that triggers automatically on every push (**GitHub Actions**) so no sleepy 2 AM commit skips checks.

2. **Part 2 — Ensure only tested, passing code goes live (`CD`):**
   - Wire deployment directly behind passing tests (`needs: test`) so failing code is physically incapable of overwriting the live public website.

3. **Part 3 — Keep shared `main` clean and recover when bugs slip past anyway:**
   - Require **Pull Requests** and **Required Status Checks** so a teammate's broken branch cannot land on `main` and freeze everyone else.
   - Maintain a **one-click / one-command rollback (`git revert`)** so bugs that bypass tests are undone safely through the very same pipeline.

![CI/CD complete map organized into three defensive layers](./diagrams/cicd-00-complete-pipeline-map.svg)

---

## 3. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> A solo developer pushes directly to `main` and promises to run tests manually on their laptop every single time. Why do experienced teams still automate tests on a remote CI server?</summary>

**Answer:** Two reasons: (1) **Human memory degrades reliably under fatigue and urgency**—skipping tests `"just this once for a one-line typo"` eventually ships a missing comma or broken import; (2) **Environment drift** ("works on my laptop") hides missing dependencies, cached files, or wrong runtime versions that an ephemeral clean CI runner (`ubuntu-latest`) exposes immediately.
</details>

<details>
<summary><strong>Question 2:</strong> Suppose tests already run on every push in GitHub Actions (`test` passes/fails), yet production stays broken when someone pushes bad code. What link is missing?</summary>

**Answer:** **Continuous Deployment gating (`needs: test`)**. Running tests in parallel while your hosting provider publishes straight from `main` means CI merely *observes* failures post-mortem without preventing deployment. Deployment must depend causally on the test job succeeding.
</details>

---

## Chapter Navigation

- **Previous:** [One-Shot Master Synthesis](#docs_ci-cd_index)
- **Next:** [01. Unit Tests & Automated Verification](#docs_ci-cd_01-unit-tests)
