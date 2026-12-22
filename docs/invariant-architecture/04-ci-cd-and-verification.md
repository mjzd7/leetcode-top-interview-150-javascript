# 04. CI/CD, Testing & Release Pipeline

I run **two** deployment surfaces and **one** local super-suite, and for a long time I pretended they were the same thing. They are not. GitHub Actions builds and tests every pull request but only publishes GitHub Pages on a `push` to `main`; Vercel watches the same branch with its own build command; and `npm run verify` is a third, longer checklist that neither runner executes in full. This chapter is the honest map of those three checklists, the tests they actually call, the gaps between them, and the rollback paths I reach for when a green run still ships a broken portal.

The mental model worth keeping: **a green badge is a statement about what you tested, not a statement about what works.** Every gap in this chapter is the distance between those two sentences.

![CI vs local verify drift: one workflow, one vercel build hook, and a third local checklist with scripts missing in both directions](./diagrams/ia-04-cicd-verify-drift.svg)

## The three entry points

| Entry point | Trigger | Command list | What it publishes |
|---|---|---|---|
| `.github/workflows/deploy.yml` | `push` to `main`/`master`, `pull_request`, `workflow_dispatch` | 19 explicit steps, listed below | GitHub Pages, **only** on `push` (three gated steps) |
| Vercel build hook | Vercel git integration on the deployed branch | `npm run build:deploy` = `gen:blocks && gen:traces && build` (`vercel.json:4`) | `docs/` as the live portal at `invariant.mohitdagar.in` |
| `npm run verify` (`package.json:31`) | A human typing it locally | 19 chained invocations | Nothing — a pre-push confidence check |

The workflow carries a `timeout-minutes: 30` (`deploy.yml:31`). That number is not generous by taste: the comment at `deploy.yml:26-30` records a run cancelled at **916 s** when the bound was `15`, with the E2E step cut off and the Pages deploy skipped. It also warns that the apparent step total (~250 s in an older note) ignored `npm ci`, `playwright install`, the build, and the two tool installs. I size the job, not the visible steps.

Everything below is read straight from `package.json` and `deploy.yml` at commit `c884b5c` — re-run `npm run ...` before quoting an assertion count, because the README itself asks for that.

---

## Layer 1 — Unit & Static Tests

**How these tests are arranged:** `validate` is a schema/code-fence gate, `audit:check` is a counting gate, `test`/`test:judge`/`test:chat` execute behavior, `test:fonts` checks asset wiring, and `test:ai` / `eval:chat` are the retrieval-and-agent tier that exists on disk but is wired into neither runner. The README documents `828` assertions for `test`, `64` for `test:judge`, and `395` for `test:chat`; treat those as the last recorded numbers, not constants.

### Exact script inventory

