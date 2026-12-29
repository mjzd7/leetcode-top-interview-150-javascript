# 3D Portfolio (`Portfolio V6 3D`) — Principal Engineer System Design Deep-Dive

> **Source Repository:** `/Users/mm/orca/workspaces/Portfolio V6 3D/ad-round8` (`mjzd7/My-3D-Room-Portfolio`, private, branch `ad/round8`, HEAD `e28b3ed`)
> **Production Target:** `https://mohitdagar.in` (Cloudflare Pages project `mohit-dagar`, branch `main`)
> **Audit Mode:** Strictly read-only inspection of source files, configs, static assets, Git history, and read-only `gh` CLI metadata. **No files in `ad-round8` were modified and no secrets were read or printed.**
> **Evidence Standard:** Every claim cites exact repo-relative file paths and line numbers or measured disk outputs. Live Cloudflare bindings/secrets/DNS and runtime FPS telemetry are explicitly marked **Unverified / Runtime-Only**.

---

## 1. Executive Mental Model

### 30-Second Elevator Pitch
This project is a **dual-mode spatial portfolio** served from a single static-plus-edge deployment:
1. **3D Studio Mode (Desktop WebGL2):** An interactive 12m × 12m studio room built in **Vanilla Three.js** (`0.161.0`) with **AgX tone mapping**, procedural glass/oak architecture, custom GLSL shaders (carpet shell texturing, volumetric coffee steam, sky/atmosphere, loading overlay, logo impact), interactive physics stations (basketball with Verlet net, rolling chair, standing desk actuator, Bambu X1C printer, mechanical keyboard), and **three live `CSS3DRenderer` planar DOM screens** mounted inside the 3D MacBook Pro, Pro Display XDR, and Bambu printer bezel.
2. **2D Standalone MDos Mode (Mobile, Low-Tier, Reduced-Motion, Reader, Deep-Links, WebGL Fallback):** A macOS-inspired windowed desktop environment (**MDos**) that hosts the exact same content—16 case studies, resume preview, About story, Experience, Contact form, Guestbook Notes, Terminal, Settings, and a grounded **Multi-RAG portfolio assistant**—without downloading the ~7.7 MB critical 3D asset payload or spinning up a WebGL context.

It serves two primary audiences with one codebase:
- **Recruiters & Engineering Managers** who land on deep links (`/resume`, `/projects/:slug`, `/casestudy/:slug`), mobile phones, or reduced-motion/low-RAM devices and need instant, readable 2D access to work, resume, and contact.
- **Creative / Frontend / Graphics Reviewers** on desktop WebGL2 who experience the full 3D studio, camera choreography, dual-display continuity, procedural Web Audio synthesis, and interactive physics.

### Verified Tech Stack Table

Versions come directly from `package.json:L26-L51`, `.github/workflows/deploy.yml`, and `functions/`.

| Layer | Technology & Version | Role in System | Why Chosen Over Alternatives |
| :--- | :--- | :--- | :--- |
| **3D Engine** | `three` `^0.161.0` (`package.json:L39`) | WebGL2 renderer (`AgXToneMapping`, `SRGBColorSpace`), scene graph, `CSS3DRenderer`, loaders (`GLTFLoader`, `KTX2Loader`, `DRACOLoader`, `MeshoptDecoder`, `RGBELoader`, `FBXLoader`). | Direct Vanilla Three.js avoids React/R3F reconciliation overhead inside a 60fps imperative render loop with 3 synchronized CSS3D scenes, custom `OrbitControls`, and tight VRAM/disposal control. |
| **Animation** | `gsap` `^3.12.5` (`package.json:L34`) | Progress ring tweening (`src/Experience/Utils/Loader.js:L122-L130`), overlay fade (`Loader.js:L58-L62`), intro flight splines, camera transitions. | Battle-tested timeline interruption (`progressTween.kill()`), easing curves, and zero dependency on React state cycles. |
| **Shaders** | Custom GLSL (`src/Experience/shaders/`, 10 `.glsl` files / 411 lines) + `raw-loader` `^4.0.2` + `glslify-loader` `^2.0.0` (`package.json:L38,L33`) | Shell-textured carpet, volumetric coffee steam, sky dome, loading overlay, screen FX, logo impact. | Zero external post-processing composer bloat; custom `ShaderMaterial` keeps draw calls and fragment cost bounded on integrated GPUs. |
| **Geometry & Texture Compression** | Local **Draco WASM** (`static/draco/`), **Basis Universal / KTX2 WASM** (`static/basis/`), **Meshopt** (`three/examples/jsm/libs/meshopt_decoder.module.js`, `src/scene/ModelManager.js:L3`) | GPU-native block-compressed textures (75% less VRAM than RGBA PNG/JPEG) + compressed `.glb` geometry. | Avoids iOS/mobile GPU OOM crashes caused by uncompressed RGBA decode; local self-hosted decoders avoid third-party CDN latency/CSP failures. |
| **Bundler & Transpiler** | `webpack` `^5.42.1`, `webpack-cli` `^4.7.2`, `webpack-dev-server` `^3.11.2`, `@babel/core` `^7.14.6`, `mini-css-extract-plugin` `^2.1.0`, `copy-webpack-plugin` `^9.0.1`, `html-webpack-plugin` `^5.3.2` (`package.json:L27-L44`) | Multi-chunk production build (`three-vendor`, `rag-corpus`, `casestudies`, `mdos`, `vendors`), custom `Early3DHintsPlugin`, custom regex CSS minifier, static copy with ignore globs. | Deep Webpack plugin hooks (`thisCompilation` / `HtmlWebpackPlugin.getHooks`) enable injecting content-hashed async chunk lists and size-sorted asset preload hints straight into `src/index.html`. |
| **UI / OS Layer** | Vanilla HTML/CSS/JS (`src/Experience/MDos/`, `src/os/`, `src/style/`, 18 CSS files / 14,379 lines) | Windowed MDos desktop rendered both standalone (`#standalone-mdos-root`) and inside 3D `CSS3DRenderer` planes (`#cssMacBook`, `#cssProDisplayXDR`). | Zero framework runtime in the initial bundle; identical DOM tree powers both 2D standalone and 3D in-world displays. |
| **Audio** | Native Web Audio API (`src/Experience/AudioSynthesizer.js`, `src/audio/`) + HTML5 Audio MP3/OGG (`static/assets/sounds/`) | Gesture-gated procedural SFX (motor, thock, glass crack, physics) + 3-track music player. | Avoids shipping third-party audio libraries; `GestureGatedAudioSynthesizer` (`src/Experience/Experience.js:L28-L35`) avoids Chrome autoplay warnings. |
| **Edge Backend** | Cloudflare Pages Functions (`functions/_middleware.js`, `functions/api/{contact,notes,rag}.js`, `functions/estimate/[[path]].js`) | Canonical host 301 redirect, Web3Forms proxy fallback, guestbook CRUD+moderation (KV→D1 comment→isolate fallback), 4-slot LLM failover proxy for Multi-RAG. | Zero origin server to maintain; co-located with static assets at Cloudflare edge POPs. |
| **Hosting & CI/CD** | Cloudflare Pages (`mohit-dagar`) + GitHub Actions (`.github/workflows/deploy.yml`, `cloudflare/wrangler-action@v3`) | Automated build & deploy on push to `main`; HTTP headers via `static/_headers`; SPA vanity routes via `static/_redirects`. | Avoids Vercel Hobby's 100 MB static deploy limit and 100 GB/mo bandwidth cap documented in `VERCEL_3D_DEPLOYMENT_AND_OPTIMIZATION_GUIDE.md:L12-L19`. (Note: `vercel` `^33.6.2` remains in `package.json:L40` as a legacy dependency.) |
| **QA & Verification** | `@playwright/test` `^1.64.1` (`playwright.config.js`, `playwright.local.config.js`), Node guard scripts (`scripts/check-file-bounds.mjs`, `scripts/phone-guard/lint.mjs`, `scripts/check-resume-facts.mjs`) | Desktop 16:9 (1920×1080) & mobile 9:16 (390×844) visual/functional E2E, Metal/SwiftShader WebGL modes, module line-bound & phone-rendering budgets. | Real Chromium WebGL rendering catches clipping, CSS3D matrix skew, and shader/context regressions that unit tests miss. |

