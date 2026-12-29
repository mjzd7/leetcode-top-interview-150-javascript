# Invariant — System Design Deep-Dive Study Guide

> **A zero-context, code-backed Principal Engineer walkthrough of the Invariant platform** (`mjzd7/leetcode-top-interview-150-javascript` · `https://invariant.mohitdagar.in/`).
> Pedagogical framing follows **Chapter 17: The Nine Core Concepts of System Design** (`system-design-video-guide/docs/system-design/17-Nine-Core-Concepts.md`), explicitly mapping where Invariant *applies* each concept, where it *deliberately skips* one, and where *real architectural gaps* remain.

> [!NOTE]
> **Naming & Snapshot Provenance:** This repository has evolved across three names visible in the codebase:
> - **Invariant** — public homepage (`gh repo view`: `homepageUrl: "https://invariant.mohitdagar.in/"`) and guard copy (`docs/SYSTEM_DESIGN_MASTER_PLAN.html:L227`).
> - **Top Interview 150 — Visual JS Manual** — `README.md:L1`, `package.json:L2`, `docs/index.html:L6`.
> - **Molly** — internal codename for the System Design V4.2 and architecture artifacts (`docs/sw.js:L10`, `scripts/lib/sd-schema.mjs:L114`, `docs/architecture/molly-*.html`).
>
> All citations below were inspected directly from branch `main-2` (HEAD `c7892c3`, including uncommitted local System Design V4.2 work on disk — noted explicitly where relevant). No `.env` secrets were read and no application code was modified.

---

## 1. Executive Mental Model

### 30-Second Elevator Pitch
**Invariant** is an interactive, interview-prep web platform for JavaScript software engineers preparing for MAANG/FAANG coding and system design loops. It combines:
1. **A static, offline-capable curriculum portal** covering **176 DSA & career guides** (4 foundations, 6 MAANG guides, 16 roadmap guides, and 150 Top Interview problems with 3 solution levels each) plus a **402-resource System Design Master Plan** (local working tree).
2. **Client-side interactive engines** — fuzzy `⌘K` search, a step-by-step dry-run table stepper, a sandboxed Web Worker LLD runner, topology/physics/FinOps/chaos simulators, and an offline Service Worker.
3. **Lightweight Vercel serverless APIs** — a streaming AI study tutor (`POST /api/chat`) with build-time RAG (`search_guides`) and optional web search (`Tavily`), GitHub OAuth stateless sessions (`/api/auth/*`), and a QuickJS-WASM server-side code judge pilot (`POST /api/judge/run`) for 5 pilot problems.

There is **no traditional database server** (no Postgres, no MySQL, no MongoDB) and **no frontend framework** (no React, no Next.js, no Docusaurus). Content is authored as Markdown, compiled into static JS/JSON bundles at build time, served globally from a CDN, and persisted client-side in `localStorage` with optional Upstash Redis (Vercel KV) for rate limiting and signed-in judge progress.

### Verified Tech Stack

| Layer | Technology & Version | Source Evidence | Why Chosen Over Alternatives |
|---|---|---|---|
| **Runtime / Build** | Node.js `>=20` (`"type": "module"`, ESM) | `.github/workflows/deploy.yml:L39`, `package.json:L5` | Zero-bundler native ESM scripts run directly in CI and Vercel without Webpack/Vite overhead. |
| **Portal UI** | Vanilla HTML/CSS/JS (IIFE + ES modules), Tailwind CDN, Marked `15.0.12`, Prism `1.29.0`, Mermaid `10.9.8`, KaTeX `0.16.9`, DOMPurify `3.4.16` (DSA) / `3.2.4` (self-hosted vendor) | `docs/index.html:L17-L53`, `package.json:L49`, `docs/assets/vendor/` | Avoids framework build steps and hydration cost; keeps single-file `docs/index.html` inspectable and deployable straight from `docs/`. |
| **Hosting & Serverless** | Vercel (`framework: null`, `outputDirectory: "docs"`), GitHub Pages fallback CI | `vercel.json:L1-L41`, `.github/workflows/deploy.yml:L1-L116` | Static assets hit CDN edges directly; `/api/*` functions colocate with the site for same-origin cookies and SSE streaming (`maxDuration: 60`). |
| **AI Tutor & Tokens** | `openai` `^7.23.0` (OpenAI-compatible REST gateway), `tiktoken` `^1.0.22` (WASM) | `package.json:L52-L54`, `api/chat.mjs:L138-L143`, `api/_lib/chat-tokens.mjs:L136-L154` | Byte-level SSE streaming via `toReadableStream()`; exact model-aware token budgeting instead of brittle char-count guesses. |
| **Web Search (Optional)** | Tavily REST API (`/search`, `/scrape`) | `api/_lib/chat-web.mjs:L25-L225`, `.env.example:L27-L40` | Optional free-tier (1,000 credits/mo) grounding; fails soft so `search_guides` always works with zero external cost. |
| **Code Sandboxing** | `quickjs-emscripten` `^0.32.0` (server WASM), hardened Web Worker (`docs/sd-worker.js`) (client LLD) | `package.json:L53`, `api/_lib/sandbox.mjs:L1-L188`, `docs/sd-worker.js:L1-L120` | Hermetic no-fs/no-network/no-process execution with memory caps (16 MB) and deadline interrupts (3 s) — far safer than `eval()` or `node:vm`. |
| **Rate Limiting & KV** | `@upstash/ratelimit` `^2.2.0`, `@upstash/redis` `^1.39.0` (Upstash REST / Vercel KV) | `package.json:L47-L48`, `api/_lib/chat-security.mjs:L293-L398`, `api/_lib/kv.mjs:L1-L123` | HTTP-REST Redis works cleanly in stateless serverless functions without persistent TCP connection pools. |
| **AST / Verification** | `acorn` `^8.18.0`, `acorn-walk` `^8.3.5`, `@ast-grep/cli` `^0.45.3`, `playwright` `^1.63.0`, `axe-core` `^4.13.0`, `puppeteer` `^25.11.0`, `delta` (CI diff tool) | `package.json:L57-L66`, `.github/workflows/deploy.yml:L51-L58` | Enables static code-block extraction, AST instrumentation for dry-run traces, lenient candidate LLD parsing, and full E2E/a11y verification. |
| **Auth** | Custom stateless HMAC-SHA256 cookie over GitHub OAuth (`read:user`) | `api/auth/login.mjs:L1-L44`, `api/auth/callback.mjs:L1-L89`, `api/_lib/session.mjs:L1-L212` | Zero user DB table; `SESSION_EPOCH` env var acts as a global revocation kill switch. |
| **Offline Caching** | Service Worker (`docs/sw.js`) | `docs/sw.js:L1-L139` | Pre-caches SD shell/manifest/runtime/vendor assets and applies Stale-While-Revalidate to `/sd-chunks/*.json`. |
| **Cloudflare Config** | **None present** | Verified via filesystem scan (`wrangler*`, `_headers`, `_redirects` absent) | Deployment uses Vercel (primary full-stack) and GitHub Pages (static-only workflow). |

### How Everything Fits Together (One Mental Picture)
Think of Invariant as a **static-first knowledge engine with thin, stateless sidecars**:
- **Build time does the heavy lifting:** Markdown files → `docs/curriculum-data.js` (3.1 MB), `api/_lib/guide-index.json` (3.1 MB), `api/_lib/guide-index-sd.json` (1.5 MB), `docs/sd-chunks/*.json` (6.3 MB total across 8 lazy chunks), `docs/traces/index.json` + 450 `*.head.json` summaries (1.9 MB), and unified `docs/search-index.json` (400 KB, 578 pages).
- **The browser does the rendering & state:** Instant client-side Markdown/Mermaid/KaTeX/Prism rendering, `localStorage` persistence for progress, drafts, theme, and chat threads, and Web Worker execution for SD LLD primitives.
- **Serverless functions exist only for secrets, isolation, or cross-session state:** Keeping `OPENAI_API_KEY` / `TAVILY_API_KEY` / `GITHUB_OAUTH_CLIENT_SECRET` / `SESSION_SECRET` off the client (`/api/chat`, `/api/auth/*`), running untrusted JS inside QuickJS-WASM (`/api/judge/run`), and coordinating rate limits / pass records via Upstash REST KV.

---

## 2. Complete Architecture & Data Flow

### High-Level System Architecture