| Script | Command (`package.json`) | Runs in `deploy.yml`? | Runs in `verify`? | Note |
|---|---|---|---|---|
| `validate` | `node scripts/validate-guide.mjs` | yes (step 5) | yes | Uses `sg` from `@ast-grep/cli ^0.45.3` (devDependency, `package.json:62`); locally at `~/.nvm/versions/node/v26.5.0/bin/sg` |
| `audit` | `node scripts/audit-curriculum.mjs` | no | no | Full report form; CI and `verify` call `audit:check` instead |
| `audit:check` | `node scripts/audit-curriculum.mjs --check` | yes (step 10) | yes | Both scripts' `SKIP_DIRS` contain `docs` (`audit-curriculum.mjs:36`, `validate-guide.mjs:233`) |
| `test` | `node scripts/test-runner.mjs` | yes (step 6) | yes | Regenerates `build/blocks.json` via `execFileSync('node', …/gen-blocks.mjs)` when missing (`test-runner.mjs:1970`) |
| `test:judge` | `node scripts/test-judge.mjs` | yes (step 7) | yes | QuickJS sandbox, verdict driver, session helpers, route guards |
| `test:chat` | `node scripts/test-chat.mjs` | yes (step 8) | yes | Tools, fencing, SSRF, token budgets, loop, auth, rate limits |
| `test:chat:live` | `node scripts/test-chat-live.mjs` | no | no | Hits the real provider and spends tokens — deliberately a manual smoke test |
| `test:fonts` | `node scripts/test-fonts.mjs` | yes (step 9) | yes | Guards the three font role vars in `docs/assets/fonts/fonts.css` |
| `test:rag` | `node scripts/test-rag.mjs` | no | no | Member of `test:ai` |
| `test:agent-tools` | `node scripts/test-agent-tools.mjs` | no | no | Member of `test:ai` |
| `test:gateway` | `node scripts/test-gateway.mjs` | no | no | Member of `test:ai` |
| `test:semantic-cache` | `node scripts/test-semantic-cache.mjs` | no | no | Member of `test:ai` |
| `test:tracing` | `node scripts/test-tracing.mjs` | no | no | Member of `test:ai` |
| `test:ai` | the five scripts above, chained (`package.json:27`) | **no** | **no** | The gap: gateway/circuit/cache code can regress with every gate green |
| `eval:chat` | `node scripts/eval-chat.mjs` | **no** | **no** | `tests/fixtures/eval-dataset.json` v3.0.0, `30` cases: retrieval, sandbox, injection |
| `test:gen-traces` | `node scripts/test-gen-traces.mjs` | **no** | **no** | The trace generator itself has no dedicated test in either runner |
| `csp:hash` | `node scripts/refresh-csp-hash.mjs` | **no** | **no** | No gate detects drift in the `vercel.json:35` CSP hash |
| `test:trace` | `node scripts/test-trace.mjs` | yes (step 12) | yes | Picks its diff renderer by whether `delta` is on `PATH` |
| `test:trace-runner` | `node scripts/test-trace-runner.mjs` | yes (step 13) | **no** | ~190 s — the most expensive step, kept separate for attribution |
| `test:envelope`, `test:serialize`, `test:validate`, `test:codecs`, `test:instrument`, `test:cases`, `test:doc-traces`, `test:dryrun-player`, `test:dryrun-render` |each via its own `node scripts/test-*.mjs` | **no** | yes | The nine-script block that only `verify` knows about |
| `gen:blocks` | `node scripts/gen-blocks.mjs` | implicit via `npm test` | via `test` | No explicit step in `deploy.yml`; it happens as a side effect of `test` |
| `gen:traces` | `node scripts/gen-traces.mjs` | yes (step 11) | yes | Produces the golden corpus `test:trace` consumes |
| `build` | `node scripts/build-site.mjs` | yes (step 14) | yes | In `verify`, runs immediately before `test:e2e` |
| `test:e2e` | `playwright test` | yes (step 16, as `npx playwright test`) | yes | See Layer 5 |

**Two undeclared tools matter here.** `validate` needs `sg` (declared in `devDependencies`, so `npm ci` provides it); `test:trace` needs `delta` (declared nowhere). `deploy.yml:50-57` therefore installs `delta` explicitly — `cargo install --locked delta`, falling back to the `0.18.2` release binary — and then asserts `delta --version`. The comment explains why: without it, four assertions fail with `renderer was "text"`, and the fallback-hiding tests cannot pass vacuously. Locally `delta` sits at `/opt/homebrew/bin/delta`.

### Mapping matrix — Layer 1

