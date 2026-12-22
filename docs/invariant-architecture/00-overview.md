# 00. How Invariant Works End to End

Let me start with the thing most people get wrong about this project. They hear "interactive manual, AI chat, live code judge" and picture a stack of services. There is no stack of services. There is **one folder of static files** and **one small surface of serverless functions behind the same origin**. Everything else — search, dry-run stepping, syntax highlighting, math, the spring-physics cursor — runs in the reader's browser. I built it that way on purpose, and in this chapter I will walk you through exactly what happens, end to end, when a reader opens a guide, steps a trace, asks the assistant a question, runs code, or logs in.

If you understand this one chapter, every later chapter is just a deeper cut into a box you already know the shape of.

![Invariant end-to-end system map](./diagrams/ia-00-end-to-end-map.svg)

---

## 1. One Product, Two Hosts

The same `docs/` directory is published twice, and the difference between the two publications is the whole architecture in miniature.

| | Vercel | GitHub Pages |
|---|---|---|
| Origin | `https://invariant.mohitdagar.in` | `https://<owner>.github.io/<repo>` |
| How `docs/` is produced | `vercel.json` runs `npm run build:deploy` (`gen:blocks && gen:traces && build`), `outputDirectory: "docs"` | `.github/workflows/deploy.yml` runs `npm run build`, then uploads `./docs` as the Pages artifact |
| `/api/*` | Live serverless functions (`chat`, `judge/run`, `auth/*`) | Not present — the paths 404 |
| Reader experience | Full: chat, judging, login, progress sync | Read-only: guides, dry-run tables, diagrams, search all work; server-backed features degrade |
| Deploy trigger | Git push webhook (plus preview deployments per PR) | `build-and-deploy` job, with the three Pages steps gated by `if: github.event_name == 'push'` |

There is no separate "backend deployment" to coordinate. `vercel.json` sets `framework: null` and declares `outputDirectory: docs`, so the edge network serves the static portal while the `api/` folder compiles into functions on the **same origin**. That same-origin detail is not cosmetic — it is the load-bearing decision.

### Why same-origin is the whole trick

Every server call in the portal is a **relative path**:

- `fetch('/api/auth/me')`, `fetch('/api/auth/logout')`, and the login link `/api/auth/login` in `docs/index.html`.
- `fetch('/api/judge/run')` in the judge panel.
- `fetch(API_BASE + '/api/chat')` in `docs/chat-widget.js`, where `API_BASE` is the empty string.

Relative paths mean "ask whatever host served me." On Vercel that host also runs the functions, so everything works. On GitHub Pages that host is a static file server, so `/api/auth/me` returns a 404 and the portal simply catches the error. There is no CORS dance, no hardcoded environment-specific base URL, no build-time host substitution. One bundle, two honest behaviors.

> **Creator Talk-Track — the one-sentence version.** "Invariant is a static site that happens to own its own API; because the API shares the origin, the exact same `docs/` folder is fully interactive on Vercel and quietly read-only on GitHub Pages, with no configuration branch anywhere."

### Graceful degradation is explicit, not accidental

I did not leave the offline path to chance. In the portal, a failed `/api/auth/me` is caught with the comment *"API unreachable (local file preview): stay logged out"*, and the UI paints a logged-out state. A failed `/api/judge/run` surfaces *"Judge API unreachable. Deploy with /api support to run code."* The assistant widget returns a `403` — *"This assistant is not available from this origin"* — when the origin is not allowlisted.

A GitHub Pages reader still gets the entire curriculum: all 217 guides, the bundled search index, the dry-run steppers, the Mermaid and KaTeX rendering, and the progress checkmarks stored locally. What they do not get is anything that needs a server: AI answers, server-side code judging, and account sync. That is a deliberate trade, not a bug.

---

## 2. The Five User Journeys

Everything the product does reduces to five paths. Here they are as a single picture, then one at a time.

![Invariant five user journeys](./diagrams/ia-00-user-journeys.svg)

### Journey A — Reading a guide

