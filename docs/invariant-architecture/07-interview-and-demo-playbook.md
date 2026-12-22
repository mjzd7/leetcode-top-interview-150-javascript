# 07. Explaining Invariant: 2-Min, 10-Min & 45-Min Scripts + Grill Q&A

When an interviewer or Staff engineer asks you to walk through a system you built, they are testing two things at once: whether you understand the real mechanics underneath the abstractions, and whether you will lie about the unfinished corners. This playbook gives you the exact spoken scripts at three time horizons — **2 minutes**, **10 minutes**, and **45 minutes** — followed by **12 brutal Staff-engineer grill questions** drawn directly from the real trade-offs, unwired seams, and bugs in this repository.

![Invariant presenter architecture card](./diagrams/ia-07-presenter-card.svg)

---

## 1. The 2-Minute Elevator Script

Use this verbatim at the top of a system-design or portfolio interview before anyone touches a keyboard. It states what the product is, the non-obvious architectural bet, the four main subsystems with exact numbers, and the honest gaps before the interviewer has to drag them out of you.

> **Spoken Script (2:00 · ~280 words)**
>
> "Invariant is a full-stack JavaScript algorithms and systems manual built around **150 LeetCode problems solved three ways each** — brute force, optimized, and canonical — plus **4 engineering manuals** and study roadmaps totaling **217 indexed guides** in the main corpus (225 once this architecture handbook is included). Every problem ships with dry-run trace tables, V8 gotchas, and build-time AST verification: our test suite runs **1,898 runtime assertions** across all 150 guides (`npm test`, up from the older 828 count still echoed on the README badge) plus **426 V4 differential checks** comparing Level 1 against Level 3, and **450 traced solution blocks** checked by our V9 table-versus-trace gate.
>
> Architecturally, I refused to build a heavy backend for a reading product. The entire portal is a zero-framework vanilla DOM app (`docs/index.html` plus a generated `docs/curriculum-data.js` bundle) deployed to **two hosts from the same `docs/` tree**: Vercel runs the live `/api/*` serverless functions on the same origin, while GitHub Pages serves the exact same static bundle read-only with explicit graceful degradation.
>
> On Vercel, three server planes sit behind relative `/api/*` paths:
> 1. **A streaming AI study assistant** (`POST /api/chat`) using an in-process hybrid RAG index (Okapi BM25 + 128-dim embeddings fused with RRF over `api/_lib/guide-index.json`), 4 bounded tools (`search_guides`, `verify_js_code`, and conditional Tavily `web_search` / `fetch_page` with SSRF filtering), delimiter prompt-injection fencing, and an output guard that repairs `viz-array` and `mermaid` blocks mid-stream.
> 2. **A QuickJS WebAssembly code judge** (`POST /api/judge/run`) on **5 pilot problems** with a `16 MiB` memory limit, `3,000 ms` deadline, 5 data-structure codecs, and 6 equivalence comparators.
> 3. **Zero-database auth and sync**: GitHub OAuth into stateless HMAC-SHA256 cookies with a `SESSION_EPOCH` instant global kill-switch, and Upstash REST KV for progress set-union and 3-tier chat rate limits.
>
> I'll also be candid about the four real gaps right now: the semantic cache and the judge rate limiter are process-local `Map`s, `llm-gateway.mjs` implements a circuit breaker and Groq fallback that `api/chat.mjs` imports but doesn't wire into the stream loop yet, and our CSP header in `vercel.json` is still `Report-Only` with a stale second script hash."

---

## 2. The 10-Minute System Walkthrough (Live Demo + Narration)

Run this live against the Vercel deployment (or `vercel dev` locally with env vars set; on GitHub Pages `/api/*` returns 404 by design and you only demonstrate Beats 1–2). Every beat names the exact route, shortcut, and file backing what is on screen.