| Practice | How Invariant Implements It Today | What Breaks at 10× / 100× | Exact Gap & Fix (file + trade-off) |
|---|---|---|---|
| Unit & static tests | `Implemented` — schema (`validate`/`sg`), counts (`audit:check`), execution (`test`, `test:judge`, `test:chat`), fonts (`test:fonts`) all run in CI | More guides and codecs mean more assertions per run; the 30-minute job bound becomes the real ceiling, not the test logic | Split `build-and-deploy` into `test` + `deploy` jobs and fan the unit scripts into parallel shards; trade-off: more Actions minutes and harder log correlation |
| Retrieval / agent tests | `Partial / Unwired` — `test:ai` and `eval:chat` exist but are in neither `verify` nor `deploy.yml` | A bad BM25 weight, gateway regression, or cache invalidation bug ships silently; 100× queries make that silent failure expensive | Add both scripts to `verify` and to `deploy.yml` as named steps (`package.json:27-28`); trade-off: adds the eval corpus's runtime to every PR |
| Docs coverage | `Missing` — `SKIP_DIRS` in both scripts includes `docs`, so all four manuals and this handbook are outside `validate` and `audit:check` | The documentation set grows without any structural gate; a broken anchor or empty chapter merges green | Add a lightweight link/anchor checker over `docs/**/*.md` as a new script and gate it; trade-off: must ignore generated `curriculum-data.js` and the `diagrams/` binaries |
| Trace-generation tests | `Missing` — `gen:traces` runs in CI but `test:gen-traces` runs nowhere | A generator regression produces a plausible but wrong golden corpus; every downstream trace test then passes against bad goldens | Add `npm run test:gen-traces` to `verify` and `deploy.yml` next to `gen:traces`; trade-off: one more gate to maintain |

---

## Layer 2 — CI on Push & Ephemeral Runners

`deploy.yml` is one job, `build-and-deploy`, on `ubuntu-latest`, Node `20`, `npm ci`. There is no matrix of operating systems and no service container: the runner is a clean, disposable machine whose only job is to reproduce the build from the lockfile. That is the right default for a static portal with serverless functions — the less state the runner carries, the more a green result means.

### The 19 steps, in order

| # | Step | Command / action |
|---|---|---|
| 1 | Checkout Repository | `actions/checkout@v4` |
| 2 | Setup Node.js | `actions/setup-node@v4`, `node-version: 20`, `cache: 'npm'` |
| 3 | Install Dependencies | `npm ci` |
| 4 | Install delta | `cargo install --locked delta` → `curl` release `0.18.2` fallback → `delta --version` |
| 5 | Validate Markdown Schema & Code Blocks | `npm run validate` |
| 6 | Run Executable Test Suite | `npm test` (also regenerates `build/blocks.json` if absent) |
| 7 | Run Judge Subsystem Tests | `npm run test:judge` |
| 8 | Run Chat Backend Unit Tests | `npm run test:chat` |
| 9 | Check Font Wiring | `npm run test:fonts` |
| 10 | Audit Curriculum Counts | `npm run audit:check` |
| 11 | Generate Golden Traces | `npm run gen:traces` |
| 12 | Golden Differ, Envelope Freeze & Trace Gates | `npm run test:trace` |
| 13 | Trace Runner | `npm run test:trace-runner` |
| 14 | Build Web Portal Data Bundle | `npm run build` |
| 15 | Install Playwright Browsers | `npx playwright install --with-deps chromium` |
| 16 | Run Chat Widget E2E Tests | `npx playwright test` |
| 17 | Setup Pages | `if: github.event_name == 'push'` → `actions/configure-pages@v4` |
| 18 | Upload Pages Artifact | `if: github.event_name == 'push'` → `actions/upload-pages-artifact@v3`, path `./docs` |
| 19 | Deploy to GitHub Pages | `if: github.event_name == 'push'` → `actions/deploy-pages@v4` |

### The drift table

| Script | `deploy.yml` | `npm run verify` | Verdict |
|---|---|---|---|
| `test:trace-runner` | yes (step 13) | no | CI-only |
| `test:envelope`, `test:serialize`, `test:validate`, `test:codecs`, `test:instrument`, `test:cases`, `test:doc-traces`, `test:dryrun-player`, `test:dryrun-render` | no | yes | local-only — **9 scripts** |
| `test:fonts` | yes | yes | aligned |
| `test:gen-traces` | no | no | missing in both |
| `csp:hash` | no | no | missing in both |
| `test:ai`, `eval:chat` | no | no | missing in both |

This is the part I used to hand-wave. A contributor could run `npm run verify` all day and never execute `test:trace-runner`; CI could go green for a week while the nine local-only scripts rotted; and neither surface would notice a stale CSP hash. The fix is not to make one list longer — it is to make **one list** that both callers invoke, with job-level sharding for cost.

