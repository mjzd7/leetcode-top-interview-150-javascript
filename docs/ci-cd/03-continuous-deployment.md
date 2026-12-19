---
title: "03. Continuous Deployment: Gating Live Releases"
description: "Why CI tests alone still let failing commits deploy when hosting publishes main independently, how the deploy job with needs: test enforces a hard release gate, and Continuous Deployment vs Continuous Delivery."
keywords: ["continuous deployment", "continuous delivery", "needs: test", "github pages artifact", "permissions", "id-token", "release gate"]
tags: ["ci-cd", "continuous-deployment", "github-pages"]
sidebar_position: 4
---

# 03. Continuous Deployment: Gating Live Releases

## Learning Objectives

By the end of this chapter, you will be able to:
1. Diagnose why **having passing/failing CI tests** still allows buggy commits into production when deployment runs as an unlinked parallel process.
2. Construct a gated **`deploy` job** (`needs: test`, scoped `permissions`, `environment: github-pages`, trimmed `public/` upload artifact) so a red test skips deployment cleanly.
3. Distinguish accurately between **Continuous Deployment** and **Continuous Delivery**.

---

## 1. The Red CI Run Whose Bug Still Went Live

Now Sam puts his new CI teammate to a real fire drill: he deliberately re-introduces the `+ 1` bug (`excuses[index + 1]`) and pushes to `main`.

On GitHub's **Actions** tab, two things appear right underneath one another:
- **`CI` failed ✗** (*expected `'My cat...'`, got `'My keyboard...'`*).
- **`pages-build-deployment` succeeded ✓** — and clicking the live website **returns `No excuse found!` again!**

![Why CI alerts you without stopping deployment when Pages builds from main independently](./diagrams/cicd-03-ci-failed-pages-still-deploys.svg)

**The Root Cause:** Checking (`CI`) and publishing (`GitHub Pages`) were two disconnected workflows triggered independently by the same push. Neither knew what the other did!

---

## 2. Connecting the Gate: `deploy` + `needs: test`

To prevent broken code from reaching live users, Sam takes publishing away from raw `main` pushes—switching GitHub repository **Settings → Pages → Source** from `Deploy from a branch` to **`GitHub Actions`**—and adds a second **`deploy` job** directly into the workflow:

```yaml
name: CI/CD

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

  deploy:
    needs: test                               # Wait for test; SKIP if test fails!
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pages: write
      id-token: write                         # Cryptographic token proving branch origin
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - name: Get the code
        uses: actions/checkout@v6
      - name: Keep only the website
        run: |
          mkdir public
          cp index.html excuse.js public/
      - name: Upload the website
        uses: actions/upload-pages-artifact@v5
        with:
          path: public
      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v5
```

![Deploy job gated by needs: test showing passing deploy vs skipped deploy when tests fail](./diagrams/cicd-03-deploy-job-needs-test.svg)

Look carefully at the crucial mechanics inside `deploy`:
1. **`needs: test` (The Circuit Breaker):** By default, jobs in a workflow run concurrently (`parallel`). Adding `needs: test` forces `deploy` to wait until `test` exits cleanly (`0`). If `test` fails red, **`deploy` is skipped (`0s`)**—the live site remains safely on the last passing build!
2. **Fresh Runner + Clean `public/` Bundle:** Because `deploy` runs on its *own* fresh `ubuntu-latest` VM, it runs `actions/checkout@v6` again, copies *only* visitor-facing runtime assets (`index.html`, `excuse.js`) into `public/`—leaving `excuse.test.js` and `.github/` behind—then uploads and publishes via `actions/deploy-pages@v5`.
3. **Scoped `permissions` & `id-token: write`:** Following least-privilege security, the job requests read access to repo contents plus an OIDC `id-token` proving to GitHub Pages which trusted branch & workflow triggered this deployment.

---

## 3. Continuous Deployment vs Continuous Delivery

Because people use the initials **CD** for two closely related practices, keep both definitions crisp:

![Continuous Deployment (automated green-to-live) vs Continuous Delivery (human approval gate)](./diagrams/cicd-03-deployment-vs-delivery.svg)

| Term | Rule After All Automated Tests Pass | When Used |
|---|---|---|
| **Continuous Deployment** | Every passing build deploys **automatically to production** with zero manual step. | Excuse-O-Matic, fast web SaaS, static docs, feature-flagged services |
| **Continuous Delivery** | Every passing build packages a **production-ready artifact** at all times, while a human chooses *when* to click release. | Regulated fintech releases, coordinated marketing launches, mobile app stores / firmware |

---

## 4. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> Why does `deploy` copy only `index.html` and `excuse.js` into a separate `public/` directory instead of passing `path: .` (the repository root) to `upload-pages-artifact`?</summary>

**Answer:** Publishing `.` exposes test files (`excuse.test.js`), workflow definitions (`.github/`), config metadata, READMEs, or developer scripts publicly over HTTP—and wastes bandwidth/attack surface. Explicitly staging only runtime deliverables into `public/` (`build artifact hygiene`) guarantees visitors receive *only* what the live website needs.
</details>

<details>
<summary><strong>Question 2:</strong> Why does the `deploy` job repeat `- uses: actions/checkout@v6` even though the `test` job already ran `checkout`?</summary>

**Answer:** Each job in GitHub Actions spins up its **own isolated runner VM**. The filesystem checked out during `test` lives on Runner A and is discarded when `test` finishes; Runner B starts empty for `deploy` and must check out the code (or download a build artifact uploaded by an earlier job).
</details>

---

## Chapter Navigation

- **Previous:** [02. Continuous Integration & GitHub Actions](#docs_ci-cd_02-continuous-integration)
- **Next:** [04. Pull Requests & Branch Protection](#docs_ci-cd_04-pull-requests-and-checks)