The reader opens a problem page by hash, for example `#05-hashmap_06-two-sum`. Nothing is fetched from a server. The page has already loaded one generated bundle, `docs/curriculum-data.js` (3,586,698 bytes), which holds `window.CURRICULUM_DATA` — 33 categories, 217 items — plus the architecture data. `docs/index.html` renders the markdown client-side through a fixed pipeline: `marked` → `Prism` → `mermaid` → `KaTeX`, then wraps wide tables in scroll containers.

A guide is a six-section object: problem overview and edge-case matrix; Level 1 brute force; Level 2 optimized; Level 3 canonical; V8/JS gotchas; and MAANG follow-ups. Every level ships its own flowchart, pseudocode, trace table, and runnable JavaScript. **This entire journey is pure client work** — it is identical on both hosts.

### Journey B — Dry-running a trace

The reader steps through a Level 3 trace table with the browser player in `docs/dryrun/` (`index.js`, `render.js`, `table.js`). The authored markdown table is the animation source: cells, array indices, and pointers highlight in sync as the reader moves forward and backward.

Where does the table's honesty come from? At build time, `gen:traces` executes the canonical solution blocks under an instrumented QuickJS sandbox and writes 450 golden traces. `docs/traces/index.json` (164,656 bytes) publishes a per-guide **V9 verdict** — whether the authored table agrees with what the code actually ran. In the current corpus: 144 guides agree, 0 disagree, and 6 are uncomparable because the trace was truncated. The browser never replays the raw execution corpus — 36,920,149 bytes of it stays out of the static ship — it animates the authored table that the verdict has already vouched for. That is a deliberate cost/latency choice, and I cover its ceiling in the bottlenecks chapter.

### Journey C — Chatting with the assistant

The reader types into a hardened, multi-line composer in the right rail. The widget POSTs to `/api/chat` and reads a Server-Sent Events stream. On Vercel:

1. **Admission.** The route checks origin allowlisting and layered rate limits, then enforces a `60` s `maxDuration` (declared in code, not `vercel.json`) and a `256 KiB` body cap. A `52 s` total budget (`TOTAL_BUDGET_MS`) reserves time to write a closing frame, with `10 s` SSE heartbeats (`: ping\n\n`) and a first-token timeout.
2. **Retrieval.** `search_guides` runs an in-process hybrid search over `api/_lib/guide-index.json` — 217 guides, 2,061 sections, `corpusHash: d82f70c11668b717`. Okapi BM25 and 128-dimension embeddings are fused with reciprocal rank fusion. No network, no vector database.
3. **Tools.** The model may call `verify_js_code` (runs the code in the QuickJS sandbox) and, only when a key is configured, Tavily `web_search` / `fetch_page` with SSRF blocking. A turn gets at most 4 tool calls across 3 rounds.
4. **Output.** Prose streams unbuffered; structured `viz-array` and `mermaid` blocks are micro-buffered and repaired before release. In the browser, `requestAnimationFrame` reveals text at a fixed rate, splitting at the last safe blank line outside code fences.

On GitHub Pages there is no `/api/chat`, so the widget reports the origin is not available instead of guessing. The reader keeps everything else.

### Journey D — Judging code

On one of five pilot problems, the reader can click **Try it live**. The editor holds a draft in `localStorage`, so a reload never loses work. **Running requires GitHub login** — there is no anonymous judge. On submit, the portal POSTs `{ problemId, code }` to `/api/judge/run`.

The route reads a stateless session cookie, applies a per-user rate limit, and executes the code in a QuickJS WebAssembly sandbox with a memory cap and an interrupt deadline. The result is a six-comparator verdict (`exact`, `order-insensitive`, `multiset`, `shape-only`, `int-with-tolerance`, `ops-terminal-state-and-outputs`) over a codec lifted from the solution. A full pass marks the guide complete and, when logged in, syncs it to the account.