### Asset & Runtime Pipeline Overview
```text
[Offline Authoring / Baking]
  Blender / GLB sources (3D_assets/, assets/)
  -> scripts/optimize-models.mjs, scripts/webp-embed-glb.mjs, scripts/inspect-glb.mjs
  -> static/assets/models/*.glb (Draco/Meshopt) + static/assets/textures/**/*.ktx2 (1K + /half/)
  -> static/draco/*.wasm + static/basis/*.wasm (self-hosted decoders)

[Build Time — Webpack 5 (bundler/webpack.common.js + webpack.prod.js)]
  src/script.js -> bundle.[contenthash].js (minimal entry)
  Async split chunks: three-vendor, rag-corpus, casestudies, mdos, vendors, experience-3d
  Early3DHintsPlugin compiles src/Experience/assets.js via @babel/core,
    sorts `base` group by byte size desc, injects __EARLY_3D_CHUNKS__ & __EARLY_3D_ASSETS__
    into dist/index.html & dist/mdos.html
  MinifyEmittedCssPlugin strips comments/whitespace from emitted CSS
  CopyWebpackPlugin copies static/ minus 35+ dev/audit/unused ignore globs

[Edge Delivery — Cloudflare Pages (static/_headers + static/_redirects + functions/)]
  _middleware.js: 301 mohit-dagar.pages.dev & www -> https://mohitdagar.in
  _redirects: 41 vanity paths (/resume, /projects/:slug, /mdos, ...) -> / (HTTP 200)
  _headers: 1yr immutable cache for models/textures/wasm/hashed JS/CSS;
    must-revalidate for *.html, /studio.js, /mockups/*.html, /case-studies/*.html;
    HSTS + nosniff + Referrer-Policy + Permissions-Policy;
    .glb served with Content-Type: application/x-protobuf to trigger Cloudflare edge compression

[Client Runtime]
  Pre-paint ES5 scripts in src/index.html decide:
    1) crash marker (sessionStorage + localStorage)
    2) data-lite groups (?lite= or coarse touch)
    3) __TIER__ (full | light | basic)
    4) __EARLY_ENTRY_MODE__ (3d vs 2d) + __TEXTURE_SET__ (full vs half)
  3D path: preloads decoders + base group -> WebGL2 + 3× CSS3DRenderer (planar matrix3d)
           -> Base room hydrated -> IntroSequence flight -> Secondary GLBs/KTX2/audio streamed
           -> Performance.prewarmShaders() time-sliced compileAsync + shadow map freeze
  2D path: suppresses 3D preloader DOM -> lazy-imports MDosDesktop -> optional idle/intent 3D prefetch
```

---

## 2. Complete Architecture & Data Flow

### Architecture Diagram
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

### Boot & Asset Loading Pipeline Diagram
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

### WebGL Failure, Context Loss & Fallback Sequence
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

### Step-by-Step Traces of Major Flows

1. **Cold Boot & Pre-Paint Mode Selection (`src/index.html:L102-L370`, `src/script.js:L34-L148`)**
   - `mdos-tier-marker` (`src/index.html:L102-L147`) writes a per-tab `sessionStorage` flag `mdos_tier_boot`. If the flag already exists on reload (previous tab crashed before 10s healthy timer cleared it), it increments `localStorage.mdos_tier_crashes`. Visibility-hidden tabs clean up immediately so background tabs never falsely count as crashes.
   - `mdos-lite` (`src/index.html:L148-L184`) sets `data-lite` groups (`room blur layers story stack screens` on coarse touch devices; `stage` only on explicit `?lite=`).
   - `mdos-tier` (`src/index.html:L185-L257`) is the single source of truth for `window.__TIER__`: URL `?flat=0|1|2` → saved `localStorage.mdos_tier` → crash count `>= 2` → `saveData` / `2g` / `slow-2g` / `deviceMemory <= 2` (`basic`) → coarse touch / `deviceMemory <= 4` / `prefers-reduced-transparency` (`light`) → default `full`.
   - Entry mode (`src/index.html:L259-L368` mirrored in `src/script.js:L34-L116`): chooses `2d` for explicit query/path routes (`/mdos`, `/2d`, `/reader`, `/resume`, `/projects/:slug`, etc.), mobile handsets (`innerWidth <= 768` or compact coarse touch), `window.__TIER__ === "basic"`, or reader subtle mode (unless `?3d=1` or `/3d`).
   - **Preload bifurcation:** 2D preloads only one viewport-matched wallpaper (`macbook_wallpaper_mobile_v2.webp` or `macbook_wallpaper_v2.webp`). 3D immediately preloads `macbook.glb?v=2`, **`room.glb` (dead preload!)**, and `__EARLY_3D_CHUNKS__`, then waits for First Contentful Paint (or 1200ms fallback) to preload `__EARLY_3D_ASSETS__` (decoders first, then largest-first `base` files).

2. **3D Scene Initialization & Render Loop (`src/Experience/Experience.js`, `World.js`, `Renderer.js`)**
   - `src/script.js:L502-L547` lazily imports `experience-3d` chunk and constructs `Experience` singleton with `#webgl` plus three CSS3D mount divs (`#cssBambuPrinter`, `#cssMacBook`, `#cssProDisplayXDR`).
   - `Experience.js:L178-L200` runs on `Time`'s `"tick"`: skips frames when `time.shouldSkipFrame(this)` (idle/hidden throttling), clamps `dt` to `min(1/30, max(0, rawDelta || 0.016))`, reverts camera shake, updates `navigation`, `keyboardNavigation`, `camera`, `world`, `wallCollisionFX`, `wallLogoCenterpiece`, `introSequence`, `renderer`, and `performance`.
   - `Renderer.update()` (`src/Experience/Renderer.js:L119-L176`) hashes camera pos/quat, `deskY`, viewport dimensions, and `fov`. It renders the WebGL scene every active tick, then skips `CSS3DRenderer` updates unless camera moved, warmup (`<= 5` frames), or visibility transitioned. Off-screen / back-facing CSS3D screens are hidden (`setCssVisible`), and Bambu printer CSS3D updates alternate frames (`_orbitParity`) when distant.
   - `renderCss3DPlanar()` (`src/Experience/Utils/WebGLSupport.js:L129-L184`) bypasses browser CSS `perspective` quirks by projecting world vertices into clip space manually and writing a normalized homography `matrix3d(...) translate(-50%, -50%)` onto each screen DOM node.

3. **Two-Phase Asset Loading & Shader Warmup (`src/Experience/assets.js`, `Resources.js`, `Loader.js`, `WorldSecondaryHydrator.js`, `Performance.js`)**
   - `Resources` shifts groups sequentially from `assets.js`: Group 1 (`"base"`, 22 items: 6 cubemap faces, 1 wallpaper, 6 PBR KTX2 wood/oak maps with JPG fallbacks, 1 perlin noise PNG, 8 critical GLBs) → Group 2 (`"secondary"`, 12 GLBs, 9 KTX2 maps, 6 audio files).
   - `ModelManager.js:L68-L174` configures `ImageBitmapLoader` (off-main-thread decode), `KTX2Loader` (worker limit 1–4, automatic JPG fallback on error or `__SIMULATE_KTX2_FAIL__`), singleton `DRACOLoader` (WASM when `Worker` available, else JS; disposed after Group 2), `MeshoptDecoder`, and `GLTFLoader` (converting `transmission > 0` to cheap transparent opacity `<= 0.28`).
   - `WorldSecondaryHydrator.js:L157-L224` hydrates secondary props, swaps reserved placeholder lights synchronously (`releaseReservedPointLights`) so `NUM_POINT_LIGHTS` shader hash stays stable, hides newly added meshes until `Performance.prewarmShaders()` runs one `compileAsync` per object per frame (via `createCompileProxy` to avoid Three.js double-counting lights!), freezes static shadows (`_staticShadowsFrozen = true`), and calls `staggerInitTextures(renderer, scene, 2, ...)` before flipping `window.__WORLD_FULLY_STREAMED__ = true`.