One more subtlety: `deploy.yml` never calls `npm run gen:blocks`. It relies on `npm test` rebuilding `build/blocks.json` on a fresh clone (`test-runner.mjs:1968-1973`). That works today, but it makes a test suite responsible for producing a build artifact — an implicit dependency I would rather make explicit with a `gen:blocks` step before `test`.

### Mapping matrix — Layer 2

| Practice | How Invariant Implements It Today | What Breaks at 10× / 100× | Exact Gap & Fix (file + trade-off) |
|---|---|---|---|
| CI on push & ephemeral runners | `Implemented` — single `build-and-deploy` job on `ubuntu-latest`, Node 20, `npm ci`, 30-minute cap, explicit `delta` install | More guides → more golden traces and more E2E cases → the 916 s-shaped wall arrives again; one job means one slow step blocks everything | Split into `test` and `deploy` jobs with `needs: test`, shard the unit scripts; trade-off: extra workflow complexity and a second cache boundary |
| Reproducible toolchain | `Delegated to Managed Infra` — `npm ci` + devDependency `sg`; `delta` fetched by the runner at `0.18.2` | Pinning `delta` only in a shell URL invites silent version drift when the release is retired | Vendor the differ or pin a checksum in `deploy.yml:50-57`; trade-off: a binary blob in-repo versus a brittle external URL |
| One source of truth for checks | `Missing` — two divergent script lists (`deploy.yml` steps vs `package.json:31`) | Drift grows quadratically with contributors: each surface "fixes" a different omission | Publish a `ci:all` script containing every gate and have both the workflow and `verify` call it; trade-off: must decide which slow checks stay local-only |
| Build artifact provenance | `Partial / Unwired` — `build/blocks.json` produced implicitly by `npm test` | If the test runner stops self-healing, CI fails with a confusing "missing manifest" rather than a build error | Add an explicit `npm run gen:blocks` step before `npm test` (`deploy.yml:59-63`); trade-off: redundant regeneration cost on warm runners |

---

## Layer 3 — CD Gating & Delivery vs Deployment

I separate two words that people usually collapse: **delivery** is having a verified artifact ready; **deployment** is putting it in front of visitors. In `deploy.yml`, steps 1–16 are delivery — they run on every push and every pull request. Steps 17–19 are deployment, each guarded by `if: github.event_name == 'push'`. A PR therefore produces evidence, never a Pages release. That is the correct shape even though it lives inside one job rather than a separate `deploy:` job with `needs: test`.

Vercel is a completely independent trigger. `vercel.json:4` sets `buildCommand: "npm run build:deploy"`, which chains `gen:blocks && gen:traces && build`, and `vercel.json:5` sets `outputDirectory: "docs"`. It does not read `deploy.yml` at all. The same commit can be green on Actions and still fail on Vercel if the deploy-time code path differs from the step list — which is precisely why `build:deploy` is tested indirectly by the workflow's `build` step rather than called verbatim.

**Preview deployments have a real hole.** Auth uses GitHub OAuth, and a preview URL needs a registered callback plus `PUBLIC_ORIGIN`; without a second OAuth app or a per-preview origin, sign-in on a preview fails even when the static bundle is fine. I document that rather than pretending previews are fully functional.

### Mapping matrix — Layer 3