Two honest constraints: the judge covers exactly **5 problems** — `two-sum`, `valid-parentheses`, `search-insert-position`, `climbing-stairs`, `invert-binary-tree` — out of 150 in `catalog/problems.json`; and the rate limiter is an in-process `Map` (20 runs per 60 s), not shared across instances. Both are on the remediation list.

### Journey E — Logging in with GitHub

Login is a same-origin OAuth dance across four routes: `login`, `callback`, `logout`, `me`.

- `/api/auth/login` sets an `oauth_state` cookie (CSRF nonce) and redirects to GitHub.
- `/api/auth/callback` verifies state, exchanges the code, **discards the GitHub access token immediately**, and mints a stateless HMAC-signed session cookie validated with `crypto.timingSafeEqual`.
- `/api/auth/me` returns the current user, or HTTP `200` with no user for browser probes — chosen over `401` so the console stays clean.
- `/api/auth/logout` clears the cookie.

There is no sessions table. Because the cookie is self-contained, there is nothing to revoke per-user — which is why **`SESSION_EPOCH`** exists: bump it once and every existing session becomes invalid instantly, a zero-database global kill-switch. Progress itself is a set union of the server's `done[]` with the browser's `localStorage` (`lt150-done-v1`), so login merges rather than overwrites local work.

---

## 3. What the Two Hosts Do Not Share

| Capability | Source of truth | Vercel | GitHub Pages |
|---|---|---|---|
| Guide content & search | `curriculum-data.js` (bundled) | Yes | Yes |
| Dry-run stepping | `docs/dryrun/*` + authored tables | Yes | Yes |
| V9 verdicts | `docs/traces/index.json` | Yes | Yes |
| AI chat | `/api/chat` + `guide-index.json` | Yes | No — origin reports unavailable |
| Code judging | `/api/judge/run` + QuickJS WASM | Yes (5 pilots, login required) | No — "Deploy with /api support" |
| Login / progress sync | `/api/auth/*` + `SESSION_EPOCH` | Yes | No — stays logged out locally |
| Progress checkmarks | `localStorage` `lt150-done-v1` | Yes | Yes |

The pattern to internalize: **anything that needs a secret, a sandbox, or a shared secret is server-side; everything a reader can be trusted with is static.** Draw that line once and you can predict where any future feature must live.

> **Creator Talk-Track — the honest boundary.** "When someone asks whether this is a 'web app,' I say it is a document with a small API attached. The documents are identical everywhere; the API is a privilege of the origin that can run it. That is why the GitHub Pages build is not a degraded copy — it is the same artifact, with the server-shaped holes simply unfilled."

> **Creator Talk-Track — the number that matters.** "Three million five hundred thousand bytes of curriculum ship upfront on every visit. That is the price of having zero runtime data fetches and an instant, offline-capable reader. I pay it gladly at today's scale, and I say out loud in chapter 06 exactly where that bill comes due."

---

## 4. Where the Four Courses Plug In

This handbook is the application of four foundation courses. Read them first if any term below is unfamiliar; they build the mental model this handbook then stress-tests against a real production system.

