# Unified System Design Study Guide — Invariant & 3D Portfolio

> **Zero-Context Principal Engineer & CS Professor Edition**
> Two production-grade codebases dissected side by side through the lens of **Chapter 17: The Nine Core Concepts of System Design** (`system-design-video-guide/docs/system-design/17-Nine-Core-Concepts.md`), backed strictly by verified source files, line numbers, measured byte sizes, and read-only CLI checks.
>
> **Companion Standalone Deep-Dives:**
> - [invariant-deep-dive.md](./invariant-deep-dive.md) — full standalone Invariant guide (481 lines, 57 KB)
> - [portfolio-3d-deep-dive.md](./portfolio-3d-deep-dive.md) — full standalone 3D Portfolio guide (485 lines, 60 KB)
>
> **Interactive Archify Blueprints (`./diagrams/`):**
> - **Invariant:** [Architecture](./diagrams/invariant-architecture.html) · [Data Flow](./diagrams/invariant-dataflow.html) · [SSE Sequence](./diagrams/invariant-sequence.html)
> - **3D Portfolio:** [Architecture](./diagrams/portfolio-architecture.html) · [Data Flow](./diagrams/portfolio-dataflow.html) · [Boot & Recovery Sequence](./diagrams/portfolio-sequence.html)

> [!NOTE]
> **Audit Mode & Provenance:** Both repositories were audited read-only — **no application code was edited, no commits/deploys were run, and no `.env` secrets were read or printed.**
> - **Invariant:** `/Users/mm/orca/workspaces/LeetCode Solutions Manual/main-2` · `mjzd7/leetcode-top-interview-150-javascript` · `HEAD c7892c3c547153003df0ec6b12d19f88a6d92dd0` (includes uncommitted local System Design V4.2 tree on disk — explicitly flagged with `*`).
> - **3D Portfolio:** `/Users/mm/orca/workspaces/Portfolio V6 3D/ad-round8` · `mjzd7/My-3D-Room-Portfolio` · `HEAD e28b3edce8b05c7937bdc49ad31a9629c46e4753` (clean tracked working tree; only untracked `.ad/`).

---

## Quick Navigation

