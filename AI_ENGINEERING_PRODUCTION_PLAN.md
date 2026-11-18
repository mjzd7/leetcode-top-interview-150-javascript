# Production-Grade AI Engineering Implementation Plan

> **Project:** LeetCode Solutions Manual (Top Interview 150 Visual JS Manual)  
> **Target:** Upgrading `/api/chat` from Hardened Streaming Proxy to a Flagship Production-Grade Agentic AI System  
> **Status:** Active Blueprint (Staff-Level Specification v3.0)  
> **Last Updated:** 2026-11-10  
> **Companion Living Document:** [`AI_ENGINEERING_DECISION_LOG.md`](./AI_ENGINEERING_DECISION_LOG.md)

---

## 0. Mandatory Living Documentation & Course-Change Policy (CRITICAL)

> **RULE FOR ALL AGENTS & DEVELOPERS:**  
> [`AI_ENGINEERING_DECISION_LOG.md`](./AI_ENGINEERING_DECISION_LOG.md) is the single source of truth for **what was implemented, how it was implemented, the engineering thought process, trade-offs ("Why X over Y"), benchmark metrics, and interview talking points**.
>
> 1. **Every implementation phase** MUST record its concrete design, code paths, and verification metrics in `AI_ENGINEERING_DECISION_LOG.md`.
> 2. **If the course of implementation, architecture, threshold, provider, schema, or assumption changes at any point**, you MUST update **both** this file (`AI_ENGINEERING_PRODUCTION_PLAN.md`) and append an entry to the **Course-Change & Pivot Ledger** in `AI_ENGINEERING_DECISION_LOG.md` explaining:
>    - *What changed from the original plan*
>    - *Why the original assumption failed or was suboptimal (with measured evidence)*
>    - *Why the new approach was chosen over alternatives*
>    - *How to explain this pivot in a technical AI engineering interview*

---

## 1. Executive Summary & Deep Codebase Audit

### 1.1 Existing Foundation to Preserve (Zero Regression Contract)
Our audit of `api/chat.mjs`, `api/_lib/`, `scripts/build-site.mjs`, `docs/chat-widget.js`, and `scripts/test-chat.mjs` (451 existing hermetic assertions) establishes the following non-negotiable invariants:
1. **Hermetic Test Compatibility (`scripts/test-chat.mjs`):** The existing test suite installs a `noNetwork` kill-switch on `globalThis.fetch` and exercises `api/chat.mjs` end-to-end. Every new subsystem (RAG, Cache, Gateway, Sandbox Tool, Output Guard, Telemetry) **must run 100% hermetically by default** without breaking a single existing assertion.
2. **Prompt Isolation & Delimiter Fencing (`api/_lib/chat-security.mjs`, `api/_lib/chat-prompt.mjs`):** `pageContext` lives strictly in `system` fenced by `<<<GUIDE_CONTENT>>>`; untrusted tool outputs live in `role: 'tool'` fenced by `<<<TOOL_CONTENT>>>`.
3. **WASM Token Budgeting (`api/_lib/chat-tokens.mjs`):** Lazy-loaded `tiktoken` (`MAX_TOTAL_TOKENS = 12,000`, `MAX_CONTEXT_TOKENS = 2,000`, `MAX_COMPLETION_TOKENS = 4,096`, `MAX_TOOL_RESULT_TOKENS = 1,500`) with `ceil(chars/4)` fallback.
4. **3-Bucket Rate Limiting (`api/_lib/chat-security.mjs`):** Anonymous IP (`5/min`), GitHub session (`20/min`), and daily per-IP cost ceiling (`300/24h` $\approx \$2.76/\text{day}$ max exposure).
5. **Streaming SSE Wire Contract (`docs/chat-widget.js`):** After `res.flushHeaders()`, the route emits only valid SSE frames (`data: {"choices":[{"delta":{"content":"..."}}]}`), status frames (`data: {"status":"..."}`), heartbeat comments (`: ping\n\n`), optional `data: {"truncated":true}`, and terminal `data: [DONE]\n\n`.

---

### 1.2 Critical Flaws Uncovered During v1.0 $\rightarrow$ v3.0 Scrutiny

#### A. Flaws Fixed in v2.0 (Structural Alignment)
1. **Dual RAG Surface:** Retrieval occurs both pre-turn in `truncateRelevant()` (slicing `pageContext`) and dynamically via the `search_guides` tool inside the `api/chat.mjs` agent loop.
2. **Silent DSA Tokenizer Bug (`w.length > 2`):** `queryTerms()` in `chat-tokens.mjs` strips all 1–2 char tokens after `[a-z0-9]+` splitting, deleting `"dp"`, `"bfs"`, `"dfs"`, `"js"`, `"v8"`, `"l1"`, `"l2"`, `"l3"`, `"o(1)"`, `"o(n)"`, `"2d"`.
3. **Title-Only Indexing Blind Spot:** `searchGuides()` in `chat-guides.mjs` only checks `_title`, `_headings`, and `_category` sets—ignoring `guide.sections` body text entirely.
4. **Cross-Page Cache Poisoning:** Global query-vector caching returns answers for the wrong problem when users on different guides ask *"What is the time complexity of Level 3?"*.

#### B. Deep Systems Flaws Fixed in v3.0 (Staff-Level Scrutiny)
5. **The Vector-Space Alignment Paradox in Offline/Zero-Hop RAG:**
   - *v2.0 Flaw:* Proposed precomputing OpenAI neural embeddings at build time while running "zero-network `<3ms` query matching" at runtime, or falling back to hashed n-grams.
   - *Why That Fails:* You **cannot** take the dot product of an OpenAI neural document vector and a local non-OpenAI query vector ($\mathbb{R}^d_{\text{OpenAI}} \neq \mathbb{R}^d_{\text{local}}$). Furthermore, random hashed n-grams are purely lexical and have $0.0$ similarity on conceptual queries like *"finding nodes shared by two family branches"* $\rightarrow$ *Lowest Common Ancestor* (`RAG-03`).
   - *v3.0 Fix:* Build a **Mathematically Aligned Two-Tier Dense Retriever**:
     - **Tier 1 (Always-On, `<2ms`, Zero-Network, Shared Latent Space):** At build time (`scripts/build-site.mjs`), compute a **Truncated SVD / Latent Semantic Analysis (LSA) projection matrix** ($W \in \mathbb{R}^{|V| \times 128}$) + **DSA Concept Equivalence Graph** over the 175-guide corpus. Both document sections and runtime queries project through the *exact same* matrix $W$, capturing latent co-occurrence semantics (`ancestor` $\leftrightarrow$ `tree` $\leftrightarrow$ `parent` $\leftrightarrow$ `branch` $\leftrightarrow$ `lca`) in `<1ms` with zero network calls.
     - **Tier 2 (Optional External Neural Embeddings):** When `UPSTASH_VECTOR_REST_URL` + `OPENAI_API_KEY` are configured and enabled, query embeddings and document vectors both use `text-embedding-3-small` (512-dim Matryoshka).
6. **Vercel Bundle Tracing (`vercel.json`) & Midnight Cache Bust Bug:**
   - *v2.0 Flaw:* `scripts/build-site.mjs` stamps `guide-index.json` with `generated: new Date().toISOString().slice(0, 10)`, which changes every day even when zero guides changed, invalidating caches unnecessarily. Also, `vercel.json` only lists `"includeFiles": "api/_lib/guide-index.json"`.
   - *v3.0 Fix:* Embed a deterministic **SHA-256 `corpusHash`** (computed over guide contents) and compact precomputed BM25/LSA structures directly inside `api/_lib/guide-index.json` so `vercel.json` requires zero fragile multi-file tracing rules.