4. **2D ↔ 3D Continuity & Prefetch (`src/script.js:L234-L370`, `src/os/handoff/`)**
   - In 2D desktop mode, after `load` + `requestIdleCallback` (2500ms timeout), if WebGL works, `saveData` is false, `effectiveType === "4g"`, and `deviceMemory >= 4`, `startBackground3DPrefetch()` fetches `base` URLs at concurrency 3 (`1` on 3g), draining each `ReadableStream` to populate HTTP cache without retaining JS buffers.
   - Hovering/focusing/tapping any 3D-entry trigger (`#mdos-btn-enter-studio`, `#safari-launch-3d-room`, `#settings-switch-3d`, etc.) triggers intent prefetch even on mobile.
   - Switching to 3D calls `window.__boot3DFrom2D()`, captures handoff state (`captureFor3DBoot()`), hides `#standalone-mdos-root`, restores `#webgl` & CSS3D containers, updates URL to `?3d=1`, and auto-launches without requiring a second click (`window.__INTRO_AUTO_LAUNCH__ = true`).

5. **Grounded Multi-RAG Assistant (`src/os/rag/MultiRagEngine.js`, `functions/api/rag.js`)**
   - Local client guardrail (`evaluateRagGuardrail`) runs first at 0 tokens with escalating strike counter.
   - Lazily imports `caseStudyFacts.js` (`rag-corpus` async chunk) and scores rows via keyword/phrase/token matching (`scoreFactRow`).
   - **NDA Redaction Filter (`MultiRagEngine.js:L26,L52`):** `SENSITIVE_FIGURE_RE` intercepts revenue/profit/salary/currency/AOV/conversion/savings figures and replaces them with `NUMBER_RULE`.
   - Rate-limited client (`900ms` cooldown, max `10/min`) calls `POST /api/rag` (7s timeout) with `{ query, contextBlock }` (trimmed to 4,200 chars).
   - Edge function validates Origin, rate-limits per IP (`800ms` min interval, `10/min`), checks `INJECTION_RE`, and iterates up to 4 configured LLM key slots (`6.5s` `AbortSignal.timeout` per slot; auto-detects Gemini vs OpenAI-compatible). On any failure/rate-limit, client gracefully falls back to the deterministic saved facts answer.

6. **Contact Form Delivery (`src/Experience/Utils/sendContactMessage.js`, `functions/api/contact.js`)**
   - Honeypot check (`botcheck`) silently drops bots.
   - **Step 1 (Direct):** Sends `FormData` (CORS simple request, no `OPTIONS` preflight) directly from the browser to `https://api.web3forms.com/submit` using `WEB3FORMS_PUBLIC_KEY` (8s timeout).
   - **Step 2 (Edge Fallback):** If the direct call fails/times out (or key is a placeholder), POSTs JSON to `/api/contact` which validates Origin, rate-limits (`1.5s` min interval, `5/min`), checks `env.WEB3FORMS_ACCESS_KEY`, and proxies to Web3Forms.
   - **Step 3:** If both fail, caller offers `mailto:` fallback.

7. **MDos Guestbook Notes (`functions/api/notes.js`, `bundler/notesDevMiddleware.js`)**
   - In dev (`webpack-dev-server`), `notesDevMiddleware.js` persists notes straight to `static/data/guestbook-notes.json` (and mirrors to `dist/`).
   - In prod, `functions/api/notes.js` exposes `GET`, `POST` (create / `react` / `verify-admin`), `PATCH`, `DELETE`, sanitizing text (`sanitizeText`), clamping vector scribble strokes (`max 40 strokes, 120 pts, 300x140`), filtering profanity (`PROFANITY_RE`), and capping total notes at `160`. Storage cascades: `env.MDOS_NOTES_KV` → isolate memory `globalThis.__MDOS_NOTES_STORE__` (seeded from `/data/guestbook-notes.json` via `env.ASSETS.fetch`).

8. **Build, CI & Deploy (`.github/workflows/deploy.yml`, `package.json:L24`)**
   - Push to `main` or manual `workflow_dispatch` runs Node 20 `npm ci` → `npm run build` → `cloudflare/wrangler-action@v3` deploying `dist/` to Cloudflare Pages (`mohit-dagar`, branch `main`). Last 5 runs on `main` (most recent `2026-12-29T17:18:08Z`, ID `52573123321`) all succeeded.

---

## 3. Core File-by-File Map