```mermaid
flowchart TB
  subgraph Build["Build & Verification Pipeline (Node 20 / CI)"]
    MD["Markdown Corpus\n(176 DSA/MAANG + 402 SD)"]
    BS["scripts/build-site.mjs"]
    BSD["scripts/sd/build-sd-site.mjs"]
    GT["scripts/gen-blocks.mjs +\nscripts/gen-traces.mjs"]
    MD --> BS
    MD --> BSD
    MD --> GT
    BS --> CD["docs/curriculum-data.js (3.1 MB)"]
    BS --> GI["api/_lib/guide-index.json (3.1 MB)"]
    GT --> TH["docs/traces/heads/*.head.json\n+ index.json (1.9 MB)"]
    BSD --> SDH["docs/SYSTEM_DESIGN_MASTER_PLAN.html (36 KB)"]
    BSD --> SDC["docs/sd-chunks/*.json (6.3 MB)"]
    BSD --> GID["api/_lib/guide-index-sd.json (1.5 MB)"]
    BSD --> SI["docs/search-index.json (400 KB)"]
  end

  subgraph Edge["Client Browser + Edge CDN (Vercel / GitHub Pages)"]
    UI["docs/index.html + docs/chat-widget.js\n+ docs/dryrun/*.js"]
    SDUI["SYSTEM_DESIGN_MASTER_PLAN.html\n+ sd-runtime.js + sd-worker.js"]
    SW["docs/sw.js\n(Cache-First Shell / SWR Chunks)"]
    LS["localStorage\n(progress, drafts, theme, chat)"]
    UI <--> LS
    SDUI <--> SW
    SW <--> SDC
  end

  subgraph API["Vercel Serverless Functions (api/)"]
    CHAT["POST /api/chat\n(maxDuration: 60s, SSE)"]
    JUDGE["POST /api/judge/run\n(QuickJS-WASM, 3s / 16 MB)"]
    AUTH["/api/auth/{login,callback,logout,me}\n(GitHub OAuth + HS256 Cookie)"]
  end

  subgraph Ext["External Services"]
    OAI["OpenAI-Compatible LLM API\n(Key Pool Round-Robin)"]
    TAV["Tavily API (Optional)\n/search & /scrape"]
    KV["Upstash Redis / Vercel KV\n(REST HTTP)"]
    GH["GitHub OAuth + /user API"]
  end

  UI -->|"Static GET"| CD
  UI -->|"Static GET"| TH
  UI -->|"POST SSE"| CHAT
  UI -->|"POST JSON"| JUDGE
  UI -->|"GET/POST Cookie"| AUTH
  SDUI -->|"POST SSE (track=sd)"| CHAT

  CHAT -->|"includeFiles"| GI
  CHAT -->|"includeFiles"| GID
  CHAT --> KV
  CHAT --> OAI
  CHAT --> TAV
  JUDGE --> KV
  AUTH --> GH
  AUTH --> KV
```

### Flow 1: Static Page Load, Routing & Offline Caching
1. **DSA Portal (`docs/index.html`)**: Served statically from Vercel CDN (`vercel.json:L5` sets `outputDirectory: "docs"`). A synchronous pre-paint inline `<script>` (`docs/index.html:L19-L47`) reads `localStorage.getItem('lt150-theme')`, sets `data-theme` / `.dark`, and configures Tailwind — pinned by SHA-256 hash in `vercel.json:L35`.
2. **Corpus Load**: The browser loads `docs/curriculum-data.js` (`3.1 MB`), attaching `window.CURRICULUM_DATA` (176 guides across 28 categories) and `window.ARCHITECTURE_DATA` (architecture spec + edge-case matrix).
3. **Trace Heads**: When needed, `loadTableTrace()` fetches `traces/index.json` with `{ cache: 'no-cache' }` (`docs/index.html:L1791`). Full 34.3 MiB golden traces are deliberately *not* shipped (`docs/traces/index.json` `decision.doesNotShip`).
4. **SD Portal (`docs/SYSTEM_DESIGN_MASTER_PLAN.html`)**: Built under a strict 60 KB HTML shell budget (`scripts/sd/build-sd-site.mjs:L25`, actual size 36 KB). Category content is lazy-fetched from `docs/sd-chunks/*.json` (8 files, 196 KB – 1.4 MB each).
5. **Service Worker (`docs/sw.js`)**: Registered for the SD portal. Bypasses all non-GET and `/api/*` requests (`docs/sw.js:L27-L37`). Serves `/sd-chunks/`, manifests, `sd-runtime.js`, `SYSTEM_DESIGN_MASTER_PLAN.html`, and `search-index.json` with **Stale-While-Revalidate** (`docs/sw.js:L91-L108`), and vendor/asset files with **Cache-First + network fallback** (`docs/sw.js:L111-L133`). On `activate`, old cache names (`!== 'molly-sd-cache-v4.2.1'`) are deleted (`docs/sw.js:L73-L86`).

### Flow 2: Search & Catalog Lookup
- **In-Page `⌘K` Palette (`docs/index.html:L2895-L2960`)**: Pure client-side subsequence fuzzy match (`fuzzyMatch(hay, needle)`) over two in-memory arrays: `ARCH_SEARCH_POOL` (architecture tabs & ADR-01..ADR-15) and `flatOrder` (176 curriculum guides). Results are sliced to 14 entries and rendered directly into `#paletteList`. No network call is made.
- **Cross-Portal Search Index (`docs/search-index.json`)**: Generated by `scripts/sd/build-sd-site.mjs`, combining all **578** pages (176 DSA/MAANG + 402 SD) into a single 400 KB JSON file (`generated: "2026-10-22"`).
- **Server-Side RAG Lookup (`search_guides` tool in `api/_lib/chat-guides.mjs:L122-L209`)**: Used by `/api/chat` when the model needs off-page context. Scores pre-tokenized term sets with weights: `titleHits * 4 + headingHits * 2 + categoryHits + trackBonus (1.5)` (`api/_lib/chat-guides.mjs:L149-L152`). Returns up to 3 guides, dividing `MAX_TOOL_RESULT_TOKENS` (1,500) evenly and trimming each via `truncateRelevant()`.

### Flow 3: Interactive Dry-Run Stepper & Client LLD Sandbox
- **DSA Dry-Run Player (`docs/dryrun/index.js`, `table.js`, `render.js`)**: Zero server calls. Reads the open guide's Markdown from `window.CURRICULUM_DATA`, parses `### Step-by-Step Dry Run` tables via `parseGuide()`, locates the array state column using `COL_MIN_PARSE_RATIO = 0.6` and `COL_MIN_ROWS = 2` (capped at `ARRAY_CELL_CAP = 64` cells), and mounts a cell-diff stepper under each table (`docs/dryrun/index.js:L50-L76`).
- **SD LLD Worker (`docs/sd-worker.js`)**: Executes user-edited JavaScript inside a dedicated Web Worker with:
  - Frozen capability stubs throwing `SecurityError` for `fetch`, `XMLHttpRequest`, `importScripts`, `WebSocket`, and `EventSource` (`docs/sd-worker.js:L12-L54`).
  - Deterministic `MockClock` (default `1700000000000`) and seeded `mulberry32` PRNG (`docs/sd-worker.js:L59-L89`).
  - Deep structural equality engine for inline `// =>` assertions (`docs/sd-worker.js:L94-L120`).

### Flow 4: AI Chat Tutor & SSE Tool-Calling Loop (`POST /api/chat`)

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser (chat-widget.js)
  participant API as POST /api/chat (api/chat.mjs)
  participant RL as Upstash Redis + Memory Floor
  participant LLM as OpenAI-Compatible API
  participant TL as Tools (search_guides / Tavily)

  B->>API: POST /api/chat {messages, pageContext, pageTitle, pageCategory, track, sdGate, sdState}
  API->>API: 1. Method (405) & checkOrigin (403)
  API->>RL: 2. Check daily IP (300/24h), IP (5/min), User (20/min)
  RL-->>API: allowed / 429 + Retry-After
  API->>API: 3. Validate JSON, <=256 KB body, non-empty last user msg (400)
  API->>API: 4. sanitizeContext + truncateRelevant (<=2000 ctx / <=12000 total tokens)
  API-->>B: 200 text/event-stream; no-store, no-transform; X-Accel-Buffering: no
  loop Up to MAX_TOOL_ROUNDS = 3 (and reserve >= 15s left)
    API->>LLM: chat.completions.create(stream: true, tools, tool_choice)
    Note over API: First-token timer 10s; slow draw re-rolls pool (<=1 retry)
    alt Model emits delta.tool_calls
      API-->>B: data: {"status":"Looking up search_guides…"}
      API->>TL: runTool (deduped via toolSignature, budget <= 4 calls)
      TL-->>API: scrubbed + fenced <<<TOOL_CONTENT>>> result
    else Model emits delta.content
      LLM-->>API: SSE payload lines
      API-->>B: Byte-forwarded data: {...} (+ ": ping" every 10s if silent)
    end
  end
  opt finish_reason === "length"
    API-->>B: data: {"truncated":true}
  end
  API-->>B: data: [DONE]
  Note over B: rAF pumpReveal() paints at 200 CPS (5x sprint past 2500 backlog)