- **[System Design · Index](#docs_system-design_index)** — client/server/API/DB, load balancing, indexes and cache-aside, read replicas and sharding, object storage and CDNs, queues, idempotency, rate limiting, and resilience. Start with [01. One Request](#docs_system-design_01-one-request) for the baseline journey, then [09. Resilience & Monitoring](#docs_system-design_09-resilience-and-monitoring) for the signals this portal does and does not have.
- **[Distributed Systems · Index](#docs_distributed-systems_index)** — partial failure, timeouts and heartbeats, idempotency, replication and quorums, consensus, CAP/PACELC, logical clocks, and Sagas. The sharpest lens here is [06. CAP & PACELC](#docs_distributed-systems_06-cap-and-pacelc), which we use to classify every Invariant subsystem.
- **[CI/CD · Index](#docs_ci-cd_index)** — unit and static tests, CI on push, continuous delivery gating, required checks, and rollbacks. Compare the textbook shape with [03. Continuous Deployment](#docs_ci-cd_03-continuous-deployment) and [05. Rollbacks & E2E Tests](#docs_ci-cd_05-rollbacks-and-e2e-tests).
- **[Git · Index](#docs_git_index)** — the four-places model, commits and staging, remotes, branches and worktrees, merge conflicts, and reviews. The artifact strategy that keeps 450 trace summaries tracked and 36 MB of raw traces ignored starts in [01. Version Control & GitHub](#docs_git_01-version-control-and-github).

From here, go to [01. System Design of Invariant](#docs_invariant-architecture_01-system-design) for the first full mapping, or jump straight to the [master synthesis](#docs_invariant-architecture_index) if you want the one-screen scorecard first.

---

<details>
<summary>Hard Grill Q&A — 8 brutal Staff-engineer questions</summary>

**Q1. You serve a 3.4 MiB JavaScript bundle on every page load. Why is that not a scaling bug?**

**A.** At this scale it is a deliberate trade: one upfront fetch, zero per-guide network calls, and a reader who can browse offline from a warm cache. It becomes a bug at the point where transfer cost dominates first paint on the median connection or the bundle outgrows what a single CDN object should carry. The remediation chapter sets that threshold explicitly and shards the bundle rather than guessing.

**Q2. The same folder is "fully interactive" on one host and "read-only" on another. Is that two deployments to keep in sync?**

**A.** No. Both hosts publish the same generated `docs/` directory. The only difference is whether the host also runs `api/`. That is why there is no host-specific build flag — the same-origin relative paths decide at runtime, and the failure paths are caught and painted intentionally.

**Q3. Why relative `/api/*` paths instead of a configurable `API_BASE_URL` per environment?**

**A.** Because a configurable base means a build-time decision, a CORS surface, and a class of "works locally, breaks in preview" bugs. With relative paths, preview deploys, production, and local `file://` previews all get correct behavior from the same code: the functions are wherever the document came from, or nowhere.

**Q4. The chat is "free" because retrieval is in-process. What is the hidden cost?**

**A.** The 3.4 MiB `guide-index.json` must be shipped into the function bundle — `vercel.json` declares it as an `includeFiles` for `api/chat.mjs` — and the whole index is read into memory on cold start. We trade a network round trip and a vector service bill for cold-start latency and memory. That is the right trade at 217 guides and would be the wrong one at 4,000.

**Q5. Dry-run animates authored tables, not raw execution traces. Isn't that theater?**

**A.** It would be theater without the V9 verdict. A build-time predicate checks each authored Level 3 table against the trace the code actually produced and publishes the verdict in `docs/traces/index.json`. Today 144 guides agree, 0 disagree, 6 are uncomparable. The browser replays a table that has been machine-checked; the 35 MiB raw corpus stays off the static ship for bandwidth reasons, not because it is untrustworthy.

**Q6. Why require GitHub login to run code on five problems?**

**A.** Because the judge executes untrusted code in a sandbox on our infrastructure, and a per-user identity is the cheapest durable abuse control we have. The honest gap is that the rate limiter is an in-process `Map`, so it resets on cold start and does not hold across instances — documented, not hidden.

**Q7. You say sessions are stateless, then claim instant global revocation. How do those coexist?**

**A.** The cookie carries its own signed identity, so there is no server row to delete. `SESSION_EPOCH` is folded into the signed payload check: bump the epoch and every cookie minted under the old value fails validation on the next request. Revocation becomes a config change, not a database migration.

**Q8. If the layout is this clean, what is actually unfinished?**

**A.** Plenty, and the handbook names each one. The circuit breaker and Groq fallback exist as code but are not called from the chat route; the semantic cache is an in-memory map with a hardcoded corpus hash; the judge is five problems; tracing writes to stdout with half its record fields empty. The architecture is sound; several wires are not connected. Chapter 06 is the blueprint for connecting them.

</details>

---

## Chapter Navigation

- **Previous:** [One-Shot Master Synthesis](#docs_invariant-architecture_index)
- **Next:** [01. System Design of Invariant](#docs_invariant-architecture_01-system-design)