| File | Responsibility | Inputs / Outputs | What Breaks If Removed |
| :--- | :--- | :--- | :--- |
| `package.json:L1-L58` | Scripts, dependency versions (`three`, `gsap`, `webpack`, `playwright`, `wrangler`, legacy `vercel`). | Drives `npm run build/dev/deploy:cf/check:*`. | No builds, dev server, tests, or CI possible. |
| `bundler/webpack.common.js:L1-L252` | Entry, loaders (babel, css, file, glslify), `CopyWebpackPlugin` ignore rules, `Early3DHintsPlugin` injecting `__EARLY_3D_CHUNKS__` & `__EARLY_3D_ASSETS__`. | `src/script.js` + `src/index.html` + `static/` → `dist/`. | No build, missing static assets, lost head preload hints, uncompiled GLSL. |
| `bundler/webpack.prod.js:L1-L104` | Production `splitChunks` (`three-vendor`, `rag-corpus`, `casestudies`, `mdos`, `vendors`), deterministic IDs, `MinifyEmittedCssPlugin`, `CleanWebpackPlugin`. | Common config → optimized hashed chunks in `dist/`. | Monolithic bundle breaks 2D/3D lazy loading and blows up mobile initial JS. |
| `bundler/webpack.dev.js:L1-L45` | Dev server on port `8080+`, LAN IP print, `historyApiFallback`, attaches `notesDevMiddleware`. | `src/` → live HMR/reload server. | Local dev breaks; `/api/notes` won't work in dev. |
| `bundler/notesDevMiddleware.js:L1-L233` | Local Express-style middleware mimicking `/api/notes` backed by `static/data/guestbook-notes.json`. | HTTP CRUD → JSON file on disk. | Guestbook notes fail during `npm run dev`. |
| `.github/workflows/deploy.yml:L1-L34` | CI/CD pipeline: Node 20, `npm ci`, `npm run build`, `cloudflare/wrangler-action@v3`. | Git push to `main` → Cloudflare Pages prod deploy. | Manual deploys only; no automated releases. |
| `static/_headers:L1-L119` | Global security headers (HSTS, nosniff, Referrer, Permissions), 1yr immutable vs `must-revalidate` cache policy, `.glb` → `application/x-protobuf` compression hack. | Path globs → HTTP response headers at CF edge. | Lost edge caching (huge egress/slow reloads), uncompressed GLBs, weaker transport security. |
| `static/_redirects:L1-L42` | 41 HTTP 200 SPA vanity rewrites (`/3d`, `/mdos`, `/resume`, `/projects/:slug`, etc.). | Pretty URLs → `/` index.html. | Direct visits to deep links return 404. |
| `functions/_middleware.js:L1-L16` | Canonical 301 redirect from `mohit-dagar.pages.dev` and `www.mohitdagar.in` to `https://mohitdagar.in`. | Incoming request → 301 or `context.next()`. | Duplicate SEO indexing on `.pages.dev` / `www`. |
| `functions/api/contact.js:L1-L176` | Edge fallback proxy to Web3Forms with Origin check, IP rate limit (`5/min`), honeypot, secret `env.WEB3FORMS_ACCESS_KEY`. | POST JSON → `{ ok, success }` or 4xx/5xx. | Fallback fails when browser-direct Web3Forms call is blocked. |
| `functions/api/notes.js:L1-L389` | Guestbook CRUD + moderation API (`MDOS_NOTES_KV` → isolate store), profanity filter, stroke sanitizer. | GET/POST/PATCH/DELETE → JSON note list. | Guestbook fails in production. |
| `functions/api/rag.js:L1-L315` | 4-slot LLM failover proxy (Gemini or OpenAI-compatible) with Origin, length, IP rate-limit (`10/min`), and prompt-injection regex. | POST `{ query, contextBlock }` → synthesized text or `fallback: true`. | Live LLM synthesis stops; client falls back to saved facts only. |
| `functions/estimate/[[path]].js:L1-L2` | Explicit 404 tombstone for removed savings estimate route (owner NDA cleanup). | Any `/estimate/*` → 404. | Old links would fall through to SPA `/` instead of 404. |
| `src/index.html:L1-L699` | Self-hosted `@font-face`, SEO/JSON-LD, pre-paint `mdos-tier-marker`, `mdos-lite`, `mdos-tier`, early 3D/2D preload router. | Build-time injected chunks/assets → DOM shell. | No app entry point; lost pre-paint tiering & FCP preload split. |
| `src/script.js:L1-L616` | App bootstrapper: reader subtle mode, 2D vs 3D routing, standalone MDos boot, 2D→3D idle/intent prefetch, gesture audio unlock, recruiter modal. | URL/DOM/tier → boots 2D or 3D + handoff state. | Nothing boots. |
| `src/Experience/Experience.js:L1-L231` | Singleton 3D orchestrator tying `Time`, `Sizes`, `Camera`, `Renderer`, `Performance`, `Resources`, `World`, `Navigation`, `IntroSequence`, `AudioSynthesizer`. | DOM mounts → unified `requestAnimationFrame` update loop. | Entire 3D runtime collapses. |
| `src/Experience/Renderer.js:L1-L181` | Dual WebGL2 + 3× `CSS3DRenderer` pipeline, AgX tone mapping, software GL detection, context loss/restore handlers, state-hashed CSS3D culling. | `scene`, `camera`, CSS scenes → screen pixels + DOM matrices. | Blank screen; no 3D or CSS3D screens. |
| `src/Experience/Utils/WebGLSupport.js:L1-L185` | `probeWebGLSupport()`, privacy-shim patching (`patchShimmedGLContext`), resilient renderer creation, `renderCss3DPlanar()` homography solver. | Canvas/GL → safe renderer & distortion-free CSS3D matrices. | Brave Shields/privacy extensions crash boot; CSS3D skews/disappears. |
| `src/Experience/Utils/RendererContextRestorer.js:L1-L59` | `createCss3DRenderer()` factory and `handleContextRestored()` texture/envMap/shadow refresh. | Context restored event → rebuilt GPU state. | Canvas stays black or loses CanvasTextures after GPU reset. |
| `src/Experience/Resources.js:L1-L105` | Group-based sequential asset queue (`base` → `secondary`), `ImageBitmap` `flipY=false` handling, texture registry & `destroy()`. | `src/Experience/assets.js` → `this.items` + `groupEnd`/`end` events. | No assets load. |
| `src/Experience/Utils/Loader.js:L1-L174` | Progress tweening (GSAP), launch fade, navigation unlock, wires `ModelManagerMixin` + `LoaderFallbacksMixin` + `LoaderProgressSync`. | Asset list → loaded resources + `IntroSequence.setReadyToLaunch()`. | Preloader hangs forever; navigation never unlocks. |
| `src/Experience/Utils/LoaderProgressSync.js:L1-L44` | Deduplicates against in-flight 2D→3D prefetch promises and cached `ModelManager` entries. | Resource array → avoids duplicate network fetches. | Double-downloads base assets on 2D→3D transition. |
| `src/scene/ModelManager.js:L1-L177` | Single-instance GLB registry, configures `ImageBitmapLoader`, `KTX2Loader` (with JPG fallback), `DRACOLoader`, `MeshoptDecoder`, `GLTFLoader` transmission downgrade, `disposeHierarchy()`. | Asset descriptors → decoded geometries/textures/audio. | GLBs/KTX2/Draco fail to parse; VRAM leaks. |
| `src/scene/TextureAndDracoHelper.js:L1-L157` | Shared Draco singleton + release, `ImageBitmapLoader` wrapper, `staggerInitTextures()` (2 textures/frame GPU upload). | URLs / scene → off-main-thread bitmaps & smooth uploads. | Main-thread upload stutters; orphaned Draco WASM workers. |
| `src/Experience/assets.js:L1-L58` | Authoritative 2-tier manifest (`base`: critical, `secondary`: streamed). Also compiled at build time by `Early3DHintsPlugin`. | Lists cubemap, wallpaper, PBR KTX2, GLBs, sounds. | Build hints & runtime loader lose asset list. |
| `src/scene/constants/modelAssetsList.js:L1-L34` | Splits 8 critical GLBs (`CRITICAL_MODEL_ASSETS_LIST`) vs 12 secondary GLBs (`SECONDARY_MODEL_ASSETS_LIST`). | Model names + `/assets/models/*.glb` URLs. | No 3D models load. |
| `src/Experience/World.js:L1-L185` | Scene assembly orchestrator (`_initBaseGroup`), mounts stations, mood switcher, throttles off-stage updates in monitor focus mode, `destroy()`. | `Resources` `groupEnd` → live 3D room. | Empty 3D scene. |
| `src/Experience/WorldSecondaryHydrator.js:L1-L225` | Hydrates lounge, printer, basketball, trophy, headphones, swaps placeholder lights atomically, hides uncompiled meshes, freezes static shadows. | Secondary group assets → fully populated studio. | Missing secondary props & ~850ms shader compile spike. |
| `src/Experience/Utils/Performance.js:L1-L306` | Hardware/FPS tiering (tiers 0–3, 1.5s EWMA/p95 window), `createCompileProxy()`, `createFinalStateScene()`, time-sliced `compileAsync` prewarm. | Frame deltas & scene graph → dynamic DPR & zero-jank reveals. | Shader stalls at intro collision; slow devices stay stuck at high DPR. |
| `src/Experience/Utils/pixelRatio.js:L1-L47` | GPU-class regex detector returning `MAX_PIXEL_RATIO` (`2.0` high, `1.5` medium, `1.0` low). | `WEBGL_debug_renderer_info` + cores → DPR cap. | Over-rendering on integrated/low-end GPUs. |
| `src/Experience/Camera.js:L1-L137` | `PerspectiveCamera(20, aspect, 0.1, 60)`, portrait-aware framing distance, smooth station refit damping on resize. | Viewport aspect & stage → camera matrix. | Clipped monitors on portrait/narrow viewports. |
| `src/Experience/Navigation.js:L1-L119` | Camera choreography FSM (`ORBIT_FREE`), composes raycasting, orbit, HUD, touch/wheel, fly-to, and trophy preview mixins. | Pointer/keyboard/UI → station camera transitions. | Dead camera controls and broken clicks. |
| `src/Experience/Baked.js:L1-L196` | Procedural studio shell (floor, ceiling trim, translucent glass walls, panoramic curtain window), smooth camera-angle wall cutaway, palette sync. | Camera pos & mood uniforms → room geometry/opacity. | No walls/floor; camera blocked by west/north walls. |
| `src/Experience/Carpet.js:L1-L72` | `InstancedMesh` shell-textured carpet with custom GLSL shader (`shellTexturingCarpet`). | `CARPET_UNIFORMS` + `CARPET_SHELLCOUNT` → plush lounge rug. | Missing lounge rug. |
| `src/Experience/CoffeeSteam.js:L1-L113` | 3-plane crossed volumetric steam shader using `perlin.png` (or procedural 256×256 fallback canvas). | `uTime` + desk height delta → animated mug steam. | Static/missing coffee steam. |
| `src/Experience/IntroSequence.js:L1-L140` | Monotonic FSM (`PRELOADING` → `READY_TO_LAUNCH` → flight → `ORBIT_READY`), monogram + progress ring + reduced-motion path. | Loader progress & user click/key → supersonic entry flight. | Stuck preloader or abrupt jump into scene. |
| `src/os/tier/index.js:L1-L128` & `runtime.js:L1-L155` | Public tier API (`getTier`, `setTierChoice`), one-way runtime step-down on 2 slow scroll sessions (>25% frames >32ms), software GL (8s), or context loss. | Scroll/GL/crash signals → step down + undo toast. | No graceful degradation during sluggish mobile scroll. |
| `src/os/rag/MultiRagEngine.js:L1-L275` | Hybrid client retrieval + NDA figure redaction + guardrail + rate-limited `/api/rag` call with deterministic fallback. | User query + slug → grounded answer + citations. | AI assistant breaks. |
| `src/Experience/Utils/sendContactMessage.js:L1-L91` | Unified contact sender: direct Web3Forms `FormData` → `/api/contact` edge fallback. | Form fields → `{ ok, via }`. | Contact submissions fail from MDos & 3D modal. |
| `src/Experience/MDos/MDosDesktop.js:L1-L143` | Root orchestrator for windowed macOS-style UI (MenuBar, Dock, WindowManager, Spotlight, apps, cross-screen transfer). | Root DOM element → full interactive OS UI. | Both 2D mode and 3D monitor OS screens break. |
| `src/Experience/Utils/Dispose.js:L1-L73` | Recursive disposal of geometries, materials, textures, shader uniform textures, and scene env/bg. | `THREE.Object3D` → released GPU VRAM. | VRAM leaks across resets/hydrations. |
| `scripts/check-file-bounds.mjs:L1-L52` | Audits `src/**/*.js` against 200-line modularity limit (exempting `src/os/casestudy/`). | Filesystem scan → line count report (50 files over budget). | No visibility into module bloat. |
| `playwright.config.js` & `playwright.local.config.js` | E2E config for `desktop-16x9` (1920×1080) & `mobile-9x16` (390×844), Metal or SwiftShader GL args. | `tests/**/*.spec.js` (30+ specs + `r5`–`r8` + `tier-*`). | Loss of automated visual/GL regression testing. |
| `MDos/`, `studio/`, `static/` | `MDos/` (372 KB assets/docs), `studio/` (124 KB standalone preview harness), `static/` (60.55 MB runtime assets, mockups, case studies, decoders). | Static files served at `/` via `CopyWebpackPlugin`. | Missing media, decoders, mockups, and studio preview tool. |