| Practice | How Invariant Implements It Today | What Breaks at 10× / 100× | Exact Gap & Fix (file + trade-off) |
|---|---|---|---|
| CD gating | `Implemented` — three Pages steps carry `if: github.event_name == 'push'` (`deploy.yml:103-116`); PRs get tests only | As more deployment targets are added, gating by event string inside one job scales poorly; a stray step without the guard publishes from a PR | Extract a `deploy:` job with `needs: test` and guard the whole job; trade-off: one more job, clearer blast radius |
| Delivery vs deployment | `Implemented` — delivery steps 1–16 on all events, deployment steps 17–19 on push only | Contributors mistake a green PR for a live release and report "deployed" prematurely | Add a workflow summary line naming the gate that was skipped; trade-off: minor noise in PR checks |
| Vercel vs Pages parity | `Delegated to Managed Infra` — independent `build:deploy` webhook (`vercel.json:4-5`) | Divergence between the step list and `build:deploy` is invisible until production; 100× deploys amplify a rare race | Call `npm run build:deploy` as the workflow's build step so both surfaces execute identical bytes; trade-off: regenerates goldens in CI, adding time |
| Preview environments | `Missing` — OAuth needs `PUBLIC_ORIGIN` and a second GitHub OAuth app; preview sign-in is unconfigured | Every preview-based review of auth or the Judge skips the real login path, so those bugs reach production | Provision a preview OAuth app + per-preview `PUBLIC_ORIGIN` and document the secret boundary; trade-off: extra app registration and secret management |

---

## Layer 4 — Pull Requests & Branch Protection

The workflow declares `pull_request` alongside `push` (`deploy.yml:8`), so every PR gets the delivery half of the pipeline. What it **cannot** declare is branch protection: required status checks, required reviews, and dismissal rules live in GitHub repository settings, not in a versioned file. I can tell you which checks *could* protect `main` from the workflow; I cannot honestly tell you which are enforced in this repository's settings, and I will not invent a list. That is a governance gap, not a code gap.

My recommended required set, derived from what actually runs today: `validate`, `npm test`, `test:judge`, `test:chat`, `test:fonts`, `audit:check`, `gen:traces` + `test:trace`, `test:trace-runner`, `build`, and the Playwright job — plus the four missing gates I would add first: `test:ai`, `eval:chat`, `test:gen-traces`, and `csp:hash`. Requiring a check that is not in the workflow is worse than requiring nothing, because it can never go green.

### Mapping matrix — Layer 4

| Practice | How Invariant Implements It Today | What Breaks at 10× / 100× | Exact Gap & Fix (file + trade-off) |
|---|---|---|---|
| Pull requests | `Implemented` — `pull_request` trigger runs steps 1–16 with no Pages deploy | Higher PR volume saturates the single 30-minute job; reviewers wait, then merge without reading the results | Add a fast "required" subset and a separate slow suite; trade-off: a fast green is weaker evidence |
| Branch protection & required checks | `Partial / Unwired` — checks exist in the workflow; enforcement is outside the repo and unverifiable from files | More concurrent contributors make an unenforced `main` the merge point for unreviewed drift | Configure required checks in repo settings to match the workflow's step names exactly; trade-off: settings are not reviewable in a PR |
| Required-check coverage | `Missing` — `test:ai`, `eval:chat`, `test:gen-traces`, `csp:hash` are absent from both runners, so they cannot be required | Gateway, cache, generator, and CSP regressions merge with every required check green | Add the four scripts, then require them (`package.json:19,27-28,30`); trade-off: longer PR feedback loop |
| Review hygiene | `Not Applicable Yet` — this handbook documents the intended PR checklist rather than enforcing it | Checklists drift from the workflow as scripts are renamed | Generate the checklist from the same script list the workflow uses; trade-off: extra tooling for a process problem |

---

## Layer 5 — E2E Blind Spots & Rollbacks

The browser layer is where my unit green lies to me most often. `playwright.config.mjs` runs `testDir: './tests'` with **two** projects — `desktop` (Desktop Chrome, 1440×900) and `mobile` (Pixel 7) — a 30 s test timeout, 7 s expect timeout, `retries: 1` in CI, and `workers: 1` in CI. The E2E count is **10 spec files** (eight `.spec.mjs` plus `chat-streaming.spec.js` and `chatbox.spec.js`). The web server is `npx --yes serve@14 -l 4173 docs` with `reuseExistingServer: false`; a stale server is a loud failure, never silently adopted. `npm run build` runs immediately before `npm run test:e2e` in `verify` so the suite always sees a fresh bundle without racing the server's 120 s startup budget.

### Known blind spots, stated plainly

