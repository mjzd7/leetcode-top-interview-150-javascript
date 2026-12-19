---
title: "CI/CD — One-Shot Master Synthesis"
description: "Complete first-principles guide to Continuous Integration and Continuous Deployment: turning a manually pushed static web app into a self-testing, gated, revert-safe automated pipeline."
keywords: ["CI/CD", "continuous integration", "continuous deployment", "continuous delivery", "GitHub Actions", "unit testing", "branch protection", "git revert"]
tags: ["ci-cd", "devops", "github-actions", "master-synthesis"]
sidebar_position: 0
---

# CI/CD — One-Shot Master Synthesis

> *"Every line in a CI/CD workflow file exists because an engineer trusted human discipline once too often—or let testing and deployment remain two disconnected pipes."*

After forty years of watching student teams and production engineering groups build software, I notice the exact same pattern when people open their first `.github/workflows/ci.yml` file: keywords like `on:`, `jobs:`, `runs-on:`, `steps:`, `uses:`, and `needs:` look like arbitrary boilerplate meant to be copy-pasted blindly from Stack Overflow.

Nothing in a CI/CD configuration is arbitrary. **Every single line answers one concrete software-engineering failure.**

To make the entire pipeline intuitive from first principles, we follow Sam, Amy, and Ben as they harden **Excuse-O-Matic 3000**—a real, zero-framework JavaScript web application published via GitHub Pages. Starting from a single late-night bug (`No excuse found!`), each failure demands one layer of automation until the repository verifies every pull request, blocks broken merges, ships only passing code, and rolls back escaped browser bugs in seconds.

![CI/CD complete pipeline map from push to live](./diagrams/cicd-00-complete-pipeline-map.svg)

---

## Five Layers Derived From Five Concrete Failures

| Layer | What Broke in Production | Observable Symptom | Pipeline Line / Mechanism Added | What It Still Cannot Catch (Forcing the Next Layer) |
|---|---|---|---|---|
| **1. Unit Tests** | Off-by-one `excuses[index + 1]` silently passes 2 of 3 clicks | Boss sees `"No excuse found!"` on `index === 2` | `node --test` + `assert.strictEqual(getExcuse(0), ...)` | Humans forget to run tests at 2 AM (`SyntaxError`) |
| **2. Continuous Integration (CI)** | Missing comma skipped test run completely | Blank page & broken button live on `main` | `.github/workflows/ci.yml` with `on: push` on fresh `ubuntu-latest` | A failing red CI run *alerts* you while GitHub Pages still ships broken `main` |
| **3. Continuous Deployment (CD)** | CI fails red yet `pages-build-deployment` succeeds side-by-side | Bug reaches public site anyway despite red test | Switch Pages Source to Actions + add `deploy:` job gated by `needs: test` | Live site stays green, **but shared `main` stays broken** and blocks teammates |
| **4. Pull Requests + Required Checks** | Ben forgets a comma and pushes straight to `main` | Sam pulls broken `main`; all team deploys stall | `on: pull_request`, `if: github.event_name == 'push'`, branch rule requiring `[test]` | Passing unit test ignores broken DOM wiring (`onclick="generateExcuse()"`) |
| **5. E2E Tests + Rollbacks** | Renamed JS helper passes unit tests yet breaks browser button | `ReferenceError` in live browser console | Browser E2E click test + **GitHub Revert / `git revert`** | Restores last working version through CI/CD in seconds without panic debugging |

![CI/CD cheat sheet mapping five problems to fixes and YAML lines](./diagrams/cicd-06-cicd-cheat-sheet-and-loop.svg)

---

## Every Line of `.github/workflows/ci.yml` in Context

Below is the complete production workflow built step-by-step across Chapters 01–06:

![Complete annotated .github/workflows/ci.yml pipeline](./diagrams/cicd-06-complete-ci-yml-file.svg)

---

## Complete Study Path

| Chapter | Focus | Diagrams Included |
|---|---|---|
| **[00. Overview: From Manual Pushes to Self-Testing Code](#docs_ci-cd_00-overview)** | Why YAML keywords feel obscure in isolation; the 3 defensive layers of CI/CD | `cicd-00-excuse-o-matic-bug`, `cicd-00-complete-pipeline-map` |
| **[01. Unit Tests & Automated Verification](#docs_ci-cd_01-unit-tests)** | `Excuse-O-Matic 3000` codebase, off-by-one `index + 1` probability, `node --test` anatomy | `cicd-01-excuse-o-matic-app`, `cicd-01-off-by-one-array-bug`, `cicd-01-unit-test-anatomy` |
| **[02. Continuous Integration & GitHub Actions](#docs_ci-cd_02-continuous-integration)** | Manual amnesia, Martin Fowler's CI definition, ephemeral runners & workflow anatomy | `cicd-02-forgotten-test-fowler`, `cicd-02-github-actions-yaml-anatomy` |
| **[03. Continuous Deployment: Gating Live Releases](#docs_ci-cd_03-continuous-deployment)** | Disconnected CI vs Pages pitfall, `needs: test`, `public/` artifact upload, Deployment vs Delivery | `cicd-03-ci-failed-pages-still-deploys`, `cicd-03-deploy-job-needs-test`, `cicd-03-deployment-vs-delivery` |
| **[04. Pull Requests & Branch Protection](#docs_ci-cd_04-pull-requests-and-checks)** | Breaking shared `main` for teammates, `pull_request` vs `push`, enforced required checks | `cicd-04-two-devs-broken-main`, `cicd-04-pull-request-two-events`, `cicd-04-branch-protection-required-checks` |
| **[05. Escaped Bugs, End-to-End Tests & Git Revert](#docs_ci-cd_05-rollbacks-and-e2e-tests)** | Unit-test blind spots vs Playwright/DOM wiring, recovering production immediately with `git revert` | `cicd-05-green-tests-dead-button`, `cicd-05-git-revert-rollback` |
| **[06. The Complete Pipeline & Cheat Sheet](#docs_ci-cd_06-the-whole-pipeline)** | Throwing every historical failure at the finished `.github/workflows/ci.yml` | `cicd-06-complete-ci-yml-file`, `cicd-06-cicd-cheat-sheet-and-loop` |

---

## Chapter Navigation

- **Next:** [00. Overview: From Manual Pushes to Self-Testing Code](#docs_ci-cd_00-overview)