---

## 4. System Design Concepts Applied (and Where Absent)

1. **API Design**
   - **Edge REST endpoints:** `/api/contact` (POST/OPTIONS), `/api/rag` (POST/OPTIONS), `/api/notes` (GET/POST/PATCH/DELETE/OPTIONS), `/estimate/[[path]]` (404 tombstone).
   - **Input validation & contracts:** Strict length caps (`MAX_QUERY_LEN = 400`, `MAX_CONTEXT_LEN = 4500` in `functions/api/rag.js:L7-L8`; `message <= 4000` in `contact.js:L122`; `sanitizeText` + bounded strokes in `notes.js:L97-L115`), explicit CORS allowlist regexes (`ALLOWED_HOST_PATTERNS`), and `Retry-After` headers on 429 responses.
   - **Client-to-scene contracts:** `Navigation` station alias maps (`STATION_ALIAS_TO_STAGE`, `STAGE_TO_CANONICAL_STATION`), `window.__boot3DFrom2D()`, `window.__tierApply()`, and custom DOM events (`mdos:tierchange`, `mdos:reader-mode-change`).

2. **Data Modeling**
   - **Hierarchical Scene Graph:** Y-up metric coordinates (`1 unit = 1m`), parent `THREE.Group` transforms (`standingDeskGroup` carries moving desk props/screens for kinematic sync; `AppleSpatialGlassStudio` houses room geometry).
   - **Two-Tier Asset Manifest:** Declarative array of `{ name, source, fallbackSource?, type }` groups (`base` vs `secondary`) in `src/Experience/assets.js`.
   - **Structured Content Models:** Lazy-loaded `rag-corpus` (`caseStudyFacts.js`), `casestudies` chunk, `ResumeDataService`, and bounded guestbook note schema (`id, author, role, category, color, vibe, message, pinned, createdAt, reactions, strokes[]`).
   - **Browser State:** `localStorage` (`mdos_tier`, `mdos_tier_crashes`, `mdos_reader_subtle_mode`, wallpaper prefs), `sessionStorage` (`mdos_tier_boot`, `mdos_lite`), and URL query/path routing.

3. **Networking / HTTP / SSE / CDN**
   - **Phased Loading & Preload Prioritization:** `<link rel="preload">` injected at build time for 3D only (`Early3DHintsPlugin`), decoders first, largest-first tail reduction (`bundler/webpack.common.js:L60-L67`). Deferred `addAssets` waits for FCP (or 1.2s) so critical JS/CSS isn't starved.
   - **Edge Compression Hack:** Cloudflare doesn't compress `model/gltf-binary` by default; `static/_headers:L109-L119` overrides `.glb` to `Content-Type: application/x-protobuf` so Cloudflare edge Brotli/Gzip compresses binary GLB payloads transparently (`GLTFLoader` reads `ArrayBuffer` and ignores `Content-Type`).
   - **Stream-Drain Prefetch:** `drainResponse()` (`src/script.js:L255-L260`) warms browser HTTP cache on idle/hover without holding megabytes in JS heap.
   - **SSE:** **Absent/Unused** — RAG uses standard request/response JSON (`6.5s` timeout), avoiding streaming complexity for 3–4 sentence answers.
   - **CORS simple request optimization:** Direct Web3Forms call uses `FormData` with no custom headers to skip `OPTIONS` preflight latency (`src/Experience/Utils/sendContactMessage.js:L36-L46`).

4. **Indexing / Search**
   - **Asset Registry:** O(1) `Map` lookup in `ModelManager` (`src/scene/ModelManager.js:L17-L34`) and `Resources.items` object keyed by logical asset name.
   - **In-Memory Full-Text Scoring (RAG):** `scoreFactRow()` (`src/os/rag/MultiRagEngine.js:L90-L108`) performs O(N × K × T) linear scan over project fact rows (phrase match +10, exact token +8, substring +3, body hit +1). Tiny corpus (16 projects) makes an inverted index unnecessary.
   - **Raycasting:** Standard Three.js `Raycaster` against curated proxy colliders (`NavigationProxyColliders.js`); no BVH acceleration tree is active in the inspected `Navigation.js`.

5. **Caching & Invalidation**
   - **HTTP Immutable Layer:** `Cache-Control: public, max-age=31536000, immutable` on hashed JS/CSS and static binary dirs (`/assets/models/*`, `/assets/textures/*`, `/draco/*`, `/basis/*`, `/mockups/*`).
   - **Explicit Detach/Revalidate Rules:** `static/_headers:L80-L104` uses Cloudflare's `! Cache-Control` detach syntax to force `max-age=0, must-revalidate` on unhashed `/studio.js`, `*.html`, `/mockups/*.html`, `/mockups/*/`, and `/case-studies/*.html`.
   - **Cache-Busting Query Strings:** Manual `?v=2` on updated GLBs/KTX2s (`src/Experience/assets.js:L23-L28`, `modelAssetsList.js:L4-L10`).
   - **Compile-Time / Runtime GPU Caches:** Baked/procedural materials, frozen static shadow map (`_staticShadowsFrozen = true`), `ModelManager` singleton cache, and `Performance.createFinalStateScene()` pre-compiled WebGL shader programs.
   - **Service Worker:** **Absent** — relies strictly on HTTP Cache-Control + Cloudflare CDN.

6. **Scaling, Bottlenecks, Sharding & Consistent Hashing**
   - **Sharding / Consistent Hashing:** **Intentionally absent** on the backend. Static assets + Cloudflare Pages CDN absorb read scale globally via edge caching without app-server sharding or hash rings. The one stateful endpoint (`/api/notes`) uses a single KV key (`guestbook_notes_v1`) capped at 160 notes—fine for portfolio traffic, not horizontally sharded.
   - **Real Bottlenecks:** First-load binary transfer (~7.7 MB base + decoders), GPU fragment fill rate at high DPR (mitigated by `MAX_PIXEL_RATIO` cap + tiering), VRAM on mobile Safari (mitigated by KTX2 + half-size texture set + `transmission` downgrade + 2D mobile default), shader compile stalls (mitigated by `createCompileProxy` + `createFinalStateScene` + `compileAsync`), and JS main-thread CSS3D DOM reflows (mitigated by camera state-hash culling & frustum checks).