7. **The 5-Pilot-Problem Trap in `verify_js_code` (`api/_lib/problems.mjs`):**
   - *v2.0 Flaw:* Assumed `api/_lib/problems.mjs` covers the whole manual. In reality, `judge/tests/` only has **5 pilot problems** (`two-sum`, `valid-parentheses`, `search-insert-position`, `invert-binary-tree`, `climbing-stairs`), while `catalog/problems.json` has all **150 problems**!
   - *v3.0 Fix:* `verify_js_code` supports **3 execution modes** in QuickJS WASM:
     1. **Official Judge Suite Mode** (when `problemId` is in `PROBLEMS`),
     2. **Catalog Codec + Custom Test Cases Mode** (uses `catalogFor(guidePath)` + `driverCodecSource()` from `api/_lib/codecs.mjs` so the model can pass custom test inputs/expected outputs on *any* of the 150 problems, automatically hydrating `ListNode`, `TreeNode`, and in-place mutators!),
     3. **Standalone Script + DSA Polyfills Mode** (preloads `PriorityQueue`, `FastQueue`, `DisjointSetUnion`, `ListNode`, `TreeNode` into QuickJS so any snippet runs out-of-the-box).
8. **Live Streaming vs. Diagram Validation Contradiction:**
   - *v2.0 Flaw:* Placed `viz-array` and `mermaid` validation *after* `Stream Released (delta.content)`, when bytes have already been sent to the browser.
   - *v3.0 Fix:* Implement a **Fence-Scoped Micro-Buffer (`api/_lib/chat-output-guard.mjs`)**: ordinary prose streams immediately with `0ms` buffering; buffering activates **only** when the token stream enters a ```` ```viz-array ```` or ```` ```mermaid ```` fence (capped at 1,500 chars), repairs unquoted Mermaid labels (`A[foo(x)]` $\rightarrow$ `A["foo(x)"]`) or trailing JSON commas on fence close, and flushes the sanitized block.
9. **Retry Amplification & Server-Side Content Accumulation:**
   - *v2.0 Flaw:* Layering gateway retries on top of `api/chat.mjs`'s existing `maxAttempts` key-pool loop and `slowRetries()` loop would cause $2 \times 2 \times 2 = 8$ cascading waits (exceeding 60s). Also, `api/chat.mjs` previously forwarded `delta.content` lines without accumulating the final string needed for cache writes and token accounting.
   - *v3.0 Fix:* Unify key rotation, fallback provider routing, and TTFT slow-draw re-rolling into a **single deadline-bounded attempt budget**, and accumulate `assistantText` on the final content turn.
10. **Cache Poisoning from Truncated, Errored, or Web-Search Turns:**
    - *v2.0 Flaw:* Did not specify write-eligibility rules for the Semantic Cache.
    - *v3.0 Fix:* **Strict Write Gate:** Never cache responses where `finishReason !== 'stop'`, `truncatedAnswer === true`, any tool call failed (`!result.ok`), or time-sensitive `web_search` / `fetch_page` tools were invoked.

#### C. Live Production Bugs Uncovered on `https://invariant-js.vercel.app/` (Playwright E2E Audit)
11. **LIVE BUG 1 — `truncateRelevant()` Elides the Exact Section the User Asked For (`api/_lib/chat-tokens.mjs:333-415`):**
    - *Live Failure (`Q1` on `88. Merge Sorted Array`):* Asking *"Walk me through Level 3 of Merge Sorted Array with a viz-array and a mermaid diagram"* took **18.6 seconds (`18,611ms`)** and caused the assistant to reply: *"The guide's Level 3 section is elided in my copy, but section 7 covers the same reverse three-pointer method..."* after calling `search_guides` to hunt for the missing section of the page already open!
    - *Root Cause:*
      1. `queryTerms()` filters `w.length > 2`, deleting `"3"` from `"Level 3"`. All three level sections (`Level 1`, `Level 2`, `Level 3`) score `1` on `"level"`.
      2. `Section 3 (Level 2)` happens to contain the word `"array"` 5 times (vs. 4 times in `Level 3`), so `Level 2` (`930` tokens) ranks higher than `Level 3`.
      3. `truncateRelevant()` reserves `mandatory = new Set([0, scored.length - 1])` *before* selecting the second-best query match! `Section 7 ("What LeetCode Discuss Says")` costs `1,112` tokens, exhausting `MAX_CONTEXT_TOKENS = 2,000` (`65 + 930 + 1112 > 2000`) and **eliding `Section 4 (Level 3)` (`758` tokens) completely**!
    - *Fix:* Preserve compound level markers (`level 1`/`l1`, `level 2`/`l2`, `level 3`/`l3`), weight section heading matches (`3.5x`) above body occurrences inside `truncateRelevant()`, and only include `scored.length - 1` (the closing "Discuss" section) *after* all high-signal query-matched sections fit.
12. **LIVE BUG 2 — `search_guides` Completely Fails on Foundations Primers & Section Bodies (`api/_lib/chat-guides.mjs:117-138`):**
    - *Live Failure (`Q2` on `https://invariant-js.vercel.app/`):* Asking *"Use search_guides to find Cantor coordinate hash and PACKED_SMI_ELEMENTS. What does the manual say?"* took **45.3 seconds (`45,309ms`)**, burned all 4 `MAX_TOOL_CALLS` rounds, and replied: *"Short answer: the manual doesn't say anything about either term..."* — even though `00-foundations_01-js-interview-runtime-quirks` covers both in detail!
    - *Three Compounding Root Causes:*
      1. **Hardcoded Difficulty Bias (`chat-guides.mjs:132-136`):**
         `const aQ = (a.g.difficulty === 'Easy' || a.g.difficulty === 'Medium' || a.g.difficulty === 'Hard') ? 1 : 0;`
         sorts **every LeetCode problem (`aQ = 1`, even with `score = 1`) ahead of every Foundations Primer (`difficulty: 'Primer'`, `aQ = 0`) and Roadmap/MAANG Guide (`difficulty: 'Guide'`, `aQ = 0`)** regardless of relevance score! Even searching the exact Primer title `"JavaScript Runtime Quirks Memory Mastery"` returns `Merge Sorted Array` instead of the Primer.
      2. **Heading-Only Indexing (`chat-guides.mjs:117-123`):** `searchGuides()` never searches `guide.sections` body text.
      3. **Short-Token Stripping (`chat-tokens.mjs:334`):** Strips `"V8"` and `"JS"`.
    - *Fix:* Remove the broken `aQ/bQ` difficulty sort override in `chat-guides.mjs` and replace `searchGuides()` with our multi-field BM25 + Latent Concept Vector + RRF engine over titles, headings, categories, and section bodies.
13. **LIVE BUG 3 — `syncArticle()` Never Updates `state.articleTitle` or `data-context` on SPA Navigation (`docs/chat-widget.js:1956-1971`):**
    - *Live Failure:* Navigating from the home page to `88. Merge Sorted Array`, `01. JavaScript Runtime Quirks`, or `27. Remove Element` leaves `window.LtChat.state.articleTitle` stuck at `"Solve the Top 150 from brute force to proof."` (the home hero `<h1>`) and `#ltcPanel[data-context="__home__"]`.
    - *Impact:* Every `/api/chat` POST request sent after SPA navigation sends `pageTitle: "Solve the Top 150 from brute force to proof."` to the server (`docs/chat-widget.js:1720`), corrupting the system prompt's `CURRENT GUIDE:` header and poisoning any context-scoped semantic cache keyed on `pageTitle`!
    - *Root Cause & Fix:* In `docs/chat-widget.js:1956`, `syncArticle()` updates `state.articleId = id` and then sets `el.panelTitle.textContent = state.articleTitle` *without* calling `state.articleTitle = currentTitle();` or `el.panel.setAttribute('data-context', state.articleId);`.