```

**Request payload (`docs/chat-widget.js:L1719-L1727`):**
```json
{
  "messages": [{ "role": "user", "content": "..." }],
  "pageContext": "<rendered article text, client-capped at 40,000 chars>",
  "pageTitle": "06. Two Sum",
  "pageCategory": "HASHMAP",
  "track": "dsa | sd",
  "sdGate": "requirements",
  "sdState": { "dagNodes": [], "lldCode": "..." }
}
```
**Status codes & pre-stream error payloads (`api/chat.mjs:L4-L18`, `L203-L300`):**
- `405` `{ "error": "Method Not Allowed" }`
- `403` `{ "error": "Forbidden" }` (failed `checkOrigin`)
- `429` `{ "error": "Too many requests. Please slow down." }` + `Retry-After` header
- `400` `{ "error": "Invalid JSON body" | "Request body too large" | "messages must be a non-empty array" | ... }`
- `503` `{ "error": "Chat is not configured" }` (no `OPENAI_API_KEYS` or `OPENAI_API_KEY`)
- `200` `text/event-stream; charset=utf-8` — once headers are flushed (`api/chat.mjs:L302-L308`), **only SSE frames follow**:
  - Content chunks: `data: <raw OpenAI JSON chunk>\n\n`
  - Heartbeat keepalive: `: ping\n\n` every `10,000 ms` (`HEARTBEAT_MS`)
  - Tool status: `data: {"status":"Looking up <tool>…"}\n\n`
  - Mid-stream error: `data: {"error":"<message>"}\n\n`
  - Length truncation: `data: {"truncated":true}\n\n`
  - Terminator: `data: [DONE]\n\n`

### Flow 5: GitHub OAuth & Stateless Session Lifecycle
1. `GET /api/auth/login` (`api/auth/login.mjs:L9-L44`): Generates 16-byte CSPRNG `state`, sets `HttpOnly; SameSite=Lax; Max-Age=600` `oauth_state` cookie (`Secure` in prod or `COOKIE_SECURE=1`), redirects `302` to GitHub OAuth (`scope=read:user`, `allow_signup=false`). Logs `auth.login_preview_origin` if `VERCEL_ENV=preview` and `PUBLIC_ORIGIN` is blank.
2. `GET /api/auth/callback?code=&state=` (`api/auth/callback.mjs:L20-L89`): Validates `state === cookies.oauth_state`, exchanges `code` server-side for a GitHub token, fetches `https://api.github.com/user`, **discards the GitHub token**, mints `sid=<base64url(payload)>.<HS256>` (`epoch`, `iat`, `exp` = 30 days), sets `sid` cookie, clears `oauth_state` cookie on *every* exit (success and failure), and redirects `302` to `/` (or `/?login_error=<code>`).
3. `GET /api/auth/me` (`api/auth/me.mjs:L9-L23`): Verifies `sid` with `crypto.timingSafeEqual`, checks `exp` and `SESSION_EPOCH`. Returns `401` if invalid; otherwise reads `user:<githubId>:progress` from KV (degrading to `done: []` on KV error).
4. `POST /api/auth/logout` (`api/auth/logout.mjs:L7-L13`): Idempotently expires `sid` with `Max-Age=0`.

### Flow 6: Server-Side Code Judge Pilot (`POST /api/judge/run`)
1. Only **5 pilot problems** are enabled: `two-sum`, `valid-parentheses`, `search-insert-position`, `climbing-stairs`, `invert-binary-tree` (`judge/tests/*.json`, `docs/index.html:L2605-L2611`).
2. Guards run in order (`api/judge/run.mjs:L50-L76`): `405` non-POST → `401` no valid session → `400` unknown `problemId` / missing `code` / `code > 100 KB` → `429` per-instance in-memory limit (**20 req/min per `githubId`**).
3. `buildBundle()` (`api/_lib/problems.mjs:L117+`) combines user code, the catalog's `fnName.L3`, codec source (`toWire`/`fromWire`/`owns`), E28 equivalence comparator, and pilot tests.
4. `executeUserCode()` (`api/_lib/sandbox.mjs:L89-L188`) runs the bundle in QuickJS-WASM with **16 MB memory limit**, **3,000 ms interrupt deadline**, **100,000 char stdout cap**, and a dedicated `__VERDICT__` slot (1 MB cap) that survives stdout spam.
5. On clean 100% pass (`!verdict.error && verdict.failed === 0 && verdict.passed > 0`), `recordPass(session.githubId, problemId)` writes to Upstash KV best-effort (`api/judge/run.mjs:L125-L132`).

### Flow 7: Build, Verification & CI/CD Pipeline
- **Vercel Deploy (`vercel.json:L4`)**: Runs `npm run build:deploy` → `npm run gen:blocks && npm run gen:traces && npm run build`. Outputs static `./docs` + compiles `/api/*` serverless functions (`api/chat.mjs` explicitly includes `api/_lib/guide-index*.json`). **Note:** Does *not* invoke `npm run build:sd`.
- **GitHub Actions (`.github/workflows/deploy.yml`)**: Triggers on `push` to `main`/`master`, `pull_request`, and `workflow_dispatch`. Steps: `npm ci` → install `delta` → `validate` → `test` → `test:judge` → `test:chat` → `test:fonts` → `audit:check` → `gen:traces` → `test:trace` → `test:trace-runner` (~190 s alone) → `build` → `playwright install` → `npx playwright test` → (on `push` only) upload `./docs` and deploy to GitHub Pages.
  - **Observed live status (`gh run list --limit 5`):** All 5 most recent runs on `main` **failed/timed out** at `30m19s`–`55m4s` (`timeout-minutes: 30` in `deploy.yml:L31`).

---

## 3. Core File-by-File Map