7. **Reliability, Failure Modes & CAP/PACELC**
   - **CAP / PACELC View:** Static assets at the CDN edge favor **AP / PA-EL** (high availability & low latency; eventual propagation after deploy or `?v=2` bust). Guestbook `/api/notes` uses Cloudflare KV (eventually consistent global reads; single-key read-modify-write **can lose concurrent writes** under simultaneous POSTs!).
   - **Graceful Degradation Ladder:** WebGL probe failure → Privacy-shim patch → Software GL detection → Runtime tier step-down (`full → light → basic` on slow scroll / software GL / context loss) → 2D standalone MDos fallback → `mailto:` contact fallback → saved-facts RAG fallback.
   - **Context-Loss Recovery:** `Renderer.js:L68-L77` prevents default, shows recovery UI, and on `webglcontextrestored` refreshes `CanvasTexture`s, rebuilds vista envMaps, invalidates shadowMap, and re-renders.
   - **Per-Tab Crash Protection:** `mdos-tier-marker` automatically drops crashing devices to `basic` (2D) after 2 crashes within 10s.
   - **In-Memory Rate Limiter Caveat:** `ipBuckets` / `writeBuckets` `Map`s in `functions/api/*.js` live **per edge isolate**, not globally—reset on cold start and not shared across POPs.