- **Hardcoded counts drift.** `tests/nav.spec.mjs:102-105` asserts `toBe(29)` four times for category/icon/glyph/visible counts. The live `window.CURRICULUM_DATA` currently has **33** categories and becomes **34** once `INVARIANT ARCHITECTURE` is integrated. Those assertions are stale today and will fail loudly after integration — I am reporting that, not quietly relaxing them.
- **The "last category" assertion is a tripwire.** `tests/nav.spec.mjs:337` pins `categories[categories.length - 1] === 'ADVANCED ALGORITHMS'`. That is exactly why the new handbook must be ordered at `10` with `ADVANCED ALGORITHMS` shifted to `11` — otherwise the test correctly catches a reordering that would move the familiar tail.
- **The non-question set is a second tripwire.** `tests/nav.spec.mjs:695` enumerates ten non-question categories; `INVARIANT ARCHITECTURE` must be added there or its guides will be misclassified as question tracks.
- **Collapse expectations conflict with the default.** `tests/nav.spec.mjs:984-987` expects every category from index 5 onward to be open (`collapsed === false`), while `docs/index.html:2178` starts `DEFAULT_COLLAPSED_CATS` with `SYSTEM DESIGN`, `DISTRIBUTED SYSTEMS`, `CI/CD`, and `GIT` — indices 5–8. That test and that constant cannot both describe the same first paint.
- **The Archify iframe count is a guardrail.** `tests/architecture-integration.spec.mjs:124` asserts `.archify-iframe` has count `4`. This is a concrete reason never to inject new iframes into `ARCHITECTURE_AND_DECISIONS.html`; the four new Archify views live in their own portal entries instead.
- **No live provider smoke in CI.** `test:chat:live` is a manual, token-spending check. OAuth, Upstash, and the real LLM are mocked or absent in CI, so credential and quota failures are invisible until production.

### Rollback, in the order I actually use it

1. **Content or application bug:** `git revert <sha>` produces a new forward commit whose diff is the exact inverse. It flows through the same protected PR → green checks → deploy path, preserves the audit trail, and does not rewrite teammates' clones. `git reset --hard && git push --force` is the wrong tool on a protected `main`.
2. **Production deploy gone bad:** Vercel's instant rollback to the previous deployment, because the static artifact is already built and immutable. Only then do I revert in git so the source and the live artifact agree again.
3. **Auth emergency (stolen session / bad token):** bump `SESSION_EPOCH`. The stateless HMAC cookie carries the epoch, so a single bump revokes every session globally with no database write and no redeploy of application code.
4. **Only after traffic stops bleeding:** diagnose, write the missing test, and re-land the fix in a fresh PR.

### Mapping matrix — Layer 5

| Practice | How Invariant Implements It Today | What Breaks at 10× / 100× | Exact Gap & Fix (file + trade-off) |
|---|---|---|---|
| End-to-end tests | `Implemented` — 10 spec files, 2 projects, fresh `serve@14` on port 4173, fresh build before E2E | More guides and categories multiply cross-viewport assertions; stale hardcoded counts fail for reasons unrelated to the feature under test | Replace count literals with data-derived expectations and keep a single "contract" spec (`tests/nav.spec.mjs:102-105`); trade-off: less brittle, but can hide an accidental category removal |
| Live-path coverage | `Partial / Unwired` — `test:chat:live` exists but is manual and spends tokens | Provider, OAuth, and quota regressions are found by visitors, not by CI | Add a nightly (not per-PR) live smoke with a hard budget and alerting; trade-off: scheduled spend and flakiness outside the PR gate |
| E2E ↔ unit alignment | `Missing` — `DEFAULT_COLLAPSED_CATS` (`docs/index.html:2178`) contradicts `tests/nav.spec.mjs:984-987` | Two sources of truth for first-paint state means the suite can be red on a correct build and green on a broken one | Derive the test's expected collapse set from the exported constant; trade-off: test must be able to read portal state before render |
| Rollback | `Implemented` — `git revert`, Vercel instant rollback, `SESSION_EPOCH` bump for auth | More deploy surfaces mean more places to revert; a partial rollback leaves source and artifact disagreeing | Publish a one-page rollback runbook linking the three paths from this chapter; trade-off: documentation that must track deploy topology |
| No staged/canary gate | `Missing` — no canary job, no automatic rollback script | A bad deploy affects 100% of traffic at once; at 100× users that is an incident, not an annoyance | Introduce a canary alias + smoke gate with automatic promotion/rollback; trade-off: infrastructure and a longer release path |