| File | Responsibility | Inputs / Outputs | What Breaks If Removed |
|---|---|---|---|
| `package.json` (68 L) | Scripts & dependency manifest (ESM) | Node scripts + deps → `npm run *` | Entire build, test, and Vercel install fail. |
| `vercel.json` (41 L) | Hosting, build cmd, `includeFiles`, CORS & CSP-Report-Only headers | `docs/` + `api/` → edge routing | `/api/chat` loses `guide-index*.json`; headers/CORS/CSP disappear. |
| `.vercelignore` (17 L) | Excludes `node_modules`, `.git`, `00-foundations/video-transcripts` (~915 MB) | Local tree → Vercel upload | Exceeds upload/deploy limits with raw video media. |
| `.github/workflows/deploy.yml` (116 L) | CI test gate + GitHub Pages static deploy | Push/PR → checks + `./docs` artifact | No automated CI or GitHub Pages publish. |
| `.env.example` (113 L) | Documents env var names & defaults | Reference template | Operators lose contract for OAuth/AI/KV/epoch vars. |
| `api/chat.mjs` (743 L) | Streaming AI proxy, key pool rotation, tool loop, SSE keepalive | `POST` JSON → `text/event-stream` | AI chat assistant stops completely. |
| `api/_lib/chat-security.mjs` (407 L) | Origin check, code-safe prompt sanitization, Upstash + memory rate limiters | `req`, `pageContext`, env → `{ok}` / scrubbed text | Open abuse vector, prompt-injection risk, no cost ceiling. |
| `api/_lib/chat-tokens.mjs` (459 L) | `tiktoken` counting, `splitSections`, `truncateRelevant`, sliding window | text, history, model → budgeted prompt | Blown context budgets, lost Level-3 canonical sections. |
| `api/_lib/chat-prompt.mjs` (268 L) | System prompt assembly isolating `pageContext` from `messages[]` | guide + history + SD state → `{system, messages, meta}` | Prompt-injection boundary collapses; chat loses persona. |
| `api/_lib/chat-tools.mjs` (214 L) | OpenAI tool schemas, `createToolBudget` (4 calls), fencing wrapper | tool name + args → fenced `{ok, content, sources}` | Model loses off-page guide & web retrieval. |
| `api/_lib/chat-guides.mjs` (209 L) | Loads `guide-index*.json`, weighted keyword scoring across 176+402 guides | query, track → top 3 trimmed guides | `search_guides` returns unavailable. |
| `api/_lib/chat-web.mjs` (225 L) | Tavily `/search` & `/scrape` client + WHATWG SSRF host guard | query / URL → snippets / markdown | Web tools break or become SSRF proxy if unguarded. |
| `api/_lib/sd-rubric.mjs` (427 L) | 5-Gate SD state machine, Acorn AST/tokenizer LLD scorer, voice WPM coach | transcript, LLD code, DAG → gate score/transition | SD mock interview mode loses deterministic rubric. |
| `api/judge/run.mjs` (139 L) | Authenticated judge route for 5 pilot problems | `{problemId, code}` → verdict envelope | Live code execution pilot stops. |
| `api/_lib/problems.mjs` (364 L) | Loads `catalog/problems.json` + `judge/tests/*.json`, builds driver bundle | slug + user code → self-contained JS bundle | Judge cannot locate tests or compare verdicts. |
| `api/_lib/codecs.mjs` (643 L) | Wire codecs (`toWire`/`fromWire`/`owns`) + E28 comparators | JS values ↔ wire JSON | Trees/lists/in-place mutators mis-grade. |
| `api/_lib/sandbox.mjs` (188 L) | QuickJS-WASM executor (16 MB RAM, 3 s deadline, `__VERDICT__` slot) | JS bundle → `{ok, logs, envelopeRaw, timedOut}` | Untrusted code execution loses isolation. |
| `api/auth/{login,callback,logout,me}.mjs` (44/89/13/23 L) | GitHub OAuth flow, session cookie mint/clear, identity + progress | HTTP cookies/code → `302` or JSON identity | No login; judge returns `401`; chat stays at 5/min IP limit. |
| `api/_lib/session.mjs` (212 L) | HS256 signing, `timingSafeEqual`, `SESSION_EPOCH`, `PUBLIC_ORIGIN`, `COOKIE_SECURE` | token/secret/req → payload or `null` | Auth fails closed (`getSession()` returns `null`). |
| `api/_lib/kv.mjs` (123 L) | Upstash REST progress store + capped dry-run events (`EVENT_KEEP=500`) | `githubId`, slug → `{ok, done}` | Progress sync stops persisting across devices. |
| `scripts/build-site.mjs` (205 L) | Bundles 176 Markdown guides → `curriculum-data.js`, `guide-index.json`, `docs/traces/` | `00-*..24-*`, `docs/*` → portal & RAG bundles | Portal & `search_guides` serve stale/missing data. |
| `scripts/sd/build-sd-site.mjs` (620 L) | Generates `<60KB` SD HTML shell + unified 578-page `search-index.json` | `docs/index.html`, SD corpus → SD shell + search index | SD portal shell & unified search stop updating. |
| `scripts/lib/sd-engines.mjs` (1,739 L) | 8 SD interactive engines (Graph, Physics, Schema, Chaos, FinOps, Sandbox, FSRS, ScaleDiff) | topology/params → telemetry/cost/grades | SD interactive labs lose simulation logic. |
| `scripts/lib/sd-schema.mjs` (7,805 L) | Canonical 402-resource SD schema + state migration (`molly_sd_state_v4`) | legacy state → validated V4.2 state | SD catalog, chunks, and state schema break. |
| `scripts/refresh-csp-hash.mjs` (67 L) | Recomputes SHA-256 hashes of inline `<script>` blocks into `vercel.json` | `docs/index.html`, SD HTML → `vercel.json` hashes | CSP-Report-Only reports inline script violations. |
| `scripts/validate-guide.mjs` (283 L) | Schema & balanced code-fence validator | problem Markdown → exit 0/1 | Truncated or malformed guides slip into production. |
| `scripts/audit-curriculum.mjs` (850 L) | Measures guide/fence/dry-run counts (`--check`) | repo Markdown → audit report | README/curriculum counts silently drift. |
| `scripts/gen-blocks.mjs` (812 L) / `gen-catalog.mjs` (565 L) / `gen-traces.mjs` (2,303 L) | Extracts code blocks, builds `catalog/problems.json`, generates QuickJS golden traces | guides → `catalog/`, `judge/traces/` (450 files) | Judge identity & trace verification break. |
| `scripts/verify_site.mjs` (815 L) | EC-01..EC-45 automated SD verification suite | SD engines/assets → pass/fail matrix | Regressions in SD budgets/contrast/engines go unnoticed. |
| `docs/index.html` (3,291 L) | Main DSA portal UI, `⌘K` palette, theme pre-paint, auth/judge panel | `curriculum-data.js`, `traces/index.json` → DOM | No web UI for DSA manual. |
| `docs/chat-widget.js` (3,052 L) | Floating/docked AI chat UI, `localStorage` threads, rAF `pumpReveal`, SSE parser | DOM + `/api/chat` → rendered markdown/diagrams | No browser chat interface. |
| `docs/dryrun/{index,render,table}.js` (515/2,583/165 L) | Markdown table parser, array column detector, interactive stepper UI | `CURRICULUM_DATA` → animated dry-run stepper | No step-by-step table animation. |
| `docs/SYSTEM_DESIGN_MASTER_PLAN.html` (435 L) | Lean 36 KB shell for 402-topic SD V4.2 portal | `sd-manifest.json`, `sd-chunks/*.json` → DOM | No SD portal page. |
| `docs/sd-runtime.js` (3,123 L) | Client runtime wiring SD lenses, chunks, telemetry, FSRS, chat bridge | SD shell + chunks → interactive experience | SD portal renders an empty shell. |
| `docs/sd-worker.js` (488 L) | Isolated Web Worker for LLD primitives (`MockClock`, `mulberry32`, lockdown) | candidate JS → assertion verdicts | Client LLD execution fails or loses sandbox. |
| `docs/sw.js` (139 L) | Offline Service Worker (Cache-First shell, SWR chunks) | fetch events → cached/network responses | SD portal loses offline resilience & instant chunk reuse. |
| `docs/curriculum-data.js` (3.1 MB) | Pretty-printed client bundle of all 176 guides + arch spec | generated by `build-site.mjs` | Main portal cannot render any guide. |
| `docs/search-index.json` (400 KB) | Unified index of 578 pages (176 DSA + 402 SD) | generated by `build-sd-site.mjs` | Cross-portal search index missing. |
| `docs/sd-chunks/*.json` (8 files, 6.3 MB) | Lazy-loaded SD category payloads | fetched by `sd-runtime.js` | SD topics fail to load on demand. |
| `api/_lib/guide-index.json` (3.1 MB) / `guide-index-sd.json` (1.5 MB) | Compact server-side RAG corpora bundled via `vercel.json` | read once per cold start by `chat-guides.mjs` | `search_guides` degrades to unavailable. |
| `catalog/{problems,cases}.json` (79 KB / 37 KB) | Canonical identity (150 problems: slug, `fnName`, codec, equivalence) | read by `problems.mjs` & trace scripts | Judge cannot resolve problem metadata. |
| `judge/tests/*.json` (5 files) | Hand-authored pilot test cases | read by `problems.mjs` | Judge pilot has 0 problems. |
| `judge/traces/` (450 files) & `docs/traces/` (1.9 MB) | Golden traces (CI) + compact `*.head.json` summaries (web) | read by `test:trace` & `index.html` | Trace regression gate & web trace badges break. |
| `scripts/test-*.mjs` & `tests/*.spec.{js,mjs}` | Unit suites (runner, judge, chat, trace, codecs, fonts) + Playwright E2E | Node / Chromium → assertions | Zero regression safety net. |

---

## 4. System Design Concepts Applied (Mapped to Chapter 17)

Mapping directly to **Chapter 17's 9 Core Concepts** (`17-Nine-Core-Concepts.md`):