- [Executive Side-by-Side Comparison](#executive-side-by-side-comparison)
- [The 9 Core Concepts Across Both Systems (vs. Ch. 17 Glimpse)](#the-9-core-concepts-across-both-systems)
- [Part I — Invariant (Content, AI Tutor & WASM Judge Platform)](#part-i--invariant)
  - [1.1 Executive Mental Model](#11-executive-mental-model)
  - [1.2 Interactive Blueprints & Data Flows](#12-interactive-blueprints--data-flows)
  - [1.3 Core File-by-File Map](#13-core-file-by-file-map)
  - [1.4 System Design Concepts Applied & Measured Numbers](#14-system-design-concepts-applied--measured-numbers)
  - [1.5 Trade-Offs, 10×/100× Bottlenecks, Drift & Roadmap](#15-trade-offs-10100-bottlenecks-drift--roadmap)
  - [1.6 Interview Defense Pack (10 Q&As + 60s Script)](#16-interview-defense-pack)
- [Part II — 3D Portfolio (Dual-Mode WebGL2 Studio & Edge OS)](#part-ii--3d-portfolio)
  - [2.1 Executive Mental Model](#21-executive-mental-model)
  - [2.2 Interactive Blueprints & Data Flows](#22-interactive-blueprints--data-flows)
  - [2.3 Core File-by-File Map](#23-core-file-by-file-map)
  - [2.4 System Design Concepts Applied & Measured Numbers](#24-system-design-concepts-applied--measured-numbers)
  - [2.5 Trade-Offs, 10×/100× Bottlenecks, Drift & Roadmap](#25-trade-offs-10100-bottlenecks-drift--roadmap)
  - [2.6 Interview Defense Pack (10 Q&As + 60s Script)](#26-interview-defense-pack)
- [Part III — Cross-Project Synthesis & Interview Playbook](#part-iii--cross-project-synthesis--interview-playbook)

---

## Executive Side-by-Side Comparison

Why study **Invariant** and **3D Portfolio** together? Because they represent the **two most common modern non-CRUD web architectures** senior engineers actually build — and neither needs a monolithic Postgres cluster or React SPA to shine.

| Dimension | Invariant (`main-2`) | 3D Portfolio (`ad-round8`) |
|---|---|---|
| **Core Problem** | Teach 176 DSA/MAANG guides + 402 SD resources* with interactive dry-runs, AI tutor, and live code judging | Deliver a 12m×12m interactive WebGL2 studio on desktop AND an instant 2D OS on mobile/low-tier/fallback devices |
| **Public Target** | `https://invariant.mohitdagar.in/` (also named *Top Interview 150* / internal *Molly*) | `https://mohitdagar.in` (CF Pages project `mohit-dagar`) |
| **Primary Runtime** | Vanilla HTML/CSS/JS + Node 20 ESM build scripts (zero bundler) | Vanilla Three.js `0.161.0` + `CSS3DRenderer` + Webpack 5 split chunks + custom GLSL |
| **Hosting & Edge** | Vercel (`framework: null`, `outputDirectory: "docs"`, `maxDuration: 60`) + GH Pages fallback CI | Cloudflare Pages + Pages Functions (`functions/_middleware.js`, `functions/api/*.js`) |
| **Backend Endpoints** | `/api/chat` (SSE), `/api/judge/run` (QuickJS-WASM), `/api/auth/{login,callback,logout,me}` | `/api/rag` (4-slot LLM failover), `/api/contact` (Web3Forms fallback), `/api/notes` (CRUD), `/estimate/*` (404) |
| **Database / State** | **No SQL DB**; Git Markdown + `localStorage` + Upstash Redis REST KV (2 key shapes) | **No SQL DB**; static files + `localStorage`/`sessionStorage` + single-key CF KV (`guestbook_notes_v1`) |
| **AI / RAG Pattern** | Server-side `search_guides` + Tavily web tool loop over 4.6 MB bundled JSON, SSE streaming, `tiktoken` budget | Client-side `rag-corpus` chunk + NDA regex redaction + 0-token guardrail → non-streaming `/api/rag` failover |
| **Hardest Bottleneck** | 3.1 MB eager `curriculum-data.js`, OpenAI quota/spend, 30m+ CI timeout, cold starts | 7.67 MB critical 3D boot, mobile Safari VRAM, shader compile stalls, CSS3D DOM reflows |
| **Offline / Caching** | Service Worker (`docs/sw.js`: Cache-First shell + SWR `/sd-chunks/*.json`) | **No SW**; 1yr immutable hashed chunks/binaries + `! Cache-Control` revalidate HTML + `?v=2` manual bust |
| **Biggest P0 Risk** | Last 5 GH Actions runs timed out at 30m+; stale CORS origin in `vercel.json:L15`; judge RL in-memory only; Report-Only CSP | Dead `room.glb` preload (`index.html:L341,L357`); hardcoded `DEFAULT_ADMIN_KEY` (`notes.js:L16`); missing CSP & `X-Frame-Options` |

---

## The 9 Core Concepts Across Both Systems

Chapter 17 teaches the nine building blocks using **Glimpse** (an Instagram-like photo app). The mark of a Principal Engineer is knowing not just *how* each brick works, but **when to apply it, adapt it, or deliberately leave it out**.

| # | Ch. 17 Concept | Glimpse (Textbook Target) | Invariant (Real Code) | 3D Portfolio (Real Code) |
|---|---|---|---|---|
| **1** | **API Design** | REST, cursor pagination, JWT/session IDs | **Used:** Method guards, HS256 OAuth cookie + `SESSION_EPOCH`, 256 KB/100 KB caps. **Skipped:** Cursor pagination (bounded static catalog). | **Used:** Edge REST (`/api/rag`, `/contact`, `/notes`), Origin allowlist, length/stroke caps, `404` tombstone. Client-to-scene FSM aliases. |
| **2** | **Data Modeling** | Normalized Postgres + ACID + denormalized counts | **Adapted:** Git Markdown is normalized SoT; build scripts denormalize to `curriculum-data.js`, `sd-chunks/*.json`, `guide-index*.json`. No SQL. | **Adapted:** Y-up metric scene graph, 2-tier `assets.js` manifest, `rag-corpus` facts, single-key KV guestbook (lacks ACID row updates). |
| **3** | **Networking / HTTP / SSE / CDN** | SSE push notifications, WebSockets, CDN for media | **Used heavily:** SSE + 10 s `: ping` heartbeat + `X-Accel-Buffering: no` + abort propagation; CDN static `docs/`. No WebSockets. | **Used heavily:** Preload split (2D wallpaper vs 3D FCP-deferred size-sorted base), `.glb` → `application/x-protobuf` CF Brotli trick, `FormData` CORS simple req. No SSE. |
| **4** | **Indexing & Search** | Postgres B-tree, compound, and hash indexes | **Adapted:** Build-time pre-tokenized term sets (`search_guides`, ~13 ms) + client `O(N·L)` fuzzy `⌘K` palette (578-page unified JSON). | **Adapted:** `O(1)` `ModelManager` Map + linear `scoreFactRow()` over 16 case studies + proxy collider raycasting (no BVH/DB index). |
| **5** | **Caching & Invalidation** | Redis cache-aside, stampede defense, TTL | **Used:** SW Cache-First + SWR (`CACHE_NAME` bump evicts), `no-store` APIs, `no-cache` trace index, warm-instance promise memoization. | **Used:** 1yr immutable hashed bundles/binaries, `! Cache-Control` revalidate HTML, `?v=2` manual bust, frozen static shadows, compiled shader cache. |
| **6** | **Sharding** | Horizontal Postgres sharding to dodge hot shards | **Not needed:** Read-heavy static CDN + tiny per-user KV key. Sharding here would be pure over-engineering. | **Not needed:** Edge CDN absorbs global reads. Real "sharding" is splitting payloads across `base` vs `secondary` + 2D vs 3D. |
| **7** | **Consistent Hashing** | Hash ring + virtual nodes to minimize remapping | **Not needed:** Zero cache/DB cluster managed by us (Upstash handles partitioning internally). | **Not needed:** Zero stateful shard cluster; Cloudflare Anycast routes visitors to the nearest edge POP. |
| **8** | **CAP & PACELC** | Per-op choice (CP checkout/likes vs AP feed) | **Per-op:** Static/SW = **AP**; Auth `getSession` = **CP (fail-closed)**; `/api/chat` RL = **fail-closed on cost** (mem floor); Tavily/`recordPass` = **AP (fail-soft)**. | **Per-op:** Edge static = **AP/PA-EL**; KV guestbook = **AP** (eventual, RMW write-loss race); WebGL init = graceful tier downgrade ladder (`full → light → basic → 2D`). |
| **9** | **Numbers to Know** | Rough latency, bandwidth, storage, cost math | **Measured:** `sd-chunks` 6.3 MB, `curriculum-data.js` 3.1 MB, RAG JSON 4.6 MB, `traces/` 1.9 MB, `search-index` 400 KB. Est. worst-case `$2.76/day/IP`. | **Measured:** `static/` 60.55 MB, `base` 6.81 MB + WASM 0.86 MB = **7.67 MB** raw (~1.2 s Wi-Fi, ~4.1 s 4G, ~20.5 s 3G). KTX2 cuts VRAM ~4–8×. |

---

# Part I — Invariant

## 1.1 Executive Mental Model

**Invariant** (`mjzd7/leetcode-top-interview-150-javascript` · `https://invariant.mohitdagar.in/`) is a **static-first interview-prep platform** for JavaScript software engineers. It bundles **176 DSA & career guides** (4 foundations, 6 MAANG guides, 16 roadmap guides, 150 Top Interview problems with 3 solution levels each) plus a **402-resource System Design V4.2 Master Plan** (local working tree `*`), interactive client engines (fuzzy `⌘K`, dry-run table stepper, Web Worker LLD runner, offline Service Worker), and three thin Vercel serverless sidecars:
1. `POST /api/chat` — streaming SSE AI tutor with build-time RAG (`search_guides`) and optional Tavily web search.
2. `/api/auth/{login,callback,logout,me}` — GitHub OAuth stateless HS256 cookies with `SESSION_EPOCH` kill switch.
3. `POST /api/judge/run` — QuickJS-WASM server-side judge pilot (5 problems).

> **Naming note:** Public homepage uses **Invariant**; `README.md:L1` / `package.json:L2` / `docs/index.html:L6` use **Top Interview 150 — Visual JS Manual**; internal SD V4.2 code (`docs/sw.js:L10`, `scripts/lib/sd-schema.mjs:L114`) uses **Molly**.

| Layer | Technology & Version | Source | Why Chosen |
|---|---|---|---|
| **Runtime / Build** | Node.js `>=20` ESM (`"type": "module"`) | `.github/workflows/deploy.yml:L39`, `package.json:L5` | Zero-bundler native ESM scripts run directly in CI and Vercel. |
| **Portal UI** | Vanilla HTML/CSS/JS, Tailwind CDN, Marked `15.0.12`, Prism `1.29.0`, Mermaid `10.9.8`, KaTeX `0.16.9`, DOMPurify `3.4.16` (DSA) / `3.2.4` (vendor) | `docs/index.html:L17-L53`, `package.json:L49`, `docs/assets/vendor/` | Avoids framework build/hydration cost; keeps portal inspectable. |
| **Hosting** | Vercel (`framework: null`, `outputDirectory: "docs"`), GH Pages CI fallback | `vercel.json:L1-L41`, `.github/workflows/deploy.yml:L1-L116` | Global static CDN colocated with `/api/*` for same-origin cookies & SSE (`maxDuration: 60`). |
| **AI & Tokens** | `openai` `^7.23.0`, `tiktoken` `^1.0.22` (WASM) | `package.json:L52-L54`, `api/chat.mjs:L138-L143`, `api/_lib/chat-tokens.mjs:L136-L154` | Byte-level SSE forwarding + exact model-aware token budgeting. |
| **Web Search** | Tavily REST (`/search`, `/scrape`, optional) | `api/_lib/chat-web.mjs:L25-L225`, `.env.example:L27-L40` | Optional free tier (1,000 credits/mo); fails soft to local `search_guides`. |
| **Sandboxing** | `quickjs-emscripten` `^0.32.0` (server), `docs/sd-worker.js` (client) | `package.json:L53`, `api/_lib/sandbox.mjs:L1-L188`, `docs/sd-worker.js:L1-L120` | No-fs/no-network WASM with 16 MB RAM + 3 s deadline — safer than `node:vm`/`eval`. |
| **Rate Limit / KV** | `@upstash/ratelimit` `^2.2.0`, `@upstash/redis` `^1.39.0` | `package.json:L47-L48`, `api/_lib/chat-security.mjs:L293-L398`, `api/_lib/kv.mjs:L1-L123` | HTTP-REST Redis avoids TCP connection pooling in serverless. |
| **AST / QA** | `acorn` `^8.18.0`, `acorn-walk` `^8.3.5`, `@ast-grep/cli` `^0.45.3`, `playwright` `^1.63.0`, `axe-core` `^4.13.0`, `puppeteer` `^25.11.0` | `package.json:L57-L66` | Code extraction, dry-run tracing, lenient LLD parsing, E2E/a11y checks. |
| **Auth / Offline** | Custom HS256 cookie over GitHub OAuth + Service Worker (`docs/sw.js`) | `api/_lib/session.mjs:L1-L212`, `docs/sw.js:L1-L139` | Zero user DB table; Cache-First shell + SWR `/sd-chunks/*.json`. |
| **Cloudflare** | **None** (`wrangler*`, `_headers`, `_redirects` absent) | Filesystem scan | Uses Vercel (primary) + GH Pages (static fallback). |

---

## 1.2 Interactive Blueprints & Data Flows

### Blueprint 1A — Complete System Architecture (Archify)
<iframe src="./diagrams/invariant-architecture.html" title="Invariant Complete System Architecture" style="width:100%;height:620px;border:1px solid #2a3548;border-radius:12px;background:#0d1117;margin:12px 0;" loading="lazy"></iframe>

### Blueprint 1B — Build, Portal, RAG & Judge Data Flow (Archify)
<iframe src="./diagrams/invariant-dataflow.html" title="Invariant Data Flow" style="width:100%;height:600px;border:1px solid #2a3548;border-radius:12px;background:#0d1117;margin:12px 0;" loading="lazy"></iframe>

### Blueprint 1C — `POST /api/chat` SSE & Tool-Calling Sequence (Archify)
<iframe src="./diagrams/invariant-sequence.html" title="Invariant Chat SSE Sequence" style="width:100%;height:620px;border:1px solid #2a3548;border-radius:12px;background:#0d1117;margin:12px 0;" loading="lazy"></iframe>

### Major User Flows (Step-by-Step Summary)
1. **Static Load & SW Caching:** `docs/index.html:L19-L47` runs SHA-256-pinned theme pre-paint → loads `docs/curriculum-data.js` (3.1 MB) → fetches `traces/index.json` with `{ cache: 'no-cache' }` (`docs/index.html:L1791`; full 34.3 MiB golden traces never ship). SD portal (`docs/SYSTEM_DESIGN_MASTER_PLAN.html`, 36 KB under 60 KB cap in `scripts/sd/build-sd-site.mjs:L25`) lazy-loads 8 chunks (`docs/sd-chunks/*.json`, 6.3 MB) via `docs/sw.js` (SWR for chunks, Cache-First for shell/vendor; `/api/*` bypassed at `L27-L37`).
2. **Search & Catalog:** In-page `⌘K` palette (`docs/index.html:L2895-L2960`) runs client-side `fuzzyMatch()` over `ARCH_SEARCH_POOL` + `flatOrder` (176 guides), sliced to 14 hits. Unified `docs/search-index.json` indexes all **578** pages (400 KB). Server `search_guides` (`api/_lib/chat-guides.mjs:L122-L209`) scores `titleHits * 4 + headingHits * 2 + categoryHits + trackBonus (1.5)`, returning up to 3 guides trimmed to `MAX_TOOL_RESULT_TOKENS = 1,500`.
3. **Dry-Run & Client LLD Sandbox:** `docs/dryrun/index.js:L50-L76` parses `### Step-by-Step Dry Run` tables (`COL_MIN_PARSE_RATIO = 0.6`, `COL_MIN_ROWS = 2`, `ARRAY_CELL_CAP = 64`). `docs/sd-worker.js:L12-L120` locks out `fetch`/`XHR`/`importScripts`/`WebSocket`/`EventSource` with `SecurityError`, supplies `MockClock` (`1700000000000`) + `mulberry32` PRNG, and checks inline `// =>` assertions.
4. **AI Chat SSE (`POST /api/chat`):** `405` method → `403` `checkOrigin` → `429 + Retry-After` (Upstash + memory floor: `300/24h` IP, `5/min` IP, `20/min` user) → `400` JSON/`<=256 KB`/non-empty user msg → `503` missing key → `sanitizeContext` + `truncateRelevant` (`<=2,000` ctx / `<=12,000` total tokens) → `200 text/event-stream; no-store, no-transform; X-Accel-Buffering: no`. Loops up to `MAX_TOOL_ROUNDS = 3` (`MAX_TOOL_CALLS = 4`, deduped by `toolSignature`, reserve `15 s` inside `52 s` budget forces `tool_choice: 'none'`). Emits `: ping\n\n` every `10 s`, status frames, raw OpenAI deltas, optional `{"truncated":true}`, and `[DONE]`. Client `rAF pumpReveal()` paints at 200 CPS (5× sprint past 2,500 backlog).
5. **GitHub OAuth (`api/auth/*`):** `login.mjs:L9-L44` sets 16-byte CSPRNG `oauth_state` cookie (`HttpOnly; SameSite=Lax; Max-Age=600`, `scope=read:user`, `allow_signup=false`) → `callback.mjs:L20-L89` checks state, exchanges code, fetches `/user`, discards GitHub token, mints HS256 `sid` (30d, stamped with `SESSION_EPOCH`), clears `oauth_state` on every exit → `me.mjs` verifies with `timingSafeEqual` and reads `user:<githubId>:progress` (degrading to `[]` on KV failure) → `logout.mjs` clears `Max-Age=0`.
6. **Judge Pilot (`POST /api/judge/run`):** 5 pilot slugs (`two-sum`, `valid-parentheses`, `search-insert-position`, `climbing-stairs`, `invert-binary-tree`). Guard order (`api/judge/run.mjs:L50-L76`): `405` → `401` → `400` (`>100 KB` or unknown slug) → `429` (per-instance **in-memory** 20/min/`githubId`). `buildBundle()` (`api/_lib/problems.mjs:L117+`) combines user code, `fnName.L3`, wire codec, E28 comparator, and tests → QuickJS-WASM (`16 MB` RAM, `3 s` deadline, `100K` stdout cap, `1 MB` isolated `__VERDICT__` slot) → best-effort `recordPass()`.
7. **Build & CI:** Vercel runs `npm run build:deploy` (`gen:blocks && gen:traces && build` — **skips `build:sd`!**). GH Actions (`.github/workflows/deploy.yml`, `timeout-minutes: 30`) runs full validate/test/trace-runner (~190 s)/Playwright pipeline then deploys `./docs` to GH Pages. **Live check (`gh run list --limit 5`):** all 5 most recent `main` runs failed/timed out at `30m19s`–`55m4s`.

---


### Inline Architecture & Flow Diagrams (Restored from Invariant Deep-Dive)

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

## 1.3 Core File-by-File Map

| File | Responsibility | Inputs / Outputs | What Breaks If Removed |
|---|---|---|---|
| `package.json` (68 L) | Scripts & ESM deps | Node scripts + deps → `npm run *` | Build, test, Vercel install fail. |
| `vercel.json` (41 L) | Build cmd, `includeFiles`, CORS, CSP-Report-Only | `docs/` + `api/` → edge config | `/api/chat` loses `guide-index*.json`; headers vanish. |
| `.vercelignore` (17 L) | Excludes `node_modules`, `.git`, `video-transcripts` | Local tree → upload | Bloated Vercel uploads. |
| `.github/workflows/deploy.yml` (116 L) | CI gates + GH Pages publish | Push/PR → `./docs` artifact | No CI or GH Pages deploy. |
| `api/chat.mjs` (743 L) | Streaming AI proxy, key pool, tool loop, heartbeats | `POST` JSON → SSE | AI tutor stops. |
| `api/_lib/chat-security.mjs` (407 L) | Origin check, code-safe sanitizer, dual RL | `req`, `pageContext`, env → verdict | Open abuse & injection risk. |
| `api/_lib/chat-tokens.mjs` (459 L) | `tiktoken` counting, `splitSections`, `truncateRelevant` | text/history → budgeted prompt | Blown context budgets. |
| `api/_lib/chat-prompt.mjs` (268 L) | Isolates `pageContext` from `messages[]` | guide + history + SD state → prompt | Injection boundary collapses. |
| `api/_lib/chat-tools.mjs` (214 L) | Tool schemas, 4-call budget, fencing | tool args → fenced result | Model loses guide/web tools. |
| `api/_lib/chat-guides.mjs` (209 L) | Weighted keyword search over 176+402 guides | query, track → top 3 trimmed | `search_guides` unavailable. |
| `api/_lib/chat-web.mjs` (225 L) | Tavily client + WHATWG SSRF guard | query/URL → snippets/md | Web search breaks or becomes SSRF. |
| `api/_lib/sd-rubric.mjs` (427 L) | 5-Gate SD state machine, Acorn LLD scorer | transcript/code/DAG → score | SD mock rubric lost. |
| `api/judge/run.mjs` (139 L) | Auth judge route (5 pilot problems) | `{problemId, code}` → verdict | Server code judge stops. |
| `api/_lib/problems.mjs` (364 L) / `codecs.mjs` (643 L) | Bundle builder + `toWire`/`fromWire`/E28 | slug + code → JS bundle | Trees/lists mis-grade. |
| `api/_lib/sandbox.mjs` (188 L) | QuickJS-WASM (16 MB, 3 s, `__VERDICT__`) | bundle → `{ok, logs, envelopeRaw}` | Execution loses isolation. |
| `api/auth/{login,callback,logout,me}.mjs` | GitHub OAuth + cookie lifecycle | cookies/code → `302`/JSON | Auth breaks; judge 401; chat 5/min. |
| `api/_lib/session.mjs` (212 L) | HS256, `timingSafeEqual`, `SESSION_EPOCH` | token/secret → payload/`null` | Auth fails closed. |
| `api/_lib/kv.mjs` (123 L) | Upstash REST progress + unused dryrun events | `githubId`, slug → `{ok, done}` | Cross-device progress lost. |
| `scripts/build-site.mjs` (205 L) | 176 MD → `curriculum-data.js` + `guide-index.json` | Markdown → bundles | DSA portal/RAG stale. |
| `scripts/sd/build-sd-site.mjs` (620 L) | `<60 KB` SD shell + 578-page `search-index.json` | SD corpus → shell + index | SD portal/search stale. |
| `scripts/lib/sd-engines.mjs` (1,739 L) / `sd-schema.mjs` (7,805 L) | 8 SD sims + 402-resource schema (`molly_sd_state_v4`) | state/params → sims/chunks | SD labs & schema break. |
| `scripts/refresh-csp-hash.mjs` (67 L) | Recomputes SHA-256 inline `<script>` hashes | HTML → `vercel.json` | CSP reports drift. |
| `scripts/validate-guide.mjs` / `audit-curriculum.mjs` | Fence validation + count audit | Markdown → exit 0/1 | Malformed guides / count drift. |
| `scripts/gen-{blocks,catalog,traces}.mjs` | Code extraction, `catalog/`, 450 QuickJS traces | guides → catalog/traces | Judge identity & trace gate break. |
| `docs/index.html` (3,291 L) / `chat-widget.js` (3,052 L) | Main DSA UI, `⌘K`, SSE widget, `localStorage` threads | `CURRICULUM_DATA` + `/api/chat` | Core web UI disappears. |
| `docs/dryrun/{index,render,table}.js` | Markdown table parser & stepper | guide MD → animated DOM | Dry-run player disappears. |
| `docs/SYSTEM_DESIGN_MASTER_PLAN.html` (435 L) / `sd-runtime.js` (3,123 L) | 36 KB SD shell + lazy chunk runtime | `sd-chunks/*.json` → UI | SD portal renders empty. |
| `docs/sd-worker.js` (488 L) / `docs/sw.js` (139 L) | Hardened LLD worker + SWR/Cache-First SW | JS / fetch → verdicts / cache | No client sandbox or offline SW. |
| `docs/curriculum-data.js` (3.1 MB) / `sd-chunks/*.json` (6.3 MB) | Compiled DSA (eager) & SD (lazy) corpora | build output → browser | Guides fail to load. |
| `api/_lib/guide-index{,-sd}.json` (3.1 MB / 1.5 MB) | Bundled server RAG corpora | `includeFiles` → cold start | `search_guides` degrades. |
| `catalog/{problems,cases}.json` (79 KB / 37 KB) & `judge/tests/*.json` | Problem metadata & 5 pilot test suites | JSON → `problems.mjs` | Judge has 0 problems. |
| `docs/traces/` (1.9 MB) & `docs/search-index.json` (400 KB) | 450 `*.head.json` + 578-page search index | build output → browser | Trace badges / search missing. |

---

## 1.4 System Design Concepts Applied & Measured Numbers

- **Security Boundaries (Defense in Depth):**
  - *3-layer prompt injection:* `pageContext` isolated from `messages[]` (`chat-prompt.mjs:L5-L7`), distinct `<<<GUIDE_CONTENT>>>` vs `<<<TOOL_CONTENT>>>` fences (`chat-security.mjs:L24-L38`), and code-safe `sanitizeContext` stripping control chars/chat-template tokens while sparing `{ user: 'alice' }` (`L179-L259`).
  - *SSRF guard:* `isBlockedUrl()` (`chat-web.mjs:L40-L95`) runs **after** WHATWG `new URL()` (blocking decimal IPs like `2130706433`), RFC1918, `127/8`, `169.254/16`, `100.64/10`, `224/4+`, non-`2000::/3` IPv6, and single-label hosts.
  - *Open gaps:* `vercel.json:L35` uses `Content-Security-Policy-Report-Only`; `callback.mjs:L34` checks `oauth_state` with `!==` instead of `timingSafeEqual`; `api/judge/run.mjs:L10-L24` rate-limits only in memory.
- **Measured Repo Numbers & Estimates:**
  - `docs/sd-chunks/` (8 files): **6.3 MB** · `docs/curriculum-data.js`: **3.1 MB** (`3,241,567 B`, 176 guides) · `api/_lib/guide-index.json`: **3.1 MB** · `guide-index-sd.json`: **1.5 MB** · `docs/architecture/`: **3.0 MB** · `docs/traces/`: **1.9 MB** · `docs/search-index.json`: **400 KB** · `docs/assets/vendor/`: **316 KB** · `docs/SYSTEM_DESIGN_MASTER_PLAN.html`: **36 KB** · `catalog/problems.json`: **79 KB** · `video-transcripts/`: **~33 MB** on disk (`.vercelignore` historically noted ~915 MB).
  - *Limits:* Chat `maxDuration: 60 s` / `52 s` budget / `15 s` reserve / `10 s` first-token / `256 KB` body / `2,000` ctx / `12,000` total / `4,096` output tokens; RL `5/min` IP · `20/min` user · `300/24h` IP; Judge `100 KB` code · `3 s` · `16 MB` RAM · `20/min` mem.
  - *Estimates (assuming `gpt-4o-mini` pricing from `chat-security.mjs:L76-L79`):* Max turn `~$0.0092` → `300/day ≈ $2.76/day/IP` worst case; cold start `/api/chat` **~250–800 ms** parsing 4.6 MB JSON + WASM; `curriculum-data.js` compresses to **~600–800 KB** gzip/brotli.

---

## 1.5 Trade-Offs, 10×/100× Bottlenecks, Drift & Roadmap

**Verified Doc-vs-Code Drift:**
1. **Domain/CORS:** `README.md:L6` & `vercel.json:L15` reference stale `.vercel.app` origins; live `gh repo view` is `https://invariant.mohitdagar.in/`.
2. **Counts:** `README.md`, `chat-prompt.mjs:L81`, `chat-tools.mjs:L6,L33` say **"175 guides / 5 MAANG"**; actual data has **176 guides / 6 MAANG** (`06-google-interview-prep.md`).
3. **Auth & ADR-14:** `README.md:L140` calls auth future work (already shipped); `docs/index.html:L2885` says "Client-Driven RL" (actually server Upstash + memory floor).
4. **Config & Build:** `OPENAI_API_KEYS` pool (`api/chat.mjs:L123`) missing from `.env.example`; CSP is `Report-Only`; `build:deploy` skips `build:sd`; last 5 GH Actions runs timed out (`30m19s`–`55m4s`); `readPredictionEvents`/`recordPredictionEvents` (`kv.mjs:L87-L122`) are unused.

**10× (~10k DAU, 2k guides):** `guide-index*.json` hits 15–20 MB; `curriculum-data.js` hits 15–30 MB; CI completely blocks merges; judge memory RL fractures; Tavily 1,000 credits/mo vanishes in days.
**100× (~100k DAU, 10k guides):** Linear `O(G)` scan wastes CPU (needs inverted index/BM25/FTS); rotating IPs bypass per-IP `300/day` without a global spend breaker; `recordPass()` `GET→SET` drops concurrent writes (needs Redis `SADD`); QuickJS in Vercel hits CPU/concurrency limits (needs worker queue).

| Priority | Upgrade | Target Acceptance Criteria |
|---|---|---|
| **P0** | Split/parallelize `deploy.yml` CI (+ `build:sd` check if shipping SD V4.2) | `< 10 min` green CI & Pages deploy on `main`. |
| **P0** | Fix stale CORS/domain/counts & document `OPENAI_API_KEYS` | Zero stale `.vercel.app`; `audit:check` enforces guide count. |
| **P0** | Move judge RL to Upstash + switch `recordPass()` to Redis `SADD` | Shared 20/min cap across instances; 0 dropped concurrent slugs. |
| **P1** | Chunk `curriculum-data.js` like `sd-chunks/` + content hashing | Initial DSA load drops `3.1 MB → < 250 KB` raw. |
| **P1** | Graduate CSP from `Report-Only` to enforcing | 0 violations in Playwright across DSA & SD portals. |
| **P1** | Global daily AI spend circuit breaker in Upstash | Test verifies `429`/`503` at global ceiling despite IP rotation. |
| **P2** | Build-time inverted index (BM25/FlexSearch) + async judge worker pool | `search_guides` p95 `< 5 ms` at 5k+ guides; O(1) cost per problem. |

---

## 1.6 Interview Defense Pack

**10 Tough Follow-Up Q&As** (condensed — full nuance in [invariant-deep-dive.md](./invariant-deep-dive.md#6-interview-defense-pack)):
1. **Why no Postgres or React?** Infinite-to-zero read/write ratio on curriculum; Git Markdown compiles into static bundles (`build-site.mjs`, `build-sd-site.mjs`), avoiding DB ops and hydration. Trade-off: `localStorage` state + monolithic `3.1 MB` DSA bundle.
2. **Why SSE over WebSockets?** Strictly one-way streaming after one POST; works on serverless HTTP with `X-Accel-Buffering: no`, `no-store, no-transform`, and `10 s` `: ping` (`api/chat.mjs:L302-L306`).
3. **How do you stop prompt injection?** Structural isolation (`pageContext` outside `messages[]`, `chat-prompt.mjs:L5-L7`) + distinct `<<<GUIDE_CONTENT>>>`/`<<<TOOL_CONTENT>>>` fences + code-safe `sanitizeContext` (`chat-security.mjs:L24-L38`, `L179-L259`).
4. **How do you stop SSRF to `169.254.169.254` or `2130706433`?** `isBlockedUrl()` (`chat-web.mjs:L71-L95`) normalizes via WHATWG `new URL()` first, then blocks private/loopback/metadata/CGNAT/multicast/non-unicast IPv6/single-label hosts.
5. **How do you prevent runaway LLM tool loops?** Four breakers in `api/chat.mjs`: `MAX_TOOL_CALLS = 4` / `MAX_TOOL_ROUNDS = 3`, `toolSignature()` dedupe, `15 s` reserve forcing `tool_choice: 'none'`, and `10 s` first-token pool re-roll.
6. **Can an attacker still drain OpenAI with `5/min`?** Alone, `5/min` = 7,200 req/day (~$66/day/IP). Adding `300/24h` IP (`chat-security.mjs:L70-L80`) caps one IP at `~$2.76/day`; global distributed IP rotation still needs a global spend breaker.
7. **Why not fail open when Redis dies?** On an anonymous LLM proxy, failing open causes unbounded wallet drain; catching Redis errors falls back to the in-memory floor (`chat-security.mjs:L394-L397`).
8. **How do you revoke a leaked stateless HS256 cookie?** Bump `SESSION_EPOCH` in Vercel env vars (`session.mjs:L46-L56`) — instant global invalidation without a DB table (trade-off: logs everyone out).
9. **Why QuickJS-WASM over `vm2` or `isolated-vm`?** `vm2` has sandbox escapes; `isolated-vm` needs native C++ addons. QuickJS (`sandbox.mjs:L1-L188`) is WASM with zero host bindings, `16 MB` RAM cap, `3 s` deadline, and isolated `__VERDICT__` slot.
10. **What's broken right now?** 5 straight GH Actions timeouts at 30m+ (`deploy.yml`); stale `.vercel.app` CORS (`vercel.json:L15`) and `build:deploy` skipping `build:sd`; monolithic 3.1 MB DSA bundle, non-atomic `recordPass()`, Report-Only CSP.

**60-Second Whiteboard Script (~160 words):**
> *Sketch: `[Markdown Corpus]` → `[Build Scripts]` → `[CDN Static Portal + SW]` → `[/api/chat SSE + Tools]` → `[/api/judge/run QuickJS]` → `[Upstash KV]`*
>
> "Invariant is a static-first coding and system-design interview platform for JavaScript engineers — 176 DSA and career guides plus a 402-resource System Design portal.
>
> Rather than running Postgres or React, Markdown is the single source of truth. Build scripts compile it into static JS and JSON bundles — lazy 6.3 MB chunks for System Design, a 3.1 MB bundle for DSA, and two compact RAG indexes. Browsers render everything client-side with a Service Worker using Stale-While-Revalidate.
>
> Serverless functions exist only for secrets, isolation, and cost bounds. `/api/chat` is a 60-second SSE proxy with delimiter-fenced prompt safety, a 3-round tool loop preferring free local `search_guides` over optional Tavily, 10-second heartbeats, and Upstash sliding-window plus daily IP caps.
>
> A 5-problem judge pilot runs untrusted code in QuickJS-WASM with 16 MB RAM and a 3-second deadline, backed by stateless GitHub OAuth cookies with a `SESSION_EPOCH` kill switch.
>
> The hardest trade-off is simplicity vs. scale: no DB means near-zero ops, but our next bottlenecks are CI timeouts, chunking the 3.1 MB DSA bundle, and adding a global AI spend breaker."

---

# Part II — 3D Portfolio

## 2.1 Executive Mental Model

**3D Portfolio (`Portfolio V6 3D`)** (`mjzd7/My-3D-Room-Portfolio` · `https://mohitdagar.in`) is a **dual-mode spatial portfolio** served from one Cloudflare Pages deployment:
1. **3D Studio Mode (Desktop WebGL2):** An interactive 12m×12m studio room in **Vanilla Three.js** (`0.161.0`) with **AgX tone mapping**, procedural glass/oak architecture, 10 custom GLSL shaders (shell carpet, volumetric coffee steam, sky, screen FX, preloader), interactive stations (basketball, chair, standing desk, Bambu X1C, keyboard), and **3 live `CSS3DRenderer` planar DOM screens** inside the 3D MacBook Pro, Pro Display XDR, and Bambu printer.
2. **2D Standalone MDos Mode (Mobile, Low-Tier, Reduced-Motion, Deep-Links, WebGL Fallback):** A macOS-inspired windowed desktop (**MDos**) rendering the exact same 16 case studies, resume, contact form, guestbook, terminal, and **Multi-RAG assistant** — skipping the **7.67 MB** critical 3D payload and WebGL context completely.

| Layer | Technology & Version | Source | Why Chosen |
|---|---|---|---|
| **3D Engine** | `three` `^0.161.0` | `package.json:L39` | Direct imperative 60 fps loop with 3 synchronized CSS3D scenes & tight VRAM disposal (no R3F reconciler overhead). |
| **Animation & GLSL** | `gsap` `^3.12.5`, 10 `.glsl` (411 L), `raw-loader`, `glslify-loader` | `package.json:L33-L38`, `Loader.js:L58-L130` | Killable timeline tweens; zero post-processing composer bloat. |
| **Compression** | Self-hosted Draco WASM (`static/draco/`), Basis/KTX2 (`static/basis/`), Meshopt | `src/scene/ModelManager.js:L3` | Cuts texture VRAM 4–8× vs RGBA; avoids third-party CDN/CSP latency. |
| **Bundler** | `webpack` `^5.42.1`, `@babel/core` `^7.14.6`, `Early3DHintsPlugin`, `CopyWebpackPlugin` | `package.json:L27-L44`, `bundler/webpack.{common,prod}.js` | Injects hashed async chunk lists & size-sorted preload hints into `index.html`. |
| **UI / Audio** | Vanilla HTML/CSS/JS (18 CSS, 14,379 L), Web Audio API + MP3/OGG | `src/Experience/MDos/`, `Experience.js:L28-L35` | Same DOM powers 2D standalone & 3D monitors; gesture-gated audio. |
| **Edge & Hosting** | Cloudflare Pages (`mohit-dagar`) + Pages Functions + GH Actions (`wrangler-action@v3`) | `functions/`, `.github/workflows/deploy.yml:L1-L34` | Avoids Vercel Hobby's 100 MB deploy / 100 GB/mo bandwidth caps (note legacy `vercel` `^33.6.2` remains in `package.json:L40`). |
| **QA** | `@playwright/test` `^1.64.1` (1920×1080 & 390×844), `check-file-bounds.mjs` | `playwright*.config.js`, `scripts/` | Real Chromium WebGL (Metal/SwiftShader) catches CSS3D skew & shader stalls. |

---

## 2.2 Interactive Blueprints & Data Flows

### Blueprint 2A — Dual-Mode System Architecture (Archify, `--repo-root` Verified)
<iframe src="./diagrams/portfolio-architecture.html" title="3D Portfolio System Architecture" style="width:100%;height:620px;border:1px solid #2a3548;border-radius:12px;background:#0d1117;margin:12px 0;" loading="lazy"></iframe>

### Blueprint 2B — Asset, Render & RAG Data Flow (Archify, `--repo-root` Verified)
<iframe src="./diagrams/portfolio-dataflow.html" title="3D Portfolio Data Flow" style="width:100%;height:600px;border:1px solid #2a3548;border-radius:12px;background:#0d1117;margin:12px 0;" loading="lazy"></iframe>

### Blueprint 2C — Boot, Prewarm & Context-Loss Recovery Sequence (Archify, `--repo-root` Verified)
<iframe src="./diagrams/portfolio-sequence.html" title="3D Portfolio Boot and Recovery Sequence" style="width:100%;height:620px;border:1px solid #2a3548;border-radius:12px;background:#0d1117;margin:12px 0;" loading="lazy"></iframe>

### Major User Flows (Step-by-Step Summary)
1. **Cold Boot & Pre-Paint Router (`src/index.html:L102-L370`, `src/script.js:L34-L148`):** `mdos-tier-marker` tracks reloads via `sessionStorage.mdos_tier_boot` (2 crashes within 10 s → `localStorage.mdos_tier_crashes` drops device to `basic`). `mdos-lite` sets `data-lite` groups. `mdos-tier` picks `full | light | basic`. Entry router picks `2d` for deep links (`/resume`, `/projects/:slug`, `/mdos`), phones (`innerWidth <= 768`), `basic`, or reader mode. 2D preloads only 1 matched wallpaper; 3D preloads `macbook.glb?v=2`, **`room.glb` (dead!)**, `__EARLY_3D_CHUNKS__`, then FCP-defers `__EARLY_3D_ASSETS__`.
2. **3D Render Loop & CSS3D Homography (`Experience.js:L178-L200`, `Renderer.js:L119-L176`, `WebGLSupport.js:L129-L184`):** Clamps `dt <= 1/30`, skips idle frames, renders WebGL2 AgX every active tick, hashes camera/desk/FOV to skip unchanged CSS3D updates, backface/frustum-culls screens, alternates Bambu updates (`_orbitParity`), and projects clip-space corners manually into planar `matrix3d(...)` bypassing browser CSS `perspective` skew.
3. **Two-Phase Loading & Zero-Stall Prewarm (`assets.js`, `ModelManager.js`, `WorldSecondaryHydrator.js`, `Performance.js`):** Group 1 `"base"` (22 items, 6.81 MB) hydrates core room, precompiles final-light proxy (`createFinalStateScene`) so intro light removal won't recompile shaders mid-flight. Group 2 `"secondary"` (12 GLBs, 9 KTX2, 6 audio) swaps placeholder lights atomically (`NUM_POINT_LIGHTS` hash invariant), hides meshes until 1-object/frame `compileAsync` completes via `createCompileProxy`, freezes static shadows, runs `staggerInitTextures` (2/frame), releases Draco WASM workers, and flips `__WORLD_FULLY_STREAMED__ = true`.
4. **2D ↔ 3D Continuity (`src/script.js:L234-L370`):** Idle desktop 2D sessions (`4g`, `deviceMemory >= 4`, `!saveData`) or hover-intent triggers run `drainResponse()` stream-drain prefetch (concurrency 3) to warm HTTP cache without JS heap retention. Clicking 3D hands off via `__boot3DFrom2D()` with `__INTRO_AUTO_LAUNCH__ = true`.
5. **Multi-RAG Assistant (`MultiRagEngine.js`, `functions/api/rag.js`):** 0-token client guardrail → lazy `rag-corpus` linear scan (`scoreFactRow`) → **`SENSITIVE_FIGURE_RE` NDA redaction (`L26,L52`)** → rate-limited `POST /api/rag` (`4,200` char ctx) → edge Origin/IP RL (`10/min`) + `INJECTION_RE` + **4-slot LLM failover** (`6.5 s` timeout per slot) → falls back to deterministic saved facts on any error.
6. **Contact & Guestbook:** Contact (`sendContactMessage.js`) skips `OPTIONS` via direct Web3Forms `FormData` (8 s) → falls back to `/api/contact` (`5/min`) → `mailto:`. Guestbook (`functions/api/notes.js`) supports CRUD/reactions/vector scribbles (max 40 strokes, 160 notes total) via `MDOS_NOTES_KV` → isolate memory fallback.
7. **CI/CD (`.github/workflows/deploy.yml`):** Push to `main` builds with Node 20 and deploys `dist/` via `cloudflare/wrangler-action@v3` — last 5 runs on `main` (most recent `2026-12-29T17:18:08Z`, ID `52573123321`) all **succeeded**.

---


### Inline Architecture & Flow Diagrams (Restored from 3D Portfolio Deep-Dive)

```mermaid
flowchart TD
  Browser["Browser (Desktop / Mobile / Reduced-Motion)"]
  CFEdge["Cloudflare Edge (Pages CDN + _headers + _redirects)"]
  MW["functions/_middleware.js (301 Canonical Redirect)"]

  subgraph Client["Client Runtime (src/)"]
    HTML["src/index.html (Pre-Paint Tier, Lite, Entry-Mode & Preload Hints)"]
    Boot["src/script.js (Mode Router & 2D/3D Handoff)"]
    subgraph Mode2D["2D Standalone Path"]
      MDos2D["MDosDesktop (#standalone-mdos-root)"]
      Prefetch["Idle / Intent 3D Prefetcher (drainResponse)"]
    end
    subgraph Mode3D["3D Studio Path"]
      Exp["Experience Singleton (src/Experience/Experience.js)"]
      Res["Resources + Loader + ModelManager (Draco/Meshopt/KTX2/ImageBitmap)"]
      World["World + Baked + Stations + Shaders"]
      Rend["Renderer (WebGLRenderer + 3x CSS3DRenderer Planar Matrix3D)"]
      Nav["Navigation + Camera + KeyboardNav + OrbitControls"]
      Perf["Performance Tiering + Time-Sliced compileAsync"]
    end
    RagClient["MultiRagEngine (Client Corpus + Guardrail)"]
    ContactClient["sendContactMessage (Direct Web3Forms -> Edge Fallback)"]
    NotesClient["MDos Notes App"]
  end

  subgraph EdgeAPI["Cloudflare Pages Functions (functions/api/)"]
    RagAPI["POST /api/rag (4-Slot LLM Failover)"]
    ContactAPI["POST /api/contact (Web3Forms Proxy)"]
    NotesAPI["GET/POST/PATCH/DELETE /api/notes (KV -> Isolate Fallback)"]
    EstAPI["/estimate/[[path]] (404 Gone)"]
  end

  ExtWeb3["api.web3forms.com"]
  ExtLLM["OpenAI-Compatible / Gemini LLM APIs"]
  CFKV["Cloudflare KV (MDOS_NOTES_KV)"]

  Browser --> CFEdge --> MW --> HTML --> Boot
  Boot -->|"2D / Mobile / basic / Fallback"| MDos2D
  MDos2D --> Prefetch
  Boot -->|"Desktop WebGL2"| Exp
  Exp --> Res --> World --> Rend
  Exp --> Nav --> Rend
  Exp --> Perf --> Rend
  MDos2D --> RagClient
  MDos2D --> ContactClient
  MDos2D --> NotesClient
  RagClient -->|"POST /api/rag"| RagAPI --> ExtLLM
  ContactClient -->|"1st: Direct FormData"| ExtWeb3
  ContactClient -->|"2nd: Fallback JSON"| ContactAPI --> ExtWeb3
  NotesClient --> NotesAPI --> CFKV
```

```mermaid
sequenceDiagram
  participant B as Browser
  participant H as index.html (ES5 Pre-Paint)
  participant S as src/script.js
  participant P as Effect03Preloader
  participant R as Resources + Loader
  participant W as World + Performance
  participant I as IntroSequence

  B->>H: GET / (HTML, must-revalidate)
  H->>H: mdos-tier-marker (crash count)
  H->>H: mdos-lite & mdos-tier (full/light/basic)
  H->>H: Entry mode decision (3d vs 2d) + __TEXTURE_SET__
  alt 3D Entry Path
    H->>B: Preload macbook.glb, room.glb (DEAD!), __EARLY_3D_CHUNKS__
    H-->>B: After FCP (or 1.2s): preload __EARLY_3D_ASSETS__ (decoders + size-sorted base)
    S->>P: Dynamic import Effect03Preloader
    S->>R: Dynamic import experience-3d chunk -> new Experience()
    R->>R: Load Group 1 ("base": 22 items, 6.81 MB + 0.86 MB decoders)
    R-->>W: groupEnd("base") -> _initBaseGroup() (lights, Baked, Desk, XDR, MacBook, Carpet, Steam)
    W->>Perf: _queueCompile(_compileFinalLightState) (proxy w/o intro lights)
    R->>I: setReadyToLaunch() -> WAIT for key/click or auto-launch
    I->>W: Launch flight spline -> wave illumination -> unlockNavigation()
    R->>R: Load Group 2 ("secondary": 12 GLBs, 9 KTX2, 6 audio files)
    R-->>W: groupEnd("secondary") -> hydrateSecondaryWorld()
    W->>W: Hide new meshes, freeze static shadowMap, staggerInitTextures(2/frame)
    W->>Perf: prewarmShaders() -> compileAsync per object -> reveal -> __WORLD_FULLY_STREAMED__=true
  else 2D Standalone Path
    H->>B: Preload ONLY matched desktop/mobile LCP wallpaper
    S->>S: suppress3DPreloaderDOM()
    S->>B: Dynamic import MDosDesktop + MusicPlayer
    S-->>B: Desktop idle/4g/mem>=4GB (or hover intent): drainResponse() prefetch base group
  end
```

```mermaid
sequenceDiagram
  participant S as src/script.js
  participant WS as WebGLSupport.js
  participant R as Renderer.js
  participant T as os/tier/runtime.js
  participant D as DiagOverlay.js
  participant M as MDosDesktop (2D)

  S->>WS: probeWebGLSupport() (webgl2 -> webgl -> experimental-webgl)
  alt WebGL unavailable or blocked
    WS-->>S: supported=false
    S->>M: bootStandalone2DDesktop({ isWebGLFallback: true })
  else WebGL supported
    S->>R: createResilientWebGLRenderer() (AA high-perf -> AA -> no-AA -> patchShimmedGLContext)
    alt Init returns null
      R->>M: bootStandalone2DDesktop({ isWebGLFallback: true })
    else Runtime software GL detected
      R->>R: Regex /swiftshader|llvmpipe|software|angle.*basic render/i
      R->>T: Downgrade tier to 1 (non-perf harness)
    end
    Note over R,T: During session
    R-->>D: webglcontextlost -> preventDefault(), noteContextLost(), showRecovery("context-lost")
    T-->>T: step("context-lost") (one-way down: full->light->basic)
    R-->>R: webglcontextrestored -> hideRecovery(), handleContextRestored()
    R->>R: Refresh CanvasTextures, rebuild vista envMaps, shadowMap.needsUpdate=true, render()
  end
```

## 2.3 Core File-by-File Map

| File | Responsibility | Inputs / Outputs | What Breaks If Removed |
|---|---|---|---|
| `bundler/webpack.{common,prod,dev}.js` | Loaders, `splitChunks`, `Early3DHintsPlugin`, `MinifyEmittedCssPlugin` | `src/` + `static/` → `dist/` | Monolithic bundle; lost head preload hints. |
| `bundler/notesDevMiddleware.js` (233 L) | Dev `/api/notes` backed by `static/data/guestbook-notes.json` | HTTP CRUD → JSON file | Guestbook fails in `npm run dev`. |
| `.github/workflows/deploy.yml` (34 L) | Node 20 build + `cloudflare/wrangler-action@v3` | push `main` → CF Pages | No automated deploy. |
| `static/_headers` (119 L) | Security headers, 1yr immutable vs `! Cache-Control`, `.glb`→`x-protobuf` | globs → edge headers | Slow reloads, uncompressed GLBs, weaker TLS. |
| `static/_redirects` (42 L) | 41 HTTP 200 SPA rewrites (`/resume`, `/projects/:slug`, `/mdos`) | deep links → `/` | Direct visits 404. |
| `functions/_middleware.js` (16 L) | 301 redirect `.pages.dev` & `www` → `https://mohitdagar.in` | request → 301/next | Duplicate SEO indexing. |
| `functions/api/rag.js` (315 L) | 4-slot LLM failover, Origin, `10/min` IP RL, `INJECTION_RE` | `{query, contextBlock}` → answer | Live LLM synthesis stops. |
| `functions/api/contact.js` (176 L) | Web3Forms fallback proxy (`5/min`, `env.WEB3FORMS_ACCESS_KEY`) | JSON → `{ok}` | Fallback fails if direct blocked. |
| `functions/api/notes.js` (389 L) | Guestbook CRUD + moderation (`MDOS_NOTES_KV` → mem) | CRUD → JSON (cap 160) | Prod guestbook breaks. |
| `functions/estimate/[[path]].js` (2 L) | Explicit 404 tombstone for removed NDA route | `/estimate/*` → 404 | Falls through to SPA `/`. |
| `src/index.html` (699 L) | Fonts, SEO, pre-paint crash/lite/tier/mode & preload router | build hints → shell | No app entry or pre-paint gating. |
| `src/script.js` (616 L) | 2D/3D router, standalone boot, idle/intent `drainResponse()` | URL/tier → 2D or 3D | Nothing boots. |
| `src/Experience/Experience.js` (231 L) | 3D singleton + gesture-gated audio + `rAF` tick loop | DOM mounts → loop | 3D runtime collapses. |
| `src/Experience/Renderer.js` (181 L) | WebGL2 AgX + 3× CSS3D, software GL check, context-loss | scene/cam → pixels+DOM | Blank screen. |
| `src/Experience/Utils/WebGLSupport.js` (185 L) | Probe, privacy-shim patch, resilient init, `renderCss3DPlanar` | GL/verts → `matrix3d` | Privacy extensions crash; skewed DOM. |
| `src/Experience/Utils/RendererContextRestorer.js` (59 L) | `handleContextRestored()` tex/envMap/shadow refresh | restore event → GPU state | Black canvas after GPU reset. |
| `src/Experience/Resources.js` (105 L) / `Loader.js` (174 L) | Group queue (`base`→`secondary`), GSAP progress, nav unlock | `assets.js` → `items` | Preloader hangs; no assets. |
| `src/Experience/Utils/LoaderProgressSync.js` (44 L) | Dedupes against 2D→3D prefetch promises | URLs → cached loads | Double-downloads base assets. |
| `src/scene/ModelManager.js` (177 L) / `TextureAndDracoHelper.js` (157 L) | GLB singleton, KTX2→JPG, Draco/Meshopt, `transmission` downgrade, `staggerInitTextures` | descriptors → GPU assets | OOM crashes, stalls, orphaned workers. |
| `src/Experience/assets.js` (58 L) / `modelAssetsList.js` (34 L) | Authoritative 2-tier manifest (8 critical + 12 secondary GLBs) | asset list → build+runtime | Build hints & loader break. |
| `src/Experience/World.js` (185 L) / `WorldSecondaryHydrator.js` (225 L) | Scene assembly, placeholder light swap, shadow freeze | `groupEnd` → room | Missing props & ~850 ms compile spike. |
| `src/Experience/Utils/Performance.js` (306 L) / `pixelRatio.js` (47 L) | Tiers 0–3, `createCompileProxy`, `compileAsync`, DPR cap | frame deltas → DPR/shaders | Intro shader stall; hot integrated GPUs. |
| `src/Experience/Camera.js` (137 L) / `Navigation.js` (119 L) | `PerspectiveCamera(20)`, portrait framing, FSM + raycasting | input → camera pose | Clipped/dead camera controls. |
| `src/Experience/Baked.js` (196 L) / `Carpet.js` (72 L) / `CoffeeSteam.js` (113 L) | Procedural glass room + cutaway, instanced shell rug, steam | uniforms → room meshes | Empty/blocked studio. |
| `src/Experience/IntroSequence.js` (140 L) | Monotonic intro flight FSM + reduced-motion path | progress/click → orbit | Stuck preloader. |
| `src/os/tier/{index,runtime}.js` (128 / 155 L) | One-way step-down (slow scroll, software GL, context loss) | signals → `full→light→basic` | Sluggish mobile scroll stays stuck. |
| `src/os/rag/MultiRagEngine.js` (275 L) | Guardrail, `scoreFactRow`, NDA redaction, `/api/rag` fallback | query → cited answer | AI assistant breaks. |
| `src/Experience/Utils/sendContactMessage.js` (91 L) | Direct Web3Forms `FormData` → `/api/contact` fallback | fields → `{ok, via}` | Contact form fails. |
| `src/Experience/MDos/MDosDesktop.js` (143 L) | Windowed OS shared by 2D & 3D screens | root DOM → OS UI | Both modes break. |
| `src/Experience/Utils/Dispose.js` (73 L) | Recursive geom/mat/tex/uniform/env disposal | `Object3D` → freed VRAM | GPU memory leaks. |

---

## 2.4 System Design Concepts Applied & Measured Numbers

- **Security Boundaries:** HSTS (`preload`), `nosniff`, `Referrer-Policy`, `Permissions-Policy`. **Missing:** `Content-Security-Policy` & `X-Frame-Options` (`frame-ancestors`). `src/` has **102 `.innerHTML =` assignments**; `notes.js:L99` strips `<`/`>`. **Critical finding:** `functions/api/notes.js:L16` ships hardcoded `DEFAULT_ADMIN_KEY = "mdos-curator-2026"` fallback when `env.NOTES_ADMIN_KEY` is unset. `src/Experience/Utils/web3formsKey.js` contains a non-placeholder 36-char client Web3Forms key (redacted), contradicting `contact.js:L4`'s comment (though public keys are embeddable by design, it bypasses edge RL on the direct path).
- **Measured Repo Numbers & Estimates:**
  - *Source:* `src/` JS **337 files / 54,546 L** · CSS **18 files / 14,379 L** · GLSL **10 files / 411 L** (`docs/` 139 MB, `3D_assets/` 21 MB, `assets/` 18 MB).
  - *`static/` total:* **60.55 MB** — `.webp` 650 / **22.45 MB**, `.glb` 23 / **7.46 MB**, `.ktx2` 30 / **6.38 MB**, `.mp3` 8 / **6.13 MB**, `.html` 31 / **5.85 MB** (`mockups/project-t/index.html` alone **1.91 MB**), `.js` 58 / **2.52 MB**, `.jpg` 26 / **2.33 MB**, `.wasm` 2 / **0.75 MB**.
  - *Largest GLBs:* `iphone18ProMax.glb` 991.4 KB · `macbook.glb` 926.0 KB · `monsteraPlant.glb` 915.2 KB · `sennheiserHeadphones.glb` 889.7 KB · `hermanMillerAeron.glb` 760.8 KB · `deskLamp.glb` 643.6 KB · `ProDisplayXDR.glb` 638.6 KB · `eamesLoungeChair.glb` 562.8 KB.
  - *Critical 3D boot payload:* `base` (22 files) **6.81 MB** + WASM/JS decoders **0.86 MB** = **7.67 MB raw** → est. **~1.2 s** Wi-Fi (50 Mbps), **~4.1 s** 4G (15 Mbps), **~20.5 s** 3G (3 Mbps).
  - *GPU VRAM estimates:* Uncompressed 1K RGBA + mipmaps ≈ **5.3 MB** vs KTX2 Basis **~0.5–1.3 MB** (4–8× smaller). Capping 1080p DPR `1.5` (4.67M px) vs `2.0` (8.29M px) saves **~44%** fragment work.

---

## 2.5 Trade-Offs, 10×/100× Bottlenecks, Drift & Roadmap

**Verified Doc-vs-Code Drift & Dead Assets:**
1. **Dead preload:** `src/index.html:L341,L357` preloads `/assets/models/room.glb` (4.1 KB) with `fetchpriority="high"`, zero runtime loaders (`Baked.js` is procedural).
2. **Duplicate binary:** `static/models/trophy-x.glb` and `static/case-studies/sol/models/trophy-x.glb` share identical SHA-256 `260b1caa...` (11,612 B each).
3. **Contact key mismatch:** `contact.js:L4` claims zero client key; `sendContactMessage.js` sends browser-direct via `web3formsKey.js` first.
4. **DPR drift:** `Experience.js:L97` comments *"capped at 1.5"*, while `pixelRatio.js:L40` returns `2.0` for `high` GPUs and `Performance.js:L270` targets `<= 2.0`.
5. **LLM model drift:** `.env.example:L10-L26` lists `qwen3.8-27b` / `gpt-oss-120b` / `gemma-4-31b-it:free` / `gemini-3.8-flash`; `rag.js:L160-L173,L207` defaults to `gpt-4o-mini` / `llama-3.3-70b-versatile` / `gemini-2.5-flash`.
6. **Stale root docs:** `README.md` cites deleted V6 filenames & 32 GLBs (actual: 23 in `static/`); `VERCEL_3D_DEPLOYMENT_AND_OPTIMIZATION_GUIDE.md` cites 195 MB `dist/` + Vercel/R2 (actual: CF Pages, 60.55 MB `static/`). All build tools + legacy `vercel` sit in `dependencies` instead of `devDependencies`.

**10× Bottlenecks:** Concurrent guestbook writes lose updates on single-key KV; per-POP isolate RL lets rotating bots burn LLM quotas; 1.91 MB `project-t/index.html` hurts mobile; 50 JS files exceed 200-line guideline (`MDosDesktopWorkspace.js` 1,365 L, `ExperienceApp.js` 953 L).
**100× Bottlenecks:** Single-key KV payload/limit wall; 4K/5K GPUs at DPR `2.0` + 3 CSS3D layers overheat laptops; repo/static growth slows deploys & clones.

| Priority | Upgrade | Target Acceptance Criteria |
|---|---|---|
| **P0** | Remove dead `/assets/models/room.glb` preload | 0 requests for `room.glb` in cold 3D Playwright trace. |
| **P0** | Remove hardcoded `DEFAULT_ADMIN_KEY` (`notes.js:L16`) | Prod `PATCH`/`DELETE` fails closed (`403`) if env var unset. |
| **P0** | Add `Content-Security-Policy` & `X-Frame-Options` in `static/_headers` | A+ header scan; 0 CSP console errors on 2D/3D E2E. |
| **P1** | Reconcile DPR cap (`1.5` vs `2.0`), dedupe `trophy-x.glb`, fix `devDependencies` | Single DPR rule; 1 binary on disk; clean `package.json`. |
| **P1** | Migrate `/api/notes` from single-key KV to Cloudflare D1 + Turnstile/global RL | 0 lost updates under 20 concurrent POSTs. |
| **P2** | Split top oversized JS modules + refresh stale `README.md` | `< 200 L` violations drop from 50 → 0; zero broken doc links. |

---

## 2.6 Interview Defense Pack

**10 Tough Follow-Up Q&As** (full versions in [portfolio-3d-deep-dive.md](./portfolio-3d-deep-dive.md#6-interview-defense-pack)):
1. **Zero-jank shader prewarm during intro crash?** `createFinalStateScene()` (`Performance.js:L23-L33`) compiles base meshes without intro lights; `WorldSecondaryHydrator.js:L175-L185` swaps placeholder lights atomically to keep `NUM_POINT_LIGHTS` stable and runs `compileAsync` 1 object/frame via `createCompileProxy`.
2. **Preventing iOS Safari Jetsam OOM?** Mobile/basic default to 2D MDos (0 WebGL bytes); `mdos-tier-marker` drops after 2 crashes in 10 s; KTX2 Basis cuts VRAM 4–8× + `/half/` maps; `ModelManager.js:L131-L137` downgrades `transmission > 0`.
3. **Why preload `room.glb` if procedural?** Honest catch: verified drift at `src/index.html:L341,L357` (4.1 KB dead preload). The real waterfall win is `Early3DHintsPlugin` (`webpack.common.js:L73-L96`), decoders-first + size-sorted base after FCP.
4. **Keeping `CSS3DRenderer` crisp & fast?** Camera/desk/FOV state-hash skips idle renders (`Renderer.js:L122-L174`), culls off-screen monitors, alternates Bambu updates, and writes planar clip-space homography `matrix3d` (`WebGLSupport.js:L129-L184`).
5. **WebGL context loss or Brave Shields?** `probeWebGLSupport()` falls back to 2D; `patchShimmedGLContext()` patches privacy shims; `webglcontextlost` prevents default & steps tier down; `handleContextRestored()` refreshes `CanvasTexture`s, envMaps, and shadows.
6. **Edge-compressing `.glb` on Cloudflare?** `static/_headers:L109-L119` sets `Content-Type: application/x-protobuf` so CF Brotli/Gzip compresses binary GLB payloads transparently (`GLTFLoader` reads `ArrayBuffer`).
7. **Preventing VRAM leaks?** `ModelManager` singleton cache; `disposeHierarchy()` (`Dispose.js:L9-L44`) frees geometries, materials, textures, shader uniforms, env/bg; `Resources.destroy()` closes `ImageBitmap`s; Draco workers disposed post-Group 2.
8. **Is `/api/notes` safe at 10× scale?** No — hardcoded `DEFAULT_ADMIN_KEY` (`notes.js:L16`), per-isolate RL, and single-key KV RMW race. Fix: D1 table + fail-closed env secret + Turnstile/global RL.
9. **Why client-side RAG instead of a vector DB?** 16 case studies fit in lazy `rag-corpus`; client linear scoring is zero-latency, zero-cost, auditable, runs 0-token guardrail + NDA redaction before `/api/rag`, and degrades cleanly on LLM failure.
10. **Caching unhashed vs hashed assets?** `[contenthash]` JS/CSS + static binaries get `1yr immutable`; HTML, `/studio.js`, mockups, case studies use `! Cache-Control` → `max-age=0, must-revalidate`. Automated hash manifests would replace manual `?v=2`.

**60-Second Whiteboard Script (~160 words):**
> *Sketch: `[Pre-Paint Router]` → `[2D MDos | 3D Studio]` → `[CF Edge + APIs]`*
>
> "This is a dual-mode portfolio served from Cloudflare Pages. On landing, lightweight ES5 pre-paint scripts check device memory, touch, reduced motion, URL deep links, and a per-tab crash marker. Mobile and low-tier visitors go straight into **2D MDos**—a windowed desktop OS with zero WebGL download. Desktop WebGL2 visitors enter the **3D Studio**—Vanilla Three.js with AgX tone mapping and three live `CSS3DRenderer` screens embedded in the MacBook and Pro Display XDR.
>
> The hardest engineering problem is **first-load & frame-budget stability**: we split assets into a 7.7 MB critical base group plus streamed secondary props, compile final-light-state shaders in the background with `compileAsync` one object per frame, and serve `.glb`s as `application/x-protobuf` so Cloudflare edge compresses them.
>
> The main trade-off is Vanilla Three.js + DOM CSS3D—maximum FPS and crisp text, higher code complexity. If I scaled it 10×, I'd remove the hardcoded guestbook admin fallback, migrate single-key KV to D1, add CSP headers, and drop the dead `room.glb` preload."

---

# Part III — Cross-Project Synthesis & Interview Playbook

## "Pick the Right Tool" Decision Matrix (What Both Repos Teach)

| Question | Invariant's Answer | 3D Portfolio's Answer | Lesson for Interviews |
|---|---|---|---|
| **Do I need a SQL database?** | No — Git Markdown + tiny Upstash KV | No — Static assets + single-key KV (though guestbook *now* wants D1) | Start database-free for read-heavy content; introduce ACID rows the moment multi-user writes collide. |
| **Client vs Server RAG?** | Server (`search_guides` + Tavily) to keep 4.6 MB corpus off client + hide API keys | Client (`rag-corpus`) so NDA redaction & 0-token fallback work offline | Match corpus size & trust boundary: tiny public facts fit in a lazy chunk; larger/multi-round tool RAG belongs server-side. |
| **SSE vs Request/Response?** | SSE (`POST /api/chat`) for long multi-round token streams | Plain JSON (`POST /api/rag`, `6.5 s` timeout) for 3–4 sentence answers | Use SSE when TTFT matters on long outputs; don't add streaming complexity to tiny responses. |
| **How to survive cold failures?** | Fail-closed on cost (memory RL floor), fail-soft on tools | Graceful degradation ladder (`full → light → basic → 2D`) + `mailto:` | Decide failure posture *per operation*, never globally. |
| **How to keep initial load fast?** | SD lazy chunks (`6.3 MB` split) — DSA `3.1 MB` still needs this | 2D mobile bypass + FCP-deferred size-sorted `base` + `x-protobuf` Brotli | Bytes you **don't send** beat every runtime optimization. |

## Top 6 Real Bugs & Honest Trade-Offs to Lead With
Nothing builds Principal-level credibility faster than proactively naming verified weaknesses in your own systems:
1. **Invariant CI:** 5 straight `main` runs timed out at 30m+ (`deploy.yml` needs parallel job splitting).
2. **Invariant Deploy Drift:** `vercel.json:L15` pins an old `.vercel.app` CORS origin, and `build:deploy` skips `build:sd`.
3. **Invariant Scale Gap:** `api/judge/run.mjs` rate-limits only in memory and `recordPass()` uses non-atomic `GET→SET`.
4. **3D Portfolio Security:** `functions/api/notes.js:L16` ships hardcoded `DEFAULT_ADMIN_KEY = "mdos-curator-2026"`, and `static/_headers` lacks `CSP` / `X-Frame-Options`.
5. **3D Portfolio Waterfall:** `src/index.html:L341,L357` preloads dead `/assets/models/room.glb` (4.1 KB) with `fetchpriority="high"`.
6. **3D Portfolio Consistency:** Single-key KV (`guestbook_notes_v1`) drops concurrent writes; `Experience.js:L97` DPR comment (`1.5`) contradicts `pixelRatio.js:L40` (`2.0`).

## Combined Unverified / Runtime-Only Ledger
- **Invariant:** Live Vercel env secrets/vars (not read); exact Vercel project slug (`vercel ls` rejected `leetcode-top-interview-150-javascript`); live CDN headers on `invariant.mohitdagar.in`; individual step failure logs of the 5 timed-out GH Actions runs; test suite not executed; SD V4.2 local working tree uncommitted.
- **3D Portfolio:** Live Cloudflare bindings/secrets/DNS/edge compression ratio (`wrangler whoami` failed offline missing cached `wrangler@4.177.0`); `dist/` bundle sizes (not built to preserve read-only mandate); live GPU draw calls, triangle counts, FPS, and VRAM across physical devices.
---

## 3. Live Production Telemetry & Post-Audit Fix Status — Invariant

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


---

## 4. Live Production Telemetry & Post-Audit Fix Status — 3D Portfolio

### Live Measurements (`https://mohitdagar.in`, Cloudflare Edge `BOM`)
- **Homepage `/` (5 sequential probes, `br`/`gzip`):** `HTTP/2 200`, **`10,988–11,003 B` wire**, TTFB **`128–173 ms`**.
- **Live emitted production bundle sizes (wire bytes, `Accept-Encoding: br,gzip`):**
  - `bundle.0656d981ced774411a62.js`: **`216,388 B`** (`~211 KB`, TTFB `334 ms`)
  - `three-vendor.a9521797509e33d9c091.js`: **`172,431 B`** (`~168 KB`, TTFB `429 ms`)
  - `mdos.3c082d07a4470fc4e131.js`: **`120,905 B`** (`~118 KB`, TTFB `84 ms`)
  - `main.13ed39603afae585b9e8.css`: **`54,500 B`** (`~53 KB`, TTFB `107 ms`)
  - **Total initial JS + CSS wire payload:** **`564,224 B` (`~551 KB`)**
- **Live `/api/notes` (`GET`):** `HTTP/2 200`, `335 B`, TTFB **`439 ms`**.
- **Live security headers:** `strict-transport-security: max-age=31536000; includeSubDomains; preload` and `cache-control: public, max-age=0, must-revalidate` present; **`Content-Security-Policy` and `X-Frame-Options` NOT live yet** (pending deploy of `ad-round8` changes).

### P0/P1 Fixes Applied Locally in `ad-round8` (Pending Commit/Deploy)
| Item | Status | Change Applied |
|---|---|---|
| Hardcoded `DEFAULT_ADMIN_KEY` | **Fixed locally** | Removed `"mdos-curator-2026"` fallback in `functions/api/notes.js`; production now fails closed (`403`) when `env.NOTES_ADMIN_KEY` is unset. |
| Dead `room.glb` preload | **Fixed locally** | Removed `/assets/models/room.glb` from `heavy3DAssets` and skip check in `src/index.html`. |
| Missing `X-Frame-Options` / CSP | **Fixed locally** | Added `X-Frame-Options: SAMEORIGIN` and scoped `Content-Security-Policy-Report-Only` in `static/_headers`. |
| Duplicate `trophy-x.glb` | **Fixed locally** | Updated `static/case-studies/sol/index.html` to load `/models/trophy-x.glb` and removed the duplicate file. |
| DPR cap comment drift | **Fixed locally** | Updated `src/Experience/Experience.js` comment to match `cappedDpr()` (`2.0` on `high` tier). |
| `contact.js` comment drift | **Fixed locally** | Updated `functions/api/contact.js` header comment to reflect client-direct Web3Forms + edge fallback flow. |

### Still Unverified (Requires Local Browser GPU / Cloudflare Auth)
- Live Cloudflare Pages KV/D1 bindings, env vars, and DNS (`wrangler` not installed/authed locally).
- Runtime GPU draw calls, triangle counts, frame times, and VRAM (`npm run perf:baseline`).
- Visual screenshot review of the 3 Archify diagrams (automated `finalize` / `browser-check` passed with `0` diagnostics).
### Live Cloudflare Production Findings (Verified via `cf` CLI)
- **Active Zone:** `mohitdagar.in` (`642be2a6750159760eb968b729974ec5`, full DNS: `carl.ns.cloudflare.com`, `tiffany.ns.cloudflare.com`).
- **Live Pages Project:** `mohit-dagar` (`b96c43ac-f4ab-4d1f-91bc-fe6f80df75c1`), domains: `mohit-dagar.pages.dev`, `mohitdagar.in`, `www.mohitdagar.in` (`compatibility_date: 2026-11-10`).
- **KV Namespace Bound (prod & preview):** `MDOS_NOTES_KV` (`28db5fde49ae4920a30bbbeeccfe0931`).
- **D1 Databases:** `0` bound.
- **Secret Env Vars Present (names only):** `OPENAI_API_KEY_1..4`, `OPENAI_BASE_URL_1..4`, `OPENAI_MODEL_1..4`, `WEB3FORMS_ACCESS_KEY`.
- **⚠ Critical Finding:** **`NOTES_ADMIN_KEY` is NOT configured** in either production or preview on `mohit-dagar`! That means the hardcoded `DEFAULT_ADMIN_KEY = "mdos-curator-2026"` fallback (removed locally in `ad-round8`) is **currently active in production**. Set `NOTES_ADMIN_KEY` in Cloudflare Pages before deploying `ad-round8` so moderation fails closed cleanly.