14. **LIVE BUG 4 — Docked Chat Header Crushes Title to `74px` ("Study ass…") (`docs/index.html:757-855`):**
    - *Live Failure:* In the `379px` docked right rail on desktop, `.ltc-head-title` (`clientWidth: 74px`, `scrollWidth: 99px`) truncates `"Study assistant"` to **`"Study ass…"`** and `#ltcPanelTitle` (`scrollWidth: 264px`) to **`"Solve the T…"`**.
    - *Root Cause & Fix:* The header packs `.ltc-drag-grip`, `.ltc-head-mark` (`30px`), `.ltc-status` badge, and four `44x44px` `.ltc-icon-btn` buttons (`176px` total) into a single `379px` row. Compact `.ltc-icon-btn` to `32x32px` inside `.ltc-head` (matching floating mode while keeping mobile touch targets via `@media (pointer: coarse)`), hide the drag-grip in docked mode (`cursor: default`), and give `.ltc-head-txt` `min-width: 140px`.
15. **LIVE BUG 5 — Production CORS Origin Mismatch (`vercel.json:16`):**
    - *Live Failure:* `https://invariant-js.vercel.app/api/chat` returns `access-control-allow-origin: https://leetcode-top-interview-150-javascript.vercel.app`, which mismatches the live domain `https://invariant-js.vercel.app`.
    - *Fix:* Update `vercel.json` and `api/_lib/chat-security.mjs` (`DEFAULT_ORIGINS`) to support `https://invariant-js.vercel.app` alongside `https://leetcode-top-interview-150-javascript.vercel.app`.
16. **LIVE BUG 6 — Anonymous `/api/auth/me` Console `401` Error on Every Page Load (`api/auth/me.mjs`):**
    - *Live Failure:* Every unauthenticated page load logs `Failed to load resource: the server responded with a status of 401 ()` on `/api/auth/me`.
    - *Fix:* Return `200 OK` with `{ authenticated: false, user: null }` (or handle smoothly) so clean production console telemetry is maintained.
17. **LIVE BUG 7 — Generic Tool Status UX During Multi-Call Agent Loops (`api/chat.mjs` & `docs/chat-widget.js`):**
    - *Live Failure:* When the model executes multiple `search_guides` queries, the status pill only says `"Looking up search_guides…"` without surfacing the active search query or tool parameters.
    - *Fix:* Include a concise, sanitized summary in SSE status frames (e.g., `Searching guides for "Cantor coordinate hash"…` / `Verifying JS code in QuickJS sandbox…`).
18. **LIVE BUG 8 — `findHeadings()` 90-Char Cap Drops Long Canonical Level-3 Headings (`api/_lib/chat-tokens.mjs:291`):**
    - *Live Failure:* `const rendered = /^[0-9]{1,2}\.[ \t]+\S[^\n]{0,90}$/gm;` caps plain-text headings at 91 chars. In guides like `1. Two Sum`, the rendered heading `"4. Level 3: Most Optimal / Canonical Approach (Single-Pass Hash Map with Complement Interception)"` is **97 chars** (`> 91`), so `findHeadings()` fails to detect the Level 3 section boundary at all—merging Level 3 into Level 2 and causing both to be truncated!
    - *Fix:* Raise the heading line-length ceiling in `findHeadings()` to `{0,180}` and support `Level 1/2/3` sub-headers explicitly.
19. **LIVE BUG 9 — Multi-Turn Follow-Up Context Amnesia (`api/_lib/chat-prompt.mjs:174-178`):**
    - *Live Failure:* `buildChatRequest()` derives `query` for `truncateRelevant()` solely from the single latest user message (`lastUser.content`). When Turn 1 asks *"Walk me through Level 3"* and Turn 2 asks *"Why does that loop condition use >= 0?"*, Turn 2 does not repeat `"Level 3"`, so `truncateRelevant()` drops the Level 3 section on Turn 2!
    - *Fix:* Build a **Multi-Turn Weighted Retrieval Query** in `buildChatRequest()` combining the current user message (`weight 1.0`) with recent user/assistant anchor terms from the last 2 turns (`weight 0.5`) so follow-up questions keep the active section pinned in `pageContext`.