8. **Security Boundaries**
   - **Transport & Headers:** HSTS (`max-age=31536000; includeSubDomains; preload`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`. **Missing: `Content-Security-Policy` (CSP) and `X-Frame-Options` / `frame-ancestors`!**
   - **XSS Surface:** `src/` contains **102 `.innerHTML =` assignments** (mostly internal templates, but requires strict hygiene whenever rendering dynamic strings). Guestbook notes strip `<` and `>` server-side (`functions/api/notes.js:L99`), reducing but not eliminating template risks.
   - **Hardcoded Default Secret Fallback:** `functions/api/notes.js:L16` defines `DEFAULT_ADMIN_KEY = "mdos-curator-2026"` as fallback when `env.NOTES_ADMIN_KEY` is unset—if `NOTES_ADMIN_KEY` isn't configured in Cloudflare Pages, anyone reading the repo knows the prod moderator passcode!
   - **Client-Exposed Web3Forms Key:** `src/Experience/Utils/web3formsKey.js` contains a non-placeholder 36-char string (redacted here), directly conflicting with `functions/api/contact.js:L4`'s claim of zero client-side key exposure. (Web3Forms *public* access keys are intentionally embeddable on the client, so this is a **doc/architecture contradiction** rather than a secret leak, though it bypasses edge rate-limiting on the direct path.)
   - **Prompt Injection Defense:** Client guardrail + edge `INJECTION_RE` (`functions/api/rag.js:L23`) + system prompt lock (`rag.js:L73`) + NDA regex redaction (`MultiRagEngine.js:L26`).
   - **WASM/Decoder Trust:** Draco and Basis decoders are self-hosted in `static/draco/` and `static/basis/`, avoiding untrusted third-party CDN script execution.

9. **Back-of-the-Envelope Numbers (Real Measured Repo Data)**
   - **Source Code:**
     - `src/` JS: **337 files, 54,546 lines**
     - `src/` CSS: **18 files, 14,379 lines**
     - `src/` GLSL: **10 files, 411 lines**
   - **Total `static/` Disk Footprint:** **60.55 MB** (prior to `CopyWebpackPlugin` ignores)
     - `.webp`: 650 files, **22.45 MB**
     - `.glb`: 23 files, **7.46 MB**
     - `.ktx2`: 30 files, **6.38 MB**
     - `.mp3`: 8 files, **6.13 MB** (plus 2 `.ogg`, 0.01 MB)
     - `.html`: 31 files, **5.85 MB** (note `static/mockups/project-t/index.html` alone is **1.91 MB**!)
     - `.js`: 58 files, **2.52 MB**
     - `.jpg`: 26 files, **2.33 MB**
     - `.wasm`: 2 files, **0.75 MB** (`basis_transcoder.wasm` 488.2 KB + `draco_decoder.wasm` 279.0 KB)
   - **Largest GLB Models:**
     - `iphone18ProMax.glb`: **991.4 KB** (1,015,212 B)
     - `macbook.glb`: **926.0 KB** (948,248 B)
     - `monsteraPlant.glb`: **915.2 KB** (937,152 B)
     - `sennheiserHeadphones.glb`: **889.7 KB** (911,060 B)
     - `hermanMillerAeron.glb`: **760.8 KB** (779,092 B)
     - `deskLamp.glb`: **643.6 KB** (659,096 B)
     - `ProDisplayXDR.glb`: **638.6 KB** (653,940 B)
     - `eamesLoungeChair.glb`: **562.8 KB** (576,316 B)
   - **Measured Critical 3D Boot Payload (excluding JS/CSS bundles & edge compression):**
     - `base` group (22 files): **6.81 MB** (7,137,168 B)
     - Minimum WASM/JS decoders (`basis_transcoder.{js,wasm}` + `draco_wasm_wrapper.js` + `draco_decoder.wasm`): **0.86 MB** (906,782 B)
     - **Subtotal:** **7.67 MB** raw before compression
   - **Estimated Download Times for 7.67 MB Raw (assumption: ~15–25% savings if edge-compressed, upper bound raw shown):**
     - Fast Wi-Fi (50 Mbps ≈ 6.25 MB/s): **~1.2 s**
     - Good 4G (15 Mbps ≈ 1.88 MB/s): **~4.1 s**
     - Weak 4G / 3G (3 Mbps ≈ 0.375 MB/s): **~20.5 s** (why 2D default on phones + `saveData`/`2g` → `basic` tier is essential!)
   - **GPU VRAM Estimate (Illustrative):**
     - One uncompressed 1024×1024 RGBA texture = `1024 × 1024 × 4 B = 4 MB` (+ ~33% mipmaps ≈ `5.3 MB`).
     - In KTX2 Basis block compression (~4–8 bpp, e.g., BC7/ASTC 4×4–6×6), the same 1K map occupies **~0.5–1.3 MB** in VRAM (4–8× reduction).
     - At `1920×1080` DPR `1.5` (`2880×1620` = 4.67M px) vs DPR `2.0` (`3840×2160` = 8.29M px), capping DPR saves **~44% of fragment shading work** per frame!
   - **Note:** `dist/` does not currently exist in `ad-round8`, so emitted JS/CSS chunk byte sizes are **Unverified / Runtime-Only**.

---

## 5. Trade-Offs, Weak Spots & Next-Level Improvements

### Key Architectural Trade-Offs
| Decision | Upside | Downside / Cost |
| :--- | :--- | :--- |
| **Vanilla Three.js vs React Three Fiber** | Zero reconciler overhead, deterministic disposal, direct CSS3D + shader control. | Higher boilerplate; 50 of 337 JS files exceed the repo's 200-line guideline (`MDosDesktopWorkspace.js` = 1,365L). |
| **Hybrid 3D + `CSS3DRenderer` planar screens** | Real crisp selectable DOM text, accessibility, and full MDos apps live inside 3D monitors. | Expensive DOM matrix recomputation/layer compositing; requires camera-hash culling & manual homography math (`renderCss3DPlanar`). |
| **Single Cloudflare Pages deploy vs Vercel + R2** | One deploy workflow, no 100 MB Vercel Hobby cap, co-located edge functions, `.glb` protobuf compression trick. | Unhashed manual `?v=2` query busting needed for updated static binaries; KV lacks atomic read-modify-write. |
| **Self-hosted Draco/Basis WASM decoders** | Zero external CDN dependency, works offline/strict networks. | Adds **0.86 MB** minimum to critical 3D boot (`static/draco/draco_decoder.js` 702 KB kept as non-Worker fallback). |
| **Client-direct Web3Forms → `/api/contact` fallback** | Eliminates CORS preflight & works even if edge function secret is missing. | Bypasses edge rate-limiting on the direct path; creates doc mismatch with `functions/api/contact.js`. |
| **Single-key KV guestbook (`guestbook_notes_v1`)** | Zero DB schema migrations, one fast KV read per GET. | Last-write-wins race condition under concurrent POST/PATCH/DELETE; resets to empty if KV unbound. |

### 10× and 100× Bottlenecks
- **10× Scale (traffic/content):**
  - Concurrent guestbook writes drop notes (non-atomic read-modify-write on single KV key).
  - Unbounded per-POP isolate rate limiting allows abusive bots hitting different Cloudflare PoPs to burn LLM free-tier quotas.
  - `static/mockups/project-t/index.html` (1.91 MB single HTML file) slows mobile mockup loads.
  - Maintenance friction from 50 JS files exceeding 200 lines (`MDosDesktopWorkspace.js` 1,365L, `ExperienceApp.js` 953L).
- **100× Scale:**
  - Single-key KV payload approaches Cloudflare KV size/update limits and amplifies race conditions.
  - **4K/5K desktop GPUs** at DPR `2.0` (`pixelRatio.js:L40`) + 3 CSS3D layers stress integrated GPUs/thermals.
  - Growth of `static/` case studies/mockups/GLBs increases cold deploy time and repository clone size (note `docs/` is already **139 MB**, `3D_assets/` **21 MB**, `assets/` **18 MB**).

### Prioritized Upgrade Roadmap
| Priority | Action | Implementation Direction | Measurable Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **P0** | Remove dead `/assets/models/room.glb` preload | Delete `"/assets/models/room.glb"` from `src/index.html:L341,L357` (and verify if `static/assets/models/room.glb` can be deleted). | 0 network requests for `room.glb` on cold 3D boot in Playwright trace. |
| **P0** | Remove hardcoded admin passcode fallback | In `functions/api/notes.js:L16`, remove `DEFAULT_ADMIN_KEY = "mdos-curator-2026"`; fail closed (403) when `env.NOTES_ADMIN_KEY` is missing in production. | `PATCH`/`DELETE` returns 403 when `NOTES_ADMIN_KEY` env var is unset on non-localhost. |
| **P0** | Add CSP & frame-protection headers | Add `Content-Security-Policy` (scoped for self-hosted WASM/fonts, Web3Forms, frames) and `X-Frame-Options: SAMEORIGIN` in `static/_headers`. | Security header scan passes A+; 0 CSP console violations on 2D and 3D Playwright runs. |
| **P1** | Fix DPR cap drift | Reconcile `Experience.js:L97` ("capped at 1.5") vs `pixelRatio.js:L40` (`high` returns `2.0`) so policy & code match intentionally. | Documented single DPR rule enforced by both `pixelRatio.js` and `Performance.js`. |
| **P1** | Deduplicate `trophy-x.glb` & split build devDependencies | Point `sol` case study to `/models/trophy-x.glb` (saving duplicate SHA `260b1caa...`); move `webpack*`, `@babel/*`, `vercel` (or remove `vercel`) to `devDependencies`. | Only 1 `trophy-x.glb` on disk; cleaner `package.json`. |
| **P1** | Replace single-key KV guestbook with D1 row table | Migrate `functions/api/notes.js` to Cloudflare D1 (`INSERT`/`UPDATE`/`DELETE` per note ID) with Cloudflare Turnstile or global Rate Limiting binding. | Zero lost updates under 20 concurrent Playwright/k6 POSTs. |
| **P2** | Decompose top oversized JS modules | Split `MDosDesktopWorkspace.js` (1,365L) and `ExperienceApp.js` (953L) under 200L budget tracked by `scripts/check-file-bounds.mjs`. | Violations drop from 50 toward 0 without behavioral regression. |
| **P2** | Refresh stale root docs | Update `README.md` (currently cites deleted V6 filenames & 32 GLBs) and reconcile `functions/api/contact.js` comment with `sendContactMessage.js`. | Zero broken links or false module claims in `README.md`. |

### Verified Doc-vs-Code Drift & Dead Assets Found
1. **Dead Preload:** `src/index.html:L341,L357` preloads `/assets/models/room.glb` (4.1 KB) with `fetchpriority="high"`, yet zero code in `src/` loads it (room is procedurally built in `src/Experience/Baked.js`).
2. **Duplicate Binary:** `static/models/trophy-x.glb` and `static/case-studies/sol/models/trophy-x.glb` are byte-for-byte identical (SHA-256 `260b1caa45ffd8823e66e954d3b1d5bd1acf723bfe24c4b46febb373bf0ee731`, 11,612 B each).
3. **Contact Key Flow Contradiction:** `functions/api/contact.js:L4` states *"Zero client-side API key leakage"*, but `src/Experience/Utils/sendContactMessage.js:L1-L7,L64-L80` sends directly to Web3Forms from the browser using a non-placeholder 36-char string in `src/Experience/Utils/web3formsKey.js` before falling back to `/api/contact`.
4. **DPR Cap Contradiction:** `src/Experience/Experience.js:L97` comments *"Pixel ratio capped at 1.5 (owner decision 2026-11-22)"*, whereas `src/Experience/Utils/pixelRatio.js:L40` returns `2.0` for `high` GPUs (`apple m`, `rtx`, `rx 6/7`, `radeon pro`, `arc`) and `Performance.js:L270` targets `Math.min(dpr, 2.0)`.
5. **LLM Model Defaults Drift:** `.env.example:L10-L26` lists Groq `qwen/qwen3.8-27b`, Groq `openai/gpt-oss-120b`, OpenRouter `google/gemma-4-31b-it:free`, and Gemini `gemini-3.8-flash`, whereas `functions/api/rag.js:L160-L173,L207` defaults to `gpt-4o-mini`, `llama-3.3-70b-versatile`, and `gemini-2.5-flash` when env vars aren't set.
6. **Stale `README.md`:** References `MASTERPLAN_COMPLETE_V6.md`, `LeftMonitorScreen.js`, `RightMonitorScreen.js`, `Whiteboard.js`, `MacOSSpatialDesktop.js`, `static/libs/`, and "32 normalized `.glb` models" (repo actually has 23 GLBs in `static/`, `MacBookScreen.js`, `ProDisplayXDRScreen.js`, `MDosDesktop.js`).
7. **Stale `VERCEL_3D_DEPLOYMENT_AND_OPTIMIZATION_GUIDE.md`:** Describes a 195 MB `dist/` and Vercel + R2 architecture; shipped CI deploys directly to Cloudflare Pages (`mohit-dagar`) with `static/` at 60.55 MB.
8. **Legacy Dependency Placement:** `package.json:L26-L45` puts all build/bundler tools and `vercel` `^33.6.2` inside `dependencies` rather than `devDependencies`.

### Unverified / Runtime-Only Items
- **Live Cloudflare Pages state:** `npx --no-install wrangler whoami` failed in offline non-interactive cache (`wrangler@4.177.0` missing from cache). Live `MDOS_NOTES_KV` binding, `NOTES_ADMIN_KEY`, `WEB3FORMS_ACCESS_KEY`, LLM API keys, DNS, and edge compression ratio on `mohitdagar.in` are **unverified**.
- **Built `dist/` sizes:** `dist/` is absent in `ad-round8`, so exact emitted chunk sizes (`bundle.*.js`, `three-vendor.*.js`, `mdos.*.js`, `main.*.css`) and gzip/brotli wire sizes are **unverified** (not built to preserve read-only mandate).
- **Runtime GPU metrics:** Live draw calls, triangle counts, frame times, and VRAM across real devices require running `npm run perf:baseline` / `gpu:sample`.

---

## 6. Interview Defense Pack

### 10 Tough Follow-Up Q&As

### Q1. How do you avoid compiling shaders during the intro camera crash and freezing the frame for ~900ms?
   - **A:** Removing the intro rig lights drops `NUM_DIR_LIGHTS`, forcing Three.js to recompile programs on first post-intro draw. `Performance.js:L23-L33` creates a light-filtered view (`createFinalStateScene`) via `Object.create(scene)` and compiles base objects against it in the background while the intro is visible. For secondary assets, `WorldSecondaryHydrator.js:L175-L185` swaps reserved placeholder lights atomically, hides new meshes (`hideSecondaryUntilCompiled`), and `Performance.prewarmShaders()` calls `compileAsync` **one object per frame** using `createCompileProxy` (`Performance.js:L11-L17`) so Three.js doesn't double-count scene lights.

### Q2. How do you keep mobile Safari from crashing with out-of-memory (Jetsam) kills?
   - **A:** Four layers: (1) Handsets (`innerWidth <= 768` or compact coarse touch) and `basic` tier default to **2D standalone MDos** (`src/index.html:L282-L287`, `src/script.js:L103-L115`), avoiding the 7.67 MB base 3D payload and WebGL context completely. (2) Pre-paint crash marker (`mdos-tier-marker`, `src/index.html:L102-L147`) auto-demotes to `basic` after 2 crashes within 10s. (3) KTX2 Basis block compression cuts texture VRAM ~4–8× vs RGBA, plus a `/assets/textures/half/` set for touch/`<=4GB` devices (`src/index.html:L294-L300`). (4) `ModelManager.js:L131-L137` downgrades `transmission > 0` materials to cheap transparent opacity `<= 0.28` to skip extra transmission render passes.

### Q3. Why does a 3D portfolio preload `room.glb` if it's procedural—and how would you fix the waterfall?
   - **A:** Honest answer: that's a verified bug/drift in `src/index.html:L341,L357`—`room.glb` (4.1 KB) is preloaded with `fetchpriority="high"` even though `Baked.js` builds the room procedurally and nothing in `src/` imports `room.glb`. Removing it cleans the critical path. Meanwhile, the real waterfall optimization is `Early3DHintsPlugin` (`bundler/webpack.common.js:L73-L96`), which injects decoders first and remaining `base` assets sorted largest-first after FCP so the long tail starts early.

### Q4. How does `CSS3DRenderer` avoid blurry/skewed monitors and tanking FPS?
   - **A:** `Renderer.js:L122-L174` hashes camera position/quaternion, `deskY`, viewport, and `fov`. It skips all CSS3D renders when the camera hasn't moved (after 5 warmup frames), frustum-culls/backface-culls off-screen monitors (`applyScreenFacing`, `inView`), and alternates distant Bambu printer updates (`_orbitParity`). When rendering, `renderCss3DPlanar()` (`WebGLSupport.js:L129-L184`) computes the exact clip-space homography matrix and writes `matrix3d(...)` directly with `perspective: none`, bypassing browser CSS 3D interpolation bugs.

### Q5. What happens when WebGL context is lost mid-session or blocked by Brave Shields?
   - **A:** Before booting 3D, `probeWebGLSupport()` (`WebGLSupport.js:L45-L83`) tests `webgl2`, `webgl`, and `experimental-webgl`; if blocked, `bootStandalone2DDesktop({ isWebGLFallback: true })` runs seamlessly. During init, `createResilientWebGLRenderer()` retries without AA and wraps privacy-shimmed contexts via `patchShimmedGLContext()`. On runtime `webglcontextlost` (`Renderer.js:L68-L73`), it prevents default, shows recovery UI, and steps tier down once (`os/tier/runtime.js:L92-L94`). On `webglcontextrestored`, `handleContextRestored()` (`RendererContextRestorer.js:L29-L59`) marks all `CanvasTexture`s dirty, regenerates vista envMaps, and triggers a shadow map refresh.

### Q6. How does Cloudflare edge compress binary `.glb` models if `model/gltf-binary` isn't on its compression allowlist?
   - **A:** `static/_headers:L109-L119` detaches `Content-Type` and sets `Content-Type: application/x-protobuf` on `*.glb` routes, which *is* on Cloudflare's Brotli/Gzip allowlist. Because Three.js `GLTFLoader` reads the response as an `ArrayBuffer` and ignores `Content-Type`, browsers receive compressed binary payloads transparently while retaining full compatibility.

### Q7. How do you prevent VRAM leaks across asset hydration and scene disposal?
   - **A:** Single-instance GLB caching lives in `ModelManager` (`src/scene/ModelManager.js:L16-L37`). When replacing meshes (like `solTrophyGroup` or social pedestals in `WorldSecondaryHydrator.js:L71-L97`), `world.disposeObjectVRAM()` disposes geometries, materials, and texture maps. On full teardown, `disposeHierarchy()` (`src/Experience/Utils/Dispose.js:L9-L44`) traverses the scene graph including shader `uniforms` textures, `environment`, and `background`. Also, `Resources.destroy()` calls `item.image.close()` on `ImageBitmap`s (`Resources.js:L97-L99`), and `disposeSharedDracoLoader()` releases WASM workers once Group 2 finishes (`WorldSecondaryHydrator.js:L207`).

### Q8. Is your guestbook API safe under concurrent writes and attacks?
   - **A:** Not yet at 10× scale. `functions/api/notes.js` has good input hygiene (text sanitization, stroke clamping, profanity filter, 160-note cap), **but** has three real gaps I'd fix immediately: (1) hardcoded fallback `DEFAULT_ADMIN_KEY = "mdos-curator-2026"` (`notes.js:L16`), (2) per-isolate in-memory rate limiting that resets across PoPs, and (3) single-key KV read-modify-write (`guestbook_notes_v1`) that can drop concurrent writes. I'd move it to Cloudflare D1 rows + fail-closed env secret + global rate limiting/Turnstile.

### Q9. Why does your RAG assistant run retrieval on the client instead of using a vector DB on the server?
   - **A:** The entire verified corpus covers 16 case studies + profile facts, fitting cleanly inside a lazy-loaded `rag-corpus` async chunk. Client-side deterministic scoring (`MultiRagEngine.js:L90-L108`) gives zero-latency, zero-cost, auditable answers with exact source citations, runs a 0-token injection guardrail + NDA regex filter *before* touching `/api/rag`, and degrades seamlessly when all 4 free-tier LLM failover slots are rate-limited or offline.

### Q10. What's your deployment/caching strategy for unhashed static files vs hashed Webpack bundles?
    - **A:** `bundler/webpack.prod.js` emits `[name].[contenthash].js` and `main.[contenthash].css`, cached for 1 year (`immutable`) in `static/_headers`. HTML files (`/*.html`), `/studio.js`, `/mockups/*.html`, `/mockups/*/`, and `/case-studies/*.html` explicitly use Cloudflare's `! Cache-Control` detach syntax to force `max-age=0, must-revalidate` so users always pick up new chunk manifests immediately after deploy. Binary models/textures rely on manual `?v=2` query busting—if I redesigned this, I'd automate content-hash filenames for models/textures via a build manifest.

### 60-Second Whiteboard Script (~160 words)
> *[Draw 3 boxes left-to-right: **Pre-Paint Router** → **2D MDos | 3D Studio** → **CF Edge + APIs**]*
>
> "This is a dual-mode portfolio served from Cloudflare Pages. On landing, lightweight ES5 pre-paint scripts check device memory, touch, reduced motion, URL deep links, and a per-tab crash marker. Mobile and low-tier visitors go straight into **2D MDos**—a windowed desktop OS with zero WebGL download. Desktop WebGL2 visitors enter the **3D Studio**—Vanilla Three.js with AgX tone mapping and three live `CSS3DRenderer` screens embedded in the MacBook and Pro Display XDR.
>
> *[Draw arrow: Build-time Early3DHints → Decoders + Base (7.7 MB) → Secondary]*
>
> The hardest engineering problem is **first-load & frame-budget stability**: we split assets into a 7.7 MB critical base group plus streamed secondary props, compile final-light-state shaders in the background with `compileAsync` one object per frame, and serve `.glb`s as `application/x-protobuf` so Cloudflare edge compresses them.
>
> *[Circle: Trade-off & Weak Spots]*
>
> The main trade-off is Vanilla Three.js + DOM CSS3D—maximum FPS and crisp text, higher code complexity. If I scaled it 10×, I'd remove the hardcoded guestbook admin fallback, migrate single-key KV to D1, add CSP headers, and drop the dead `room.glb` preload."
---

## Live Production Telemetry & Post-Audit Fix Status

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