| Time | Beat | Screen Action | What You Narrate & Point To |
|---|---|---|---|
| **0:00–1:30** | **Beat 1: Home, Foundations & Search** | Open Home (`docs/index.html`). Press `⌘K` to open the command palette; jump to `#00-foundations_01-js-interview-runtime-quirks`. Move the cursor slightly to note the pointer physics. | Explain the **zero-fetch read path**: `docs/curriculum-data.js` (`3.42 MiB` at baseline; `3.65 MiB` / `3,827,303 B` with the new handbook) loads upfront so every guide switch is local DOM work (`marked` → `Prism` → `mermaid` → `KaTeX`). Mention self-hosted fonts (`scripts/build-fonts.mjs`, `test:fonts`), WCAG AA dual themes (`Dark Lime` / `Light Indigo`), and the `240 Hz` semi-implicit Euler spring cursor (`docs/assets/cursor.js`, `H = 1/240`). Note the stale `"175 guides"` copy at `docs/index.html:2943,3009` vs the 217+ guides actually indexed. |
| **1:30–3:30** | **Beat 2: Level 3 Dry-Run Stepper & V9** | Open `#05-hashmap_06-two-sum`. Scroll to `## 4. Level 3` → `Step-by-Step Dry Run`. Step forward/backward with the `docs/dryrun/` scrubber. | Explain **truthfulness without shipping 35 MiB**: at build time, Acorn (`scripts/instrument.mjs`) instruments all 450 Level 1–3 blocks and executes them in QuickJS (`scripts/gen-traces.mjs`). The raw corpus (`36,920,149 B` across 450 `.L*.json` files) stays gitignored; only `450` `.head.json` summaries (`337,972 B`) and `docs/traces/index.json` (`164,656 B`) ship. For `05-hashmap/06-two-sum.md`, `docs/traces/index.json` records `tableTrace: "agrees"` (`144` agree, `0` disagree, `6` uncomparable across the 150 guides). The browser player (`docs/dryrun/index.js`, `render.js`, `table.js`) animates the authored table that V9 already vouched for. |
| **3:30–6:00** | **Beat 3: `⌘⇧L` Context-Aware AI & Output Guard** | Press `⌘⇧L` (or `Alt+C`). Type a multi-line question asking for an array visualization or Mermaid diagram of Two Sum; press `Shift+Enter` to show list continuation and `⌘⇧X` to expand `#ltcInput`. Submit and watch the stream. | Walk the server pipeline (`api/chat.mjs`): `256 KiB` body cap, `60 s` `maxDuration` (`52 s` `TOTAL_BUDGET_MS` leaving `8 s` for tail frames), `10 s` `: ping\n\n` heartbeats, and 3-tier Upstash rate limiting (`5/min` IP, `300/day` IP, `20/min` signed-in user). Point out **in-process Hybrid RAG** (`BM25` + `128-dim` embeddings via `RRF` with `RRF_K = 20`, `DENSE_WEIGHT = 0.85`, `RELEVANCE_FLOOR = 0.006`) over `api/_lib/guide-index.json` — zero vector DB. Point out the 4 tools (`MAX_TOOL_CALLS = 4`, `MAX_TOOL_ROUNDS = 3`), `chat-output-guard.mjs` micro-buffering `viz-array` (40-cell cap) and `mermaid` (stripping `click`/`href`), and client `requestAnimationFrame` reveal at `REVEAL_CPS = 200` (`docs/chat-widget.js:54`) splitting on blank lines outside fences and rendering through `DOMPurify@3.4.16` + `mermaid@10.9.8` (`securityLevel: 'strict'`). |
| **6:00–7:30** | **Beat 4: QuickJS WASM Pilot Judge** | Scroll to `Try it live` at the bottom of `#05-hashmap_06-two-sum`. Show the `localStorage` draft (`lt150-draft-two-sum`), click **Run tests** (logged out first to show the auth gate, then logged in). | Explain `POST /api/judge/run` (`api/judge/run.mjs`) + `api/_lib/sandbox.mjs`: QuickJS WASM with `16 MiB` memory limit, `3,000 ms` interrupt deadline, `100,000`-char stdout cap, and a dedicated `__VERDICT__` envelope channel so noisy user `console.log` cannot swallow the verdict. Explain **codec lifting** (`Function.prototype.toString()` shipping `json`/`tree`/`list`/`ops`/`graph` codecs + 6 comparators into the WASM realm so nothing is written twice). |
| **7:30–9:00** | **Beat 5: Zero-DB GitHub OAuth & Upstash KV Sync** | Click **Login with GitHub** in the top bar (or narrate `/api/auth/login` → `/api/auth/callback` → `/api/auth/me` → `POST /api/auth/logout`). Mark/pass a pilot guide and inspect the checkmark state. | Explain **stateless auth**: `oauth_state` CSRF cookie (`HttpOnly`, `SameSite=Lax`, `PUBLIC_ORIGIN` phishing guard), GitHub access token discarded immediately after `/user`, HMAC-SHA256 `sid` cookie (`30`-day TTL, `crypto.timingSafeEqual`), and **`SESSION_EPOCH`** — bumping one env var invalidates every session globally without a database. Explain `api/_lib/kv.mjs`: `5,000 ms` `AbortController`, explicit `{ ok: false }` degradation, and `user:<githubId>:progress` set-union merge with `localStorage` (`lt150-done-v1`). |
| **9:00–10:00** | **Beat 6: Honest 60-Second Architecture Trade-offs** | Summarize without hiding anything. | State the 4 concrete gaps you already know about: (1) `semantic-cache.mjs` is process-local `Map` + `api/chat.mjs:375` hardcodes `corpusHash: 'invariant-150-v3'`; (2) `llm-gateway.mjs` `CircuitBreaker` + Groq fallback are imported in `api/chat.mjs` but unwired in `streamTurn()`, and `HALF_OPEN` has a canary stampede bug; (3) Judge covers only 5 pilot problems and uses a process-local `Map` limiter with no `maxDuration`; (4) `vercel.json` CSP is `Report-Only` with a stale second `sha256` hash, and article Mermaid still uses `securityLevel: 'loose'`. |

---

## 3. The 45-Minute Staff-Level Deep-Dive

Use this agenda for a full architecture round. Open the handbook chapters, interactive Archify diagrams (`docs/architecture/*.html`), and exact source files side by side.