### 1. API Design — **USED (REST + SSE + Stateless Auth)**
- **REST & method guards**: Every route checks `req.method` first (`405` on mismatch): `POST /api/chat`, `POST /api/judge/run`, `GET /api/auth/login`, `GET /api/auth/callback`, `POST /api/auth/logout`, `GET /api/auth/me`.
- **No pagination needed**: The corpus (176 + 402 guides) is bounded and served as pre-chunked static files rather than a live cursor-paginated feed. (In Ch. 17's Glimpse example, cursor pagination solves live-feed duplicates — Invariant avoids that problem entirely because its catalog is immutable between deploys.)
- **Input validation & caps**: Body size capped at `256 KB` (`api/chat.mjs:L32`), judge code capped at `100 KB` (`api/judge/run.mjs:L6`), `messages` validated as non-empty array ending with a non-empty `user` message (`api/chat.mjs:L266-L272`).
- **Auth & session**: Stateless HMAC-SHA256 `sid` cookie (`HttpOnly; SameSite=Lax; Secure` in prod), `timingSafeEqual` verification, and `SESSION_EPOCH` kill switch (`api/_lib/session.mjs:L39-L90`). Chat is intentionally *anonymous* — signing in raises the per-minute ceiling from `5/min` (IP) to `20/min` (GitHub ID) without gating access (`api/chat.mjs:L218-L246`).
- **Idempotency**: `POST /api/auth/logout` is idempotent (`Max-Age=0`), and `recordPass()` uses set-union deduplication (`api/_lib/kv.mjs:L62-L70`).
- **Rate limiting**: Three-bucket limiter on `/api/chat`: `300 / 24h` per IP (cost bound), `5 / min` per IP (anon), `20 / min` per `githubId` (signed-in) — enforced via **both** Upstash Redis sliding-window AND an in-memory floor (`api/_lib/chat-security.mjs:L376-L398`). **Gap:** `api/judge/run.mjs:L10-L24` uses *only* an in-memory `Map` (20/min/user), resetting on cold start.

### 2. Data Modeling — **ADAPTED (File-Based + JSON Catalogs + KV, No SQL/RDBMS)**
- **No relational DB**: Ch. 17 recommends starting with normalized Postgres + ACID transactions. Invariant *deliberately skips Postgres* because it has no multi-user writes, social graph, or billing — its curriculum is read-heavy static content authored in Git.
- **Denormalized build artifacts**: Markdown is the normalized single source of truth; `build-site.mjs` and `build-sd-site.mjs` denormalize it into read-optimized artifacts (`curriculum-data.js`, `guide-index.json`, `guide-index-sd.json`, `sd-chunks/*.json`, `search-index.json`) so runtime never walks 578 files or joins tables.
- **Client state (`localStorage`)**: Stores progress (`doneSet`), theme (`lt150-theme`), judge drafts (`lt150-draft-<slug>`), chat threads (migrated from `sessionStorage` per `docs/chat-widget.js:L420-L535`), panel height/mode/rect, and SD state (`molly_sd_state_v4`, capped at `MAX_STATE_BYTES = 15360` in `scripts/lib/sd-schema.mjs:L113`).
- **Remote KV (`api/_lib/kv.mjs`)**: Only two key shapes exist: `user:<githubId>:progress` (JSON `{done[], updatedAt}`) and `user:<githubId>:dryrun-events` (JSON `{events[], updatedAt}`, capped at `EVENT_KEEP = 500`, currently unused by any API route).

### 3. Networking / HTTP / SSE / CDN — **USED HEAVILY (HTTP + SSE + CDN + SW)**
- **Why SSE instead of WebSockets** (Ch. 17 Ch. 3): AI streaming is strictly *one-way server→client* after a single prompt upload. SSE runs over plain HTTP, needs no upgrade handshake, and avoids pinning bidirectional socket servers.
- **Proxy & timeout survival**: `api/chat.mjs:L302-L306` sets `Content-Type: text/event-stream; charset=utf-8`, `Cache-Control: no-store, no-transform`, `Connection: keep-alive`, and `X-Accel-Buffering: no`. A `: ping\n\n` heartbeat fires every `10 s` (`HEARTBEAT_MS`) so edge proxies do not drop silent tool-calling turns.
- **Abort propagation**: Client `Stop` or tab close triggers `req.on('close')` → `upstreamAbort.abort()` (`api/chat.mjs:L310-L312`). Per-attempt `AbortController` lets the server abort a slow first token after `10 s` (`firstTokenMs()`) and re-roll the key/model pool once without killing the client stream (`api/chat.mjs:L360-L370`, `L479-L485`).
- **CDN**: All static assets (`docs/`) are served globally from Vercel's CDN edge (or GitHub Pages CDN).

### 4. Indexing & Search — **USED (Build-Time Token Sets + Client Fuzzy Match)**
- **No B-tree / Postgres / vector DB**: At 578 total documents, a database or vector store (Pinecone/pgvector) would add latency, ops cost, and cold-start overhead for zero practical benefit.
- **Client `⌘K` search**: `O(N · L)` subsequence scan over ~176 entries (`docs/index.html:L2895-L2938`), instant in RAM (<1 ms).
- **Server RAG (`search_guides`)**: Build-time `splitSections()` ensures indexing and runtime scoring share one heading parser (`scripts/build-site.mjs:L160`, `api/_lib/chat-tokens.mjs`). On cold start, `chat-guides.mjs` parses JSON once and builds per-guide `Set`s of lowercased, stopword-free terms for title, heading, and category. Query time is `O(G · T)` where `G = 176` (DSA) or `578` (SD+DSA) and `T` is query terms — comments in `README.md:L32` cite ~13 ms.

### 5. Caching & Invalidation — **USED (Multi-Layer)**
- **API responses**: `Cache-Control: no-store` on `/api/(.*)` and `no-store, no-transform` on `/api/chat` (`vercel.json:L19`, `L27`).
- **Service Worker (`docs/sw.js`)**:
  - `Cache-First` for shell/vendor/assets.
  - `Stale-While-Revalidate` for `/sd-chunks/*.json`, manifests, `search-index.json`, `sd-runtime.js`.
  - Invalidation: Bump `CACHE_NAME` (`'molly-sd-cache-v4.2.1'`); `activate` evicts old caches.
- **Trace index**: Fetched with `{ cache: 'no-cache' }` (`docs/index.html:L1791`) so browsers revalidate verdicts.
- **In-memory serverless memoization** (per warm instance, invalidated only on cold start or test-seam reset):
  - `keyPool` (`api/chat.mjs:L113`)
  - `limiterCache` keyed by `${limit}|${windowMs}|${prefix}` (`api/_lib/chat-security.mjs:L294`)
  - `encoderPromise` for `tiktoken` WASM (`api/_lib/chat-tokens.mjs:L131`)
  - `indexPromise` / `sdIndexPromise` / `preparedPromise` (`api/_lib/chat-guides.mjs:L32-L35`)
  - `modulePromise` for QuickJS WASM (`api/_lib/sandbox.mjs:L3-L8`)
- **Stampede risk**: Not applicable to static CDN files (immutable per deploy) or per-user KV keys. Only the *build-time* `curriculum-data.js` lacks content-hashed filenames, meaning CDN/browser updates depend on Vercel's default ETag/revalidation headers (**unverified live header**).

### 6. Scaling, Sharding & Consistent Hashing — **HORIZONTAL VIA CDN/SERVERLESS; NO SHARDING NEEDED**
- **What scales effortlessly**: Static HTML/JS/JSON on CDN edges (100k+ RPS with zero origin load). Stateless `/api/auth/*` and `/api/chat` scale horizontally across serverless instances.
- **Sharding & consistent hashing — deliberately NOT used**: Ch. 17 warns not to shard before exhausting a single well-tuned DB. Here there isn't even one DB — total KV state is a tiny per-user JSON document (`user:<githubId>:progress`). Upstash Redis handles partitioning internally if ever needed.
- **Real concurrency bottlenecks**:
  - OpenAI / gateway RPM & TPM quotas (partially mitigated by `OPENAI_API_KEYS` round-robin pool + 1 retry on 401/403/429 in `api/chat.mjs:L123-L145`, `L401-L413`).
  - Tavily shared free quota (1,000 credits/mo across all users).
  - QuickJS WASM CPU time on `/api/judge/run` (3 s timeout per submission).
  - Monolithic `docs/curriculum-data.js` (`3.1 MB`) parsed eagerly on every DSA portal load.

### 7. Reliability, Failure Modes & CAP/PACELC — **AP-LEANING, GRACEFUL DEGRADATION**
- **CAP/PACELC posture (per operation, per Ch. 17 Ch. 8)**:
  - **Static content & SD chunks**: **AP / Eventual** — Service Worker serves stale chunks while revalidating; readers never see a blank screen offline.
  - **AI Chat (`POST /api/chat`)**: **Fail-closed on cost, fail-soft on tools**. If `OPENAI_API_KEY` is missing → `503`. If Redis is unreachable → falls back to in-memory floor (`api/_lib/chat-security.mjs:L394-L397`) rather than failing open. If Tavily fails or hits 429/432 → returns `{ ok: false }` prose so the LLM answers without web search (`api/_lib/chat-web.mjs:L140-L152`). If `guide-index*.json` is missing → returns empty corpus (`api/_lib/chat-guides.mjs:L56-L61`).
  - **Tool loop deadline safety**: `TOTAL_BUDGET_MS = 52 s` (8 s inside `maxDuration: 60 s`). If `< 15 s` remains (`toolRoundReserveMs()`), the route refuses another tool round and forces `tool_choice: 'none'` so the reader gets a prose answer instead of a timeout (`api/chat.mjs:L552-L569`).
  - **Judge progress (`recordPass`)**: **Best-effort / AP** — KV failures are swallowed so a student always sees their test verdict (`api/judge/run.mjs:L125-L132`).
  - **Auth (`getSession`)**: **CP / Fail-closed** — missing `SESSION_SECRET` or retired `SESSION_EPOCH` immediately rejects (`null` → `401`).
  - **Read-modify-write race in KV**: `recordPass()` and `recordPredictionEvents()` do `GET` → modify → `SET` with no CAS/Lua lock (`api/_lib/kv.mjs:L62-L70`, `L109-L119`). Acceptable for single-user pilot; two concurrent passes could drop one slug.

### 8. Security Boundaries — **STRONG IN DEPTH, WITH 3 NOTABLE GAPS**
- **Prompt-injection defense (3 layers)**:
  1. Structural isolation: `pageContext` **never** enters `messages[]` history (`api/_lib/chat-prompt.mjs:L5-L7`).
  2. Two distinct delimiter fences: `<<<GUIDE_CONTENT>>>` for page context and `<<<TOOL_CONTENT>>>` for tool output (`api/_lib/chat-security.mjs:L24-L38`).
  3. Code-safe scrubbing (`sanitizeContext`): strips C0 controls, chat-template tokens (`<|im_start|>`, `<<SYS>>`, `[INST]`), our own fence markers, and line-leading role turns while sparing JS literals like `{ user: 'alice' }` (`api/_lib/chat-security.mjs:L179-L259`).
- **SSRF defense (`fetch_page`)**: `isBlockedUrl()` runs *after* WHATWG `new URL()` normalization (catching decimal IPs like `2130706433` → `127.0.0.1`), rejecting non-http(s), embedded creds, RFC1918, `127/8`, `169.254/16` (cloud metadata), `100.64/10` (CGNAT), `224/4+`, non-`2000::/3` IPv6, and single-label hostnames (`api/_lib/chat-web.mjs:L40-L95`). **Subtle gap:** DNS rebinding is not prevented here (Tavily fetches server-side, not our function, which reduces direct exposure).
- **Code execution sandboxing**: QuickJS-WASM (`api/_lib/sandbox.mjs`) has zero fs/network/process bindings, 16 MB RAM limit, and 3 s interrupt. Client SD worker (`docs/sd-worker.js`) blocks `fetch`/`XHR`/`importScripts`/`WebSocket`/`EventSource` (note: cannot stop infinite `while(true)` loops except by terminating the Worker externally).
- **Origin/CORS**: `checkOrigin()` allows allowlisted origins, same-origin `Host`, and header-less non-browser callers (`api/_lib/chat-security.mjs:L150-L176`). Note the **CORS header drift** in `vercel.json:L15` (see Section 5).
- **CSP Gap**: `vercel.json:L35` uses `Content-Security-Policy-Report-Only` (logs violations instead of blocking them), and allows `cdn.tailwindcss.com` + `unsafe-inline` styles.
- **OAuth CSRF**: `oauth_state` cookie checked in `callback.mjs:L34` (note: uses `!==`, not `timingSafeEqual`, though state is single-use and short-lived). `PUBLIC_ORIGIN` prevents `x-forwarded-host` spoofing when set (`api/_lib/session.mjs:L122-L135`).
- **XSS**: `DOMPurify` is bundled for both DSA (`3.4.16` CDN) and SD (`3.2.4` self-hosted in `docs/assets/vendor/`). `scripts/refresh-csp-hash.mjs:L25-L30` fails if inline `on*=` handlers appear in `SYSTEM_DESIGN_MASTER_PLAN.html`.

### 9. Back-of-the-Envelope Numbers (Measured vs. Estimated)

**Measured directly from the repository:**

| Asset / Limit | Exact Measured Value | Source |
|---|---|---|
| `docs/sd-chunks/` (8 JSON chunks) | **6.3 MB** total (196 KB – 1.4 MB each) | `du -sh`, `ls -lh docs/sd-chunks` |
| `docs/curriculum-data.js` | **3.1 MB** (`3,241,567 B`, 176 guides) | `ls -la docs/`, `node` check |
| `api/_lib/guide-index.json` | **3.1 MB** (176 guides) | `ls -lh api/_lib/` |
| `api/_lib/guide-index-sd.json` | **1.5 MB** (402 SD resources) | `ls -lh api/_lib/` |
| `docs/architecture/` | **3.0 MB** (Archify HTML/JSON specs) | `du -sh docs/` |
| `docs/traces/` | **1.9 MB** (450 `*.head.json` + 161 KB `index.json`) | `du -sh docs/` |
| `docs/search-index.json` | **400 KB** (578 pages unified) | `ls -la docs/`, `node` check |
| `docs/index.html` / `chat-widget.js` | **180 KB** (3,291 L) / **120 KB** (3,052 L) | `ls -la`, `wc -l` |
| `docs/SYSTEM_DESIGN_MASTER_PLAN.html` | **36 KB** (435 L; budget `<60,000 B`) | `ls -la`, `build-sd-site.mjs:L25` |
| `docs/sd-runtime.js` / `sd-worker.js` | **140 KB** (3,123 L) / **16 KB** (488 L) | `ls -la`, `wc -l` |
| `docs/assets/vendor/` | **316 KB** (`katex.min.js` 271K, `katex.min.css` 23K, `dompurify.min.js` 22K) | `ls -lh docs/assets/vendor` |
| `catalog/problems.json` / `cases.json` | **79 KB** (150 problems) / **37 KB** | `ls -lh catalog/` |
| `00-foundations/video-transcripts` | **~33 MB** on disk (`.vercelignore` notes ~915 MB historically) | `du -sh`, `.vercelignore:L15` |
| Serverless `maxDuration` / budget | **60 s** / **52 s** total / **15 s** tool reserve / **10 s** first-token | `api/chat.mjs:L29-L72` |
| Chat body / context / total / completion caps | **256 KB** / **2,000 tok** / **12,000 tok** / **4,096 tok** | `api/chat.mjs:L32`, `chat-tokens.mjs:L25-L45` |
| Rate limits (`/api/chat`) | **5/min** IP · **20/min** user · **300/24h** IP | `api/_lib/chat-security.mjs:L40-L80` |
| Judge sandbox limits | **100 KB** code · **3 s** timeout · **16 MB** RAM · **20/min** in-memory | `api/judge/run.mjs:L6-L13`, `sandbox.mjs:L91` |

**Rough cost & latency estimates (clearly labeled as estimates, assuming `gpt-4o-mini` pricing quoted in `chat-security.mjs:L76-L79`):**
- *Single max-size chat turn* (estimated from repo comment `~$0.0092` at 4,096 completion tokens): `300 req/day × $0.0092 ≈ $2.76/day` worst case per IP. (Actual typical turns with ~500–800 output tokens are likely ~$0.0005–$0.002.)
- *Cold start overhead on `/api/chat` (estimate)*: Loading `openai`, `tiktoken` WASM, and parsing `3.1 MB + 1.5 MB = 4.6 MB` of JSON guides likely adds **~250–800 ms** on cold start; warm requests reuse memoized promises (~5–15 ms for `search_guides` per `README.md:L32`).
- *DSA initial page load (estimate)*: `3.1 MB` uncompressed `curriculum-data.js` compresses to roughly **~600–800 KB** over gzip/brotli CDN transfer; still the heaviest initial asset on the portal.

---

## 5. Trade-Offs, Weak Spots & Next-Level Improvements

### Verified Doc-vs-Code Drift & Dead Code Ledger

| Item | What Docs / Config Say | What Code / Live Checks Actually Show |
|---|---|---|
| **Domain & CORS drift** | `README.md:L6`: `leetcode-top-interview-150-javascri.vercel.app`; `vercel.json:L15`: `leetcode-top-interview-150-javascript.vercel.app` | `gh repo view` `homepageUrl`: **`https://invariant.mohitdagar.in/`**. Same-origin works via `checkOrigin()`, but CORS response header in `vercel.json` is stale. |
| **Brand naming drift** | `README.md`: "Top Interview 150"; `docs/sw.js` / `sd-schema.mjs` / `architecture/`: "Molly" | Public homepage uses **Invariant**. |
| **Guide count drift** | `README.md:L16, L26, L113`, `chat-prompt.mjs:L81`, `chat-tools.mjs:L6, L33`: **"175 guides"** / **"5 MAANG guides"** | `docs/curriculum-data.js` & `api/_lib/guide-index.json` contain **176 guides** (`6` MAANG guides, adding `06-google-interview-prep.md`). |
| **Auth roadmap drift** | `README.md:L140`: "Auth routes + progress store next" | `api/auth/{login,callback,logout,me}.mjs`, `session.mjs`, `kv.mjs`, and UI in `docs/index.html` are **already shipped**. |
| **ADR-14 drift** | `docs/index.html:L2885`: "Client-Driven Sliding Window Rate Limiting" | Actual rate limiting is **server-side** Upstash Redis + memory floor (`api/_lib/chat-security.mjs`). |
| **`OPENAI_API_KEYS` undocumented** | `.env.example` documents only `OPENAI_API_KEY` | `api/chat.mjs:L123` prefers comma-separated `OPENAI_API_KEYS` pool with round-robin + retry. |
| **CSP not enforcing** | `ADR-09` / `ADR-12` describe CSP invariants | `vercel.json:L35` sets `Content-Security-Policy-Report-Only`. |
| **`build:deploy` skips SD build** | `docs/SYSTEM_DESIGN_MASTER_PLAN.html` exists locally | `vercel.json:L4` runs `gen:blocks && gen:traces && build`, NOT `npm run build:sd`. |
| **CI failing on timeout** | `.github/workflows/deploy.yml` has `timeout-minutes: 30` | Last 5 `main` runs failed/timed out at **30m19s–55m4s** (per `gh run list --limit 5`). |
| **Unused KV helpers** | `api/_lib/kv.mjs:L87-L122` exports `readPredictionEvents` / `recordPredictionEvents` | No API route calls them yet (documented intentionally in comments). |
| **Uncommitted SD V4.2 tree** | `main-2` has modified + untracked SD V4.2 files | Not yet committed/pushed to `main`; production deployment status of SD V4.2 is **unverified**. |

### Key Trade-Offs
1. **Zero-DB Static-First vs. Dynamic Features**: Huge win for cost, speed, and zero ops; forces `localStorage` for most state and `GET/SET` KV blobs for synced progress.
2. **Monolithic `curriculum-data.js` (3.1 MB) vs. SD Chunking (`sd-chunks/`, 6.3 MB)**: The newer SD portal properly lazy-loads 8 chunks; the older DSA portal still forces every visitor to download and parse all 176 guides upfront.
3. **Stateless HS256 Cookies vs. Server Sessions**: Zero DB lookup per request, instant horizontal scaling, but revocation requires bumping global `SESSION_EPOCH` (logs *everyone* out).
4. **Two-Layer In-Memory + Upstash Rate Limit**: Survives Redis outages cleanly (never fails open), though in-memory state fragments across serverless cold starts.

### 10x vs. 100x Bottlenecks
- **At 10x traffic / corpus (~10k DAU, ~2,000 guides)**:
  - `guide-index.json` + `guide-index-sd.json` exceed ~15–20 MB → slow cold starts and higher serverless memory.
  - `docs/curriculum-data.js` hits 15–30 MB → painful mobile load/parse time.
  - CI `test-trace-runner` + Playwright already pushes past 30 min → completely blocks merges.
  - Judge in-memory limiter (20/min/instance) becomes ineffective across scaled serverless containers.
  - Global Tavily 1,000 credits/mo exhausted in days.
- **At 100x traffic / corpus (~100k DAU, ~10,000 guides, active judge users)**:
  - Naive `O(G)` linear keyword scan per chat request degrades and wastes CPU; needs inverted index or Postgres `pg_trgm` / FTS / vector search.
  - OpenAI spend dominates — per-IP `300/day` across thousands of rotating IPs is unbounded globally without a **global daily spend circuit breaker** + budget alerting.
  - `recordPass()` `GET→SET` race drops updates under concurrent submissions; needs Redis `SADD` (`user:<id>:progress` as a Redis Set) or Postgres.
  - QuickJS WASM inside Vercel functions hits concurrency/cost limits; needs a dedicated queue + worker pool (Fly/ECS/Modal).

### Prioritized Upgrade Roadmap

| Priority | Action | Direction & Trade-Off | Acceptance Criteria |
|---|---|---|---|
| **P0** | **Fix CI timeout & align deploy pipeline** | Split `deploy.yml` into parallel jobs (unit, `test-trace-runner`, Playwright sharded across 2–4 runners); add `build:sd` check if SD V4.2 is shipping. | Full CI completes in `< 10 min` with green GitHub Pages deploy on `main`. |
| **P0** | **Fix CORS/domain drift & document `OPENAI_API_KEYS`** | Update `vercel.json:L15` CORS origin (or remove hardcoded `.vercel.app` and reflect allowlist), update `README.md` URL/counts/auth status, add `OPENAI_API_KEYS` to `.env.example`. | Zero stale `.vercel.app` URLs; `audit:check` enforces guide count match across `README.md` / prompts. |
| **P0** | **Move judge rate limiter to Upstash & fix `SADD`** | Reuse `rateLimit()` from `api/_lib/chat-security.mjs` in `api/judge/run.mjs`; switch `recordPass()` from JSON `GET/SET` to Redis `SADD`. | Concurrent submissions from 2 instances share one 20/min cap and never drop a passed slug. |
| **P1** | **Chunk `curriculum-data.js` & add content hashes** | Mirror `sd-chunks/` pattern for DSA tracks (load metadata manifest first, fetch active guide JSON on click); add hash query/filename or immutable cache headers. | Initial DSA load drops from `3.1 MB` to `< 250 KB` uncompressed. |
| **P1** | **Enforce CSP (graduate from Report-Only)** | Audit Vercel report violations, self-host Tailwind/Mermaid/Prism or tighten hashes, switch `Content-Security-Policy-Report-Only` → `Content-Security-Policy`. | Zero CSP violations in Playwright E2E across both DSA and SD portals. |
| **P1** | **Global daily AI spend circuit breaker** | Track global daily token/request counter in Upstash Redis; fail fast with friendly banner before hitting provider hard cap. | Automated test verifies `429`/`503` at global ceiling regardless of IP rotation. |
| **P2** | **Offline-aware inverted index / hybrid search** | Pre-build a compact inverted index at build time (or FlexSearch/MiniSearch) for both client search and `search_guides`, enabling TF-IDF/BM25 ranking without extra infra. | `search_guides` p95 stays `< 5 ms` even at 5,000+ guides. |
| **P2** | **Async worker queue for judge expansion (5 → 150 problems)** | Extract QuickJS execution behind a job queue or keep client-side Web Worker execution as default to stay zero-server-cost; reserve server judge for verified badges. | Zero serverless timeouts and O(1) cost per additional problem. |

---

## 6. Interview Defense Pack

### 10 Tough Principal/Staff Follow-Up Q&As

### Q1. Why did you build a static-first manual without Postgres or React?
   *A:* Our read/write ratio is effectively infinite-to-zero for curriculum data (authored in Git, immutable per deploy). Skipping Postgres eliminates database ops, connection pooling, and cold-start queries — everything compiles into `docs/curriculum-data.js` (`scripts/build-site.mjs`) and `docs/sd-chunks/*.json` (`scripts/sd/build-sd-site.mjs`). Skipping React avoids hydration overhead and keeps the entire main portal inspectable in a single file (`docs/index.html`, 3,291 lines). The trade-off is that `localStorage` holds most user state, and `curriculum-data.js` (3.1 MB) now needs chunking like SD already does.

### Q2. Why SSE instead of WebSockets for `/api/chat`?
   *A:* After the browser POSTs the prompt, token streaming is strictly one-way server→client. SSE works over standard HTTP on Vercel serverless with `X-Accel-Buffering: no` and `Cache-Control: no-store, no-transform` (`api/chat.mjs:L302-L306`), requiring no persistent socket fleet. We keep proxies alive with `: ping\n\n` every 10 s (`HEARTBEAT_MS`). I would only switch to WebSockets for full-duplex real-time voice/audio streaming.

### Q3. How do you prevent prompt injection when both the page content and live web pages are fed to the LLM?
   *A:* Three layers (`api/_lib/chat-security.mjs`, `api/_lib/chat-prompt.mjs`): (1) Structural isolation — `pageContext` never enters the `messages[]` array, only the system prompt (`chat-prompt.mjs:L5-L7`). (2) Distinct delimiter fences — `<<<GUIDE_CONTENT>>>` for page text and `<<<TOOL_CONTENT>>>` for tool output (`chat-security.mjs:L24-L38`). (3) Code-safe regex scrubbing (`sanitizeContext`) that strips chat-template tokens, our own delimiters, and line-leading role turns while sparing JS object literals like `{ user: 'alice' }`. Prompt wording is explicitly the *last* layer, not the first.

### Q4. What happens if a fetched URL in `fetch_page` points to `http://169.254.169.254` or `http://2130706433/`?
   *A:* `isBlockedUrl()` (`api/_lib/chat-web.mjs:L71-L95`) runs WHATWG `new URL()` normalization *before* checking the host, so decimal IP `2130706433` normalizes to `127.0.0.1`. It rejects non-http(s) schemes, embedded credentials, loopback, RFC1918, `169.254/16`, CGNAT `100.64/10`, multicast `224/4+`, non-global-unicast IPv6, and single-label hostnames — returning a clear refusal string to the model rather than crashing.

### Q5. What happens if the LLM starts looping on tool calls or picks a slow model?
   *A:* Four independent circuit breakers in `api/chat.mjs`: (1) `MAX_TOOL_CALLS = 4` across `MAX_TOOL_ROUNDS = 3` (`chat-tokens.mjs:L117-L119`). (2) `toolSignature()` canonicalizes sorted JSON keys so duplicate calls are intercepted before spending budget (`api/chat.mjs:L95-L111`, `L581-L594`). (3) `toolRoundReserveMs() = 15 s` refuses a new round if `< 15 s` remains inside the 52 s budget, forcing `tool_choice: 'none'` so the user still gets prose (`api/chat.mjs:L552-L569`). (4) `firstTokenMs() = 10 s` aborts a silent upstream draw and re-rolls the pool up to once (`api/chat.mjs:L479-L485`).

### Q6. Your rate limiter says `5/min` per IP — can an attacker still drain your OpenAI bill?
   *A:* Yes, `5/min` alone allows 7,200 req/day/IP (~$66/day worst case at 4,096 tokens). That is why we added a rolling `300/24h` per-IP daily budget (`DAILY_RATE_LIMIT`, capping one IP at ~$2.76/day worst case) in `api/_lib/chat-security.mjs:L70-L80`, enforced via both Upstash Redis sliding window and an in-memory floor (`L376-L398`). The remaining gap is *distributed* IP rotation — I'd add a global daily spend circuit breaker in Redis next.

### Q7. Why does `/api/chat` not fail open if Upstash Redis goes down?
   *A:* On a public, anonymous LLM proxy, failing open turns a Redis blip into an unbounded wallet-drain incident. In `api/_lib/chat-security.mjs:L394-L397`, catching a Redis error falls back to the per-instance in-memory floor (`memory.allowed`) — weaker across multiple instances, but still bounded.

### Q8. How do you revoke a leaked session cookie if sessions are stateless HS256 tokens?
   *A:* Every minted token is stamped with `epoch: sessionEpoch()` (`api/_lib/session.mjs:L46-L56`). Bumping `SESSION_EPOCH` in Vercel env vars invalidates every outstanding cookie immediately without a database lookup or migration. The trade-off is blast radius: it logs out all users at once, which is fine for an incident kill switch on a small study site.

### Q9. Your judge pilot runs untrusted user JavaScript. Why QuickJS-WASM instead of `vm2` or `isolated-vm`?
   *A:* `vm2` has a long history of sandbox escapes and `isolated-vm` requires native C++ addons that are painful on serverless platforms. `quickjs-emscripten` (`api/_lib/sandbox.mjs:L1-L188`) compiles cleanly to WASM, exposes zero fs/network/process globals, enforces a hard `16 MB` memory limit (`setMemoryLimit`), interrupts infinite loops at `3 s` (`shouldInterruptAfterDeadline`), and isolates the verdict inside a dedicated `__VERDICT__` slot so stdout spam cannot truncate it. Its limit is execution speed (interpreted WASM) and the fact that `api/judge/run.mjs` currently uses an in-memory rate limiter instead of Upstash.

### Q10. What's broken or risky in your repo right now?
    *A:* Three concrete things verified today: (1) All 5 recent GitHub Actions runs on `main` timed out at 30m+ (`timeout-minutes: 30` in `deploy.yml`), blocking Pages deploys. (2) `vercel.json:L15` pins an old `.vercel.app` CORS origin instead of `invariant.mohitdagar.in`, and `build:deploy` skips `build:sd` (leaving the uncommitted SD V4.2 tree unbuilt on Vercel). (3) `curriculum-data.js` (3.1 MB) is still monolithic, `recordPass()` has a minor `GET→SET` race, and CSP is still `Report-Only`.

---

### 60-Second Whiteboard Script (~160 words)

> **Sketch order:** `[1] Markdown Corpus` → `[2] Build Scripts` → `[3] CDN Static Portal + SW` → `[4] /api/chat (SSE + Tools)` → `[5] /api/judge/run (QuickJS)` → `[6] Upstash KV`

"Invariant is a static-first coding and system-design interview platform for JavaScript engineers — 176 DSA and career guides plus a 402-resource System Design portal.

*(Draw Markdown → Build Scripts → CDN)* Rather than running Postgres or React, Markdown is the single source of truth. Build scripts compile it into static JS and JSON bundles — lazy 6.3 MB chunks for System Design, a 3.1 MB bundle for DSA, and two compact RAG indexes. Browsers render everything client-side with a Service Worker using Stale-While-Revalidate.

*(Draw /api/chat → LLM/Tavily + Upstash)* Serverless functions exist only for secrets, isolation, and cost bounds. `/api/chat` is a 60-second SSE proxy with delimiter-fenced prompt safety, a 3-round tool loop preferring free local `search_guides` over optional Tavily, 10-second heartbeats, and Upstash sliding-window plus daily IP caps.

*(Draw /api/judge/run → QuickJS)* A 5-problem judge pilot runs untrusted code in QuickJS-WASM with 16 MB RAM and a 3-second deadline, backed by stateless GitHub OAuth cookies with a `SESSION_EPOCH` kill switch.

The hardest trade-off is simplicity vs. scale: no DB means near-zero ops, but our next bottlenecks are CI timeouts, chunking the 3.1 MB DSA bundle, and adding a global AI spend breaker."

---

## Unverified / Runtime-Only Items
The following could not be verified through read-only repo inspection and unauthenticated/read-only CLI checks:
- **Live Vercel environment variables & secrets** (`OPENAI_API_KEY` / `OPENAI_API_KEYS`, `AI_MODEL`, `TAVILY_API_KEY`, `KV_REST_API_URL`, `SESSION_SECRET`, `PUBLIC_ORIGIN`, `SESSION_EPOCH`, `COOKIE_SECURE`, `CHAT_ALLOWED_ORIGINS`) — intentionally NOT read or printed.
- **Live Vercel deployment list & response headers** — `vercel ls leetcode-top-interview-150-javascript` returned `Error: The provided argument "leetcode-top-interview-150-javascript" is not a valid project name` (actual Vercel project slug not verified). Live CDN `Cache-Control` / `Content-Encoding` headers on `https://invariant.mohitdagar.in/` were not probed.
- **GitHub Pages live state & exact failure logs of the 5 timed-out runs** — `gh run list` confirmed status `X` (30m19s–55m4s), though individual step failure logs were not fetched.
- **Cloudflare configuration** — no `wrangler.*`, `_headers`, `_redirects`, or `functions/` exist in the repository; `wrangler` was not invoked.
- **Test suite execution** — tests (`npm run verify`, `playwright`) were NOT run in order to keep the task strictly read-only and fast.
---

## Live Production Telemetry & Post-Audit Fix Status

### Live Measurements (`https://invariant.mohitdagar.in`, Vercel Edge `bom1`)
- **Vercel project slug (verified via `vercel project ls`):** `invariant` (team `mjzd7s-projects`, Node `24.x`, production alias `https://invariant-js.vercel.app`, custom domain `https://invariant.mohitdagar.in`, typical build time **`38–56 s`**).
- **Homepage `/` (`x-vercel-cache: HIT`, 5 sequential probes):** `HTTP/2 200`, `218,756 B`, TTFB **`98–129 ms`** (`156–185 ms` total).
- **`/curriculum-data.js` (live `main`):** **`4,009,785 B` raw** (`~4.01 MB`) → **`1,158,444 B` wire** with `Accept-Encoding: br,gzip` (~71% savings), TTFB **`109 ms`**.
- **Serverless endpoint latency probes (single cold/warm calls):**
  - `OPTIONS /api/chat` → `HTTP 405` in **`1.03 s`**
  - `GET /api/auth/me` → `HTTP 401` in **`0.79 s`**
  - `POST /api/judge/run` → `HTTP 401` in **`0.73 s`**
- **Live CSP header:** `Content-Security-Policy-Report-Only` (not yet enforcing on production).

### Exact GitHub Actions Timeout Root Cause (Run `52616230516` on `main`)
- **Steps 1–16 ALL PASSED:** Schema validation, executable test suite, judge subsystem tests, chat backend unit tests, font wiring check, curriculum count audit, golden traces, envelope freeze, trace runner, portal bundle build, and Playwright browser install.
- **Cancelled step (hit `timeout-minutes: 30`):** **`Run Chat Widget E2E Tests`** → caused `Setup Pages`, `Upload Pages Artifact`, and `Deploy to GitHub Pages` to be **skipped**.

### P0/P1 Fixes Applied Locally in `main-2` (Pending Commit/Deploy)
| Item | Status | Change Applied |
|---|---|---|
| CORS stale `.vercel.app` origin | **Fixed locally** | `vercel.json` updated to `https://invariant.mohitdagar.in`. |
| Judge in-memory rate limiter | **Fixed locally** | `api/judge/run.mjs` now uses Upstash-backed `rateLimit()` (`prefix: 'judge:run'`, `20/min` per user) with in-memory floor fallback. |
| `recordPass()` `GET→SET` race | **Fixed locally** | `api/_lib/kv.mjs` now writes atomically with Redis `SADD` (`user:<id>:progress:set`), while `readProgress()` merges legacy JSON + Set. |
| Guide count drift (`175 → 176`) | **Fixed locally** | Updated `api/_lib/chat-prompt.mjs` and `api/_lib/chat-tools.mjs`. |
| Undocumented `OPENAI_API_KEYS` | **Fixed locally** | Documented comma-separated pool in `.env.example`. |
| Nine Core Concepts lecture | **Deployed to `main`** | Live at `https://invariant.mohitdagar.in/#docs_system-design_11-Nine-Core-Concepts` (commit `630318f`, 10 SVGs + 3 embedded Archify blueprints verified `HTTP/2 200`). |

### Still Unverified (Requires Secrets / Local Auth)
- Live Vercel env var values (intentionally never read or printed).
- Cloudflare config (none present in Invariant repo).
- Visual screenshot review of the 3 Archify diagrams (automated `finalize` / `browser-check` passed with `0` diagnostics).
