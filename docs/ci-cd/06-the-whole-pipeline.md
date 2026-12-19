---
title: "06. The Complete Pipeline & Cheat Sheet"
description: "Walking line-by-line through the complete production .github/workflows/ci.yml workflow and verifying how every single historical failure is neutralized automatically."
keywords: ["CI/CD cheat sheet", "github actions workflow", "ci.yml", "devops summary", "automated testing", "pipeline loop"]
tags: ["ci-cd", "synthesis", "cheat-sheet"]
sidebar_position: 7
---

# 06. The Complete Pipeline & Cheat Sheet

## Learning Objectives

By the end of this chapter, you will be able to:
1. Read **every single line** of a working production GitHub Actions CI/CD file (`on`, `jobs`, `needs`, `if`, `permissions`, `environment`, `steps`, `uses`, `run`) and state the exact failure that put it there.
2. Trace how a mature pipeline neutralizes every historical bug—off-by-one logic, missing syntax commas, broken teammate pushes, and escaped UI bugs.

---

## 1. The Complete `.github/workflows/ci.yml` Workflow

Compare how readable this configuration looks now compared to Chapter 00—not one keyword is guesswork anymore:

![Complete annotated .github/workflows/ci.yml workflow file](./diagrams/cicd-06-complete-ci-yml-file.svg)

| YAML Line | Failure It Eliminates | Exact Behavior |
|---|---|---|
| `on: push: branches: [main]` | Manual builds after PR merge | Runs full test + deploy suite whenever code lands on `main` |
| `on: pull_request: branches: [main]` | Broken code landing on shared `main` | Tests PR branches *before* merging so teammates are never blocked |
| `runs-on: ubuntu-latest` | *"Works on my laptop"* environment drift | Spins up an ephemeral clean Linux VM per job and throws it away after |
| `uses: actions/checkout@v6` | Empty runner filesystem | Clones triggering commit onto the VM |
| `uses: actions/setup-node@v7` (`22`) | Runtime version mismatch | Pins exact Node `22` interpreter |
| `run: node --test` | Probabilistic manual-click misses & forgot-to-test syntax bugs | Runs automated assertions on every push/PR |
| `needs: test` | CI red while Pages deploys anyway | Blocks `deploy` unless `test` succeeded (`0` exit code) |
| `if: github.event_name == 'push'` | Unmerged PR trying to overwrite prod | Ensures `deploy` skips open PRs and deploys only merged `main` commits |
| `mkdir public && cp ... public/` | Exposing tests & CI configs publicly | Packages strictly runtime browser assets before publishing to GitHub Pages |
| Branch Protection + Required `[test]` | Teammate pushing `SyntaxError` straight to `main` | Blocks direct pushes & red PR merges until `test` reports green |
| `git revert` / Revert PR button | Bug escaping unit tests into live traffic | Emits a new inverse commit that flows through `test → deploy` cleanly in seconds |

---

## 2. Stress-Testing the Pipeline Against Every Old Failure

Throw every bug Excuse-O-Matic ever suffered back at the finished system:
1. **`excuses[index + 1]` off-by-one bug:** PR runs `test` → turns **red ✗**, merge locked, `deploy` skipped, live site stays untouched.
2. **Missing comma (`SyntaxError`) late at night:** Even if Ben skips running tests locally, CI rejects Ben's PR red **at the door**—`main` stays clean for Sam and production keeps humming.
3. **Attempted `git push origin main` directly:** Rejected immediately at GitHub's remote boundary by branch protection.
4. **Renamed `showExcuse()` slips past unit test:** One click of **Revert** (`git revert`) opens a Revert PR that passes `test`, merges, triggers `deploy`, and brings production back cleanly within seconds.

---

## 3. Master Cheat Sheet & Continuous Loop

![CI/CD cheat sheet and continuous write-test-ship-revert flywheel](./diagrams/cicd-06-cicd-cheat-sheet-and-loop.svg)

Real-world production pipelines add linting (`ESLint`), type-checking (`tsc`), security/dependency audits, Playwright E2E suites, staging environments, and multi-region canary rollouts—yet their **fundamental architecture never changes**:

$$\text{Write Code} \;\longrightarrow\; \text{Test Automatically (CI)} \;\longrightarrow\; \text{Ship Only Passing Code (CD)} \;\longrightarrow\; \text{Revert Fast if Necessary}$$

---

## 4. Seminar Final Check-In

<details>
<summary><strong>Comprehensive Design Question:</strong> A team adds ESLint + TypeScript type-checking + Node unit tests to their repo, puts them inside `.github/workflows/ci.yml`, and deploys a Docker container to AWS from a script developers run manually on laptops (`./deploy.sh`). Identify two fatal reliability gaps remaining in this workflow.</summary>

**Answer:** (1) **Disconnected Verification & Deployment:** Running `./deploy.sh` from a developer's laptop bypasses CI completely—an engineer can ship unpushed local edits or a failing `main` commit straight to production, defeating `needs: test`. Deployment must run inside the gated CD job after CI checks pass; (2) **Environment / Build Drift:** Building the Docker container on different engineers' laptops introduces local OS, architecture (`arm64` vs `amd64`), and cached file discrepancies that ephemeral CI runners eliminate.
</details>

---

## Chapter Navigation

- **Previous:** [05. Escaped Bugs, End-to-End Tests & Git Revert](#docs_ci-cd_05-rollbacks-and-e2e-tests)
- **Return to:** [One-Shot Master Synthesis](#docs_ci-cd_index)