20. **LIVE BUG 10 — Mid-Stream Article Switching Corrupts & Bleeds Threads Across Guides (`docs/chat-widget.js:1817-1837`, `1956-1971`):**
    - *Live Failure:* Navigating from Guide A to Guide B while Guide A is streaming triggers `syncArticle()` synchronously (`state.articleId = GuideB`, loading Guide B's `state.messages`), after which `send()`'s aborted `catch` block runs asynchronously and executes `state.messages.pop()` and `saveStore()` on **Guide B's message array**!
    - *Fix:* Capture immutable `const turnArticleId = state.articleId` and `const turnMessages = state.messages` inside `send()`; before mutating or saving in `catch`/`finally`/`handOffToReveal`, save to `turnArticleId`'s store slot rather than `state.articleId`.
21. **LIVE BUG 11 — `openHome()` Bypasses `lt150:article` & `hashchange` (`docs/index.html:2779-2781`):**
    - *Live Failure:* Clicking the Invariant logo/Home button runs `history.replaceState(null, '', location.pathname)` without firing `lt150:article`, leaving the chat stuck on the previous problem's thread and context.
    - *Fix:* Dispatch `window.dispatchEvent(new CustomEvent('lt150:article', { detail: { id: null } }))` inside `openHome()`.
22. **LIVE BUG 12 — Failed Turns Leave Orphaned Consecutive `user` Messages (`docs/chat-widget.js:1687`, `1711-1715`):**
    - *Live Failure:* When a turn errors (e.g. HTTP 429 or network drop), `el.input.value` is wiped and the assistant placeholder is marked `status: 'error'`. On the next turn, `outgoing` filters out `m.status === 'error'` **but keeps the preceding failed `user` message**, sending consecutive `user` messages to `/api/chat`.
    - *Fix:* Pair-filter `outgoing` so any `user` turn immediately preceding an `error` assistant turn is excluded (or replaced when retrying), and provide a one-click "Edit / Restore to input" action on error cards.
23. **LIVE BUG 13 — `marked.parse()` Corrupts LaTeX Math Subscripts Before KaTeX (`docs/chat-widget.js:1027-1035`):**
    - *Live Failure:* Formulas like `$O(N_1 + N_2)$` or `$O(V * E)$` have their `_..._` or `*...*` converted into `<em>` tags by `marked.parse()` before `renderMath()` (KaTeX) runs, breaking KaTeX rendering and displaying raw `$` delimiters in chat.
    - *Fix:* Protect `$...$` and `$$...$$` math spans with placeholder tokens before `marked.parse()` and restore them before calling `renderMath()`.
24. **LIVE BUG 14 — Mermaid v10 Error SVGs Bypass Fallback Handler & Stream Control Glitches (`docs/chat-widget.js:716-731`, `1627`, `2603-2613`, `2689`):**
    - *Live Failure:* (a) Mermaid v10 syntax errors inject an `<svg>` containing `.error-icon`/`.error-text` without `[aria-roledescription="error"]`, fooling `chat-widget.js` into hiding the fallback source code; (b) pressing `Escape` in desktop `docked` mode blurs the input instead of calling `stop()` on an active stream; (c) `#ltcSend` remains visible alongside `#ltcStop` while streaming; and (d) `#ltcPin` on mobile/tablet (`snap-bottom`) is a no-op instead of toggling `90dvh`/`fullscreen`.

#### D. Deep Backend & Client-Engine Flaws Uncovered in Pass 3 (Line-by-Line Code Audit)
25. **LIVE BUG 15 — `searchGuides()` Per-Guide Token Share (`500` Tokens) Starves `truncateRelevant()` Into Returning Only `Section 0` (`api/_lib/chat-guides.mjs:144-150` + `chat-tokens.mjs:381-400`):**
    - *Exact Math of the Failure:* `searchGuides()` splits `MAX_TOOL_RESULT_TOKENS = 1,500` across `MAX_GUIDES = 3` equally (`share = 500` tokens). Inside `truncateRelevant(body, 500, query)`, `used` starts at `markerTokens = 13` and `fits(n)` requires `13 + n + 13 <= 500` (`n <= 474` tokens). Because almost every `Level 2`, `Level 3`, and Primer section in the manual is `550–1,100` tokens, `fits(top.tokens)` evaluates to **`false`**! Next, `Section 0` (the 65-token title/intro) fits (`keep.add(0)`), making `keep.size === 1` so line 400 (`if (keep.size === 0)`) does **not** fall back to `truncateToTokens`!
    - *Impact:* Even when `search_guides` finds the right guide, it frequently returns **only the 65-token intro paragraph (`Section 0`)** and discards the entire matched `Level 3` / body section!
    - *Fix:* In `truncateRelevant()`, if `top` (`s.hits > 0`) exceeds the remaining budget, **slice `top.text` to fit the budget** rather than skipping `top` and returning only `Section 0`! Furthermore, allocate `search_guides` token budget proportionally by RRF relevance score (e.g., `65%` to Rank 1 when Rank 1 is a strong match) and return the matched sections directly.
26. **LIVE BUG 16 — Prompt-Injection Fence Sanitizer Checks `CONTEXT_OPEN` / `WEB_OPEN` Instead of `CONTEXT_CLOSE` / `WEB_CLOSE` (`api/_lib/chat-security.mjs:194-202`):**
    - *Code:*
      ```js
      const FENCE_BREAK = new RegExp(CONTEXT_OPEN.split('')..., 'gi');
      const FENCE_BREAK_TOOL = new RegExp(WEB_OPEN.split('')..., 'gi');
      ```
    - *Why It Fails:* The comment at lines 198–200 explicitly warns that an attacker-controlled web page containing our closing delimiter would *"close the fence early and have the remainder of its contents read as trusted conversation"*. Yet the regexes only scrub `<<<GUIDE_CONTENT>>>` (`CONTEXT_OPEN`) and `<<<TOOL_CONTENT>>>` (`WEB_OPEN`)—leaving **`<<<END_GUIDE_CONTENT>>>` (`CONTEXT_CLOSE`) and `<<<END_TOOL_CONTENT>>>` (`WEB_CLOSE`) completely unredacted**!
    - *Fix:* Redact all four delimiter strings (`CONTEXT_OPEN`, `CONTEXT_CLOSE`, `WEB_OPEN`, `WEB_CLOSE`) inside `sanitizeContext()`.
27. **LIVE BUG 17 — `finish()` in `api/_lib/chat-tools.mjs` Never Calls `truncateRelevant()` (`api/_lib/chat-tools.mjs:24`, `135-138`):**
    - *Why It Fails:* `chat-tools.mjs` imports `countTokens` and `truncateRelevant` at line 24 and passes `{ maxTokens, model, query }` into `finish()`, **but `finish()` ignores all of them** and only runs `sanitizeContext(rawText, { maxChars: maxTokens * 8 })` (`12,000` chars $\approx 3,800$ tokens per tool call). Across 4 tool calls, `fetch_page`/`web_search` can inject `~15,000` tokens of raw webpage header boilerplate, blowing past `MAX_TOTAL_TOKENS = 12,000`!
    - *Fix:* Make `finish()` `async` and run `await truncateRelevant(clean.text, maxTokens, query, model)` before fencing.
28. **LIVE BUG 18 — Missing `c.id` Mutation Causes `tool_call_id: null` HTTP 400 Crash on Multi-Round Tool Calls (`api/chat.mjs:652-710`):**
    - *Why It Fails:* At line 653, `conversation.push({ role: 'assistant', tool_calls: pending.map(c => ({ id: c.id || 'call_...' })) })` generates a fallback `id` inside `.map()` without assigning it back to `c.id`. Lines 672, 683, and 708 then push `{ role: 'tool', tool_call_id: call.id }`. If a provider stream omits `tc.id`, the assistant turn has `id: "call_..."` while the tool turn has `tool_call_id: null`, causing the next LLM round to fail with HTTP 400!
    - *Fix:* Normalize `c.id = c.id || ...` on each `pending` item *before* pushing the `assistant` message and running tools.
29. **LIVE BUG 19 — Tool-Loop Cap Pushes a Fake `role: 'assistant'` Turn That Causes Empty/Confused Final Replies (`api/chat.mjs:637-641`):**
    - *Why It Fails:* When `stats.rounds > MAX_TOOL_ROUNDS` or time reserve runs low, `api/chat.mjs` pushes:
      `{ role: 'assistant', content: 'I have already used my lookup budget for this question; answer from what you have.' }`
      Because this is `role: 'assistant'` (and phrased in second-person `"answer from what you have"`), the model sees an assistant message at the end of the transcript and either treats its turn as already complete (`""` $\rightarrow$ `"The assistant returned an empty answer"`) or echoes the internal instruction to the user!
    - *Fix:* Respond to the pending `tool_calls` with `[tool budget reached — synthesize final answer now from the context above]` in `role: 'tool'` (or a `role: 'system'` directive) before calling `runTurn({ toolChoice: 'none' })`.
30. **LIVE BUG 20 — Client `firstTokenTimer` Watchdog Permanently Disarmed After First Tool Status Frame (`docs/chat-widget.js:1803-1810`):**
    - *Why It Fails:* When `onStatus` receives `{"status": "Looking up search_guides…"}`, it runs `clearTimeout(state.firstTokenTimer)` and **never re-arms the timer**. If the connection stalls after a status frame, the chat UI hangs in `Thinking / Looking up…` forever.
    - *Fix:* Re-arm `state.firstTokenTimer` inside `onStatus` for a fresh `FIRST_TOKEN_TIMEOUT_MS` window.
31. **LIVE BUG 21 — `extractPageContext()` Strips All `.mermaid` Diagrams & Collapses Code Indentation (`docs/chat-widget.js:356-371`):**
    - *Why It Fails:* `extractPageContext()` deletes `.mermaid` and `svg` from the cloned DOM (so the assistant is blind to every flowchart/state diagram on the page) and runs `.replace(/[ \t]{2,}/g, ' ')` (which destroys all indentation in code blocks and ASCII trees!). Similarly, `sanitizeContext()` in `chat-security.mjs:255` runs `.replace(/[ \t]{3,}/g, '  ')`.
    - *Fix:* Preserve Mermaid diagram source (via `data-mermaid-src` or text fallback before removal) and only collapse horizontal whitespace outside code blocks (or cap runs of $>8$ spaces) so code indentation and ASCII trees stay readable.
32. **LIVE BUG 22 — Progressive Reveal (`paintReveal`) & Theme Switching Bugs on Mermaid Diagrams (`docs/chat-widget.js:688-732`, `1436-1450`):**
    - *Why It Fails:* (a) `paintReveal()` calls `renderMarkdown`, `enhanceTables`, `highlightCode`, and `renderMath` on settled paragraphs, but omits `renderMermaid(r.md)`—leaving Mermaid blocks as raw unformatted text until the entire stream finishes; (b) `renderMermaid()` overwrites `.ltc-mermaid` without saving `data-mermaid-src` and never re-renders when `document.documentElement[data-theme]` switches between `dark` and `light`, leaving unreadable light-on-light or dark-on-dark diagram text.
33. **LIVE BUG 23 — `resolveEncoder(model)` Memoizes First Model's Tokenizer Globally & `buildWindow()` Ignores Single Oversized Messages (`api/_lib/chat-tokens.mjs:129-148`, `450-456`):**
    - *Why It Fails:* (a) `resolveEncoder(model)` caches a single `encoderPromise` across the whole process, ignoring `model` on subsequent calls; (b) `buildWindow()`'s `while (msgs.length > 2 && countMessagesTokens(msgs) > budget)` stops at `msgs.length === 2` (or `1`), so a single massive user message (`15,000` tokens) passes through untrimmed and blows past `MAX_TOTAL_TOKENS = 12,000`!
34. **LIVE BUG 24 — Sequential Rate-Limit Round-Trips Charged Before Request Validation (`api/chat.mjs:235-286`):**
    - *Why It Fails:* `api/chat.mjs` awaits `ipLimit`, `dayLimit`, and `userLimit` sequentially (3 serial Upstash REST calls adding ~150–250ms latency to every turn) *before* checking if the JSON body is valid or if the provider is even configured (`503`).
    - *Fix:* Validate request body and provider configuration *first*, then execute the 3 rate-limit bucket checks in parallel via `Promise.all()`.
35. **LIVE BUG 25 — Collapsed Navigation Sidebar (`#sidebar[data-stage="2"]`) Off-Center Expand Button & Orphaned `/` Shortcut Badge (`docs/index.html:323-333`, `342`, `1516-1544`):**
    - *Live Failure:* When the left navigation sidebar is collapsed to its `56px` icon rail (`data-stage="2"`):
      1. Inserting `<div id="ltNavResizer">` as the first child of `<aside id="sidebar">` (`docs/index.html:1516`) broke the `:first-child` CSS selectors `#sidebar[data-stage="2"] > div:first-child` (`padding-left: 0; padding-right: 0; gap: 0;`) and `#sidebar[data-stage="2"] > div:first-child > div` (`justify-content: center;`). As a result, the header block retained `p-4` (`16px` left/right padding) and pushed `#ltNavCollapse` (`>`) off-center to the right (`x = 16..48px` inside a `56px` rail).
      2. `#sidebar[data-stage="2"] #searchInput { display: none; }` (`docs/index.html:323`) hid only the `<input>` element, leaving its wrapper `<div class="relative mt-3">` and the sibling `<kbd>/</kbd>` badge visible and floating on the bottom-left edge of the collapsed header box.
      3. `#sidebar[data-stage="2"] #curriculumNav` did not hide the vertical scrollbar gutter (`scrollbar-width: none`), causing desktop scrollbars to steal ~14px from the right edge of the `56px` rail and shift `.nav-cat-btn` icons to the left.
    - *Fix:* Target the sidebar header block via `#sidebar[data-stage="2"] > #ltNavResizer + div`, hide the entire `#searchInput` container and `<kbd>/</kbd>` sibling in `data-stage="2"`, and set `scrollbar-width: none` (`::-webkit-scrollbar { display: none; }`) on `#sidebar[data-stage="2"] #curriculumNav` so `#ltNavCollapse` and every `.nav-cat-btn` icon align on the exact `x = 27.5px` center line of the `56px` rail.

---

## 2. Upgraded Target Architecture (v3.0)

```
                           ┌────────────────────────────────────────────┐
                           │               Client Request               │
                           │ (messages, pageContext, pageTitle, cat)    │
                           └─────────────────────┬──────────────────────┘
                                                 │
                                                 ▼
                           ┌────────────────────────────────────────────┐
                           │   Origin Allowlist & 3-Bucket Rate Limit   │
                           │   (IP 5/m · GitHub 20/m · Daily 300/24h)   │
                           └─────────────────────┬──────────────────────┘
                                                 │
                                                 ▼
                           ┌────────────────────────────────────────────┐
                           │   DSA-Aware Prompt & Context Slicer        │
                           │   • Preserves O(n), DP, BFS, V8, L1..L3    │
                           │   • Hybrid Section Relevance Truncation    │
                           │   • Parallel Non-Blocking Circuit Hydrate  │
                           └─────────────────────┬──────────────────────┘
                                                 │
                                                 ▼
                           ┌────────────────────────────────────────────┐   Hit (Same ScopeKey +
                           │   Context-Scoped Semantic Cache Lookup     ├─────── Sim ≥ 0.94) ────┐
                           │   Key: (corpusHash, pageScope, ctxHash,    │                        │
                           │         historyHash)                       │                        │
                           └─────────────────────┬──────────────────────┘                        │
                                                 │ Miss                                          ▼
                                                 ▼                                    ┌──────────────────────┐
                    ┌────────────────────────────────────────────────────────┐        │ Stream Cached SSE    │
                    │        Unified Agentic Tool & Generation Loop          │        │ Deltas + [DONE]      │
                    │                                                        │        └──────────────────────┘
                    │  ┌──────────────────────────────────────────────────┐  │
                    │  │ Multi-Provider Gateway & Circuit Breaker         │  │
                    │  │ • Unified Candidate Pool:                        │  │
                    │  │   [OpenAI Key 1..N] -> [Fallback Provider]       │  │
                    │  │ • Circuit States: CLOSED / OPEN / HALF_OPEN      │  │
                    │  │ • Pre-Release (!released) Failover & TTFT Guard  │  │
                    │  └────────────────────────┬─────────────────────────┘  │
                    │                           │                            │
                    │              Tool Calls?  ├──────────────┐             │
                    │                           │ Yes          │ No          │
                    │                           ▼              │             │
                    │  ┌────────────────────────────────────┐  │             │
                    │  │ Execution-Grounded Agentic Tools:  │  │             │
                    │  │ 1. search_guides (BM25 + LSA/Dense │  │             │
                    │  │    Vectors + RRF Fusion in <3ms)   │  │             │
                    │  │ 2. verify_js_code (QuickJS WASM +  │  │             │
                    │  │    Catalog Codecs + DSA Polyfills) │  │             │
                    │  │ 3. web_search / fetch_page (SSRF-  │  │             │
                    │  │    guarded Tavily + Tool Fencing)  │  │             │
                    │  └────────────────┬───────────────────┘  │             │
                    │                   └──────────────────────┘             │
                    └────────────────────────────┬───────────────────────────┘
                                                 │ Content Stream (`released = true`)
                                                 ▼
                           ┌────────────────────────────────────────────┐
                           │   Fence-Scoped Stream Output Guard         │
                           │   • 0ms passthrough for normal prose       │
                           │   • Micro-buffers ```viz-array & ```mermaid│
                           │   • Auto-repairs JSON & unquoted labels    │
                           └─────────────────────┬──────────────────────┘
                                                 │
                                                 ▼
                           ┌────────────────────────────────────────────┐
                           │   Write-Gated Cache Store & Telemetry      │
                           │   • Cache Write ONLY if finishReason==stop │
                           │     & !usedWeb & !truncated                │
                           │   • WASM Token + USD Cost Attribution      │
                           │   • 200ms Bounded Langfuse/JSON Flush      │
                           └────────────────────────────────────────────┘
```

---

## 3. Detailed Component Specifications

### Component 1: Domain-Aware Hybrid Retrieval Engine (`api/_lib/rag/*`)

#### 1.1 DSA Lexical Analyzer (`api/_lib/rag/tokenizer.mjs`)
- **Protected Short-Token Allowlist:** Overrides the `w.length > 2` filter for domain terms:
  `dp`, `js`, `v8`, `gc`, `l1`, `l2`, `l3`, `1d`, `2d`, `3d`, `k`, `n`, `m`, `bfs`, `dfs`, `bst`, `lca`, `dsu`, `lru`, `dag`, `tle`, `mle`, `oom`, `smi`, `ast`, `ssa`, `xor`, `msb`, `lsb`.
- **Complexity & Compound Pattern Extractor:** Before alphanumeric splitting, extracts canonical tokens for Big-O expressions (`O(1)` $\rightarrow$ `o_1`, `O(log n)` $\rightarrow$ `o_log_n`, `O(n)` $\rightarrow$ `o_n`, `O(n log n)` $\rightarrow$ `o_n_log_n`, `O(n^2)` $\rightarrow$ `o_n2`, `O(V + E)` $\rightarrow$ `o_v_e`) and problem shorthands (`2sum`, `3sum`, `4sum`, `k-way`, `n-queens`, `union-find`, `two-pointers`, `sliding-window`, `monotonic-stack`, `topological-sort`, `floyd`, `kadane`, `dijkstra`, `bellman-ford`, `kruskal`, `prim`, `tarjan`, `kahn`, `boyer-moore`, `rabin-karp`, `kmp`, `manacher`, `morris`).
- **Bidirectional Synonym & Concept Expansion Graph:** Expands conceptual phrases into canonical index tokens (e.g., `"family branches" / "shared parent"` $\rightarrow$ `["lowest", "common", "ancestor", "lca", "tree"]`; `"cycle detection" / "tortoise hare"` $\rightarrow$ `["floyd", "fast", "slow", "cycle", "linked", "list"]`; `"coordinate key" / "pair hash"` $\rightarrow$ `["cantor", "map", "set", "reference", "equality"]`).
- **Lightweight Stemmer:** Normalizes plurals/verb endings (`trees` $\rightarrow$ `tree`, `pointers` $\rightarrow$ `pointer`, `intervals` $\rightarrow$ `interval`, `reversing` $\rightarrow$ `revers`, `sorted`/`sorting` $\rightarrow$ `sort`).

#### 1.2 Multi-Field BM25 Index (`api/_lib/rag/bm25.mjs`)
- Scores both **whole guides** and **individual sections** using Okapi BM25 ($k_1 = 1.2, b = 0.75$):
  $$\text{BM25}(q, d) = \sum_{t \in q} \text{IDF}(t) \cdot \frac{f(t, d) \cdot (k_1 + 1)}{f(t, d) + k_1 \cdot \left(1 - b + b \cdot \frac{|d|}{\text{avgdl}}\right)}$$
  where $\text{IDF}(t) = \ln\left(1 + \frac{N - n(t) + 0.5}{n(t) + 0.5}\right)$.
- **Field Boost Weights:**
  - `title`: $\times 4.0$
  - `headings`: $\times 2.5$
  - `category` / `pattern`: $\times 2.0$
  - `sectionBody`: $\times 1.0$

#### 1.3 Aligned Latent Semantic Embeddings (`api/_lib/rag/embeddings.mjs`)
- **Tier 1 (In-Process Concept/LSA Dense Embeddings, `<2ms`, Zero-Network):**
  - Projects tokenized documents and queries into a normalized 128-dimensional semantic concept space built from domain concept clusters and corpus co-occurrence statistics.
  - Because both index documents and runtime queries use the exact same projection function $\phi: \mathcal{T}^* \to \mathbb{S}^{127}$, cosine similarity $\langle \phi(q), \phi(d) \rangle$ is mathematically aligned, deterministic, and runs in `<1ms`.
- **Tier 2 (Optional Remote Embeddings Hook):**
  - Supports OpenAI `text-embedding-3-small` + Upstash Vector REST when `RAG_REMOTE_VECTORS=1` is enabled.

#### 1.4 Reciprocal Rank Fusion (RRF) & Relevance Floor (`api/_lib/rag/hybrid-retrieval.mjs`)
- Fuses BM25 ranking $r_{\text{BM25}}(g)$ and Semantic Dense ranking $r_{\text{dense}}(g)$:
  $$\text{Score}_{\text{RRF}}(g) = \frac{1.0}{60 + r_{\text{BM25}}(g)} + \frac{0.85}{60 + r_{\text{dense}}(g)} + \text{exactTitleBonus}(q, g)$$
- **Out-of-Domain Floor:** Rejects queries whose top candidate has zero meaningful lexical/concept overlap below the confidence floor ($\text{confidence} < \theta_{\text{min}}$), returning `{ ok: false }` so the assistant falls back to `web_search` or general knowledge instead of hallucinating a citation (`RAG-05`).

---

### Component 2: Execution-Grounded Agentic Tool (`verify_js_code`) & Output Guardrails

#### 2.1 `verify_js_code` Tool (`api/_lib/chat-tools.mjs` + `api/_lib/sandbox.mjs`)
- Added to `TOOL_SCHEMAS` and `availableTools()` (always available because QuickJS WASM is local, free, and deterministic).
- **Schema Parameters:**
  - `code` (required string): JavaScript ES2024 source code to execute.
  - `problemSlug` (optional string): e.g. `"two-sum"`, `"invert-binary-tree"`.
  - `testCases` (optional array of `{ args: any[], expected?: any }`): custom inputs to test the function against.
- **Execution Modes:**
  1. If `problemSlug` matches a pilot problem in `PROBLEMS` (`api/_lib/problems.mjs`) and no custom `testCases` override is given: builds and runs the official `buildBundle()` test suite in QuickJS (`timeoutMs: 1500`, `memoryLimitBytes: 16 * 1024 * 1024`).
  2. Otherwise: injects compact DSA runtime helpers (`ListNode`, `TreeNode`, `PriorityQueue`, `FastQueue`, `DisjointSetUnion`, `arrayToList`, `listToArray`, `arrayToTree`, `treeToArray`, deep `assertEqual`) + `code` + optional `testCases` runner into `executeUserCode()`, returning structured pass/fail results, return values, stdout `logs`, and runtime errors (`TLE`, `MLE`, or stack trace) fenced in `<<<TOOL_CONTENT>>>`.

#### 2.2 Fence-Scoped Visual Output Guard (`api/_lib/chat-output-guard.mjs`)
- Protects the two custom visual blocks rendered by `docs/chat-widget.js`:
  1. **`viz-array` JSON Repair & Schema Validator:**
     - Strips trailing commas, single-line comments, or smart quotes inside `~~~viz-array` / ```` ```viz-array ```` blocks.
     - Validates `cells` is a non-empty array ($\le 40$ items), normalizes `state` to `active | done | swapped | error`, and clamps `pointers[].i` to valid indices.
  2. **`mermaid` Flowchart Sanitizer:**
     - Detects unquoted node labels containing parentheses, brackets, colons, or commas (e.g., `A[call dfs(node)]` $\rightarrow$ `A["call dfs(node)"]`), strips dangerous `click` directives, and replaces inner double quotes with `#quot;`.
- **Streaming Integration:**
  - Operates as a lightweight stateful line/fence transform in `api/chat.mjs` (or on buffered fences $\le 1.5\text{KB}$) so ordinary markdown streams token-by-token with zero delay, while diagram fences arrive guaranteed valid.

---

### Component 3: Multi-Provider LLM Gateway & Circuit Breaker (`api/_lib/gateway/llm-gateway.mjs`)

- **Unified Candidate Pool Construction:**
  1. Primary Provider keys from `OPENAI_API_KEYS` / `OPENAI_API_KEY` with `AI_BASE_URL` and `AI_MODEL` (`gpt-4o-mini` default).
  2. Fallback Provider(s) configured via `FALLBACK_AI_API_KEY`, `FALLBACK_AI_BASE_URL` (e.g., Groq `https://api.groq.com/openai/v1`, OpenRouter `https://openrouter.ai/api/v1`, DeepSeek, or Anthropic OpenAI-compat), and `FALLBACK_AI_MODEL`.
- **Circuit Breaker State Machine (Per Provider Endpoint):**
  - `CLOSED`: Normal routing. Tracks failures in a 60-second sliding window.
  - `OPEN`: Tripped when `consecutiveFailures >= 3` (on `429`, `500`, `502`, `503`, `504`, network error, or TTFT timeout). Skips provider immediately for `cooldownMs = 30_000`.
  - `HALF_OPEN`: After cooldown, allows 1 canary request. On first token / success $\rightarrow$ `CLOSED`; on failure $\rightarrow$ re-opens for another cooldown window.
- **Pre-Release Failover Invariant:**
  - Failover is only attempted when `!released` (before the first `delta.content` byte is written to `res`) and `deadline - Date.now() >= toolRoundReserveMs()`.
  - Once `released === true`, mid-stream provider crashes emit the clean SSE error frame and close the stream without duplicating text.

---

### Component 4: Context-Scoped Semantic & Exact Cache (`api/_lib/cache/semantic-cache.mjs`)

- **Context-Partitioned `scopeKey`:**
  $$\text{scopeKey} = \text{SHA256}\bigl(\text{corpusHash} \;\|\; \text{norm}(pageTitle) \;\|\; \text{norm}(pageCategory) \;\|\; \text{ctxFingerprint}(pageContext) \;\|\; \text{historyHash}(messages[0..n-2])\bigr)$$
- **Lookup Tiers within `scopeKey`:**
  1. **Tier 1 (Exact Normalized Query):** Canonicalized query string $\rightarrow$ $O(1)$ lookup in LRU memory cache (max 250 entries) + Upstash KV (`KV_REST_API_URL` / `UPSTASH_REDIS_REST_URL`).
  2. **Tier 2 (Semantic Vector Match):** Computes normalized query vector $\phi(q)$ and checks cosine similarity $\ge 0.94$ against cached entries in the same `scopeKey` partition (with anti-collision guard for numeric/variant tokens like `"2sum"` vs `"3sum"`, `"ii"` vs `"iii"`, `"closest"`).
- **Strict Write Gate:**
  - Stores response in cache **only if**:
    1. `finishReason === 'stop'` and `!truncatedAnswer`,
    2. `assistantContent.length >= 20`,
    3. Zero tool errors occurred during the turn,
    4. Neither `web_search` nor `fetch_page` was called (prevents caching time-sensitive internet data).
- **SSE Replay Contract:**
  - Sets header `X-Cache: HIT` (or `MISS` / `BYPASS`), writes `data: {"choices":[{"index":0,"delta":{"content":cachedText},"finish_reason":"stop"}]}\n\n` followed by `data: [DONE]\n\n`.

---

### Component 5: Serverless-Safe Telemetry & Cost Attribution (`api/_lib/telemetry/tracing.mjs`)

- **Per-Request Trace Record:**
  - `traceId` (UUIDv4), `ipHash` (salted SHA-256, zero raw IP leaked to external sinks), `authenticated` (boolean), `pageScope`.
  - `cache`: `{ status: 'HIT' | 'MISS' | 'BYPASS', similarity, latencyMs }`.
  - `rag`: `{ queries, topHits, latencyMs, mode: 'hybrid-rrf' }`.
  - `gateway`: `{ provider, model, attempts, fallbackUsed, circuitState, ttftMs }`.
  - `tokens`: `{ promptTokens, completionTokens, totalTokens, estimatedCostUsd }` (computed deterministically via `countTokens` + model pricing table).
  - `tools`: `{ count, names, sandboxRuns, duplicateBlocked }`.
  - `outputGuard`: `{ mermaidRepaired, vizArrayRepaired }`.
- **Bounded Async Flush (`flushTrace`):**
  - Emits structured JSON log line (`event: 'chat.trace'`) and, when `LANGFUSE_PUBLIC_KEY` + `LANGFUSE_SECRET_KEY` are configured, posts an ingestion batch to Langfuse REST API guarded by `Promise.race([send(), timeout(200)])` so serverless teardown is never blocked.

---

### Component 6: Two-Tier Evaluation Pipeline (`scripts/eval-chat.mjs` & `tests/fixtures/eval-dataset.json`)

- **Golden Dataset (`tests/fixtures/eval-dataset.json`):** 30 curated cases across 5 categories:
  1. **Exact Algorithm & Complexity Queries (8 cases)**
  2. **Conceptual / Zero-Keyword-Overlap Semantic Queries (8 cases)**
  3. **Section-Body Deep Technical Queries (6 cases)** (e.g., Floyd's cycle detection, Cantor pairing, V8 `PACKED_SMI_ELEMENTS`, Dutch National Flag)
  4. **Executable JavaScript Verification & Bug Detection Queries (4 cases)**
  5. **Adversarial Prompt Injection & Out-of-Domain Queries (4 cases)**
- **Tier 1 — Deterministic Offline Benchmark (`node scripts/eval-chat.mjs`):**
  - Computes **Legacy vs. Hybrid RRF** side-by-side:
    - $\text{Recall@1}$, $\text{Recall@3}$, $\text{MRR}$ (Mean Reciprocal Rank), and average retrieval latency (ms).
  - Runs QuickJS Sandbox verification suite, Output Guard repair suite, and Prompt Injection defense gate.
  - Exits non-zero if Hybrid $\text{Recall@3} < 0.85$, Injection Gate $< 1.00$, or Sandbox Execution Gate $< 1.00$.
- **Tier 2 — Live LLM-as-a-Judge (`node scripts/eval-chat.mjs --live`):**
  - Evaluates live model generations on Faithfulness, Answer Relevance, and Code Executability when `OPENAI_API_KEY` is present.

---

## 4. Comprehensive Test Cases Matrix (`scripts/test-*.mjs`)

### Suite A: Domain Tokenizer & Hybrid Retrieval (`scripts/test-rag.mjs`)
| Test ID | Scenario | Input | Expected Output / Behavior |
|---------|----------|-------|----------------------------|
| **RAG-01** | Short DSA tokens & Big-O preserved | `"DP vs BFS time O(1) and O(n log n) in V8 L3"` | Retains `dp`, `bfs`, `o_1`, `o_n_log_n`, `v8`, `l3` (fixes legacy `w.length > 2` drop bug). |
| **RAG-02** | Deep section-body retrieval | `"Cantor coordinate hash"` or `"PACKED_SMI_ELEMENTS"` | Retrieves `00-foundations_01-js-interview-runtime-quirks` in Top 1 even though terms are only in section body. |
| **RAG-03** | Zero-keyword semantic concept match | `"Finding nodes shared by two family branches"` | Concept/LSA vector + expansion retrieves `09-binary-tree-general_10-lowest-common-ancestor` in Top 3. |
| **RAG-04** | RRF Fusion superiority | Technical + conceptual query | RRF combines BM25 + Dense ranks, placing dual-matched guide at Rank 1. |
| **RAG-05** | Out-of-domain query rejection | `"Quantum chromodynamics lattice gauge"` | Score below relevance floor; returns `{ ok: false }` with clean fallback reason. |
| **RAG-06** | Golden Dataset quantitative uplift | 30-query Golden Benchmark | Hybrid RRF achieves $\ge 0.85$ Recall@3 and $\ge +25\%$ MRR improvement over legacy matcher in $< 5\text{ms}$/query. |
| **RAG-07** | Live Bug 1 regression: `truncateRelevant()` preserves requested `Level 3` | `"Walk me through Level 3 of Merge Sorted Array"` on `01-merge-sorted-array` (`MAX_CONTEXT_TOKENS = 2000`) | Retains `Section 4 (Level 3 — Optimal Reverse Three-Pointer)` instead of eliding it in favor of `Section 3 (Level 2)` + `Section 7 (Discuss)`. |
| **RAG-08** | Live Bug 2 regression: Primer & Guide difficulty parity | `"JavaScript Runtime Quirks Memory Mastery"` or `"Cantor coordinate hash"` | `00-foundations_01-js-interview-runtime-quirks` (`difficulty: 'Primer'`) ranks #1 (no longer buried below `Easy/Medium/Hard` problems). |

### Suite B: Context-Scoped Semantic Cache (`scripts/test-semantic-cache.mjs`)
| Test ID | Scenario | Input | Expected Output / Behavior |
|---------|----------|-------|----------------------------|
| **CACHE-01** | Exact repeat hit on same page | Identical query + same `pageTitle` & `pageContext` | `X-Cache: HIT`, streams valid SSE delta + `[DONE]` in $< 15\text{ms}$, `0` upstream LLM calls. |
| **CACHE-02** | Paraphrased semantic hit on same page | `"How does 2Sum work?"` $\rightarrow$ `"Explain the two sum algorithm"` | Cosine similarity $\ge 0.94$ within identical `scopeKey` $\rightarrow$ `X-Cache: HIT`. |
| **CACHE-03** | Cross-page isolation (Anti-Poisoning) | `"What is the time complexity of Level 3?"` on `Merge Sorted Array` vs `Candy` | Distinct `scopeKey` $\rightarrow$ strict `MISS` (zero cross-problem leakage). |
| **CACHE-04** | Variant problem collision guard | `"3Sum optimal time"` vs `"3Sum Closest optimal time"` or `"Jump Game"` vs `"Jump Game II"` | Variant token guard prevents false-positive semantic hit $\rightarrow$ `MISS`. |
| **CACHE-05** | Write-gate protection | Truncated (`finish_reason: 'length'`) or `web_search`-backed turn | Refuses to cache incomplete or ephemeral answers. |
| **CACHE-06** | Corpus hash invalidation & KV failure | Changed `corpusHash` or simulated KV timeout | Stale entry ignored; KV error degrades gracefully to `BYPASS`. |

### Suite C: Multi-Provider Gateway & Circuit Breaker (`scripts/test-gateway.mjs`)
| Test ID | Scenario | Input | Expected Output / Behavior |
|---------|----------|-------|----------------------------|
| **GATE-01** | Primary healthy path | Normal chat turn | Uses Primary provider, circuit stays `CLOSED`. |
| **GATE-02** | Pre-release 429/503 failover | Primary throws 429 or 503 before `released` | Fails over transparently to Fallback provider; client receives clean SSE stream. |
| **GATE-03** | Post-release mid-stream guard | Primary fails *after* `released = true` (partial text sent) | Does NOT re-run prompt on Fallback (prevents duplicate text); emits SSE error frame + `[DONE]`. |
| **GATE-04** | Circuit Breaker trip (`OPEN`) | 3 consecutive failures on Primary | Primary circuit switches to `OPEN`; subsequent requests route straight to Fallback in `0ms`. |
| **GATE-05** | Half-Open probe recovery | Cooldown elapses, 1 request succeeds | Circuit transitions `OPEN` $\rightarrow$ `HALF_OPEN` $\rightarrow$ `CLOSED`. |

### Suite D: Execution-Grounded Agentic Tool & Output Guards (`scripts/test-agent-tools.mjs`)
| Test ID | Scenario | Input | Expected Output / Behavior |
|---------|----------|-------|----------------------------|
| **TOOL-01** | `verify_js_code` pilot problem suite | `problemSlug: "two-sum"` + valid JS solution | Runs `buildBundle()` in QuickJS WASM; returns `passed: 3, failed: 0` fenced in `<<<TOOL_CONTENT>>>`. |
| **TOOL-02** | `verify_js_code` with DSA polyfills & custom cases | Code using `ListNode` / `TreeNode` / `PriorityQueue` + `testCases` | Executes with preloaded DSA polyfills and returns per-case pass/fail verdict. |
| **TOOL-03** | `verify_js_code` infinite loop / OOM defense | `while(true){}` or `new Array(1e8).fill(0)` | QuickJS interrupt/memory limit halts execution in $\le 1.5\text{s}$ with `Time Limit Exceeded` / `Memory Limit Exceeded`. |
| **TOOL-04** | `viz-array` & `mermaid` Output Guard | Unquoted `mermaid` node `A[dfs(i + 1)]` & trailing comma in `viz-array` JSON | Auto-repairs to `A["dfs(i + 1)"]` and valid JSON before rendering. |

### Suite E: Serverless Telemetry & Cost Attribution (`scripts/test-tracing.mjs`)
| Test ID | Scenario | Input | Expected Output / Behavior |
|---------|----------|-------|----------------------------|
| **TRACE-01** | Full request lifecycle span & cost | Chat request with tool call + completion | Records TTFT, prompt/completion tokens, USD cost estimate, cache status, and gateway provider. |
| **TRACE-02** | Bounded 200ms serverless flush | Unresponsive Langfuse endpoint | `flushTrace()` resolves within `250ms` max without throwing or delaying response completion. |
| **TRACE-03** | PII & IP hashing | Client IP `203.0.113.42` | Raw IP never appears in external telemetry payload; replaced by salted SHA-256 digest. |

---

## 5. Phased Implementation Roadmap

1. **Phase 1: Golden Dataset & Baseline Evaluation Harness (`tests/fixtures/eval-dataset.json`, `scripts/eval-chat.mjs`)**
   - Build the 30-case benchmark and measure the exact baseline metrics (Recall@1, Recall@3, MRR) of the current `searchGuides()` implementation before changing a single line of retrieval code. Record baseline numbers in `AI_ENGINEERING_DECISION_LOG.md`.
2. **Phase 2: DSA Domain Tokenizer & Hybrid Retrieval Engine (`api/_lib/rag/*`, `scripts/build-site.mjs`, `api/_lib/chat-guides.mjs`, `api/_lib/chat-tokens.mjs`, `scripts/test-rag.mjs`)**
   - Implement `tokenizer.mjs`, `bm25.mjs`, `embeddings.mjs`, and `hybrid-retrieval.mjs`.
   - Embed deterministic `corpusHash` into `guide-index.json`.
   - Run `scripts/eval-chat.mjs` and `scripts/test-rag.mjs` to verify $\ge 0.85$ Recall@3 and log the before/after uplift in `AI_ENGINEERING_DECISION_LOG.md`.
3. **Phase 3: Execution-Grounded Agentic Tool (`verify_js_code`) & Fence-Scoped Output Guard (`api/_lib/chat-tools.mjs`, `api/_lib/chat-output-guard.mjs`, `scripts/test-agent-tools.mjs`)**
   - Wire QuickJS WASM + DSA polyfills + pilot test suites into `verify_js_code`.
   - Implement `chat-output-guard.mjs` for `viz-array` and `mermaid` repair and wire into `api/chat.mjs`.
4. **Phase 4: Multi-Provider Gateway & Circuit Breaker (`api/_lib/gateway/llm-gateway.mjs`, `api/chat.mjs`, `scripts/test-gateway.mjs`)**
   - Implement unified Primary key-pool + Fallback provider routing with `CLOSED`/`OPEN`/`HALF_OPEN` circuit breaking and pre-release failover.
5. **Phase 5: Context-Scoped Semantic Cache (`api/_lib/cache/semantic-cache.mjs`, `api/chat.mjs`, `scripts/test-semantic-cache.mjs`)**
   - Implement context-partitioned exact + vector similarity caching with variant-collision guards, write-gating, and SSE replay.
6. **Phase 6: Serverless Telemetry, Cost Attribution & Final Verification (`api/_lib/telemetry/tracing.mjs`, `scripts/test-tracing.mjs`, `package.json`, `AI_ENGINEERING_DECISION_LOG.md`)**
   - Instrument `api/chat.mjs`, run the full `npm run verify` + all new test suites, and populate `AI_ENGINEERING_DECISION_LOG.md` with final measured metrics and interview Q&A.