| Timebox | Lens & Chapters to Open | Concrete Talking Points & Code/Diagrams to Show |
|---|---|---|
| **0:00–5:00** | **Framing & Constraints** · [00. How Invariant Works End to End](#docs_invariant-architecture_00-overview) | Dual hosting (`docs/` on Vercel vs GitHub Pages), relative `/api/*` same-origin design, explicit failure contracts (`404` on Pages, `{ ok: false }` on KV). Open `vercel.json` and `./diagrams/ia-00-end-to-end-map.svg`. |
| **5:00–17:00** | **Lens 1: System Design (9 Ideas)** · [01. System Design of Invariant](#docs_invariant-architecture_01-system-design) · [System Design · Index](#docs_system-design_index) | Walk the 3 planes (Delivery, Assistant, Execution). Show `docs/architecture/system-architecture.html` and `docs/architecture/dryrun-pipeline.html`. Deep-dive into: (a) upfront `3.42 MiB` bundle vs `>5 MiB` sharding threshold; (b) in-process Hybrid RAG (`api/_lib/rag/hybrid-retrieval.mjs`, `tokenizer.mjs`, `embeddings.mjs`) with zero vector DB; (c) QuickJS WASM + `scripts/lib/serialize.mjs` + `api/_lib/codecs.mjs` (`5` codecs, `6` comparators, `1e-9` float tolerance); (d) Acorn AST instrumentation (`scripts/instrument.mjs`) + V9 (`scripts/lib/v9.mjs`); (e) token economics (`MAX_TOTAL_TOKENS = 12_000`, `MAX_CONTEXT_TOKENS = 2000`, `tiktoken` WASM + `len/4` fallback, `tracing.mjs` missing Langfuse sink & unpopulated fields in `api/chat.mjs:870-889`). |
| **17:00–28:00** | **Lens 2: Distributed Systems & CAP/PACELC** · [02. Distributed Systems in Invariant](#docs_invariant-architecture_02-distributed-systems) · [DS 06 · CAP & PACELC](#docs_distributed-systems_06-cap-and-pacelc) | Open `./diagrams/ia-02-cap-pacelc.svg` and `./diagrams/ia-02-cache-circuit.svg`. Walk per-feature CAP/PACELC: Guides (`AP/EL`), Chat (`PA/EL`), Judge (`PC/EC` via OAuth gate), Sessions (`PC/EC` via `SESSION_EPOCH`), Progress (`PA/EL` set-union). Trace the 4 cases of silence on SSE (`docs/architecture/chat-streaming.html`), 3-tier chat rate limiting (`chat-security.mjs`), and the three process-local split-brain seams (`semantic-cache.mjs`, `llm-gateway.mjs`, `api/judge/run.mjs` `rateState`). Explain why set-union resurrects deleted progress without tombstones/Vector Clocks. |
| **28:00–35:00** | **Lens 3: Security & Threat Model** · [03. Security, Sandboxing & Threat Model](#docs_invariant-architecture_03-security-and-threat-model) | Open `./diagrams/ia-03-threat-model.svg`. Walk the two real perimeters: (a) **Prompt & Edge**: two-channel fencing (`<<<GUIDE_CONTENT>>>`, `<<<TOOL_CONTENT>>>`), code-safe `ROLE_TURN` lookahead preserving `{ user: 'alice' }`, SSRF `isBlockedUrl`, header-less `checkOrigin` + CORS on `/api/chat` only, `PUBLIC_ORIGIN` vs `x-forwarded-host`, clear-cookie `Secure` omission (`session.mjs:185,209`), article Mermaid `'loose'` vs chat `'strict'`, and `vercel.json` `Report-Only` CSP + stale hash (`node scripts/refresh-csp-hash.mjs`); (b) **WASM Sandbox**: QuickJS isolation vs same-realm driver envelope caveat. |
| **35:00–41:00** | **Lens 4: CI/CD & Git Topology** · [04. CI/CD, Testing & Release Pipeline](#docs_invariant-architecture_04-ci-cd-and-verification) · [05. Git Workflow, Artifacts & Repo Hygiene](#docs_invariant-architecture_05-git-and-repo-topology) | Open `./diagrams/ia-04-cicd-verify-drift.svg`, `./diagrams/ia-05-artifact-map.svg`, and `docs/architecture/verification-lifecycle.html`. Show `.github/workflows/deploy.yml` (single `build-and-deploy` job, `timeout-minutes: 30`, manual `delta 0.18.2`, `sg` from `@ast-grep/cli`, Playwright 10 specs, `if: github.event_name == 'push'` Pages gate) vs `vercel.json` (`npm run build:deploy`) vs `npm run verify`. Call out the drift: `test:ai` (`57` assertions) and `eval:chat` (`30` cases) omitted from both CI and `verify`; `9` `verify` scripts missing from CI; `SKIP_DIRS` omitting `docs/` from `validate` and `audit:check`. Show Git Four Places (`docs/diagrams/` 124 tracked vs gitignored `curriculum-data.js` / `guide-index.json` / `35.21 MiB` raw traces). |
| **41:00–45:00** | **P0/P1/P2 Evolution & Open Q&A** · [06. Gaps, Bottlenecks & Future Evolution (P0 / P1 / P2 Playbook)](#docs_invariant-architecture_06-bottlenecks-and-remediation-playbook) | Open `./diagrams/ia-06-remediation-roadmap.svg`. Name the exact **P0 week-1** fixes (`llm-gateway.mjs` wiring + `HALF_OPEN` fix, KV-backed `semantic-cache.mjs` + real `corpusHash`, Upstash Judge rate limiter + `maxDuration`, wire `test:ai`/`eval:chat`/`csp:hash` into CI, enforce CSP), then **P1** (sharded curriculum at `>5 MiB`, object storage for traces, Langfuse sink, `150`-problem judge), then **P2** (async queue + DLQ, Postgres + tombstones, `buildPresetPlayer` cleanup). |

---

## 4. Twelve Brutal Staff-Engineer Interview Questions & Candid Creator Answers

These are the sharpest follow-up questions a Staff interviewer will ask after seeing the code. Every answer cites the exact file, symbol, and trade-off — no hand-waving.

### Q1. "Why ship a monolithic 3.42 MiB `docs/curriculum-data.js` upfront instead of sharding by route or category?"

**Candid Answer:**
It was a deliberate latency-versus-footprint trade for a study portal whose primary reader action is jumping rapidly across guides via sidebar filters and `⌘K` search. `scripts/build-site.mjs` compiles all curriculum markdown into `window.CURRICULUM_DATA` (at the baseline `c884b5c` commit: `3,586,698 B` = `3.42 MiB` across `33` categories and `217` items; locally `3,827,303 B` across `34` categories with this handbook). Paying that parse once on cold load gives us **zero-network article navigation**, full client-side full-text search without a search API, and **100% parity on GitHub Pages** where there is no backend at all.

**Where it breaks & exact fix:**
The inflection point is **`>5 MiB` uncompressed** (around 1.5× today's corpus). At 10× (`~35 MiB`), parsing a synchronous `<script>` blocks the main thread for seconds and blows mobile memory budgets. The fix in [06. Gaps, Bottlenecks & Future Evolution](#docs_invariant-architecture_06-bottlenecks-and-remediation-playbook) is splitting `scripts/build-site.mjs` into a tiny `docs/data/manifest.json` (metadata + search index for `⌘K` and sidebar) plus lazy per-module chunks `docs/data/<category>.json` fetched on demand and cached in memory/Cache API.

---

### Q2. "Your `semantic-cache.mjs` comments mention KV resilience, yet `scopeStore` is an in-memory `Map`. Plus `api/chat.mjs:375` hardcodes `corpusHash: 'invariant-150-v3'` and `test:semantic-cache` isn't even in CI. Why?"

**Candid Answer:**
You caught three real defects in one question, and none of them are defensible as "finished":
1. **In-memory `scopeStore` (`api/_lib/cache/semantic-cache.mjs:74`):** It is capped at `MAX_ENTRIES_PER_SCOPE = 20` and `MAX_GLOBAL_ENTRIES = 250`, living solely in process memory. Across Vercel cold starts or concurrent serverless instances, two identical queries miss each other's cache completely.
2. **Hardcoded `corpusHash` (`api/chat.mjs:375`):** `api/chat.mjs` passes `corpusHash: 'invariant-150-v3'` instead of reading the real `corpusHash` from `api/_lib/guide-index.json` (`d82f70c11668b717` at baseline, `25d2cff7de08de21` locally). If the process stays warm across a curriculum edit, stale answers survive. Worse, `computeScopeKey()` (`semantic-cache.mjs:64-67`) fingerprints `pageContext` using only `ctxStr.slice(0, 100) + ':' + ctxStr.length` (two pages with matching headers and equal length collide) and hashes raw `history.slice(0, -1)` (different prior turns fragment the cache into almost zero multi-turn hits).
3. **Omitted from CI:** `npm run test:ai` (which runs `test:semantic-cache`, `12` assertions) is omitted from both `.github/workflows/deploy.yml` and `npm run verify`.

**Exact fix:** Move cache entries to Upstash KV with `TTL`, read `guide-index.json`'s real `corpusHash`, replace the 100-char context slice with a full SHA-256 of `pageContext`, and add `npm run test:ai` to both `deploy.yml` and `verify`.

---

### Q3. "`api/chat.mjs` imports `getCircuit` and `resolveCandidateProviders` from `llm-gateway.mjs`, yet never calls them — and `CircuitBreaker.isAvailable()` has a `HALF_OPEN` bug. What happened?"

**Candid Answer:**
We built and unit-tested `api/_lib/gateway/llm-gateway.mjs` (`test:gateway`, `7` assertions) — including a 3-state `CircuitBreaker` (`failureThreshold = 3`, `cooldownMs = 30_000`) and a Groq `llama-3.3-70b-versatile` fallback (`FALLBACK_AI_API_KEY`) — and added the imports to `api/chat.mjs:38-45`, but `streamTurn()` still calls the older `providerClient()` round-robin pool directly. Because `providerClient()` rotates `keyIndex` blindly without cooling down `401`/`403`/`429` keys and `test:gateway` isn't wired into CI or `/api/chat` integration tests, that dead wiring went unnoticed.

Even inside `llm-gateway.mjs:41-44`, there is a real concurrency bug waiting to bite us the moment we wire it in:
```js
if (this.state === 'HALF_OPEN') {
  // Allow single canary if not already in flight, or allow attempt
  return true;
}
```
Notice `this.halfOpenInFlight` is set to `true` on transition at line 36, **but `isAvailable()` ignores it and unconditionally returns `true`**. Under load, every concurrent request during the cooldown boundary becomes a "canary" and stampedes the recovering upstream.

**Exact fix:** Return `false` when `this.state === 'HALF_OPEN' && this.halfOpenInFlight`, wire `resolveCandidateProviders()` + `getCircuit()` into `streamTurn()` (allowing failover only before the first byte is written to the SSE response, preserving zero post-release duplication), and back circuit state with a short-TTL Upstash key if multi-instance coordination is needed.

---

### Q4. "Why does `/api/judge/run` cover only 5 pilot problems, parse `catalog/problems.json` synchronously on every cold start, omit `maxDuration`, and use an in-memory `Map` rate limiter?"

**Candid Answer:**
Every one of those four limits is a deliberate pilot-phase boundary recorded in the code, with a known graduation path:
1. **5 pilot problems (`climbing-stairs`, `invert-binary-tree`, `search-insert-position`, `two-sum`, `valid-parentheses`):** Hand-curating adversarial judge suites in `judge/tests/*.json` while proving out the 5 codecs and 6 comparators on 5 distinct shapes (hash map, stack, binary search, 1D DP, binary tree) kept blast radius small before gating all 150 problems.
2. **Synchronous cold-start read (`api/_lib/problems.mjs:19-54`):** Reading `catalog/problems.json` (`81,010 B`) + 5 test files synchronously at module load trades a few milliseconds of cold-start I/O for a simple, fail-loud startup invariant (a duplicate slug or missing codec throws immediately). At 150 judge specs, loading all 150 test files eagerly at import would bloat cold starts — that's when we switch to lazy per-slug loading or a compiled per-problem module map.
3. **No `maxDuration` export (`api/judge/run.mjs`):** Unlike `api/chat.mjs:49` (`export const maxDuration = 60`), `api/judge/run.mjs` relies on the platform default (`10 s` on Vercel Hobby) because QuickJS enforces `EXEC_TIMEOUT_MS = 3000`. Still, WASM boot + cold start + KV `recordPass` should have an explicit `export const maxDuration = 15` so platform defaults never surprise us.
4. **In-memory `rateState` `Map` (`api/judge/run.mjs:13-24`):** `20` runs per `60 s` per `githubId` only holds within a single warm instance; two concurrent instances give an authenticated user 40 runs/min. Moving it to `@upstash/ratelimit` (matching `/api/chat`) is a ~15-line P0 fix.

---

### Q5. "Why is your CSP still `Content-Security-Policy-Report-Only`, with a stale `sha256` hash, unpinned `cdn.tailwindcss.com`, and `securityLevel: 'loose'` on article Mermaid?"

**Candid Answer:**
Candidly, this is the biggest gap in our browser-side security posture:
- In `vercel.json:35`, CSP is `Content-Security-Policy-Report-Only` — meaning XSS violations are only reported (and we don't even specify a `report-uri` / `report-to` endpoint!), never blocked.
- Running `node scripts/refresh-csp-hash.mjs` today prints a mismatch on the second inline `<script>` in `docs/index.html` (`vercel.json` has `sha256-G2N/neWg/tVC3ohXX0LB2vxQVAk1bLqUQzcBOo8oknE=`, while the actual page computes `sha256-qALjenHy/cY176Wd08bIsAq4j/znua9MbGJLy4a3XhE=`). Every edit to `docs/index.html`'s main script invalidates the hash, and because `csp:hash` is not a CI gate, drift goes unnoticed.
- `script-src` still allows `https://cdn.tailwindcss.com` (an unpinned runtime JIT compiler) alongside `unsafe-inline` in `style-src` and no Subresource Integrity (`integrity="..."`) on CDN libraries.
- `docs/chat-widget.js:724` carefully initializes Mermaid with `securityLevel: 'strict'` and sanitizes markdown via `DOMPurify@3.4.16`, whereas `docs/index.html:2791,2806` calls `mermaid.initialize({ securityLevel: 'loose', flowchart: { htmlLabels: true } })` for article guides and writes `marked.parse` directly to `contentArea.innerHTML` (`docs/index.html:2865`) without DOMPurify. Because `docs/chat-widget.js:691` notes they share the global `window.mermaid` singleton, rendering an article leaves `securityLevel` on `'loose'` unless chat re-initializes it.

**Why it stayed that way & how we fix it:** Articles are repo-authored (unlike untrusted LLM output), so we prioritized rich HTML labels in flowcharts over strict mode while iterating on `docs/index.html`. The P0 remediation is: compile Tailwind at build time so `cdn.tailwindcss.com` disappears, pass article HTML through `DOMPurify` (or strict allowlist), align Mermaid to `'strict'` (or isolate config per render), add `npm run csp:hash` as a failing CI check, and flip `Content-Security-Policy-Report-Only` → `Content-Security-Policy`.

---

### Q6. "Your progress sync in `api/_lib/kv.mjs` uses a read-modify-write set-union (`done[]`). What happens if a user un-marks a problem offline on Device A while Device B syncs?"

**Candid Answer:**
It **resurrects the deleted item**. `api/_lib/kv.mjs:66-73` (`recordPass`) reads `user:<githubId>:progress`, appends the slug if missing, and writes the whole `{ done, updatedAt }` JSON blob back; `docs/index.html:3084-3088` unions server `done[]` into `localStorage` (`lt150-done-v1`). Because it is a grow-only set (`G-Set` semantics) with no tombstones, no per-item timestamps/versions, and no atomic Redis `SADD` or CAS (`GET` + `SET` has a classic read-modify-write race too), two things fail:
1. Un-marking a completed guide locally gets overwritten on the next `/api/auth/me` hydration from KV.
2. Two concurrent `recordPass` calls on different problems for the same `githubId` can overwrite each other's newly added slug in the read-modify-write window.

**Exact fix:** For grow-only pilot progress, switching to a Redis Set (`SADD`) eliminates the concurrent write race immediately. Once users expect cross-device **un-marking**, we need an Observed-Remove Set (OR-Set) or per-slug `{ status, updatedAt, opId }` tombstones — or move user progress into Postgres with `(github_id, slug, status, updated_at)` rows.

---

### Q7. "Why does `.github/workflows/deploy.yml` cram 19 steps into a single `build-and-deploy` job instead of staged `test` → `deploy` jobs, and why do CI and `npm run verify` test different things?"

**Candid Answer:**
Historically, `deploy.yml` grew step by step as we added subsystems (`test`, `test:judge`, `test:chat`, `test:fonts`, `gen:traces`, `test:trace`, `test:trace-runner`, Playwright). Keeping one `build-and-deploy` job (`timeout-minutes: 30`) avoided re-running `npm ci` and re-uploading `build/blocks.json` / `docs/traces/` across runners, and it gates the 3 GitHub Pages steps with `if: github.event_name == 'push'`.

The unintended consequence is **three-way verification drift** documented in [04. CI/CD, Testing & Release Pipeline](#docs_invariant-architecture_04-ci-cd-and-verification):
- `deploy.yml` runs `test:trace-runner` (~190 s) while `npm run verify` omits it.
- `npm run verify` runs 9 unit scripts (`test:envelope`, `test:serialize`, `test:validate`, `test:codecs`, `test:instrument`, `test:cases`, `test:doc-traces`, `test:dryrun-player`, `test:dryrun-render`) that `deploy.yml` omits.
- **Neither** runs `npm run test:ai` (`57` assertions covering RAG, tools, gateway, semantic cache, tracing), `npm run eval:chat` (`30` eval cases), `npm run test:gen-traces`, or `npm run csp:hash`!
- Plus `vercel.json` triggers its own `npm run build:deploy` directly on git push — independent of whether GitHub Actions passed.

**Exact fix:** Split `deploy.yml` into `validate-and-unit` + `trace-and-e2e` → `deploy-pages` (`needs: [...]`, `if: github.event_name == 'push'`), move the 9 `verify` scripts + `test:ai` + `csp:hash` into CI, and disable Vercel's auto-deploy in favor of a GitHub Actions deploy hook after required checks pass.

---

### Q8. "`checkOrigin()` in `api/_lib/chat-security.mjs:171` returns `{ ok: true }` when both `Origin` and `Referer` are absent, and `vercel.json` only sets CORS headers on `/api/chat`. Isn't that an open proxy?"

**Candid Answer:**
No — because **`Origin` is a browser control, not authentication**. Any `curl` script can forge `Origin: https://invariant.mohitdagar.in` in one flag. Rejecting header-less requests would break legitimate non-browser callers (our E2E suite, `test-chat-live.mjs`, smoke checks) while stopping zero real attackers. As `chat-security.mjs:11-13` states explicitly, the actual abuse and spend control on `/api/chat` is the 3-tier Upstash sliding-window rate limiter (`5/min` per IP, `300/day` per IP, `20/min` per signed-in user — capping worst-case anonymous single-IP spend at `~$2.76/day` instead of `~$66/day`).

As for `vercel.json:14-31`, `Access-Control-Allow-Origin: https://invariant.mohitdagar.in` is scoped solely to `/api/chat` while `/api/(.*)` sets `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, and `X-Frame-Options: DENY`. Because all first-party calls are same-origin relative URLs, `/api/judge/run` and `/api/auth/*` don't need cross-origin CORS headers — though `chat-security.mjs:155-158` lists 4 `DEFAULT_PRODUCTION_ORIGINS` (`mohitdagar.in`, `invariant-js.vercel.app`, `invariant-manual.vercel.app`, `leetcode-top-interview-150-javascript.vercel.app`) while `vercel.json:16` hardcodes only `https://invariant.mohitdagar.in` in `Access-Control-Allow-Origin`. Aligning `vercel.json` or handling preflight dynamically in middleware removes that asymmetry.

---

### Q9. "Why do you generate 450 raw `.L*.json` traces (`35.21 MiB`) at build time, keep them out of git and static shipping, and make the browser dry-run player animate authored markdown tables instead?"

**Candid Answer:**
Look at `docs/traces/index.json`: the raw execution corpus across 450 runs is **`36,920,149 B` (`35.21 MiB`)**, with the largest single trace hitting `7,456,361 B` and 7 traces over `1 MiB`. Shipping raw VM step dumps into a static portal would multiply the download budget by 10× for very little pedagogical gain — raw AST snapshots are noisy, whereas a human-authored markdown trace table shows the *meaningful* variable transitions at interview granularity.

So we split **truth** from **presentation**:
- **Build-time truth (`scripts/gen-traces.mjs`, `scripts/lib/v9.mjs`):** Run all 450 blocks in QuickJS, write the raw `.L*.json` traces locally for verification, commit only the `450` compact `.head.json` summaries (`337,972 B` — `0.92%` of raw size), and compute the **V9 verdict** in `docs/traces/index.json` (`144` agrees, `0` disagrees, `6` uncomparable).
- **Browser presentation (`docs/dryrun/`):** Animate the authored markdown table that V9 already proved matches real execution. When we want raw-trace scrubbing later, we offload `.L*.json` files to S3/R2/Vercel Blob and fetch per-problem lazily on click rather than bloating the initial bundle.

---

### Q10. "Why is `buildPresetPlayer` duplicated between `docs/dryrun/render.js` and `buildPlayer` in `docs/dryrun/index.js`, and why do `readPredictionEvents` / `recordPredictionEvents` exist in `kv.mjs` with zero callers?"

**Candid Answer:**
Both are transparent artifacts of incremental, file-scoped delivery:
1. **`buildPresetPlayer` (`docs/dryrun/render.js:2393`) vs `buildPlayer` (`docs/dryrun/index.js:305`):** As `docs/dryrun/render.js:41-49` documents directly, `buildPlayer` in `index.js` is private and closed over its array plan. When `render.js` added preset stages (`stack`, `matrix`, `window`, `bits`) for tables that `index.js` skipped, we left `index.js` untouched and emitted the exact same DOM contract (`dr-player`, classes, `900 ms` timer, `data-step`) in `buildPresetPlayer`. Removing the duplication is literally one `export` keyword in `docs/dryrun/index.js` plus deleting `buildPresetPlayer`.
2. **`dryrun-events` in `api/_lib/kv.mjs:75-123`:** `readPredictionEvents` and `recordPredictionEvents` (`EVENT_KEEP = 500`) are implemented and unit-tested against the KV emulator in `scripts/test-judge.mjs`, while the browser logs V12 prediction misses to `localStorage` (`docs/dryrun/index.js`). No `/api/dryrun/events` route exists yet because we intentionally refused to ship a speculative public write endpoint until we had the aggregate consumer and UI trigger ready.

---

### Q11. "What happens to GitHub OAuth on Vercel preview deployments, and why do `clearSessionCookieHeader` and `clearOauthStateCookieHeader` omit `Secure`?"

**Candid Answer:**
Two real auth edge cases live in `api/_lib/session.mjs`:
1. **Preview OAuth breakage:** GitHub OAuth Apps allow **one** callback URL per app. `appBaseUrl(req)` (`session.mjs:128-147`) checks `PUBLIC_ORIGIN` first and otherwise reconstructs the URL from `x-forwarded-proto` + `x-forwarded-host`/`host`. On a Vercel preview URL (`https://<branch>-<hash>.vercel.app`), either `PUBLIC_ORIGIN` is unset — so GitHub rejects the preview `redirect_uri` as unregistered — or `PUBLIC_ORIGIN` points to production, redirecting the preview user back to `invariant.mohitdagar.in` after login. Fixing preview logins cleanly requires a **second GitHub OAuth App** for staging/preview or an explicit dev-preview bypass, never wildcard callbacks.
2. **Clear-cookie `Secure` omission (`session.mjs:184-186, 208-210`):** `sessionCookieHeader()` and `oauthStateCookieHeader()` properly gate `Secure` via `cookieSecure()` (`VERCEL_ENV === 'production' || COOKIE_SECURE === '1'`). However, `clearSessionCookieHeader()` and `clearOauthStateCookieHeader()` return hardcoded strings without `if (cookieSecure()) parts.push('Secure')`. In modern browsers, cookie deletion still matches on `(name, path, domain)`, not `Secure`, so logout clears the cookie today — but it violates the single-rule invariant documented right above it at `session.mjs:166-170` and takes 2 lines to align.

---

### Q12. "Why are 124 SVG files duplicated in `docs/diagrams/` in git while `docs/curriculum-data.js` and `api/_lib/guide-index.json` are gitignored?"

**Candid Answer:**
Because of how relative image links resolve when `docs/index.html` renders Markdown fetched from `curriculum-data.js`. Every guide sits in a subfolder (`docs/system-design/*.md`, `docs/distributed-systems/*.md`, `docs/ci-cd/*.md`, `docs/git/*.md`, `docs/invariant-architecture/*.md`, `Advanced Algorithms/*.md`) and embeds images as `./diagrams/<name>.svg`. When the browser renders that Markdown at the root URL (`https://invariant.mohitdagar.in/`), `./diagrams/<name>.svg` resolves to **`/diagrams/<name>.svg`** inside `docs/diagrams/`.

So `scripts/build-site.mjs:139-154` copies `diagrams/` from each source directory into `docs/diagrams/` on build. The asymmetry is that `docs/curriculum-data.js` and `api/_lib/guide-index.json` are in `.gitignore`, whereas the `124` copied files in `docs/diagrams/` were left **tracked in git** (and new chapters add more). That means every diagram edit touches **two** tracked files (bloating PR diffs and risking drift if someone edits `docs/diagrams/` directly without running `npm run build`). The clean P1 fix is adding `docs/diagrams/` to `.gitignore` and letting `build-site.mjs` populate it during both `deploy.yml` and Vercel's `build:deploy` — leaving the source-of-truth SVGs tracked only inside each manual's `diagrams/` folder.

---

> **Creator Talk-Track — How to close the interview strong**
>
> "Every shortcut in Invariant was a deliberate time-and-complexity trade: one static bundle instead of a CMS, in-process hybrid RAG instead of a vector DB, QuickJS WASM inside serverless functions instead of dedicated judge containers, and HMAC cookies + Upstash KV instead of Postgres. The mistakes weren't the shortcuts — the mistakes were letting `semantic-cache.mjs` stay in-memory with a hardcoded `corpusHash`, leaving `llm-gateway.mjs` imported but unwired, and letting `deploy.yml` skip `test:ai` and `csp:hash`. Those are all Week-1 P0 fixes with zero architectural rewrites."

<details>
<summary>Hard Grill Q&A — Bonus Rapid-Fire Follow-ups (6 Questions)</summary>

1. **Wait — in `api/_lib/sandbox.mjs`, the driver runs inside the *same* QuickJS realm as untrusted user code. Can't user code tamper with the verdict?**
   - **Yes, that is an honest integrity caveat.** `api/_lib/problems.mjs` snapshots `__JUDGE_LOG__` (pristine `console.log`) before user code runs so user code overriding `console.log` cannot swallow `__VERDICT__`, and QuickJS WASM provides strong *host containment* (`16 MiB` memory cap, `3,000 ms` deadline, no network/fs/process). However, user code running in the same global scope could still mutate prototypes (e.g., `Array.prototype`) or throw in ways that affect harness helpers. Full verdict tamper-proofing requires evaluating user code in a separate QuickJS context and marshaling inputs/outputs across the host boundary.

2. **How does prompt-injection scrubbing avoid breaking JavaScript code snippets like `{ user: 'alice' }` inside `pageContext`?**
   - In `api/_lib/chat-security.mjs:18-20`, `ROLE_TURN` uses a code-safe boundary/lookahead rule so object literals like `{ user: 'alice' }` stay intact while bare role-turn markers (`system:`, `assistant:`) at line starts are stripped. More importantly, scrubbing is only defense in depth: the primary boundaries are that `pageContext` never enters `messages[]` (it is fenced inside `<<<GUIDE_CONTENT>>>...<<<END_GUIDE_CONTENT>>>` in the system prompt) and tool results are fenced separately in `<<<TOOL_CONTENT>>>...<<<END_TOOL_CONTENT>>>`.

3. **If `/api/chat` times out or the SSE connection drops after OpenAI already generated 2,000 tokens, how do you prevent double billing on retry?**
   - Today **we don't** — that is the true at-least-once seam documented in [02. Distributed Systems in Invariant](#docs_invariant-architecture_02-distributed-systems). If the user clicks Stop or retries after a dropped ACK, the client initiates a new `POST /api/chat` request and pays upstream tokens again (`req.on('close', () => upstreamAbort.abort())` limits wasted tail generation on clean disconnects). Fixing it requires a client-generated `turnId` idempotency key stored in Upstash KV before starting upstream completion.

4. **Why does `api/auth/me.mjs` return HTTP `200` when unauthenticated on browser probes instead of `401`?**
   - Look at `docs/index.html:3078`: every page load calls `fetch('/api/auth/me')` to check whether to show **Login with GitHub** or the user's handle. Returning `401` on every anonymous page view spams red network errors in Chrome DevTools on a site whose default state is logged-out. So `isBrowserSessionProbe()` checks `sec-fetch-mode` / `x-soft-auth: 1` and returns `200 { authenticated: false }` cleanly, while mutating endpoints (`/api/judge/run`) still fail closed with `401`.

5. **Why does `npm test` report `divergences: 36` in its V4 differential phase and still exit `0`?**
   - By design in `scripts/test-runner.mjs:2201-2207`: Phase 4 (`runDifferentialPhase`) fuzz-tests `L1` vs `L3` across `87` guides (`426` completed executions in PR tier) and prints minimal shrunk counterexamples (for example, unconstrained random inputs outside LeetCode's problem constraints, or `19-graph-bfs/01-snakes-and-ladders.md` hitting the 20s timeout). It runs report-only by default unless `--strict-differential` is passed so triaged corpus constraint gaps don't silently break unrelated PRs while keeping every divergence visible in CI logs.

6. **Your `audit:check` and `validate` scripts run in CI — do they actually validate this new `docs/invariant-architecture/` handbook?**
   - **No!** Both `scripts/audit-curriculum.mjs:36` and `scripts/validate-guide.mjs:233` include `'docs'` in `SKIP_DIRS`, because those scripts enforce the 150-problem 6-section / Level 1–3 JS block contract. That means all 4 engineering manuals (`system-design`, `distributed-systems`, `ci-cd`, `git`) and this handbook rely on `scripts/build-site.mjs` ingestion, SVG/Archify audits, and link/render verification rather than `npm run validate`.

</details>

---

## Chapter Navigation

- **Previous:** [06. Gaps, Bottlenecks & Future Evolution (P0 / P1 / P2 Playbook)](#docs_invariant-architecture_06-bottlenecks-and-remediation-playbook)
- **Next:** [Invariant Architecture — One-Shot Master Synthesis](#docs_invariant-architecture_index)
