/**
 * Context-aware chat widget for the Top Interview 150 portal.
 *
 * IIFE on purpose (see CHATBOX_PROGRESS.md D-3): docs/index.html relies on real
 * globals from its inline handlers, so a deferred `type="module"` would be a
 * lifecycle hazard here. Encapsulation is still achieved — this file adds
 * exactly one global, `window.LtChat`, which exists as a test/debug seam.
 *
 * Talks to POST /api/chat and reads the SSE response. See
 * CHATBOX_PROGRESS.md for the wire contract and the reasoning behind the
 * security controls; nothing in this file is load-bearing for the server.
 *
 * ── How a reply is painted ────────────────────────────────────────────────
 * The network hands us text in bursts of whatever bytes arrived, which is why
 * the first implementation looked like this: it assigned the whole accumulated
 * buffer to `textContent` on every delta. That is one visible step (SSE frames
 * routinely arrive many-per-read), in plain text, with no markdown — so the
 * reader got an unformatted wall that then snapped into place at the end.
 *
 * The answer is now *revealed*, not *displayed*:
 *   1. `state.reveal` is a cursor into the accumulated text. A rAF pump
 *      (`pumpReveal`) advances it at a human pace, landing on word boundaries.
 *   2. `paintReveal` splits the revealed text at the last block boundary that
 *      cannot still change (`stableSplit`), renders that prefix as real
 *      markdown, and the unfinished remainder as escaped text with a caret.
 *   3. Mermaid diagrams render progressively as complete fences settle
 *      and re-render on theme toggle, while full-pass transforms finalize at turn end.
 *
 * The network can outrun the eye, so the pump sprints when its backlog grows
 * and the turn end never leaves the reader waiting for an animation to finish.
 */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ *
   * Config
   * ------------------------------------------------------------------ */

  /** Same-origin by default. Set to an absolute URL to host the API separately. */
  var API_BASE = '';

  /** Client-side cap. The server also truncates by tokens; this is the cheap first pass. */
  var MAX_CONTEXT_CHARS = 40000;

  /** If the provider says nothing for this long, surface a timeout instead of spinning. */
  var FIRST_TOKEN_TIMEOUT_MS = 25000;

  /** Treat "within this many px of the bottom" as still following the stream. */
  var AUTOSCROLL_SLACK = 64;

  /* --- reveal pacing ------------------------------------------------- */

  /** Reveal pace in characters per second (~35 words/s: visibly word-by-word). */
  var REVEAL_CPS = 200;

  /**
   * Backlog above this many chars means the network is far ahead of the eye, so
   * the pump sprints rather than leaving a long silent tail. Deliberately high:
   * a normal paragraph of answer is well under it, and sprinting there is what
   * makes a fast provider look like it dumped the answer.
   */
  var REVEAL_SPRINT_AT = 2500;

  /** Sprint multiplier, so a long answer never leaves a long silent tail. */
  var REVEAL_SPRINT_MULT = 5;

  /** Extra pace once the network is done and the pump is only catching up. */
  var REVEAL_DRAIN_MULT = 1.6;

  /**
   * A single token longer than this is cut mid-word rather than stalled on.
   * Without the escape hatch one 500-char base64 blob would freeze the reveal
   * until the whole word had arrived.
   */
  var REVEAL_HARD_CHARS = 28;

  /** Composer grows with the question up to this height, then scrolls. */
  var COMPOSER_MAX_H = 168;

  /** Height the panel may be dragged down to: header plus composer, and no more. */
  var PANEL_MIN_H = 200;

  /** Page left visible above a full-height panel, so the sheet never takes over. */
  var PANEL_TOP_PEEK = 56;

  /** Where the reader's panel height is remembered, beside the rail's width. */
  var PANEL_H_KEY = 'lt150-chat-h';

  var state = {
    articleId: null,
    articleTitle: '',
    messages: [], // { role, content, ts, status }
    open: false,
    mode: 'docked',
    prevMode: 'docked',
    floatRect: { x: 800, y: 80, w: 420, h: 560 },
    snapStep: '40dvh',
    streaming: false,
    controller: null,
    firstTokenTimer: null,
    statusOverride: '',
    pinScroll: true,
    lastFocus: null,
    reveal: null,
    animated: Object.create(null),
    composerExpanded: false,
  };

  var el = {};

  /* ------------------------------------------------------------------ *
   * Small helpers
   * ------------------------------------------------------------------ */

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function $(id) {
    return document.getElementById(id);
  }

  function nowLabel() {
    var d = new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function reducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /* ------------------------------------------------------------------ *
   * Page context
   * ------------------------------------------------------------------ */

  /**
   * Resolve the open guide's record in `window.CURRICULUM_DATA`.
   *
   * The portal keeps the open article in the URL hash and `curriculum-data.js`
   * is already loaded on every page, so this needs no coupling to the portal's
   * internals — the hash is the source of truth, exactly as it is for the
   * article id the widget already tracks.
   *
   * The index is built once and lazily: the file is ~3MB, so walking it on
   * every keystroke-free render would be silly, but so would paying for it on a
   * page that never opens the chat.
   */
  var entryIndex = null;

  function indexCurriculum() {
    if (entryIndex) return entryIndex;
    entryIndex = new Map();
    var data = window.CURRICULUM_DATA;
    if (!Array.isArray(data)) return entryIndex;
    data.forEach(function (cat) {
      if (!cat || !Array.isArray(cat.items)) return;
      cat.items.forEach(function (item) {
        if (item && item.id) entryIndex.set(item.id, { category: cat.category || '', item: item });
      });
    });
    return entryIndex;
  }

  function currentEntry() {
    var id = currentArticleId();
    if (!id || id === '__home__') return null;
    return indexCurriculum().get(id) || null;
  }

  /**
   * Which kind of page the reader is on.
   *
   * The discriminators are facts about the data rather than a hardcoded page
   * list: the 150 problems are exactly the records that carry a LeetCode link,
   * and the foundations primers are the FOUNDATIONS category. Everything else is
   * a long-form guide.
   */
  function pageKind() {
    var entry = currentEntry();
    if (!entry) return 'home';
    if (entry.item.leetcodeLink) return 'problem';
    if (/^FOUNDATIONS/i.test(entry.category)) return 'primer';
    return 'guide';
  }

  /**
   * The headings actually on screen.
   *
   * Read from the DOM rather than the raw markdown on purpose: this is what the
   * reader can see, so a suggestion can only ever name a section that exists in
   * front of them. Home counts too — it renders its own headings.
   *
   * h1 is excluded: it is the page title, which the empty state already shows,
   * and "Explain <the title you are reading>" is a question with no answer.
   */
  function pageHeadings() {
    var root = $('articleContent');
    if (!root) return [];
    return Array.prototype.slice
      .call(root.querySelectorAll('h2, h3'))
      .map(function (h) { return cleanHeading(h.textContent); })
      .filter(function (t) { return t && t.length > 2 && t.length < 110; });
  }

  /** Strip markdown noise and the manual's "4. " section numbering from a heading. */
  function cleanHeading(s) {
    return String(s == null ? '' : s)
      .replace(/[`*_]/g, '')
      .replace(/^\s*#+\s*/, '')
      .replace(/^\d+(\.\d+)*[.)]?\s+/, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * A heading reduced to something that fits a chip.
   *
   * Cuts at a clause boundary first (a parenthetical, an "&", a colon, a comma)
   * so a truncation never lands mid-phrase — "JavaScript-Specific Gotchas & V8
   * Optimizations" becomes "JavaScript-Specific Gotchas", not "JavaScript-Specif…".
   */
  function compactHeading(text, max) {
    var t = String(text || '').replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
    if (t.length <= max) return t;
    var m = /^(.*?)(?:\s+&\s+|:\s+|,\s+)/.exec(t);
    if (m && m[1].length >= 18 && m[1].length <= max * 1.4) return m[1].trim();
    var cut = t.slice(0, max);
    var sp = cut.lastIndexOf(' ');
    if (sp > max * 0.6) cut = cut.slice(0, sp);
    return cut.replace(/[\s,;:.\-–—&]+$/, '') + '…';
  }

  /**
   * Headings too generic to be worth a question.
   *
   * "Executive Summary" and "Detailed Analysis" are scaffolding: asking the
   * assistant to explain one produces a question with no anchor.
   */
  var GENERIC_HEADING = /^(executive summary|summary|key findings|detailed analysis|introduction|intro|overview|conclusion|contents|table of contents|appendix|references|notes|background)\b/i;

  function pickHeadings(list, test, count) {
    var out = [];
    for (var i = 0; i < list.length && out.length < count; i++) {
      var h = list[i];
      if (GENERIC_HEADING.test(h)) continue;
      if (test && !test.test(h)) continue;
      out.push(h);
    }
    return out;
  }

  /**
   * Vocabulary that belongs to the problem guides only.
   *
   * Used as a guard, not as a filter for generation: whatever a page's own
   * headings suggest, a primer or a MAANG guide must never be offered
   * "walk me through the dry run", because there is no dry run there to read.
   */
  var PROBLEM_ONLY = /\bbrute force\b|\bdry run\b|\btime complexity\b|\blevel\s*[123]\b|\bcanonical\b|\bleetcode\b|\bheap\b|\btwo pointers?\b|\bsliding window\b/i;

  function notProblemVocabulary(list) {
    return list.filter(function (q) { return !PROBLEM_ONLY.test(q); });
  }

  /**
   * Suggestions for the page in front of the reader.
   *
   * Everything here is assembled from that page's own title, category and
   * headings. The previous implementation returned one constant array of three
   * DSA strings for every page, which is why a foundations primer and a
   * behavioural-interview guide both offered "Explain the brute force in one
   * line" — a question about content those pages do not contain.
   */
  function buildSuggestions() {
    var entry = currentEntry();
    var kind = pageKind();
    var headings = pageHeadings();
    var title = entry ? cleanHeading(entry.item.title) : 'this manual';
    var out = [];

    if (kind === 'problem') {
      // The 150 problem guides share one fixed 6-section schema, so a verified
      // section can be named by its short fixed label instead of quoting the
      // whole heading — "Level 3: Most Optimal / Canonical Approach (Single-Pass
      // Hash Map with Complement Interception)" is not a chip.
      var lv1 = pickHeadings(headings, /level\s*1|brute/i, 1)[0];
      var lv2 = pickHeadings(headings, /level\s*2|optimi[sz]ed/i, 1)[0];
      var lv3 = pickHeadings(headings, /level\s*3|canonical|most optimal/i, 1)[0];
      var gotchas = pickHeadings(headings, /gotcha|v8|javascript-specific|optimi[sz]ation/i, 1)[0];
      var followups = pickHeadings(headings, /follow-?up|extension|real-world/i, 1)[0];

      if (lv3) out.push('Walk me through Level 3: the canonical approach');
      else if (lv1) out.push('Walk me through ' + compactHeading(lv1, 34));
      if (lv2) out.push('Show the dry run for Level 2: the optimized pass');
      if (gotchas) out.push('Ask about ' + compactHeading(gotchas, 34));
      if (followups) out.push('Ask about ' + compactHeading(followups, 34));
      if (!out.length) out.push('Explain this problem like I am about to be interviewed on it');

    } else if (kind === 'primer') {
      pickHeadings(headings, /pitfall|quirk|gotcha|trap/i, 2).forEach(function (h) {
        out.push('Explain ' + compactHeading(h, 38));
      });
      pickHeadings(headings, /checklist|polyfill|pattern|structure/i, 1).forEach(function (h) {
        out.push('Show a runnable example of ' + compactHeading(h, 30));
      });
      out.push('Which of these bite hardest in a real interview?');
      out = notProblemVocabulary(out);

    } else if (kind === 'guide') {
      pickHeadings(headings, null, 3).forEach(function (h) {
        out.push('Explain ' + compactHeading(h, 38));
      });
      out.push('What is the single most important thing here?');
      out.push('Turn this into a 30-day study plan');
      out = notProblemVocabulary(out);

    } else {
      // Home: no guide is open, so orient rather than pretend. Its own headings
      // are the honest source of "what can I ask about this site".
      pickHeadings(headings, /guide|roadmap|how to use|what each/i, 2).forEach(function (h) {
        out.push('Tell me about ' + compactHeading(h, 34));
      });
      out.push('Where should I start, and in what order?');
      out.push('How do I track my progress?');
      out = notProblemVocabulary(out);
    }

    // Dedupe, drop empties, and cap the list. Chips are a starting point, not a menu.
    var seen = {};
    return out
      .map(function (q) { return String(q).replace(/\s+/g, ' ').trim(); })
      .filter(function (q) {
        if (!q || seen[q]) return false;
        seen[q] = true;
        return true;
      })
      .slice(0, 4);
  }

  /**
   * Pull the readable text of the guide currently on screen.
   *
   * Degrades rather than throws: every selector is optional, and a portal with
   * nothing rendered yields ''. The server treats '' honestly ("no guide text was
   * captured") instead of hallucinating context.
   */
  function extractPageContext() {
    var root =
      $('articleContent') ||
      document.querySelector('.prose') ||
      document.querySelector('article') ||
      null;
    if (!root) return '';

    // Clone so we can strip noise without touching the live DOM.
    var clone = root.cloneNode(true);
    // Preserve Mermaid diagram source text if available before stripping SVG chrome.
    clone.querySelectorAll('.mermaid').forEach(function (m) {
      var src = m.getAttribute('data-src') || m.getAttribute('data-mermaid-src');
      if (src) {
        var pre = document.createElement('pre');
        pre.textContent = '```mermaid\n' + src.trim() + '\n```';
        m.replaceWith(pre);
      } else {
        m.remove();
      }
    });
    var junk = [
      'script', 'style', 'noscript', 'svg', 'button', 'iframe', 'form',
      '.mermaid', '.copy-btn', '.copy-flash', '.chat-code-copy', '.no-context',
      '[aria-hidden="true"]',
    ];
    junk.forEach(function (sel) {
      clone.querySelectorAll(sel).forEach(function (n) { n.remove(); });
    });

    // Text nodes carry the guide; attributes carry the noise (long hrefs, ids).
    // Preserve 2–8 space code block indentation while collapsing pathological runs.
    var text = clone.textContent || '';
    text = text
      .replace(/\u00a0/g, ' ')
      .replace(/[ \t]{12,}/g, '  ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (text.length > MAX_CONTEXT_CHARS) {
      var head = Math.ceil(MAX_CONTEXT_CHARS * 0.7);
      var tail = MAX_CONTEXT_CHARS - head;
      text = text.slice(0, head) + '\n\n[... content elided by the browser ...]\n\n' + text.slice(text.length - tail);
    }
    return text;
  }

  /** Title of the open guide, for the API payload and the panel header. */
  function currentTitle() {
    // The curriculum record is the same string the sidebar shows, so the header
    // and the nav never disagree. Falls back to the DOM for pages it does not
    // know about.
    var entry = currentEntry();
    if (entry && entry.item.title) return String(entry.item.title).trim();
    var h1 = document.querySelector('#articleContent h1');
    if (h1 && h1.textContent.trim()) return h1.textContent.trim();
    var crumbs = $('crumbRow');
    if (crumbs) {
      var t = crumbs.textContent.replace(/\s*\/\s*/g, ' · ').trim();
      if (t) return t;
    }
    return document.title || 'this page';
  }

  function currentCategory() {
    var entry = currentEntry();
    if (entry && entry.category) return entry.category;
    var crumbs = $('crumbRow');
    if (!crumbs) return '';
    var first = crumbs.querySelector('span');
    return first ? first.textContent.trim() : '';
  }

  function currentArticleId() {
    // The portal keeps the open article in the URL hash, and history.replaceState
    // writes it on every openArticle(), so this is always current — including for
    // the home landing view, where the hash is cleared.
    var h = (location.hash || '').replace(/^#/, '');
    return h || '__home__';
  }

  /* ------------------------------------------------------------------ *
   * Persistence
   * ------------------------------------------------------------------ *
   * `localStorage`, not `sessionStorage`, and not IndexedDB.
   *
   * sessionStorage was the actual defect: it is per-tab, so a thread died with
   * the tab. IndexedDB would fix that too, but it makes every read a promise, and
   * messageNode(), clearCurrent() and the per-guide thread swap are all built on
   * readStore() being SYNCHRONOUS. localStorage fixes the defect for free and
   * keeps that ordering. Same key as before, so nothing else had to change.
   *
   * The cost of the fix is a privacy one, and it is real: history that outlives
   * the tab is readable by anyone at the same browser profile. Retention is the
   * mitigation, so it is bounded three ways — a byte cap with oldest-first
   * eviction, a 30-day TTL, and a control that erases every thread at once.
   */

  /** Per-article chat history, so switching guides keeps separate threads. */
  var STORAGE_KEY = 'lt150-chat-v1';

  /**
   * Consecutive-429 counter, stored beside the store rather than inside it.
   *
   * It is not a thread, and `lt150-chat-v1` is a flat {articleId: entry} map that
   * the cap and the TTL both walk. A magic key inside it would have to be special
   * -cased in three places to avoid being treated as a 30-day-old conversation.
   */
  var GATE_KEY = STORAGE_KEY + ':gate';

  /**
   * Retention window. 30 days matches the session cookie's own 30-day expiry, so
   * a signed-in reader's history does not outlive their session by much.
   */
  var STORE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

  /**
   * Byte budget for the whole store.
   *
   * Measured, not guessed (2026-09-28). Built from this manual's own guide
   * markdown as a stand-in for model output — same LaTeX, same fenced code, same
   * dry-run tables — at the shape the widget actually keeps, `slice(-40)` of
   * ~5 KB answers:
   *
   *   p50 per message   5,226 B      p99 5,340 B      max 5,348 B
   *   one full thread    107,271 B    (40 messages)
   *   20 such threads    2,147,153 B
   *
   * 1 MiB therefore holds ~10 maxed-out threads. It is a fifth of the 5 MiB
   * origin quota, which is shared with this portal's progress, judge-draft, rail
   * and nav keys, and a setItem that overruns throws — and a throw here would
   * cost the reader persistence for the WHOLE origin, not just chat. Headroom is
   * the point; a tighter cap would start evicting threads a reader still wants.
   */
  var STORE_MAX_BYTES = 1048576;

  /** Messages kept per guide. */
  var MAX_MESSAGES = 40;

  /* --- 429 soft gate (D-10) ------------------------------------------ */

  /** A session RAISES the rate limit; it never gates chat. Offer it from here. */
  var GATE_AFTER = 3;

  /** Ceiling on the counter, so a long outage cannot nag a reader indefinitely. */
  var GATE_MAX = 5;

  /**
   * Two 429s an hour apart are not a burst. Without this window a reader who hit
   * the limit once last week would be "offered a sign-in" on their next single 429
   * today, which is nagging rather than a remedy.
   */
  var GATE_WINDOW_MS = 15 * 60 * 1000;

  /** UTF-8 byte length, because the localStorage quota is accounted in bytes. */
  function byteLength(s) {
    try { return new Blob([s]).size; } catch (e) { return s.length; }
  }

  function loadStore() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var parsed = raw ? JSON.parse(raw) : null;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function writeStore(store) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch (e) {
      /* private mode / quota — chat still works for this session */
    }
  }

  /**
   * Adopt threads written by the previous sessionStorage build.
   *
   * A reader who was mid-conversation when this shipped has their history only
   * in sessionStorage, and losing it on deploy is a real regression. localStorage
   * wins on conflict (it is the newer medium), the session copy is then dropped
   * so it cannot come back or be counted twice, and a malformed value is
   * discarded rather than retried on every read.
   */
  function migrateFromSession(store) {
    var raw;
    try { raw = sessionStorage.getItem(STORAGE_KEY); } catch (e) { return false; }
    if (!raw) return false;
    try {
      var old = JSON.parse(raw);
      if (old && typeof old === 'object' && !Array.isArray(old)) {
        Object.keys(old).forEach(function (id) {
          if (!store[id]) store[id] = old[id];
        });
      }
    } catch (e) { /* malformed: drop it below rather than re-parsing forever */ }
    try { sessionStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
    return true;
  }

  /**
   * Apply the TTL, then the byte cap, oldest first.
   *
   * Returns true if anything was removed, so the caller knows to persist. Done on
   * READ as well as write: a reader who has stopped chatting should still have
   * their store shrink, and it makes "the store never exceeds the cap" hold
   * without depending on a future write.
   */
  function pruneStore(store) {
    var now = Date.now();
    var changed = false;

    Object.keys(store).forEach(function (id) {
      var entry = store[id];
      if (!entry || typeof entry !== 'object' || typeof entry.updatedAt !== 'number'
          || now - entry.updatedAt > STORE_TTL_MS) {
        delete store[id];
        changed = true;
      }
    });

    while (byteLength(JSON.stringify(store)) > STORE_MAX_BYTES) {
      var oldestId = null;
      var oldest = Infinity;
      Object.keys(store).forEach(function (id) {
        var at = store[id] && store[id].updatedAt;
        if (typeof at === 'number' && at < oldest) { oldest = at; oldestId = id; }
      });
      // A single thread bigger than the whole budget is kept: deleting the
      // conversation the reader is currently in is worse than a setItem that
      // may throw, and the old code already degraded to "unsaved" in that case.
      if (oldestId === null) break;
      delete store[oldestId];
      changed = true;
    }
    return changed;
  }

  /**
   * The store, pruned and migrated.
   *
   * Synchronous by contract: the init path, the per-guide swap and clearCurrent()
   * all call this and immediately use the result.
   */
  function readStore() {
    var store = loadStore();
    var migrated = migrateFromSession(store);
    var pruned = pruneStore(store);
    if (migrated || pruned) writeStore(store);
    return store;
  }

  function saveStore(turn) {
    var targetId = (turn && turn.articleId) || state.articleId;
    var targetMsgs = (turn && turn.messages) || state.messages;
    var store = readStore();
    store[targetId] = {
      updatedAt: Date.now(),
      messages: targetMsgs.slice(-MAX_MESSAGES),
    };
    pruneStore(store);
    writeStore(store);
  }

  function loadForArticle(id) {
    var entry = readStore()[id];
    state.messages = entry && Array.isArray(entry.messages)
      ? entry.messages.filter(function (m) { return m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string'; })
      : [];
    // A restored thread has already been read, so nothing in it re-animates.
    state.animated = Object.create(null);
  }

  function clearCurrent() {
    state.messages = [];
    state.animated = Object.create(null);
    var store = readStore();
    delete store[state.articleId];
    writeStore(store);
    renderLog();
    autoGrow();
    el.input.focus();
  }

  /**
   * Erase every guide's thread, not just the open one.
   *
   * Separate from clearCurrent because the two have very different consequences
   * and only one of them is obvious from its label: this one has no undo, and it
   * takes every conversation on the device with it. The gate counter goes too —
   * it is part of this widget's local state, and leaving it behind would mean
   * "clear all chats" did not.
   */
  function clearAllChats() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
    try { localStorage.removeItem(GATE_KEY); } catch (e) { /* ignore */ }
    state.messages = [];
    state.animated = Object.create(null);
    renderLog();
    autoGrow();
    el.input.focus();
  }

  /* --- 429 soft gate ------------------------------------------------- */

  function readGate() {
    try {
      var raw = localStorage.getItem(GATE_KEY);
      var parsed = raw ? JSON.parse(raw) : null;
      return parsed && typeof parsed.count === 'number' ? parsed : { count: 0, at: 0 };
    } catch (e) {
      return { count: 0, at: 0 };
    }
  }

  function writeGate(gate) {
    try { localStorage.setItem(GATE_KEY, JSON.stringify(gate)); } catch (e) { /* ignore */ }
  }

  /** Record a rate-limited attempt; true from the third of a burst onward. */
  function noteRateLimited() {
    var gate = readGate();
    var now = Date.now();
    var carried = gate.at && now - gate.at <= GATE_WINDOW_MS ? gate.count : 0;
    var count = Math.min(carried + 1, GATE_MAX);
    writeGate({ count: count, at: now });
    return count >= GATE_AFTER;
  }

  /** Any turn that got through the limiter ends the streak. */
  function noteTurnAllowed() {
    if (readGate().count) writeGate({ count: 0, at: 0 });
  }

  /* ------------------------------------------------------------------ *
   * Markdown rendering
   * ------------------------------------------------------------------ */

  /**
   * Render any Mermaid diagrams inside `scope`, and only those.
   *
   * `mermaid.initialize` is GLOBAL state, not per-call, and the portal's
   * openArticle() re-initialises it to `securityLevel: 'loose'` before an
   * unscoped `mermaid.run()`. So initialize() is called before *every* run here,
   * not once: a one-way "already initialised" latch left every chat diagram after
   * the reader opened a guide rendering under the article's 'loose'. The
   * consequence is not cosmetic — Mermaid binds a `click`/`href` directive into a
   * live `<a xlink:href>` only at 'loose', so a model-authored `click A
   * "javascript:…"` became a clickable javascript: URL in the chat bubble, and
   * `fetch_page` lets a stranger's page influence what the model emits.
   *
   * The run stays scoped to `scope`, which keeps the chat's own diagrams out of
   * the article's page-wide pass. The source is already DOMPurify'd and escaped
   * by the renderer, so a parse failure can only cost the picture, never the
   * message — hence the fallback to a plain <pre>.
   */
  async function renderMermaid(scope) {
    if (!window.mermaid) return;
    var nodes = Array.prototype.slice.call(scope.querySelectorAll('.ltc-mermaid'));
    if (!nodes.length) return;

    // Captured before run(): Mermaid overwrites the node's contents with an
    // <svg>, so the source is only readable up to this point. Persist it in
    // data-mermaid-src so theme toggles can re-render existing chat diagrams.
    var sources = nodes.map(function (n) {
      var saved = n.getAttribute('data-mermaid-src') || n.textContent;
      n.setAttribute('data-mermaid-src', saved);
      return saved;
    });

    try {
      var isLight = typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'light';
      window.mermaid.initialize({
        startOnLoad: false,
        theme: isLight ? 'default' : 'dark',
        securityLevel: 'strict',
        themeVariables: isLight
          ? { primaryTextColor: '#111827', edgeLabelBackground: '#F3F4F6' }
          : { primaryTextColor: '#E9EDF4', edgeLabelBackground: '#1A2130' },
      });
      await window.mermaid.run({ nodes: nodes });
    } catch (e) { /* handled by the check below, which covers both cases */ }

    // A parse failure is NOT always a throw: Mermaid injects an <svg> tagged
    // aria-roledescription="error" (or containing .error-icon / .error-text in
    // Mermaid v10) that collapses or renders an error bomb. Checking only for a
    // missing <svg> therefore left a broken box in the bubble, so the error
    // markers decide a fallback to the source.
    nodes.forEach(function (n, i) {
      if (n.parentNode === null) return; // already replaced, or detached by a re-render
      var failed = n.querySelector('[aria-roledescription="error"], .error-icon, .error-text') || !n.querySelector('svg');
      if (!failed) return;
      var pre = document.createElement('pre');
      pre.className = 'ltc-mermaid-error';
      // A bare <pre> of source is indistinguishable from a broken box: the
      // reader cannot tell a diagram was attempted, or that what they are
      // looking at is meant to be readable. The label is a real element rather
      // than a CSS ::before so a screen reader announces it and so a test can
      // assert it — a generated-content label is neither.
      var note = document.createElement('span');
      note.className = 'ltc-mermaid-error-note';
      note.textContent = 'This diagram could not be parsed, so its source is shown instead.';
      pre.appendChild(note);
      pre.appendChild(document.createTextNode(sources[i]));
      n.replaceWith(pre);
    });
  }

  var VIZ_LANGS = ['viz-array'];

  /**
   * Build the HTML for a `~~~viz-array` block: an array drawn as real cells,
   * with pointer markers, a Map row and a Set row.
   *
   * Returns null for anything unusable so the caller can fall back to an ordinary
   * code block. That fallback is the point: a malformed payload must degrade to
   * "here is the JSON the model produced", never to an empty box.
   *
   * Everything interpolated goes through esc(). The only value that becomes part
   * of an attribute is `grid-column`, and that is a Number() that has been clamped
   * to the cell count, so it cannot carry CSS.
   */
  function renderViz(source) {
    var data;
    try { data = JSON.parse(source); } catch (e) { return null; }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;

    var cells = Array.isArray(data.cells) ? data.cells : [];
    if (!cells.length || cells.length > 40) return null;

    var out = '<div class="viz-array">';
    if (data.title != null) out += '<div class="viz-title">' + esc(data.title) + '</div>';

    // One grid for cells AND pointers. Two separate grids with the same
    // grid-column values silently drift apart, because each sizes its own tracks
    // from its own content (the cell row is max-content wide, the pointer row is
    // not), so a pointer labelled for index 1 lands under a different cell.
    out += '<div class="viz-grid" style="--viz-cols:' + cells.length + '">';
    cells.forEach(function (c, i) {
      var isObj = c && typeof c === 'object';
      var v = isObj ? c.v : c;
      var state = isObj && c.state != null ? String(c.state) : '';
      // Constrained so the class name can never be attacker-chosen markup.
      var safe = /^[a-z-]{1,12}$/i.test(state) ? ' is-' + state : '';
      out += '<div class="viz-cell' + safe + '" style="grid-area:1/' + (i + 1) + '">' + esc(v) + '</div>';
    });

    var pointers = Array.isArray(data.pointers) ? data.pointers : [];
    pointers.forEach(function (p) {
      var i = Number(p && p.i);
      if (!isFinite(i) || i < 0) return;
      // data-at stays 0-based so it matches the `i` in the payload and ordinary
      // array indexing; the row/column placement above is 1-based CSS.
      var col = Math.min(Math.floor(i), cells.length - 1) + 1;
      out += '<div class="viz-pointer-slot" style="grid-area:2/' + col + '">'
        + '<span class="viz-pointer" data-at="' + Math.floor(i) + '">' + esc(p.label == null ? i : p.label) + '</span>'
        + '</div>';
    });
    out += '</div>';

    if (Array.isArray(data.map) && data.map.length) {
      out += '<div class="viz-row viz-map"><span class="viz-row-label">Map</span>';
      data.map.forEach(function (pair) {
        var isPair = Array.isArray(pair);
        out += '<span class="viz-pair"><span class="viz-k">' + esc(isPair ? pair[0] : pair) + '</span>'
          + '<span class="viz-arrow">→</span>' + esc(isPair ? pair[1] : '') + '</span>';
      });
      out += '</div>';
    }

    if (Array.isArray(data.set) && data.set.length) {
      out += '<div class="viz-row viz-set"><span class="viz-row-label">Set</span>';
      data.set.forEach(function (v) { out += '<span class="viz-item">' + esc(v) + '</span>'; });
      out += '</div>';
    }

    return out + '</div>';
  }

  /**
   * A marked renderer that bakes a copy button into every fenced code block.
   *
   * marked changed this signature: v15+ passes a single token object
   * ({ text, lang, escaped }) while v12-v14 passed (code, infostring). The CDN
   * script is pinned to an exact version, so only one shape is live — the shim
   * is kept anyway, so a deliberate version bump cannot silently turn every
   * code block in a chat answer into a blank box. `code` is escaped here because
   * a custom renderer returns raw HTML that marked will not re-escape.
   */
  var PSEUDO_LANGS = ['pseudocode', 'pseudo', 'algo', 'algorithm'];
  var CODE_LANGS = [
    'js', 'javascript', 'ts', 'typescript', 'jsx', 'tsx',
    'py', 'python', 'java', 'cpp', 'c++', 'c', 'cs', 'csharp',
    'go', 'rust', 'rs', 'rb', 'ruby', 'php', 'swift', 'kt', 'kotlin',
    'scala', 'sql', 'json', 'html', 'css', 'sh', 'bash', 'shell'
  ];

  /**
   * Detect whether a fenced block is algorithmic pseudocode rather than a
   * concrete programming language. Guides and model replies frequently fence
   * pseudocode as ```pseudocode, ```pseudo, ```text, ```plaintext, or an
   * untagged ``` block using keywords like FUNCTION, FOR ... FROM ... TO,
   * IF ... THEN, RETURN, SORT, or <- / ← assignment arrows.
   */
  function isPseudocode(lang, code) {
    var l = String(lang || '').toLowerCase();
    if (PSEUDO_LANGS.indexOf(l) !== -1) return true;
    if (CODE_LANGS.indexOf(l) !== -1) return false;
    var src = String(code || '');
    var looksLikeRealCode =
      /\b(?:const|let|var)\s+[a-zA-Z_$][\w$]*\s*=|=>|\bconsole\.log\b|\bnew\s+(?:Map|Set|Array|WeakMap)\b|\bdef\s+[a-zA-Z_]\w*\s*\(|\bpublic\s+(?:class|static|int|void)\b|#include\s*</.test(src) &&
      !/(?:\b(?:FUNCTION|PROCEDURE|ALGORITHM|THEN|REPEAT|UNTIL)\b|<-|←|:=)/i.test(src);
    if (looksLikeRealCode) return false;
    if (l === 'text' || l === 'plaintext' || l === 'txt') return true;
    if (!l) {
      return /(?:\b(?:FUNCTION|PROCEDURE|ALGORITHM|INPUT|OUTPUT|BEGIN|END|FOR\b|WHILE\b|REPEAT\b|UNTIL\b|IF\b|THEN\b|ELSE\b|RETURN\b|INITIALIZE|SET\b|SORT\b|SWAP\b|COPY\b|INSERT\b|APPEND\b|PUSH\b|POP\b|ENQUEUE\b|DEQUEUE\b|STEP\b)\b|<-|←|:=|→|->)/i.test(src);
    }
    return false;
  }

  function makeRenderer() {
    var renderer = new marked.Renderer();
    renderer.code = function (a, b) {
      var code = a && typeof a === 'object' ? a.text : a;
      var langRaw = a && typeof a === 'object' ? a.lang : b;
      var lang = String(langRaw || '').split(/\s+/)[0];

      // A diagram is a picture, not source: no copy button, and it needs the
      // Mermaid pass rather than a <pre>. Falls back to a normal code block if
      // the CDN never loaded, so the source is still readable.
      if (lang === 'mermaid' && window.mermaid) {
        return '<div class="mermaid ltc-mermaid">' + esc(code) + '</div>';
      }

      // Structured visualisations: try the rich form, else show the raw payload.
      if (VIZ_LANGS.indexOf(lang) !== -1) {
        var viz = renderViz(code);
        if (viz) return viz;
      }

      var isPseudo = isPseudocode(lang, code);
      var kind = isPseudo ? 'pseudocode' : 'code';
      var langLabel = isPseudo ? 'pseudocode' : (lang ? esc(lang) : 'code');
      var prismLang = lang ? esc(lang) : (isPseudo ? 'pseudocode' : 'javascript');
      var cls = ' class="language-' + prismLang + '"';
      return (
        '<div class="chat-code" data-code-kind="' + kind + '">' +
        '<div class="chat-code-head">' +
        '<span class="chat-code-lang">' + langLabel + '</span>' +
        '<button class="chat-code-copy" type="button" data-copy aria-label="Copy code to clipboard">Copy</button>' +
        '</div>' +
        '<pre><code' + cls + '>' + esc(code) + '</code></pre>' +
        '</div>'
      );
    };
    return renderer;
  }

  var renderer = null;
  function getRenderer() {
    if (!renderer && window.marked && window.marked.Renderer) renderer = makeRenderer();
    return renderer;
  }

  /**
   * Enrich Prism's JavaScript grammar and register a dedicated pseudocode
   * grammar (plus common language aliases) so both code and pseudocode boxes
   * inside the chatbox tokenize with rich, editor-grade semantic spans.
   */
  var prismReady = false;
  function ensurePrismGrammars() {
    if (prismReady || !window.Prism || !window.Prism.languages) return;
    var L = window.Prism.languages;

    if (L.javascript) {
      if (L.insertBefore) {
        L.insertBefore('javascript', 'keyword', {
          'builtin': /\b(?:Map|Set|WeakMap|WeakSet|Array|Object|String|Number|Boolean|Symbol|BigInt|Math|JSON|Promise|RegExp|Error|Date|console|window|document|Infinity|NaN|undefined|parseInt|parseFloat|isNaN|isFinite)\b/
        });
        L.insertBefore('javascript', 'operator', {
          'property': {
            pattern: /(\.\s*)[a-zA-Z_$][\w$]*(?!\s*\()/,
            lookbehind: true
          },
          'variable': [
            {
              pattern: /(\b(?:const|let|var)\s+)[a-zA-Z_$][\w$]*/,
              lookbehind: true
            },
            /\b[a-zA-Z_$][\w$]*(?=\s*(?:\[|\.(?=[a-zA-Z_$])))/
          ]
        });
      }
      L.js = L.javascript;
    }

    var pseudoGrammar = {
      'comment': [
        { pattern: /(^|[^\\])\/\*[\s\S]*?(?:\*\/|$)/, lookbehind: true, greedy: true },
        { pattern: /(^|[^\\:])\/\/.*/, lookbehind: true, greedy: true },
        { pattern: /(^|\s)#.*/, lookbehind: true, greedy: true }
      ],
      'string': {
        pattern: /(["'])(?:\\(?:\r\n|[\s\S])|(?!\1)[^\\\r\n])*\1/,
        greedy: true
      },
      'constant': /\b(?:INFINITY|INF|MAX_INT|MIN_INT|PI|EPSILON)\b|\bO\([0-9a-zA-Z\s+*\-^/log()]+\)/i,
      'boolean': /\b(?:TRUE|FALSE|NULL|NIL|NONE|EMPTY|VISITED|UNVISITED|FOUND|NOT_FOUND)\b/i,
      'builtin': /\b(?:Map|HashMap|Set|HashSet|Array|List|LinkedList|ListNode|TreeNode|Graph|Node|Stack|Queue|Deque|PriorityQueue|MinHeap|MaxHeap|Heap|Trie|UnionFind|DisjointSet|Pair|Tuple|Matrix|Window|String|Integer|Boolean)\b/i,
      'keyword': /\b(?:FUNCTION|PROCEDURE|ALGORITHM|INPUT|OUTPUT|REQUIRE|ENSURE|BEGIN|END|IF|THEN|ELSE|ELIF|ELSEIF|FOR|EACH|EVERY|FROM|TO|DOWNTO|STEP|IN|OF|WHILE|DO|REPEAT|UNTIL|LOOP|BREAK|CONTINUE|RETURN|YIELD|MATCH|CASE|DEFAULT|TRY|CATCH|THROW|INITIALIZE|INIT|SET|LET|VAR|CONST|DEFINE|SORT|BY|ASCENDING|DESCENDING|COPY|INTO|SWAP|WITH|INSERT|APPEND|PREPEND|REMOVE|DELETE|POP|PUSH|ENQUEUE|DEQUEUE|ADD|CLEAR|VISIT|TRAVERSE|RECURSE|CALL|PRINT|AND|OR|NOT|XOR|MOD|DIV|IS)\b/i,
      'function': /\b[a-zA-Z_]\w*(?=\s*\()/i,
      'number': /\b0x[\da-fA-F]+\b|(?:\b\d+(?:\.\d*)?|\B\.\d+)(?:e[+-]?\d+)?\b/i,
      'property': {
        pattern: /(\.\s*)[a-zA-Z_]\w*(?!\s*\()/,
        lookbehind: true
      },
      'variable': [
        {
          pattern: /(\b(?:FOR|EACH|SET|LET|VAR|INIT|INITIALIZE)\s+)[a-zA-Z_]\w*/i,
          lookbehind: true
        },
        /\b[a-zA-Z_]\w*(?=\s*(?:<-|←|:=|\[\s*[^\]]|\.(?=[a-zA-Z_])))/
      ],
      'operator': /<-|←|->|→|↔|:=|==|!=|<>|<=|>=|≤|≥|\.\.|\+=|-=|\*=|\/=|[+\-*/%=<>!&|^~]/,
      'punctuation': /[{}[\];(),.:]/
    };

    L.pseudocode = pseudoGrammar;
    L.pseudo = pseudoGrammar;
    L.algo = pseudoGrammar;
    L.algorithm = pseudoGrammar;
    L.text = pseudoGrammar;
    L.plaintext = pseudoGrammar;
    L.txt = pseudoGrammar;

    if (L.javascript) {
      var polyglot = L.extend ? L.extend('javascript', {
        'comment': [
          { pattern: /(^|[^\\])\/\*[\s\S]*?(?:\*\/|$)/, lookbehind: true, greedy: true },
          { pattern: /(^|[^\\:])\/\/.*/, lookbehind: true, greedy: true },
          { pattern: /(^|\s)#.*/, lookbehind: true, greedy: true }
        ],
        'keyword': /\b(?:abstract|as|async|await|auto|bool|break|case|catch|char|class|const|constexpr|continue| debugger|def|default|del|delete|do|double|elif|else|enum|except|export|extends|extern|final|finally|float|fn|for|from|func|function|get|global|go|goto|if|impl|implements|import|in|inline|instanceof|int|interface|is|lambda|let|long|loop|match|mod|move|mut|namespace|new|nonlocal|not|null|of|operator|or|override|package|pass|private|protected|pub|public|raise|range|ref|register|return|self|set|short|signed|sizeof|static|str|struct|super|switch|synchronized|template|this|throw|throws|trait|try|type|typedef|typeof|union|unsafe|unsigned|use|using|val|var|vector|virtual|void|volatile|where|while|with|yield)\b/,
        'boolean': /\b(?:true|false|True|False|None|nullptr|nil)\b/,
        'builtin': /\b(?:Map|Set|WeakMap|WeakSet|Array|Object|String|Number|Boolean|Symbol|BigInt|Math|JSON|Promise|RegExp|Error|Date|console|window|document|Infinity|NaN|undefined|parseInt|parseFloat|isNaN|isFinite|len|range|enumerate|zip|min|max|sum|abs|sorted|reversed|list|dict|set|tuple|int|str|float|bool|print|vector|unordered_map|unordered_set|priority_queue|deque|stack|queue|pair|string|ListNode|TreeNode)\b/
      }) : L.javascript;

      CODE_LANGS.forEach(function (k) {
        if (!L[k]) L[k] = polyglot;
      });
    }

    prismReady = true;
  }

  /**
   * Tokenize every `.chat-code pre code` inside `scope` via Prism so both code
   * and pseudocode blocks get vivid, multi-color editor syntax highlighting.
   */
  function highlightCode(scope) {
    if (!scope) return;
    if (!window.Prism || !window.Prism.highlightElement) {
      // If Prism is still loading (defer script), retry once it lands or DOM is ready.
      var retry = function () {
        if (window.Prism && window.Prism.highlightElement) {
          highlightCode(scope);
        }
      };
      if (document.readyState !== 'complete') {
        window.addEventListener('load', retry, { once: true });
      }
      setTimeout(retry, 250);
      return;
    }
    ensurePrismGrammars();
    var L = window.Prism.languages;
    scope.querySelectorAll('.chat-code pre code').forEach(function (codeEl) {
      if (codeEl.getAttribute('data-prism-highlighted') === '1') return;
      var box = codeEl.closest('.chat-code');
      var isPseudo = box && box.getAttribute('data-code-kind') === 'pseudocode';
      var m = (codeEl.className || '').match(/language-([^\s]+)/);
      var lang = m ? m[1] : (isPseudo ? 'pseudocode' : 'javascript');
      if (!m) codeEl.classList.add('language-' + lang);
      if (L && !L[lang]) {
        L[lang] = isPseudo ? L.pseudocode : (L.javascript || L.pseudocode);
      }
      try {
        window.Prism.highlightElement(codeEl);
        codeEl.setAttribute('data-prism-highlighted', '1');
      } catch (e) { /* leave escaped source intact on grammar failure */ }
    });
  }

  /**
   * Render assistant markdown safely.
   *
   * The renderer must be passed per call — a `marked.Renderer` that is merely
   * constructed is never consulted. marked parses, then DOMPurify sanitises;
   * DOMPurify is the authority, not marked. Its defaults already allow
   * <button>/class, so the copy button survives sanitisation.
   */
  function renderMarkdown(src) {
    if (!(window.marked && window.marked.parse)) return '<pre>' + esc(src) + '</pre>';
    // Protect LaTeX math spans ($...$ and $$...$$) outside code blocks so
    // marked.parse() does not turn subscripts (`_`) or asterisks (`*`) inside
    // formulas like `$O(N_1 + N_2)$` into `<em>` tags before KaTeX runs (Bug 13).
    var mathSlots = [];
    var raw = String(src || '');
    var protectedSrc = raw.replace(/(```[\s\S]*?```|`[^`\n]+`)|(\$\$[\s\S]+?\$\$|\$(?!\s)(?:[^\n$]*[^\s$])?\$)/g, function (match, codeSpan, mathSpan) {
      if (codeSpan) return codeSpan;
      var idx = mathSlots.length;
      mathSlots.push(mathSpan);
      return '@@LTCMATH' + idx + '@@';
    });
    var md = window.marked.parse(protectedSrc, { renderer: getRenderer() });
    if (mathSlots.length) {
      md = md.replace(/@@LTCMATH(\d+)@@/g, function (_m, n) {
        return esc(mathSlots[Number(n)] || '');
      });
    }
    if (window.DOMPurify && window.DOMPurify.sanitize) {
      return window.DOMPurify.sanitize(md, { USE_PROFILES: { html: true } });
    }
    // No sanitiser available: show the source rather than inject untrusted HTML.
    return '<pre>' + esc(src) + '</pre>';
  }

  /**
   * Typeset the `$…$` / `$$…$$` inside `scope`, with the portal's own options.
   *
   * The option object is copied verbatim from `docs/index.html`'s openArticle()
   * rather than invented, and every key of it earns its place — all four were
   * measured against KaTeX 0.16.9 rather than assumed:
   *
   *   - `delimiters` is load-bearing. auto-render's *defaults* are `$$…$$`,
   *     `\(…\)` and `\[…\]`; `$…$` is not among them, so omitting this key
   *     silently renders no math at all rather than failing loudly.
   *   - `ignoredTags` is what stops a JS template literal being typeset. The
   *     hazard is a list that is WRONG, not one that is absent (KaTeX's own
   *     default already includes pre/code), but it is real: against a widget
   *     code block holding `` `${x}` `` and `$r$`, an `ignoredTags` list without
   *     pre/code produces one `.katex` and rewrites the source to
   *     "const key = `x'lets={nums[i]}`;".
   *   - `throwOnError: false` keeps malformed LaTeX as the literal text the
   *     model wrote instead of blanking the paragraph.
   *   - There is deliberately no `trust` key. Math runs AFTER DOMPurify, so
   *     KaTeX's output is never sanitised; `\href{javascript:…}` and
   *     `\htmlClass{<img onerror=…>}` are refused precisely because trust is
   *     off, and both were probed to produce 0 anchors and 0 images.
   */
  function renderMath(scope) {
    if (!scope || !window.renderMathInElement) return;
    try {
      window.renderMathInElement(scope, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '$', right: '$', display: false }
        ],
        ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'],
        throwOnError: false
      });
    } catch (e) { /* leave the literal text rather than lose the answer */ }
  }

  /**
   * Wrap every table in a horizontal-scroll container.
   *
   * Dry-run traces are naturally wide, and a bare <table> inside a fixed-width
   * rail either stretches the rail or forces the whole bubble to scroll. The
   * wrapper confines the overflow to the table so the message stays put.
   *
   * Done as a DOM pass after sanitisation rather than a marked table renderer:
   * the article already wraps tables this way (`.table-scroll` in
   * `enhanceCodeBlocks`), and this also catches raw <table> HTML that the model
   * emitted directly, which DOMPurify legitimately allows through.
   */
  function enhanceTables(root) {
    root.querySelectorAll('table').forEach(function (tbl) {
      if (tbl.parentElement && tbl.parentElement.classList.contains('ltc-table-scroll')) return;
      var box = document.createElement('div');
      box.className = 'ltc-table-scroll';
      tbl.replaceWith(box);
      box.appendChild(tbl);
    });
  }

  /* ------------------------------------------------------------------ *
   * Message rendering
   * ------------------------------------------------------------------ */

  /** Inline mark for the assistant, used as the role affordance on every message. */
  var AI_MARK =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" '
    + 'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    + '<path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z"/>'
    + '<path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2z"/></svg>';

  var COPY_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" '
    + 'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    + '<rect x="9" y="9" width="11" height="11" rx="2.5"/>'
    + '<path d="M5 15V6a2 2 0 012-2h8"/></svg>';

  function roleLabel(role) {
    return role === 'user' ? 'You asked' : 'Assistant answered';
  }

  function messageNode(m, index, animate) {
    var wrap = document.createElement('div');
    // `ltc-enter` is always on the element — it is the hook the design system
    // and the tests read — but the animation itself runs once. renderLog()
    // rebuilds the log from state on every turn, and a freshly built element
    // replays its CSS animation, so a message the reader has already watched
    // arrive would otherwise re-animate each time anything re-rendered.
    var key = m.role + ':' + index + ':' + (m.ts || '') + ':' + (m.content || '').length;
    wrap.className = 'ltc-msg ltc-msg--' + m.role + ' ltc-enter'
      + (state.animated[key] ? ' ltc-settled' : '');
    if (animate) state.animated[key] = true;
    wrap.setAttribute('data-role', m.role);
    // The visible chrome used to print "YOU 12:34" / "ASSISTANT 12:34" above
    // every message, which reads like a debug log. Roles are conveyed by
    // alignment and the mark; the label stays for assistive tech.
    wrap.setAttribute('aria-label', roleLabel(m.role) + (m.ts ? ' at ' + m.ts : ''));

    var head = document.createElement('div');
    head.className = 'ltc-msg-head';
    head.setAttribute('aria-hidden', 'true');
    // Only the assistant gets a mark. A right-aligned pill is already an
    // unambiguous "this is yours"; a second avatar beside it is just noise.
    if (m.role === 'assistant') head.innerHTML = '<span class="ltc-mark">' + AI_MARK + '</span>';

    var body = document.createElement('div');
    body.className = 'ltc-msg-body';
    // Assistant markdown is sanitised; user text is always escaped.
    body.innerHTML = m.role === 'assistant' ? renderMarkdown(m.content) : esc(m.content);
    enhanceTables(body);
    // Syntax-highlight code & pseudocode blocks and typeset math for a settled
    // assistant message. User turns are skipped on purpose — their text is
    // escaped rather than markdown, and KaTeX would rewrite a reader's own words
    // ("$5 and $10") into a formula.
    if (m.role === 'assistant') {
      highlightCode(body);
      renderMath(body);
    }
    // Fire-and-forget: Mermaid replaces the node's contents with an <svg> once
    // it resolves, so nothing downstream depends on this having finished.
    renderMermaid(body);

    wrap.appendChild(head);
    wrap.appendChild(body);

    if (m.role === 'assistant' && m.content) {
      var actions = document.createElement('div');
      actions.className = 'ltc-msg-actions';
      var copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'ltc-msg-copy';
      copy.setAttribute('data-copy-msg', '');
      copy.setAttribute('aria-label', 'Copy this answer');
      copy.innerHTML = COPY_ICON;
      actions.appendChild(copy);
      wrap.appendChild(actions);
    }

    // A failed turn can still hold real text, so the reason is its own line
    // rather than overwriting the answer.
    if (m.error) {
      var err = document.createElement('div');
      err.className = 'ltc-msg-error';
      err.textContent = m.error;
      wrap.appendChild(err);
    }

    // The soft gate: a third consecutive 429 adds a way to raise the limit. It is
    // an ordinary line in the thread — no modal, no redirect, no disabled input —
    // because waiting out the Retry-After remains a complete answer, and a reader
    // who is never required to log in must never be treated as if they were.
    if (m.gate) {
      var gate = document.createElement('div');
      gate.className = 'ltc-gate';
      var gateText = document.createElement('span');
      gateText.textContent = 'Rate-limited three times running. Waiting a minute works too, or ';
      var gateLink = document.createElement('a');
      gateLink.href = '/api/auth/login';
      gateLink.textContent = 'sign in with GitHub';
      var gateTail = document.createElement('span');
      // The surrounding spaces are load-bearing: these are three sibling inline
      // nodes, so nothing separates them but their own text. Without them the
      // reader gets "too;sign in with GitHubfor a higher limit".
      gateTail.textContent = ' for a higher limit.';
      gate.appendChild(gateText);
      gate.appendChild(gateLink);
      gate.appendChild(gateTail);
      wrap.appendChild(gate);
    }

    // The provider hit its output cap, so the answer ends mid-sentence. A quiet
    // subordinate line, deliberately NOT the error treatment: nothing failed and
    // the answer above is real and copyable, it is only unfinished.
    if (m.truncated) {
      var cut = document.createElement('p');
      cut.className = 'ltc-truncated';
      cut.textContent = 'This answer was cut off — ask me to continue.';
      wrap.appendChild(cut);
    }

    if (m.status === 'error') {
      var retry = document.createElement('button');
      retry.className = 'ltc-retry';
      retry.type = 'button';
      retry.textContent = 'Retry';
      retry.setAttribute('aria-label', 'Ask this question again');
      retry.addEventListener('click', function () { retryLast(index); });
      wrap.appendChild(retry);

      var restore = document.createElement('button');
      restore.className = 'ltc-restore';
      restore.type = 'button';
      restore.textContent = 'Restore to input';
      restore.setAttribute('aria-label', 'Restore question to input');
      restore.addEventListener('click', function () { restoreToInput(index); });
      wrap.appendChild(restore);
    }
    return wrap;
  }

  /**
   * The live assistant bubble, built to be painted into rather than re-rendered.
   *
   * `.ltc-msg-md` holds markdown that is finished and cannot change;
   * `.ltc-msg-tail` holds the sentence currently being typed, as escaped text.
   * Splitting them is what makes a *formatted* answer appear progressively
   * instead of a plain-text wall that snaps into markdown at the end.
   */
  function streamingNode() {
    var wrap = document.createElement('div');
    wrap.className = 'ltc-msg ltc-msg--assistant is-streaming';
    wrap.setAttribute('data-role', 'assistant');
    wrap.setAttribute('aria-label', 'Assistant is answering');

    var head = document.createElement('div');
    head.className = 'ltc-msg-head';
    head.setAttribute('aria-hidden', 'true');
    head.innerHTML = '<span class="ltc-mark ltc-mark--busy">' + AI_MARK + '</span>';

    var body = document.createElement('div');
    body.className = 'ltc-msg-body';
    body.innerHTML =
      '<div class="ltc-msg-md"></div><div class="ltc-msg-tail"></div>'
      + '<span class="ltc-caret" aria-hidden="true"></span>';

    wrap.appendChild(head);
    wrap.appendChild(body);
    return wrap;
  }

  /**
   * The screen-reader half of the thinking signal. The visible half is the green
   * line on the composer seam, which carries no text, and the header's status
   * text is display:none below 1180px — so this is what actually announces the
   * wait, the way the dots' aria-label used to.
   */
  function thinkingNote() {
    var note = document.createElement('div');
    note.className = 'ltc-sr-only';
    note.setAttribute('data-thinking', '');
    note.setAttribute('role', 'status');
    note.textContent = 'Thinking';
    return note;
  }

  function emptyState() {
    var entry = currentEntry();
    var kind = pageKind();
    var title = entry ? cleanHeading(entry.item.title) : 'Invariant';

    var badge = '';
    if (entry) {
      var meta = [entry.item.difficulty, entry.category].filter(Boolean).join(' · ');
      badge = '<div class="ltc-empty-badge">' + esc(meta) + '</div>';
    }

    // Per-kind framing. The old copy promised "the algorithm, the complexity, the
    // dry run" on every page, including the behavioural-interview guide where
    // none of those exist.
    var KIND_COPY = {
      problem: 'I have this guide open — ask about any approach, level, or follow-up in it, or point me at another problem.',
      primer: 'I have this primer open — ask me to explain a pitfall or show working JavaScript, or pull up a different topic.',
      guide: 'I have this guide open — ask me to explain a section or turn it into a plan.',
      home: 'Ask me how this manual is organised, what to study first, or anything else.',
    };

    var chips = buildSuggestions()
      .map(function (q) {
        return '<button type="button" class="ltc-chip" data-cur="link" data-q="' + esc(q) + '">' + esc(q) + '</button>';
      })
      .join('');

    var empty = document.createElement('div');
    empty.className = 'ltc-empty';
    empty.innerHTML =
      '<div class="ltc-empty-mark" aria-hidden="true">' + AI_MARK + '</div>' +
      '<h2 class="ltc-empty-title">Ask anything</h2>' +
      '<p class="ltc-empty-page">' + esc(title) + '</p>' +
      badge +
      '<p class="ltc-empty-sub">' + esc(KIND_COPY[kind] || KIND_COPY.guide) + '</p>' +
      (chips ? '<div class="ltc-suggestions">' + chips + '</div>' : '') +
      // Where a reader decides whether to type, so it belongs here and not in the
      // 9.5px hint under the input, which is hidden below 420px. It states what is
      // actually true: the thread is local, and questions still leave the device.
      '<p class="ltc-empty-privacy">Chats stay in this browser for 30 days. ' +
      'Your questions and the page you are on are sent to OpenAI to answer, ' +
      'and web lookups go to Tavily.</p>';
    return empty;
  }

  /**
   * @param {number} [animateIdx] message index to play the entry animation on.
   *   Undefined everywhere except the moment a question is sent — otherwise a
   *   re-render (thread swap, clear, turn end) would replay the animation on
   *   messages the reader has already read.
   */
  function renderLog(animateIdx) {
    endReveal();
    el.log.textContent = '';

    if (!state.messages.length) {
      el.log.appendChild(emptyState());
      if (state.pinScroll) el.log.scrollTop = el.log.scrollHeight;
      return;
    }

    state.messages.forEach(function (m, i) {
      el.log.appendChild(messageNode(m, i, i === animateIdx));
    });
    // A turn in flight but not yet producing tokens gets the screen-reader note
    // only. The log deliberately stays showing the question the reader just
    // asked: the green line on the composer seam is the visible signal, and an
    // empty bubble here would read as a failed turn rather than a pending one.
    if (state.streaming && !(state.reveal && state.reveal.node)) {
      el.log.appendChild(thinkingNote());
    }
    if (state.pinScroll) el.log.scrollTop = el.log.scrollHeight;
  }

  /* ------------------------------------------------------------------ *
   * Reveal engine
   * ------------------------------------------------------------------ */

  /**
   * How much of the revealed text is safe to hand to the markdown renderer.
   *
   * A blank line only ends a block when it is not inside a fenced region: a
   * ``` opened on line 3 and closed on line 20 makes every blank line between
   * them a lie, and rendering there would reflow a code block on every frame.
   * Counting fence markers is cheap and exact, so the renderer is only ever
   * given text whose block structure is settled.
   *
   * Returns the index just past the last settled blank line, or -1 when no block
   * has closed yet.
   */
  function stableSplit(text) {
    var best = -1;
    var fence = null;
    var i = 0;
    while (i < text.length) {
      var nl = text.indexOf('\n', i);
      var line = nl === -1 ? text.slice(i) : text.slice(i, nl);
      var m = /^ {0,3}(`{3,}|~{3,})/.exec(line);
      if (m) {
        var ch = m[1].charAt(0);
        if (fence === null) fence = ch;
        else if (ch === fence) fence = null;
      }
      if (fence === null && nl !== -1 && text.charAt(nl + 1) === '\n') best = nl + 2;
      if (nl === -1) break;
      i = nl + 1;
    }
    return best;
  }

  /**
   * Advance the reveal cursor by at most `budget` chars, preferring a word edge.
   *
   * Landing just past a space is what makes this read as word-by-word rather
   * than as a character cursor chewing through text. The hard cap stops one
   * pathological token from stalling the whole reveal.
   */
  function advance(text, from, budget) {
    if (from >= text.length) return text.length;
    var end = from + budget;
    if (end >= text.length) return text.length;
    var sp = text.indexOf(' ', end);
    if (sp === -1) return text.length;
    if (sp - from > REVEAL_HARD_CHARS) return end;
    return sp + 1;
  }

  /** Bind the live bubble's parts into the reveal state. Idempotent. */
  function armReveal(body) {
    var r = state.reveal || (state.reveal = newReveal());
    if (!body) { r.node = null; return r; }
    r.node = body;
    r.md = body.querySelector('.ltc-msg-md');
    r.tail = body.querySelector('.ltc-msg-tail');
    r.stable = -1; // force the prefix to be rendered on the next paint
    return r;
  }

  function newReveal() {
    return {
      raf: null, last: 0, shown: 0, stable: -1,
      node: null, md: null, tail: null,
      done: false, running: false, onComplete: null, settled: false,
    };
  }

  /**
   * Paint one frame of the reveal.
   *
   * The prefix is re-rendered only when the settled boundary actually moves,
   * which is once per paragraph rather than once per frame; the tail is a single
   * textContent write of a few hundred characters. Returns false when the live
   * bubble has gone (thread cleared, guide switched), which stops the pump
   * instead of painting into a detached node.
   */
  function paintReveal() {
    var last = state.messages[state.messages.length - 1];
    if (!last || last.role !== 'assistant') return false;
    var r = state.reveal;
    if (!r || !r.node || !r.node.isConnected) return false;

    var text = last.content.slice(0, r.shown);
    var split = stableSplit(text);
    if (split !== r.stable) {
      r.stable = split;
      var prefix = split > 0 ? text.slice(0, split) : '';
      r.md.innerHTML = renderMarkdown(prefix);
      enhanceTables(r.md);
      highlightCode(r.md);
      // Math on the PREFIX ONLY, never the tail. This is the whole reason the
      // reveal splits where it does: stableSplit is fence-aware, so a `$…$` pair
      // inside the prefix is already closed and typesets once with nothing left
      // to change — no snap. The tail is escaped text, so a half-typed `$a+b`
      // never reaches KaTeX at all. Deferring math to messageNode() instead was
      // measured to be worse: the prefix re-renders once per paragraph, so
      // every paragraph holding math would show raw LaTeX and snap at turn end.
      renderMath(r.md);
      renderMermaid(r.md);
    }
    r.tail.textContent = text.slice(r.stable > 0 ? r.stable : 0);
    if (state.pinScroll) el.log.scrollTop = el.log.scrollHeight;
    return true;
  }

  /**
   * The rAF pump.
   *
   * Idles (unhooks itself) the moment the cursor catches up, so an open chat
   * panel costs nothing between turns; the next delta restarts it.
   *
   * `done` means the network is finished but the reveal is not — that is the
   * normal case for a fast provider, which delivers every frame in a single
   * read. The pump then speeds up to swallow the backlog and calls
   * `onComplete` when it is done, instead of the turn ending and dumping the
   * remainder. That is the whole difference between "typed out" and "here is
   * your answer".
   */
  function pumpReveal() {
    var r = state.reveal;
    if (!r || r.running) return;
    r.running = true;
    r.last = 0;

    var step = function (ts) {
      r.raf = null;
      var last = state.messages[state.messages.length - 1];
      if (!last || last.role !== 'assistant') { r.running = false; return; }

      if (r.shown >= last.content.length) {
        r.running = false;
        // Caught up. Only a finished stream has work left to close out.
        if (r.done && !r.settled) { r.settled = true; if (r.onComplete) r.onComplete(); }
        return;
      }

      if (!r.last) r.last = ts;
      var dt = ts - r.last;
      r.last = ts;

      var budget;
      if (reducedMotion()) {
        budget = last.content.length;
      } else {
        budget = REVEAL_CPS * (dt / 1000);
        // The network can be ahead of the eye: the provider was fast (r.done)
        // or the backlog itself got long. Both sprint, or the tail is a long wait.
        if (r.done) budget *= REVEAL_DRAIN_MULT;
        if (last.content.length - r.shown > REVEAL_SPRINT_AT) budget *= REVEAL_SPRINT_MULT;
        if (budget < 1) budget = 1;
      }
      r.shown = advance(last.content, r.shown, budget);

      if (!paintReveal()) { r.running = false; return; }
      r.raf = requestAnimationFrame(step);
    };

    r.raf = requestAnimationFrame(step);
  }

  /**
   * Hand the turn over to the reveal, and let the reveal hand back the thread.
   *
   * Returns true when the finish was deferred (there is still text to type out),
   * so the caller knows not to render yet.
   */
  function handOffToReveal(finish) {
    var r = state.reveal;
    if (!r || !r.node || r.shown >= state.messages[state.messages.length - 1].content.length) {
      finish();
      return false;
    }
    r.done = true;
    r.onComplete = finish;
    r.settled = false;
    pumpReveal();
    return true;
  }

  /** Stop button during the catch-up phase: skip the rest of the animation. */
  function finishPendingDrain() {
    var r = state.reveal;
    if (!r || r.settled || !r.onComplete) return;
    var last = state.messages[state.messages.length - 1];
    if (last && last.role === 'assistant') {
      r.shown = last.content.length;
      paintReveal();
    }
    r.settled = true;
    var finish = r.onComplete;
    r.onComplete = null;
    finish();
  }

  function endReveal() {
    var r = state.reveal;
    if (!r) return;
    if (r.raf) cancelAnimationFrame(r.raf);
    r.raf = null;
    r.running = false;
    r.node = null;
    r.md = null;
    r.tail = null;
    r.onComplete = null;
    r.settled = true;
  }

  /* ------------------------------------------------------------------ *
   * Streaming client
   * ------------------------------------------------------------------ */

  /**
   * Read an SSE body and hand each `data:` payload to onDelta.
   *
   * Network chunks do not align with SSE frames, so a partial tail is held in
   * `buffer` until its blank-line terminator arrives. The provider may also
   * interleave `: comment` heartbeats, which are ignored by design.
   *
   * `onStatus` receives the route's progress frames ({"status":"..."}). These
   * matter more than they look: a tool round can spend real time in retrieval
   * with no content to show, and the first-token watchdog would otherwise treat
   * that silence as a hang and abort a working request.
   *
   * `onTruncated` receives the route's `{"truncated":true}` frame, which it
   * emits after the last content delta and before [DONE] when the provider
   * stopped on finish_reason === 'length'. The frame is a fact about the turn,
   * not text: it carries no content and must never reach the transcript as any.
   */
  async function readSse(res, onDelta, onDone, onError, onStatus, onTruncated) {
    if (!res.body) {
      onError('This browser cannot read the response stream.');
      return;
    }
    var reader = res.body.getReader();
    var decoder = new TextDecoder('utf-8');
    var buffer = '';
    var sawError = null;

    try {
      for (;;) {
        var step = await reader.read();
        if (step.done) break;
        buffer += decoder.decode(step.value, { stream: true });

        var idx;
        while ((idx = buffer.indexOf('\n\n')) !== -1) {
          var frame = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);

          var dataLines = frame.split('\n').filter(function (l) { return l.indexOf('data:') === 0; });
          if (!dataLines.length) continue; // comment / heartbeat
          var payload = dataLines.map(function (l) { return l.slice(5).trim(); }).join('\n');
          if (payload === '[DONE]') { onDone(sawError); return; }

          var obj;
          try {
            obj = JSON.parse(payload);
          } catch (e) {
            continue; // not JSON — ignore rather than kill the stream
          }
          if (obj && obj.error) { sawError = String(obj.error); continue; }
          if (obj && obj.status) { if (onStatus) onStatus(String(obj.status)); continue; }
          // Before the delta branch, so the flag is read off the frame rather
          // than inferred from a stream that happened to end.
          if (obj && obj.truncated) { if (onTruncated) onTruncated(); continue; }
          var delta = obj && obj.choices && obj.choices[0] && obj.choices[0].delta;
          if (delta && typeof delta.content === 'string' && delta.content) onDelta(delta.content);
        }
      }
      onDone(sawError);
    } catch (e) {
      if (e && e.name === 'AbortError') { onDone(sawError || 'stopped'); return; }
      onError('The connection dropped before the answer finished.');
    }
  }

  function setStreaming(on) {
    state.streaming = on;
    el.input.disabled = on;
    el.send.disabled = on || !el.input.value.trim();
    el.send.hidden = on;
    el.send.setAttribute('data-busy', on ? 'true' : 'false');
    el.send.setAttribute('aria-label', on ? 'Sending' : 'Send message');
    el.stop.hidden = !on;
    el.panel.setAttribute('data-streaming', on ? 'true' : 'false');
    // Driven from JS rather than swapped with a CSS ::after: a visibility:hidden
    // label keeps its box, which stretched the pill across the whole header.
    if (el.statusTxt) el.statusTxt.textContent = on ? (state.statusOverride || 'Thinking') : 'Ready';
    // aria-live + aria-busy is the combination that keeps a screen reader from
    // announcing a word-by-word reveal one word at a time; the finished message
    // is announced when the log leaves the busy state.
    el.log.setAttribute('aria-busy', on ? 'true' : 'false');
    if (!on) {
      state.statusOverride = '';
      endReveal();
    }
  }

  function showStatus(text) {
    state.statusOverride = text;
    if (el.statusTxt) el.statusTxt.textContent = text;
  }

  function failTurn(message, rateLimited, turn) {
    var aid = (turn && turn.articleId) || state.articleId;
    var msgs = (turn && turn.messages) || state.messages;
    var last = msgs[msgs.length - 1];
    if (last && last.role === 'assistant') {
      last.status = 'error';
      last.error = message;
      if (rateLimited) last.gate = true;
    } else {
      var failed = { role: 'assistant', content: '', error: message, ts: nowLabel(), status: 'error' };
      if (rateLimited) failed.gate = true;
      msgs.push(failed);
    }
    saveStore(turn);
    if (aid === state.articleId) renderLog();
  }

  /** Mount the live assistant bubble the green composer line is announcing. */
  function mountStreamingBubble() {
    var note = el.log.querySelector('[data-thinking]');
    if (note) el.log.removeChild(note);
    var node = streamingNode();
    el.log.appendChild(node);
    state.reveal = newReveal();
    armReveal(node.querySelector('.ltc-msg-body'));
    if (state.pinScroll) el.log.scrollTop = el.log.scrollHeight;
  }

  async function send(text) {
    var userText = String(text == null ? el.input.value : text).trim();
    if (!userText || state.streaming) return;

    clearTimeout(state.firstTokenTimer);

    var turn = { articleId: state.articleId, messages: state.messages };

    turn.messages.push({ role: 'user', content: userText, ts: nowLabel() });
    saveStore(turn);
    var userIndex = turn.messages.length - 1;
    el.input.value = '';
    state.composerExpanded = false;
    el.send.disabled = true;
    autoGrow();
    setStreaming(true);
    state.reveal = newReveal();
    renderLog(userIndex);
    if (state.pinScroll) el.log.scrollTop = el.log.scrollHeight;

    var assistantMsg = { role: 'assistant', content: '', ts: nowLabel() };
    turn.messages.push(assistantMsg);

    state.controller = new AbortController();

    function armWatchdog() {
      clearTimeout(state.firstTokenTimer);
      state.firstTokenTimer = setTimeout(function () {
        if (!assistantMsg.content) {
          try { if (state.controller) state.controller.abort(); } catch (e) { /* ignore */ }
          setStreaming(false);
          failTurn('The assistant did not respond in time. Please try again.', false, turn);
        }
      }, FIRST_TOKEN_TIMEOUT_MS);
    }

    // First-token watchdog: distinguishes "slow model" from "hung connection".
    armWatchdog();

    // Snapshot the outgoing history BEFORE the assistant placeholder is pushed,
    // excluding both errored assistant turns and any user message whose paired
    // assistant response errored out (so failed turns do not leave orphaned
    // consecutive user messages in the payload).
    var outgoing = turn.messages
      .filter(function (m, idx, arr) {
        if (m.status === 'error' || typeof m.content !== 'string' || m.content.trim() === '') return false;
        if (m.role === 'user' && arr[idx + 1] && arr[idx + 1].status === 'error') return false;
        return true;
      })
      .map(function (m) { return { role: m.role, content: m.content }; });

    var payload = {
      messages: outgoing,
      pageContext: extractPageContext(),
      pageTitle: state.articleTitle,
      pageCategory: currentCategory(),
    };

    try {
      var res = await fetch(API_BASE + '/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
        signal: state.controller.signal,
      });

      if (!res.ok) {
        var detail = null;
        try { detail = (await res.json()) || {}; } catch (e) { /* non-JSON error body */ }
        if (res.status === 429) {
          // The message is unchanged and still the primary response. The sign-in
          // line is an *addition* from the third 429 of a burst onward, because a
          // session raises the limit rather than unlocking anything (D-10).
          var limited = new Error('You are sending messages too quickly. Wait a moment and retry.');
          limited.rateLimited = noteRateLimited();
          throw limited;
        }
        if (res.status === 403) throw new Error('This assistant is not available from this origin.');
        if (res.status === 503) throw new Error('The assistant is not configured on this deployment.');
        throw new Error((detail && detail.error) || 'The assistant is unavailable (HTTP ' + res.status + ').');
      }

      // This turn got past the limiter, so any rate-limit streak is over.
      noteTurnAllowed();

      var first = true;
      var wasTruncated = false;
      await readSse(
        res,
        function (chunk) {
          if (first) { first = false; clearTimeout(state.firstTokenTimer); }
          assistantMsg.content += chunk;
          if (state.articleId !== turn.articleId) return;
          // The bubble appears with the first token, not before it: no empty
          // card sitting there pretending to be an answer.
          if (!state.reveal.node) mountStreamingBubble();
          if (reducedMotion()) {
            state.reveal.shown = assistantMsg.content.length;
            state.reveal.done = true;
            paintReveal();
          } else {
            pumpReveal();
          }
        },
        function (streamError) {
          clearTimeout(state.firstTokenTimer);
          if (streamError === 'stopped') {
            // User pressed Stop. Keep whatever arrived, drop the empty turn.
            if (!assistantMsg.content) turn.messages.pop();
          } else if (streamError) {
            setStreaming(false);
            failTurn(streamError, false, turn);
            return;
          } else if (!assistantMsg.content) {
            turn.messages.pop();
            setStreaming(false);
            failTurn('The assistant returned an empty answer.', false, turn);
            return;
          }
          // The turn is not over until the text has been read out. Handing the
          // finish to the reveal is what keeps a fast provider from collapsing
          // the answer into a single jump at [DONE].
          handOffToReveal(function () {
            // Set here rather than on the frame, so a turn that errored or was
            // stopped never grows the flag, and so it is on the message before
            // saveStore() — the restore path has nothing special to do for it.
            if (wasTruncated) assistantMsg.truncated = true;
            setStreaming(false);
            saveStore(turn);
            if (state.articleId === turn.articleId) renderLog();
          });
        },
        function (message) {
          clearTimeout(state.firstTokenTimer);
          setStreaming(false);
          failTurn(message, false, turn);
        },
        function (status) {
          // A tool is running. This is proof the request is alive, so reset the
          // watchdog for a fresh window rather than disabling it permanently.
          armWatchdog();
          showStatus(status);
        },
        function () {
          // Latched, not rendered: the bubble is still the live streaming one,
          // and the notice belongs on the settled message the reveal hands back.
          wasTruncated = true;
        },
      );
    } catch (e) {
      clearTimeout(state.firstTokenTimer);
      var aborted = e && e.name === 'AbortError';
      if (aborted) {
        // Stop was pressed while the request was still in flight, so the
        // rejection arrives here instead of inside readSse. The UI must still
        // be released, and an empty turn must not linger.
        if (!assistantMsg.content) turn.messages.pop();
        setStreaming(false);
        saveStore(turn);
        if (state.articleId === turn.articleId) renderLog();
      } else if (assistantMsg.content) {
        assistantMsg.status = 'error';
        assistantMsg.error = e && e.message ? e.message : 'The response stream was interrupted.';
        setStreaming(false);
        saveStore(turn);
        if (state.articleId === turn.articleId) renderLog();
      } else {
        setStreaming(false);
        failTurn(e && e.message ? e.message : 'Could not reach the assistant.', !!(e && e.rateLimited), turn);
      }
    } finally {
      state.controller = null;
      el.input.focus();
    }
  }

  function stop() {
    if (state.controller) {
      clearTimeout(state.firstTokenTimer);
      try { state.controller.abort(); } catch (e) { /* ignore */ }
      return;
    }
    // No request in flight, so the stream is already complete and the pump is
    // only catching up on the reveal. Stop means "show me the rest".
    finishPendingDrain();
  }

  /** Re-send the question that produced the last errored turn. */
  function retryLast(errorIndex) {
    for (var i = errorIndex - 1; i >= 0; i--) {
      if (state.messages[i] && state.messages[i].role === 'user') {
        var q = state.messages[i].content;
        state.messages = state.messages.slice(0, i);
        renderLog();
        send(q);
        return;
      }
    }
  }

  /** Restore the failed user question back into the composer input. */
  function restoreToInput(errorIndex) {
    for (var i = errorIndex - 1; i >= 0; i--) {
      if (state.messages[i] && state.messages[i].role === 'user') {
        var q = state.messages[i].content;
        el.input.value = q;
        state.messages.splice(errorIndex, 1);
        state.messages.splice(i, 1);
        saveStore();
        renderLog();
        autoGrow();
        el.input.focus();
        return;
      }
    }
  }

  /* ------------------------------------------------------------------ *
   * Open / close
   * ------------------------------------------------------------------ */

  function isSheet() {
    return window.matchMedia('(max-width: 1023px)').matches;
  }

  function open() {
    if (state.open) return;
    state.lastFocus = document.activeElement;
    syncArticle(true);
    state.open = true;
    state.pinScroll = true;
    if (isDesktop() && state.mode === 'snap-bottom') {
      setMode('docked', false);
    } else if (!isDesktop() && state.mode === 'docked') {
      setMode('snap-bottom', false);
    }
    el.panel.classList.add('is-open');
    el.panel.removeAttribute('aria-hidden');
    el.fab.setAttribute('aria-expanded', 'true');
    el.fab.classList.add('is-tucked');
    el.fab.setAttribute('aria-hidden', 'true');
    var rail = $('ltRail');
    if (rail) {
      if (state.mode === 'docked' || !state.mode) {
        rail.removeAttribute('data-collapsed');
      } else if (isDesktop()) {
        rail.setAttribute('data-collapsed', 'true');
      }
    }
    if (el.backdrop) {
      if (state.mode === 'snap-bottom' && (state.snapStep === '90dvh' || isSheet())) {
        el.backdrop.classList.add('is-open');
      } else {
        el.backdrop.classList.remove('is-open');
      }
    }
    renderLog();
    autoGrow();
    el.input.focus();
  }

  function close() {
    if (state.mode === 'fullscreen') {
      if (isDesktop()) {
        setMode('docked', true);
        return;
      } else {
        setMode('snap-bottom', true);
        state.open = false;
        el.panel.classList.remove('is-open');
        el.panel.setAttribute('aria-hidden', 'true');
        el.fab.setAttribute('aria-expanded', 'false');
        el.fab.classList.remove('is-tucked');
        el.fab.removeAttribute('aria-hidden');
        if (el.backdrop) el.backdrop.classList.remove('is-open');
        if (state.lastFocus && state.lastFocus.focus) state.lastFocus.focus();
        return;
      }
    }
    if (!state.open) return;
    state.open = false;
    el.panel.classList.remove('is-open');
    el.panel.setAttribute('aria-hidden', 'true');
    el.fab.setAttribute('aria-expanded', 'false');
    el.fab.classList.remove('is-tucked');
    el.fab.removeAttribute('aria-hidden');
    if (el.backdrop) el.backdrop.classList.remove('is-open');
    if (isDesktop()) {
      var r = $('ltRail');
      if (r) {
        r.setAttribute('data-collapsed', 'true');
      }
    }
    if (state.lastFocus && state.lastFocus.focus) state.lastFocus.focus();
  }

  function toggle() {
    if (state.open) close();
    else open();
  }

  /**
   * Keep the thread, the header label and the suggestions in step with the open
   * article. `force` reloads from storage; otherwise we only switch when the id
   * changed.
   */
  function syncArticle(force) {
    var id = currentArticleId();
    if (!force && id === state.articleId) return;
    var wasStreaming = state.streaming;
    if (wasStreaming) stop();
    state.articleId = id;
    state.articleTitle = currentTitle();
    if (el.panel) el.panel.setAttribute('data-context', state.articleId);
    if (el.panelTitle) {
      el.panelTitle.textContent = state.articleTitle;
      el.panelTitle.title = state.articleTitle;
    }
    loadForArticle(id);
    // Unconditional: on desktop the panel is permanently visible and `open()`
    // never runs, so gating this on state.open would leave the previous
    // guide's thread on screen after navigating.
    renderLog();
  }

  /** Tab cycling stays inside the sheet while it is a modal surface. */
  function trapFocus(e) {
    if (e.key !== 'Tab' || !isSheet() || !state.open) return;
    var raw = el.panel.querySelectorAll(
      'a[href]:not([hidden]), button:not([disabled]):not([hidden]), '
      + 'textarea:not([disabled]):not([hidden]), input:not([disabled]):not([hidden]), '
      + '[tabindex]:not([tabindex="-1"]):not([hidden])',
    );
    var focusables = Array.prototype.filter.call(raw, function (node) {
      return !node.closest('[hidden]') && node.getClientRects().length > 0;
    });
    if (!focusables.length) return;
    var first = focusables[0];
    var last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  /* ------------------------------------------------------------------ *
   * Composer
   * ------------------------------------------------------------------ */

  /** Compute a comfortable max height for the composer in the active panel mode. */
  function composerMaxHeight() {
    var panelH = el.panel ? el.panel.clientHeight : 0;
    var vh = window.innerHeight || 800;
    var mode = state.mode || 'docked';
    if (state.composerExpanded) {
      if (panelH > 0) return Math.max(140, Math.min(540, Math.round(panelH * 0.62)));
      return Math.min(540, Math.round(vh * 0.58));
    }
    if (mode === 'fullscreen') {
      return Math.min(360, Math.round((panelH || vh) * 0.42));
    }
    if (mode === 'snap-bottom' || isSheet()) {
      var sheetCap = panelH > 0 ? Math.round(panelH * 0.42) : Math.round(vh * 0.3);
      return Math.max(88, Math.min(200, sheetCap));
    }
    if (panelH > 0 && panelH < 360) {
      return Math.max(64, Math.round(panelH * 0.35));
    }
    return Math.min(260, Math.max(COMPOSER_MAX_H, Math.round((panelH || vh) * 0.34)));
  }

  /** Sync multi-line card state, toolbar visibility, and live line/char meta. */
  function updateComposerMeta() {
    if (!el.input) return;
    var val = el.input.value || '';
    var len = val.length;
    var lines = len ? val.split('\n').length : 0;
    var isMultiline = !!(state.composerExpanded || (len > 0 && (lines > 1 || len >= 60)));

    if (el.composer) {
      el.composer.setAttribute('data-multiline', isMultiline ? 'true' : 'false');
      el.composer.setAttribute('data-expanded', state.composerExpanded ? 'true' : 'false');
    }
    if (el.composerTools) {
      el.composerTools.hidden = !isMultiline;
      var toolBtns = el.composerTools.querySelectorAll('button');
      for (var t = 0; t < toolBtns.length; t++) {
        toolBtns[t].disabled = !isMultiline;
      }
    }
    if (el.expand) {
      el.expand.hidden = !isMultiline;
      el.expand.setAttribute('aria-expanded', state.composerExpanded ? 'true' : 'false');
      el.expand.setAttribute('aria-label', state.composerExpanded ? 'Collapse composer editor' : 'Expand composer editor');
      el.expand.title = state.composerExpanded ? 'Collapse editor (⌘⇧X)' : 'Expand editor (⌘⇧X)';
    }
    if (el.inputMeta) {
      el.inputMeta.textContent = len
        ? lines + (lines === 1 ? ' line' : ' lines') + ' · ' + len + ' chars'
        : '';
    }
  }

  /** Grow the textarea with the question, up to a cap, then scroll. */
  function autoGrow() {
    var box = el.input;
    if (!box) return;
    updateComposerMeta();
    // Never lock height to 0px while the panel is collapsed/hidden; let CSS
    // defaults hold until the panel becomes measurable on open() or mode switch.
    if (box.clientWidth === 0) {
      box.style.height = '';
      box.style.overflowY = 'hidden';
      return;
    }
    var maxH = composerMaxHeight();
    var minH = state.composerExpanded ? Math.min(isSheet() ? 112 : 150, maxH) : 0;
    box.style.maxHeight = maxH + 'px';
    box.style.height = 'auto';
    var naturalH = box.scrollHeight;
    var targetH = Math.max(minH, Math.min(naturalH, maxH));
    box.style.height = targetH + 'px';
    box.style.overflowY = naturalH > maxH ? 'auto' : 'hidden';
  }

  function toggleComposerExpand(force) {
    state.composerExpanded = typeof force === 'boolean' ? force : !state.composerExpanded;
    autoGrow();
    if (el.input) el.input.focus();
  }

  function replaceRange(box, start, end, replacement, newSelStart, newSelEnd) {
    box.focus();
    box.setSelectionRange(start, end);
    var inserted = false;
    try {
      inserted = !!(document.execCommand && document.execCommand('insertText', false, replacement));
    } catch (err) {
      inserted = false;
    }
    if (!inserted) {
      if (typeof box.setRangeText === 'function') {
        box.setRangeText(replacement, start, end, 'end');
      } else {
        box.value = box.value.slice(0, start) + replacement + box.value.slice(end);
      }
    }
    if (typeof newSelStart === 'number') {
      box.setSelectionRange(newSelStart, typeof newSelEnd === 'number' ? newSelEnd : newSelStart);
    }
    box.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function isInsideCodeFence(text, pos) {
    var before = text.slice(0, pos);
    var matches = before.match(/^```/gm);
    return !!(matches && matches.length % 2 === 1);
  }

  function indentLines(box, outdent) {
    var val = box.value;
    var start = box.selectionStart;
    var end = box.selectionEnd;
    var lineStart = val.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    var lineEnd = val.indexOf('\n', end);
    if (lineEnd === -1) lineEnd = val.length;
    var block = val.slice(lineStart, lineEnd);
    var lines = block.split('\n');
    var firstDelta = 0;
    var totalDelta = 0;
    var nextLines = lines.map(function (line, idx) {
      if (!outdent) {
        if (idx === 0) firstDelta = 2;
        totalDelta += 2;
        return '  ' + line;
      }
      var m = line.match(/^(  | |\t)/);
      var removed = m ? m[1].length : 0;
      if (idx === 0) firstDelta = -removed;
      totalDelta -= removed;
      return line.slice(removed);
    });
    var nextBlock = nextLines.join('\n');
    if (nextBlock === block) return;
    var nextStart = Math.max(lineStart, start + firstDelta);
    var nextEnd = Math.max(nextStart, end + totalDelta);
    replaceRange(box, lineStart, lineEnd, nextBlock, nextStart, nextEnd);
  }

  function applyComposerFormat(kind) {
    var box = el.input;
    if (!box || box.disabled) return;
    var val = box.value;
    var start = box.selectionStart;
    var end = box.selectionEnd;
    var selected = val.slice(start, end);

    if (kind === 'code' && selected.indexOf('\n') !== -1) {
      kind = 'fence';
    }

    if (kind === 'code') {
      if (start > 0 && end < val.length && val[start - 1] === '`' && val[end] === '`') {
        replaceRange(box, start - 1, end + 1, selected, start - 1, end - 1);
      } else if (selected.length >= 2 && selected[0] === '`' && selected[selected.length - 1] === '`') {
        var inner = selected.slice(1, -1);
        replaceRange(box, start, end, inner, start, start + inner.length);
      } else if (selected.length > 0) {
        replaceRange(box, start, end, '`' + selected + '`', start + 1, end + 1);
      } else {
        replaceRange(box, start, end, '``', start + 1, start + 1);
      }
      return;
    }

    if (kind === 'fence') {
      var prefix = (start > 0 && val[start - 1] !== '\n') ? '\n' : '';
      var suffix = (end < val.length && val[end] !== '\n') ? '\n' : '';
      var body = selected || '';
      var openFence = prefix + '```js\n';
      var closeFence = '\n```' + suffix;
      var replacement = openFence + body + closeFence;
      var caretStart = start + openFence.length;
      var caretEnd = caretStart + body.length;
      replaceRange(box, start, end, replacement, caretStart, caretEnd);
      return;
    }

    if (kind === 'list') {
      var lineStart = val.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
      var lineEnd = val.indexOf('\n', end);
      if (lineEnd === -1) lineEnd = val.length;
      var block = val.slice(lineStart, lineEnd);
      var lines = block.split('\n');
      var allBullets = lines.every(function (l) { return !l.trim() || /^\s*[-*+]\s/.test(l); });
      var firstDelta = 0;
      var totalDelta = 0;
      var nextLines = lines.map(function (l, idx) {
        if (allBullets) {
          var m = l.match(/^(\s*)[-*+]\s/);
          if (!m) return l;
          var removed = l.slice(m[1].length).length - l.slice(m[0].length).length;
          if (idx === 0) firstDelta = -removed;
          totalDelta -= removed;
          return m[1] + l.slice(m[0].length);
        }
        var lead = l.match(/^(\s*)/)[1];
        if (idx === 0) firstDelta = 2;
        totalDelta += 2;
        return lead + '- ' + l.slice(lead.length);
      });
      var nextBlock = nextLines.join('\n');
      var nextStart = Math.max(lineStart, start + firstDelta);
      var nextEnd = Math.max(nextStart, end + totalDelta);
      replaceRange(box, lineStart, lineEnd, nextBlock, nextStart, nextEnd);
    }
  }

  function handleSmartShiftEnter(box, e) {
    if (e.isComposing || e.keyCode === 229) return false;
    var start = box.selectionStart;
    var end = box.selectionEnd;
    if (start !== end) return false;
    var val = box.value;
    var lineStart = val.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    var beforeCaret = val.slice(lineStart, start);

    // Exit an empty bullet/numbered item on Shift+Enter.
    var emptyItem = beforeCaret.match(/^(\s*)([-*+]|\d+\.)\s*$/);
    if (emptyItem) {
      e.preventDefault();
      replaceRange(box, lineStart, start, '', lineStart, lineStart);
      return true;
    }
    // Continue non-empty bullet or numbered list item.
    var listItem = beforeCaret.match(/^(\s*)([-*+]|(\d+)\.)\s+\S/);
    if (listItem) {
      e.preventDefault();
      var nextMarker = listItem[3] ? (Number(listItem[3]) + 1) + '. ' : listItem[2] + ' ';
      var ins = '\n' + listItem[1] + nextMarker;
      replaceRange(box, start, end, ins, start + ins.length, start + ins.length);
      return true;
    }
    // Preserve leading whitespace indentation for code blocks.
    var indentMatch = beforeCaret.match(/^([ \t]+)\S/);
    if (indentMatch) {
      e.preventDefault();
      var indentIns = '\n' + indentMatch[1];
      replaceRange(box, start, end, indentIns, start + indentIns.length, start + indentIns.length);
      return true;
    }
    return false;
  }

  var PAIR_CLOSERS = { '`': '`', '*': '*', '_': '_', '(': ')', '[': ']', '{': '}', '"': '"', "'": "'" };

  function handleSelectionPairWrap(box, e) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return false;
    var closeChar = PAIR_CLOSERS[e.key];
    if (!closeChar) return false;
    var start = box.selectionStart;
    var end = box.selectionEnd;
    if (start === end) return false;
    e.preventDefault();
    var selected = box.value.slice(start, end);
    replaceRange(box, start, end, e.key + selected + closeChar, start + 1, end + 1);
    return true;
  }

  function updateScrollDown() {
    if (!el.scrollDown) return;
    var gap = el.log.scrollHeight - el.log.scrollTop - el.log.clientHeight;
    el.scrollDown.classList.toggle('is-shown', gap > AUTOSCROLL_SLACK * 4);
  }

  /* ------------------------------------------------------------------ *
   * Panel height
   * ------------------------------------------------------------------ */

  /**
   * Tallest the panel may be. On desktop it is the whole rail, so that is the
   * ceiling — which means a panel at rest already sits at it and the handle can
   * only shrink until it is dragged or keyed back up. On the sheet the window is
   * the ceiling, less a strip of page.
   */
  function panelCeiling() {
    var rail = el.panel.closest && el.panel.closest('.lt-rail');
    if (rail && !isSheet()) return Math.max(PANEL_MIN_H, rail.clientHeight);
    return Math.max(PANEL_MIN_H, window.innerHeight - PANEL_TOP_PEEK);
  }

  /** Pin the panel to `h` px tall, clamped, and remember it if asked. */
  function applyPanelH(h, persist) {
    h = Math.min(panelCeiling(), Math.max(PANEL_MIN_H, Math.round(h)));
    el.panel.setAttribute('data-resized', '');
    el.panel.style.setProperty('--ltc-panel-h', h + 'px');
    if (el.panelResizer) {
      el.panelResizer.setAttribute('aria-valuemin', String(PANEL_MIN_H));
      el.panelResizer.setAttribute('aria-valuemax', String(panelCeiling()));
      el.panelResizer.setAttribute('aria-valuenow', String(h));
    }
    if (persist) { try { localStorage.setItem(PANEL_H_KEY, String(h)); } catch (e) {} }
    return h;
  }

  /** Hand the panel back to its CSS default: 72dvh on the sheet, the rail's
   *  leftover space on desktop. */
  function resetPanelH() {
    el.panel.removeAttribute('data-resized');
    el.panel.style.removeProperty('--ltc-panel-h');
    try { localStorage.removeItem(PANEL_H_KEY); } catch (e) {}
    if (el.panelResizer) {
      el.panelResizer.setAttribute(
        'aria-valuenow', String(Math.round(el.panel.getBoundingClientRect().height)),
      );
    }
  }

  /** Current height, from the inline value if pinned, else from the layout. */
  function panelHeight() {
    var pinned = parseInt(el.panel.style.getPropertyValue('--ltc-panel-h'), 10);
    return pinned || Math.round(el.panel.getBoundingClientRect().height);
  }

function initPanelResize() {
    if (!el.panelResizer) return;
    var saved = 0;
    try { saved = parseInt(localStorage.getItem(PANEL_H_KEY), 10) || 0; } catch (e) {}
    if (saved) applyPanelH(saved, false);
    else resetPanelH();

    var handle = el.panelResizer;
    var dragging = false, moved = false, startY = 0, lastY = 0, bottom = 0;
    var onMove = function (e) {
        if (!dragging) return;
        lastY = e.clientY;
        if (Math.abs(lastY - startY) < 3) return;
        moved = true;
        applyPanelH(bottom - lastY, true);
    };
    var onUp = function () {
        dragging = false;
        handle.classList.remove('is-dragging');
        document.removeEventListener('pointermove', onMove);
        document.removeEventListener('pointerup', onUp);
        document.removeEventListener('pointercancel', onUp);
        if (moved) applyPanelH(bottom - lastY, true);
    };
    // Document-level listeners, not setPointerCapture, which suppresses the
    // dblclick this needs to reset — same reasoning as #ltRailResizer. The
    // height only changes after real movement: a plain click must not nudge the
    // panel, or the handle slides out from under the second click.
    handle.addEventListener('pointerdown', function (e) {
        dragging = true; moved = false; startY = e.clientY; lastY = e.clientY;
        bottom = el.panel.getBoundingClientRect().bottom;
        handle.classList.add('is-dragging');
        document.addEventListener('pointermove', onMove);
        document.addEventListener('pointerup', onUp);
        document.addEventListener('pointercancel', onUp);
    });
    handle.addEventListener('dblclick', resetPanelH);
    handle.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowUp') { applyPanelH(panelHeight() + 32, true); e.preventDefault(); }
        else if (e.key === 'ArrowDown') { applyPanelH(panelHeight() - 32, true); e.preventDefault(); }
        else if (e.key === 'Home' || e.key === 'End') { resetPanelH(); e.preventDefault(); }
    });
}

/* ------------------------------------------------------------------ *
 * Geometry Engine & Mode Switching
 * ------------------------------------------------------------------ */

var MODE_KEY = 'lt150-chat-mode';
var RECT_KEY = 'lt150-chat-rect';
var MIN_W = 320;
var MAX_W = 900;
var MIN_H = 200;
var TOP_NAV_H = 56;

function isDesktop() {
  return window.matchMedia('(min-width: 1280px)').matches;
}

function isLaptop() {
  return window.matchMedia('(min-width: 1024px) and (max-width: 1279px)').matches;
}

function isLandscapeShort() {
  return window.innerHeight <= 500 && window.innerWidth > window.innerHeight;
}

function clampFloatRect(rect) {
  rect = rect || {};
  var vw = window.innerWidth;
  var vh = window.innerHeight;
  var w = Math.min(Math.max(rect.w != null ? rect.w : 420, MIN_W), Math.min(MAX_W, vw - 16));
  var h = Math.min(Math.max(rect.h != null ? rect.h : 560, MIN_H), Math.max(MIN_H, vh - TOP_NAV_H - 16));
  var x = Math.min(Math.max(rect.x != null ? rect.x : (vw - w - 24), 8), Math.max(8, vw - w - 8));
  var y = Math.min(Math.max(rect.y != null ? rect.y : 80, TOP_NAV_H + 8), Math.max(TOP_NAV_H + 8, vh - h - 8));
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
}

function mountPanel(mode) {
  var overlay = $('ltcOverlay');
  var rail = $('ltRail');
  if (mode === 'docked' || mode === 'snap-bottom') {
    if (rail && el.panel && el.panel.parentElement !== rail) {
      rail.appendChild(el.panel);
    }
    if (rail) {
      if (mode === 'docked' && state.open) {
        rail.removeAttribute('data-collapsed');
      } else if (isDesktop()) {
        rail.setAttribute('data-collapsed', 'true');
      }
    }
  } else {
    if (overlay && el.panel && el.panel.parentElement !== overlay) {
      overlay.appendChild(el.panel);
    }
    if (rail && isDesktop()) {
      rail.setAttribute('data-collapsed', 'true');
    }
  }
}

function setMode(newMode, persist) {
  if (isDesktop() && newMode === 'snap-bottom') {
    newMode = 'docked';
  } else if (!isDesktop() && newMode === 'docked') {
    newMode = 'snap-bottom';
  }
  if (state.mode && state.mode !== newMode && state.mode !== 'fullscreen') {
    state.prevMode = state.mode;
  }
  state.mode = newMode;
  if (!el.panel) return;
  el.panel.setAttribute('data-mode', newMode);
  mountPanel(newMode);

  var modeLabels = {
    docked: 'Docked in sidebar',
    floating: 'Floating window',
    'pinned-right': 'Pinned to right side',
    'snap-bottom': 'Snapped to bottom',
    fullscreen: 'Fullscreen'
  };
  el.panel.setAttribute('aria-label', (modeLabels[newMode] || 'Assistant') + ' AI study assistant');

  if (newMode === 'floating') {
    state.floatRect = clampFloatRect(state.floatRect);
    el.panel.style.setProperty('--ltc-x', state.floatRect.x + 'px');
    el.panel.style.setProperty('--ltc-y', state.floatRect.y + 'px');
    el.panel.style.setProperty('--ltc-w', state.floatRect.w + 'px');
    el.panel.style.setProperty('--ltc-h', state.floatRect.h + 'px');
    el.panel.style.left = '';
    el.panel.style.top = '';
    el.panel.style.width = '';
    el.panel.style.height = '';
  } else if (newMode === 'pinned-right') {
    el.panel.style.setProperty('--ltc-w', Math.min(480, Math.max(320, state.floatRect ? state.floatRect.w : 380)) + 'px');
    el.panel.style.left = '';
    el.panel.style.top = '';
    el.panel.style.width = '';
    el.panel.style.height = '';
  } else if (newMode === 'snap-bottom') {
    el.panel.setAttribute('data-snap-step', state.snapStep || '40dvh');
    el.panel.style.left = '';
    el.panel.style.top = '';
    el.panel.style.width = '';
    el.panel.style.height = '';
  } else {
    el.panel.style.left = '';
    el.panel.style.top = '';
    el.panel.style.width = '';
    el.panel.style.height = '';
  }

  if (newMode === 'fullscreen') {
    state.open = true;
    el.panel.classList.add('is-open');
    el.panel.removeAttribute('aria-hidden');
  }

  var pinBtn = $('ltcPin');
  if (pinBtn) {
    if (newMode === 'docked') {
      pinBtn.title = 'Expand to full screen';
      pinBtn.setAttribute('aria-label', 'Expand assistant to full screen');
    } else {
      pinBtn.title = 'Attach to side';
      pinBtn.setAttribute('aria-label', 'Attach assistant to side');
    }
  }

  if (el.backdrop) {
    if (newMode === 'snap-bottom' && state.snapStep === '90dvh' && state.open) {
      el.backdrop.classList.add('is-open');
    } else if (isSheet() && state.open && newMode === 'snap-bottom') {
      el.backdrop.classList.add('is-open');
    } else {
      el.backdrop.classList.remove('is-open');
    }
  }

  if (el.fab) {
    var isTucked = !!state.open;
    el.fab.classList.toggle('is-tucked', isTucked);
    el.fab.setAttribute('aria-expanded', isTucked ? 'true' : 'false');
    if (isTucked) {
      el.fab.setAttribute('aria-hidden', 'true');
    } else {
      el.fab.removeAttribute('aria-hidden');
    }
  }

  if (persist) {
    try {
      localStorage.setItem(MODE_KEY, newMode);
      localStorage.setItem(RECT_KEY, JSON.stringify(state.floatRect));
    } catch (e) {}
  }
  autoGrow();
}

function getCurrentMode() {
  if (isLandscapeShort()) return 'pinned-right';
  var stored = null;
  try { stored = localStorage.getItem(MODE_KEY); } catch (e) {}
  if (stored) {
    if (isDesktop()) return stored === 'snap-bottom' ? 'docked' : stored;
    if (stored === 'docked') return 'snap-bottom';
    return stored;
  }
  if (isDesktop()) return 'docked';
  return 'snap-bottom';
}

function initMode() {
  var storedRect = null;
  try {
    var r = localStorage.getItem(RECT_KEY);
    if (r) storedRect = JSON.parse(r);
  } catch (e) {}
  if (storedRect && typeof storedRect.x === 'number') {
    state.floatRect = clampFloatRect(storedRect);
  } else {
    state.floatRect = clampFloatRect(state.floatRect);
  }

  var mode = getCurrentMode();

  if (isDesktop()) {
    try {
      if (localStorage.getItem(MODE_KEY) === 'snap-bottom') {
        localStorage.setItem(MODE_KEY, 'docked');
      }
    } catch (e) {}
  }

  state.open = false;
  if (el.panel) {
    el.panel.classList.remove('is-open');
    el.panel.setAttribute('aria-hidden', 'true');
  }
  if (el.fab) {
    el.fab.classList.remove('is-tucked');
    el.fab.setAttribute('aria-expanded', 'false');
    el.fab.removeAttribute('aria-hidden');
  }

  setMode(mode, false);
}

function initResizeEngine() {
  if (!el.panel) return;
  var handles = {
    n: el.panel.querySelector('.ltc-handle-n'),
    e: el.panel.querySelector('.ltc-handle-e'),
    s: el.panel.querySelector('.ltc-handle-s'),
    w: el.panel.querySelector('.ltc-handle-w'),
    ne: el.panel.querySelector('.ltc-handle-ne'),
    se: el.panel.querySelector('.ltc-handle-se'),
    sw: el.panel.querySelector('.ltc-handle-sw'),
    nw: el.panel.querySelector('.ltc-handle-nw')
  };

  var resizeState = {
    active: false,
    handle: null,
    startX: 0,
    startY: 0,
    startRect: null,
    targetHandle: null
  };

  Object.keys(handles).forEach(function (edge) {
    var handle = handles[edge];
    if (!handle) return;
    handle.addEventListener('pointerdown', function (e) {
      if (el.panel.getAttribute('data-mode') !== 'floating') return;
      e.preventDefault();
      e.stopPropagation();

      resizeState.active = true;
      resizeState.handle = edge;
      resizeState.targetHandle = handle;
      resizeState.startX = e.clientX;
      resizeState.startY = e.clientY;

      var box = el.panel.getBoundingClientRect();
      resizeState.startRect = {
        x: box.left,
        y: box.top,
        w: box.width,
        h: box.height
      };

      el.panel.classList.add('is-resizing');
      document.body.setAttribute('data-resizing', edge);
      if (handle.setPointerCapture) {
        try { handle.setPointerCapture(e.pointerId); } catch (err) {}
      }
    });
  });

  function calculateNewRect(start, edge, dx, dy) {
    var r = { x: start.x, y: start.y, w: start.w, h: start.h };
    if (edge.indexOf('n') !== -1) { r.y += dy; r.h -= dy; }
    if (edge.indexOf('s') !== -1) { r.h += dy; }
    if (edge.indexOf('w') !== -1) { r.x += dx; r.w -= dx; }
    if (edge.indexOf('e') !== -1) { r.w += dx; }
    return r;
  }

  function onPointerMove(e) {
    if (!resizeState.active) return;
    var dx = e.clientX - resizeState.startX;
    var dy = e.clientY - resizeState.startY;
    var r = calculateNewRect(resizeState.startRect, resizeState.handle, dx, dy);
    var clamped = clampFloatRect(r);
    state.floatRect = clamped;
    el.panel.style.setProperty('--ltc-x', clamped.x + 'px');
    el.panel.style.setProperty('--ltc-y', clamped.y + 'px');
    el.panel.style.setProperty('--ltc-w', clamped.w + 'px');
    el.panel.style.setProperty('--ltc-h', clamped.h + 'px');
  }

  function onPointerEnd(e) {
    if (!resizeState.active) return;
    resizeState.active = false;
    el.panel.classList.remove('is-resizing');
    document.body.removeAttribute('data-resizing');
    if (resizeState.targetHandle && resizeState.targetHandle.hasPointerCapture && resizeState.targetHandle.hasPointerCapture(e.pointerId)) {
      try { resizeState.targetHandle.releasePointerCapture(e.pointerId); } catch (err) {}
    }
    try { localStorage.setItem(RECT_KEY, JSON.stringify(state.floatRect)); } catch (err) {}
  }

  document.addEventListener('pointermove', onPointerMove);
  document.addEventListener('pointerup', onPointerEnd);
  document.addEventListener('pointercancel', onPointerEnd);
}

function initTitleDrag() {
  if (!el.panel) return;
  var titleBar = el.panel.querySelector('.ltc-head');
  if (!titleBar) return;

  var drag = {
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    startLeft: 0,
    startTop: 0,
    startW: 0,
    startH: 0,
    hasDetached: false,
    initialMode: 'docked',
    canSnapRight: false
  };

  titleBar.addEventListener('pointerdown', function (e) {
    var mode = el.panel.getAttribute('data-mode') || 'docked';
    if (mode === 'fullscreen' || mode === 'snap-bottom') return;
    if (e.target.closest('button, .ltc-icon-btn, input, textarea, .ltc-handle, a')) return;

    var box = el.panel.getBoundingClientRect();
    drag.active = true;
    drag.pointerId = e.pointerId;
    drag.initialMode = mode;
    drag.hasDetached = (mode === 'floating');
    drag.canSnapRight = false;
    drag.startX = e.clientX;
    drag.startY = e.clientY;
    drag.startLeft = box.left;
    drag.startTop = box.top;
    drag.startW = box.width;
    drag.startH = box.height;

    if (mode === 'floating') {
      e.preventDefault();
      el.panel.classList.add('is-dragging');
      document.body.classList.add('is-chat-dragging');
      if (titleBar.setPointerCapture) {
        try { titleBar.setPointerCapture(e.pointerId); } catch (err) {}
      }
    }
  });

  function onPointerMove(e) {
    if (!drag.active) return;
    var dx = e.clientX - drag.startX;
    var dy = e.clientY - drag.startY;

    if (!drag.hasDetached) {
      if (Math.hypot(dx, dy) < 6) return;
      // Detach into floating mode
      drag.hasDetached = true;
      var curW = Math.min(window.innerWidth - 40, Math.max(340, state.floatRect ? state.floatRect.w : drag.startW));
      var curH = Math.min(window.innerHeight - 80, Math.max(360, state.floatRect ? state.floatRect.h : drag.startH));
      var grabRelX = (drag.startX - drag.startLeft) / Math.max(1, drag.startW);
      var newLeft = e.clientX - (curW * grabRelX);
      var newTop = e.clientY - 24;

      var initClamped = clampFloatRect({
        x: newLeft,
        y: newTop,
        w: curW,
        h: curH
      });
      state.floatRect = initClamped;
      setMode('floating', false);

      drag.startLeft = initClamped.x;
      drag.startTop = initClamped.y;
      drag.startW = initClamped.w;
      drag.startH = initClamped.h;
      drag.startX = e.clientX;
      drag.startY = e.clientY;
      dx = 0;
      dy = 0;
      el.panel.classList.add('is-dragging');
      document.body.classList.add('is-chat-dragging');
      if (titleBar.setPointerCapture) {
        try { titleBar.setPointerCapture(e.pointerId); } catch (err) {}
      }
    }

    var targetX = drag.startLeft + dx;
    var targetY = drag.startTop + dy;
    var clamped = clampFloatRect({
      x: targetX,
      y: targetY,
      w: drag.startW,
      h: drag.startH
    });
    state.floatRect = clamped;
    el.panel.style.setProperty('--ltc-x', clamped.x + 'px');
    el.panel.style.setProperty('--ltc-y', clamped.y + 'px');

    // Right-edge snap detection:
    // If the cursor is within 80px of the right window edge,
    // or the panel's right side reaches within 35px of the right window edge
    var vw = window.innerWidth;
    var isNearRight = (e.clientX >= vw - 80) || ((targetX + drag.startW) >= vw - 35);
    drag.canSnapRight = isNearRight;
    var ghost = $('ltcSnapGhost');
    if (ghost) {
      ghost.classList.toggle('is-active', isNearRight);
    }
  }

  function onPointerEnd(e) {
    if (!drag.active) return;
    drag.active = false;
    el.panel.classList.remove('is-dragging');
    document.body.classList.remove('is-chat-dragging');
    var ghost = $('ltcSnapGhost');
    if (ghost) ghost.classList.remove('is-active');

    if (titleBar.hasPointerCapture && titleBar.hasPointerCapture(e.pointerId)) {
      try { titleBar.releasePointerCapture(e.pointerId); } catch (err) {}
    }

    if (drag.canSnapRight) {
      drag.canSnapRight = false;
      // Automatically snap to edge:
      // Docked mode on desktop uncollapses #ltRail, shifting page content so it never overlaps
      if (isDesktop()) {
        setMode('docked', true);
      } else {
        setMode('pinned-right', true);
      }
      return;
    }

    if (drag.hasDetached || drag.initialMode === 'floating') {
      try {
        localStorage.setItem(RECT_KEY, JSON.stringify(state.floatRect));
        localStorage.setItem(MODE_KEY, 'floating');
      } catch (err) {}
    }
  }

  document.addEventListener('pointermove', onPointerMove);
  document.addEventListener('pointerup', onPointerEnd);
  document.addEventListener('pointercancel', onPointerEnd);

  titleBar.addEventListener('dblclick', function (e) {
    if (e.target.closest('button, .ltc-icon-btn, input, textarea')) return;
    var cur = el.panel.getAttribute('data-mode');
    if (cur === 'fullscreen') {
      setMode(state.prevMode || (isDesktop() ? 'docked' : 'floating'), true);
    } else if (cur === 'floating') {
      state.prevMode = 'floating';
      setMode('fullscreen', true);
    }
  });
}

/* ------------------------------------------------------------------ *
 * Wiring
 * ------------------------------------------------------------------ */

function init() {
    el.panel = $('ltcPanel');
    el.fab = $('ltcFab');
    el.backdrop = $('ltcBackdrop');
    el.log = $('ltcLog');
    el.form = $('ltcForm');
    el.composer = el.form ? el.form.querySelector('.ltc-composer') : null;
    el.composerTools = el.form ? el.form.querySelector('.ltc-composer-tools') : null;
    el.inputMeta = $('ltcInputMeta');
    el.expand = $('ltcExpand');
    el.input = $('ltcInput');
    el.send = $('ltcSend');
    el.stop = $('ltcStop');
    el.panelTitle = $('ltcPanelTitle');
    el.statusTxt = $('ltcStatusTxt');
    el.scrollDown = $('ltcScrollDown');
    el.clearAll = $('ltcClearAll');
    el.panelResizer = $('ltcPanelResizer');
    el.ltRail = $('.lt-rail'); // Sidebar rail for collapse detection
    if (!el.panel || !el.fab || !el.log || !el.form || !el.input || !el.send) return;

    // On desktop the panel is always visible, so `open()` never runs there. The
    // initial render has to happen here or the log would sit empty until the
    // reader resized the window down and back.
    state.articleId = currentArticleId();
    state.articleTitle = currentTitle();
    el.panelTitle.textContent = state.articleTitle;
    el.panelTitle.title = state.articleTitle;
    el.panel.setAttribute('data-context', state.articleId);
    loadForArticle(state.articleId);
    renderLog();

    el.fab.addEventListener('click', toggle);
    $('ltcClose').addEventListener('click', close);
    $('ltcClear').addEventListener('click', clearCurrent);
    if (el.clearAll) el.clearAll.addEventListener('click', clearAllChats);
    el.stop.addEventListener('click', stop);
    if (el.backdrop) el.backdrop.addEventListener('click', close);
    if (el.scrollDown) {
      el.scrollDown.addEventListener('click', function () {
        state.pinScroll = true;
        el.log.scrollTo({ top: el.log.scrollHeight, behavior: reducedMotion() ? 'auto' : 'smooth' });
        updateScrollDown();
      });
    }
    // Single window state button: Attach to side (docked) <-> Fullscreen, or
    // toggle 40dvh <-> 90dvh sheet height in snap-bottom mode.
    if ($('ltcPin')) {
      $('ltcPin').addEventListener('click', function (e) {
        e.stopPropagation();
        var current = el.panel.getAttribute('data-mode');
        if (current === 'docked') {
          state.prevMode = 'docked';
          setMode('fullscreen', true);
        } else if (current === 'snap-bottom') {
          state.snapStep = state.snapStep === '90dvh' ? '40dvh' : '90dvh';
          el.panel.setAttribute('data-snap-step', state.snapStep);
          saveSnapStep(state.snapStep);
        } else {
          setMode(isDesktop() ? 'docked' : 'snap-bottom', true);
        }
      });
    }
    // Fullscreen toggle button
    if ($('ltcFullscreen')) {
      $('ltcFullscreen').addEventListener('click', function (e) {
        e.stopPropagation();
        var current = el.panel.getAttribute('data-mode');
        if (current === 'fullscreen') {
          setMode(state.prevMode || (isDesktop() ? 'docked' : 'floating'), true);
        } else {
          state.prevMode = current;
          setMode('fullscreen', true);
        }
      });
    }

    el.form.addEventListener('submit', function (e) {
      e.preventDefault();
      send();
    });

    el.input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        send();
      } else if (e.key === 'Enter' && e.shiftKey) {
        handleSmartShiftEnter(el.input, e);
      } else if (e.key === 'Tab') {
        var val = el.input.value;
        var s = el.input.selectionStart;
        var end = el.input.selectionEnd;
        var lineStart = val.lastIndexOf('\n', Math.max(0, s - 1)) + 1;
        var line = val.slice(lineStart, val.indexOf('\n', s) === -1 ? val.length : val.indexOf('\n', s));
        var shouldIndent = s !== end || isInsideCodeFence(val, s) || /^\s*([-*+]|\d+\.)\s/.test(line) || (e.shiftKey && /^[ \t]+/.test(line));
        if (shouldIndent) {
          e.preventDefault();
          indentLines(el.input, e.shiftKey);
        }
      } else if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        var lower = e.key.toLowerCase();
        if (e.key === ']') {
          e.preventDefault();
          indentLines(el.input, false);
        } else if (e.key === '[') {
          e.preventDefault();
          indentLines(el.input, true);
        } else if (lower === 'e' && !e.shiftKey) {
          e.preventDefault();
          applyComposerFormat('code');
        } else if (lower === 'x' && e.shiftKey) {
          e.preventDefault();
          toggleComposerExpand();
        }
      } else if (e.key === 'PageUp') {
        e.preventDefault();
        el.log.scrollBy({ top: -200, behavior: 'smooth' });
      } else if (e.key === 'PageDown') {
        e.preventDefault();
        el.log.scrollBy({ top: 200, behavior: 'smooth' });
      } else if (e.key === 'ArrowUp') {
        if (el.input.selectionStart === 0 && el.input.selectionEnd === 0 && !el.input.value.includes('\n')) {
          el.log.scrollBy({ top: -60, behavior: 'smooth' });
        }
      } else if (e.key === 'ArrowDown') {
        if (el.input.selectionStart === el.input.value.length && el.input.selectionEnd === el.input.value.length && !el.input.value.includes('\n')) {
          el.log.scrollBy({ top: 60, behavior: 'smooth' });
        }
      } else {
        handleSelectionPairWrap(el.input, e);
      }
    });

    el.input.addEventListener('paste', function (e) {
      var text = e.clipboardData && e.clipboardData.getData('text/plain');
      if (text && /\r/.test(text)) {
        e.preventDefault();
        var normalized = text.replace(/\r\n?/g, '\n');
        var s = el.input.selectionStart;
        var end = el.input.selectionEnd;
        replaceRange(el.input, s, end, normalized, s + normalized.length, s + normalized.length);
        return;
      }
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(autoGrow);
      } else {
        setTimeout(autoGrow, 0);
      }
    });

    if (el.composerTools) {
      el.composerTools.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-fmt]');
        if (!btn) return;
        applyComposerFormat(btn.getAttribute('data-fmt'));
      });
    }

    if (el.expand) {
      el.expand.addEventListener('click', function () {
        toggleComposerExpand();
      });
    }

    el.input.addEventListener('input', function () {
      el.send.disabled = state.streaming || !el.input.value.trim();
      autoGrow();
    });

    // Escape belongs to the chat while it is open, so stop it reaching the
    // portal's own palette/sidebar Escape handler on the same document.
    el.panel.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        var mode = el.panel.getAttribute('data-mode');
        var scroller = $('contentContainer');
        if (mode === 'fullscreen') {
          e.stopPropagation();
          setMode(state.prevMode || (isDesktop() ? 'docked' : 'snap-bottom'), true);
          el.input.blur();
          if (scroller) scroller.focus();
          return;
        }
        if (mode === 'floating' || mode === 'pinned-right') {
          e.stopPropagation();
          if (state.streaming) stop();
          close();
          el.input.blur();
          if (scroller) scroller.focus();
          return;
        }
        if (isSheet() || mode === 'snap-bottom') {
          e.stopPropagation();
          if (state.streaming) stop();
          close();
          el.input.blur();
          if (scroller) scroller.focus();
          return;
        }
        if (state.streaming) {
          e.stopPropagation();
          stop();
          return;
        }
        el.input.blur();
        if (scroller) scroller.focus();
        return;
      }
      trapFocus(e);
    });

    // Delegated: copy buttons, empty-state suggestions, and retry all live
    // inside log markup, so per-node listeners would be lost on re-render.
    el.log.addEventListener('click', async function (e) {
      var chip = e.target.closest('[data-q]');
      if (chip) {
        open();
        send(chip.getAttribute('data-q'));
        return;
      }
      var copy = e.target.closest('[data-copy]');
      if (copy) {
        var code = copy.closest('.chat-code') && copy.closest('.chat-code').querySelector('code');
        if (!code) return;
        var ok = await copyText(code.textContent);
        flash(copy, ok ? 'Copied' : 'Failed');
        return;
      }
      var copyMsg = e.target.closest('[data-copy-msg]');
      if (copyMsg) {
        var wrap = copyMsg.closest('.ltc-msg');
        var body = wrap && wrap.querySelector('.ltc-msg-body');
        if (!body) return;
        var okMsg = await copyText(body.innerText.trim());
        flash(copyMsg, okMsg ? 'Copied' : 'Failed');
      }
    });

    // Stop following the stream when the reader scrolls up to re-read something.
    el.log.addEventListener('scroll', function () {
      var gap = el.log.scrollHeight - el.log.scrollTop - el.log.clientHeight;
      state.pinScroll = gap < AUTOSCROLL_SLACK;
      updateScrollDown();
    }, { passive: true });

    // The portal dispatches this from openArticle(); DOM re-read is the source of
    // truth, so a missed event only costs a stale header label.
    document.addEventListener('lt150:article', function () { syncArticle(false); });

    // Detect openHome() transitions where #articleContent is replaced with #homeStart
    // via history.replaceState without firing lt150:article or hashchange.
    var articleHost = $('articleContent');
    if (articleHost && typeof MutationObserver !== 'undefined') {
      new MutationObserver(function () {
        syncArticle(false);
      }).observe(articleHost, { childList: true });
    }

    // Re-render Mermaid diagrams in the chat log when the portal toggles dark/light theme.
    window.addEventListener('themechange', function () {
      if (!el.log) return;
      var mermaids = el.log.querySelectorAll('.ltc-mermaid[data-mermaid-src]');
      for (var i = 0; i < mermaids.length; i++) {
        mermaids[i].removeAttribute('data-processed');
        mermaids[i].textContent = mermaids[i].getAttribute('data-mermaid-src');
      }
      if (mermaids.length) renderMermaid(el.log);
    });

    // The portal reads location.hash only at boot, so a hash-only URL change
    // (pasted link, hand-edited address bar, back/forward between articles)
    // navigates nothing. Listening anyway costs one line and keeps this
    // widget's promise — suggestions drawn from the page in front of you —
    // true the moment the portal does catch up.
    window.addEventListener('hashchange', function () { syncArticle(false); });

    // Window resize handler: clamps float rect, handles landscape short height, and adjusts height
    window.addEventListener('resize', function () {
      if (isLandscapeShort() && state.mode === 'snap-bottom') {
        setMode('pinned-right', false);
      }
      if (!isDesktop() && state.mode === 'docked') {
        setMode('snap-bottom', false);
        state.open = false;
        el.panel.classList.remove('is-open');
        el.panel.setAttribute('aria-hidden', 'true');
        if (el.fab) {
          el.fab.classList.remove('is-tucked');
          el.fab.setAttribute('aria-expanded', 'false');
          el.fab.removeAttribute('aria-hidden');
        }
      } else if (isDesktop() && state.mode === 'snap-bottom') {
        setMode('docked', false);
        if (state.open) {
          el.panel.classList.add('is-open');
          el.panel.removeAttribute('aria-hidden');
          if (el.fab) {
            el.fab.classList.add('is-tucked');
            el.fab.setAttribute('aria-expanded', 'true');
            el.fab.setAttribute('aria-hidden', 'true');
          }
        } else {
          el.panel.classList.remove('is-open');
          el.panel.setAttribute('aria-hidden', 'true');
          if (el.fab) {
            el.fab.classList.remove('is-tucked');
            el.fab.setAttribute('aria-expanded', 'false');
            el.fab.removeAttribute('aria-hidden');
          }
        }
      }
      if (state.mode === 'floating') {
        state.floatRect = clampFloatRect(state.floatRect);
        el.panel.style.setProperty('--ltc-x', state.floatRect.x + 'px');
        el.panel.style.setProperty('--ltc-y', state.floatRect.y + 'px');
        el.panel.style.setProperty('--ltc-w', state.floatRect.w + 'px');
        el.panel.style.setProperty('--ltc-h', state.floatRect.h + 'px');
      }
      if (!isSheet()) el.input.blur();
      // A pinned height is a px count, so a shorter window (or the rail losing
      // the TOC) can leave it past the ceiling. Re-clamp rather than overflow.
      if (el.panel.hasAttribute('data-resized')) applyPanelH(panelHeight(), true);
      autoGrow();
    });

    if (typeof ResizeObserver !== 'undefined' && el.panel) {
      var lastPanelW = 0;
      var lastPanelH = 0;
      new ResizeObserver(function () {
        var pw = el.panel.clientWidth;
        var ph = el.panel.clientHeight;
        if (pw !== lastPanelW || ph !== lastPanelH) {
          lastPanelW = pw;
          lastPanelH = ph;
          if (pw > 0 && ph > 0) autoGrow();
        }
      }).observe(el.panel);
    }

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', function () {
        if (state.mode === 'snap-bottom' && state.open) {
          var vvH = window.visualViewport.height;
          if (vvH < window.innerHeight) {
            el.panel.style.setProperty('--ltc-snap-h', vvH + 'px');
            if (el.input) el.input.scrollIntoView({ block: 'nearest' });
          } else {
            el.panel.style.removeProperty('--ltc-snap-h');
          }
        }
      });
    }

    initPanelResize();
    initMode();
    initResizeEngine();
    initTitleDrag();

    el.send.disabled = true;
    autoGrow();
  }

  /** Swap an icon button to a text confirmation, then back. */
  function flash(btn, label) {
    var icon = btn.innerHTML;
    btn.textContent = label;
    btn.classList.add('is-done');
    setTimeout(function () {
      btn.innerHTML = icon;
      btn.classList.remove('is-done');
    }, 1400);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch (e2) {
        return false;
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  /** Single deliberate global — the seam tests and the console use. */
  window.LtChat = {
    open: open,
    close: close,
    toggle: toggle,
    clear: clearCurrent,
    clearAll: clearAllChats,
    send: send,
    stop: stop,
    extractPageContext: extractPageContext,
    currentArticleId: currentArticleId,
    // Exposed only so tests can drive it with a synthetic ReadableStream:
    // Playwright's route mocks fulfil in one shot and cannot fragment a
    // response, so this is the only way to reach the chunk-boundary handling.
    readSse: readSse,
    // Reveal internals, for the pacing tests. `stableSplit` in particular is a
    // pure function worth asserting directly: it is what keeps a half-written
    // code fence from reflowing on every frame.
    stableSplit: stableSplit,
    advance: advance,
    suggestions: buildSuggestions,
    pageKind: pageKind,
    state: state,
  };
})();