---

## The punch list I would actually execute

Ranked by leverage, all detailed in [06. Gaps, Bottlenecks & Future Evolution](#docs_invariant-architecture_06-bottlenecks-and-remediation-playbook):

1. Fold `test:ai`, `eval:chat`, `test:gen-traces`, and `csp:hash` into both `verify` and `deploy.yml`, then make them required checks. Four scripts, one afternoon, and the largest blind spot disappears.
2. Replace the two divergent checklists with a single `ci:all` script; split `build-and-deploy` into `test` + `deploy` with `needs: test` and an explicit `gen:blocks` step.
3. Fix the three concrete E2E tripwires (`toBe(29)`, the `nonQuestions` set, the collapse expectation) and add the `INVARIANT ARCHITECTURE` ordering before the integration PR lands.

For the surrounding design reasoning, see [CI/CD · Unit Tests](#docs_ci-cd_01-unit-tests), [CI/CD · Continuous Integration](#docs_ci-cd_02-continuous-integration), [CI/CD · Continuous Deployment](#docs_ci-cd_03-continuous-deployment), [CI/CD · Pull Requests & Checks](#docs_ci-cd_04-pull-requests-and-checks), [CI/CD · Rollbacks & E2E](#docs_ci-cd_05-rollbacks-and-e2e-tests), and [CI/CD · The Whole Pipeline](#docs_ci-cd_06-the-whole-pipeline).

> **Creator Talk-Track — the two-checklist speech.** "People ask me why `npm run verify` exists when CI is green. I tell them the truth: they are different lists. CI runs `test:trace-runner` and I don't; I run nine envelope, codec, and dry-run tests and CI doesn't; neither of us runs the AI tier or checks the CSP hash. A green badge means the list that ran was green. It never meant the system was correct. The first engineering fix here is not a new test — it's one list that everybody calls."

> **Creator Talk-Track — the rollback speech.** "When production is broken, nobody wants to hear about root cause. `git revert` is a normal commit: it goes through the same protected PR, the same green checks, the same deploy. That is the whole point. Force-pushing would rewrite history everyone else already has. A Vercel rollback restores the artifact in seconds, then the git revert makes the source agree with it. And if it's sessions, I bump `SESSION_EPOCH` — no database, no redeploy, every HMAC cookie invalid at once."

<details>
<summary><strong>Hard Grill Q&amp;A — 9 brutal Staff-engineer questions</strong></summary>

**Q1. Your workflow calls `npm test`, which regenerates `build/blocks.json`. Why is a test suite producing a build artifact acceptable?**

**A.** It is not acceptable as a design; it is acceptable as a recovered invariant. `test-runner.mjs:1970` calls `gen-blocks.mjs` when the manifest is missing, because a fresh clone has no `build/` directory. The risk is that test code now owns build output: if that self-heal breaks, CI reports "missing manifest" instead of a build failure. The fix is an explicit `npm run gen:blocks` step before `test` — small cost, clearer failure surface, and `deploy.yml` stops depending on a side effect.

**Q2. If `docs/` is in `SKIP_DIRS` for both `validate` and `audit:check`, what actually checks your four manuals and this handbook?**

**A.** Nothing structural. Those scripts are guide-schema tools and they deliberately exclude `docs` (`audit-curriculum.mjs:36`, `validate-guide.mjs:233`). Cross-links and SVG embeds are verified by an out-of-band link check, not by CI. That is a real gap: a dead `#docs_…` anchor merges green. My fix is a lightweight markdown link/embed checker as its own gated script, not widening the guide validator to a directory it was never written for.

**Q3. `test:trace` changes its diff renderer based on whether `delta` is on `PATH`. Isn't that a test whose result depends on the machine?**

**A.** Yes, and that is why `deploy.yml:50-57` installs it explicitly and asserts `delta --version`. The comment is precise: a runner had no `delta`, four assertions failed with `renderer was "text"`, and the tool was required by nothing declared. `@ast-grep/cli` is a devDependency so `npm ci` supplies `sg`; `delta` is not, so the workflow fetches `0.18.2`. The remaining weakness is the unpinned release URL — a checksum or vendored binary would be stronger.

**Q4. Why does `verify` exist at all? Why not just run `npm run build:deploy` locally?**

**A.** Because `build:deploy` is a deploy command (`gen:blocks && gen:traces && build`) with no tests. `verify` is the local confidence path: it runs the audit, generator, schema, execution, trace, envelope, codec, dry-run, build, and browser suites in a defined order — 19 invocations ending in `test:e2e` immediately after `build`. It is strictly broader than CI in nine scripts and strictly narrower in one (`test:trace-runner`). That asymmetry is the bug, not the existence of two entry points.

**Q5. `tests/nav.spec.mjs:102-105` hardcodes `29` while the live category count is `33`. Why leave a known-red test in the tree?**

**A.** Because I report drift rather than erase evidence. Those assertions encode a real contract — one icon per category — and the number is the stale part. Changing `29` to `33` (or `34` after integration) preserves the contract and makes it pass, but the deeper fix is to derive the expected count from `window.CURRICULUM_DATA` so the next manual never breaks it. I would do the derived version; I would not delete the assertions.

**Q6. `tests/nav.spec.mjs:337` insists `ADVANCED ALGORITHMS` is last. Is that a design constraint or a test artifact?**

**A.** Both, and that is useful: the familiar tail of the sidebar is part of the user's muscle memory, so encoding it as a test is reasonable. It becomes a hard ordering constraint for this handbook — `INVARIANT ARCHITECTURE` at `10`, `ADVANCED ALGORITHMS` at `11`. If we ever genuinely want a different tail, the test should change in the same PR as the ordering, deliberately, not silently.

**Q7. Your E2E expects categories from index 5 onward to be open, but `DEFAULT_COLLAPSED_CATS` collapses four of them. Which one is wrong?**

**A.** The test is describing an older first paint. `docs/index.html:2178` starts with `SYSTEM DESIGN`, `DISTRIBUTED SYSTEMS`, `CI/CD`, and `GIT` collapsed, which are indices 5–8 — exactly the range `tests/nav.spec.mjs:984-987` says must be open. The correct fix is to make the test assert against the exported default set rather than a positional assumption, so localStorage state and the constant cannot diverge silently.

**Q8. You have no canary, no staged rollout, and no automatic rollback. At 100× traffic, is `git revert` really your answer?**

**A.** For content and most application bugs, yes — it is fast, auditable, and flows through the same gates. But I will not pretend it covers everything: Vercel's instant rollback is faster for a bad artifact, and `SESSION_EPOCH` is the only safe handle for an auth emergency. What is genuinely missing is a canary alias plus a smoke gate with automatic promotion/rollback. I list it as P1 rather than claiming a sophistication we do not have.

**Q9. What single change gives you the most safety per hour spent?**

**A.** Adding `test:ai` and `eval:chat` to both runners and to branch protection. The gateway, circuit breaker, semantic cache, and BM25/RRF retrieval already have tests on disk (`test:rag`, `test:gateway`, `test:semantic-cache`, `test:tracing`, and a 30-case eval dataset at `tests/fixtures/eval-dataset.json` v3.0.0) — they are simply never invoked by a gate. Making them required converts existing code from "tested by hand" to "tested on every PR" without writing a new assertion.

</details>

## Chapter Navigation

- **Previous:** [03. Security, Sandboxing & Threat Model](#docs_invariant-architecture_03-security-and-threat-model)
- **Next:** [05. Git Workflow, Artifacts & Repo Hygiene](#docs_invariant-architecture_05-git-and-repo-topology)
