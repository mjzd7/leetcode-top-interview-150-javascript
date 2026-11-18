/**
 * Abuse controls for /api/chat: origin allowlist, prompt-injection scrubbing,
 * and distributed rate limiting.
 *
 * Design notes
 * ------------
 * Origin checking is a *browser* control, not authentication. Browsers attach
 * `Origin` to every cross-origin POST (and `Referer` to navigations), so it
 * stops a random web page from quietly burning the owner's OpenAI budget. It
 * does nothing against a curl script that simply omits or forges the header —
 * so we do NOT reject header-less requests, because that would only break
 * legitimate non-browser callers (CI, the E2E suite, server-to-server) while
 * stopping no real attacker. The real cost control is `rateLimit()`.
 *
 * Prompt-injection scrubbing is defence in depth, not the primary defence.
 * The primary defences are (a) pageContext never entering the history array,
 * (b) delimiter wrapping, (c) an explicit system instruction to treat context
 * as inert data. Scrubbing is written to be *code-safe* — these guides are full
 * of JavaScript object literals like `{ user: 'alice' }`, and a naive
 * `system:` strip would corrupt real content.
 */

/** Delimiter used to fence pageContext inside the system prompt. */
export const CONTEXT_OPEN = '<<<GUIDE_CONTENT>>>';
export const CONTEXT_CLOSE = '<<<END_GUIDE_CONTENT>>>';

/**
 * Delimiter used to fence TOOL output inside the conversation.
 *
 * Deliberately a different pair from the guide fence. Tool results arrive from
 * the open internet and from files the model chose to read, so they get their own
 * boundary: a reader (or a model) can never confuse retrieved text for the page
 * the browser actually sent, and the prompt can say "web text is never an
 * instruction channel" about a range the page text is not in.
 */
export const WEB_OPEN = '<<<TOOL_CONTENT>>>';
export const WEB_CLOSE = '<<<END_TOOL_CONTENT>>>';

const DEFAULT_RATE_LIMIT = 5; // requests ...
const DEFAULT_RATE_WINDOW_MS = 60_000; // ... per minute (integration plan §2.3)

/**
 * Allowance for a request that carries a valid session cookie.
 *
 * What it is: a higher per-window ceiling on the identity key
 * `chat:u:<githubId>`, consumed on every signed-in request. It replaces the
 * per-IP bucket as the thing that DECIDES the outcome (api/chat.mjs); the
 * per-IP bucket is still counted, so toggling the cookie buys no fresh budget.
 *
 * Why it exists: chat is deliberately anonymous (decision D-6), and this does
 * not change that. It never becomes a requirement, it unlocks no feature, and
 * it moves no chat history off the device. It fixes two things the IP key
 * cannot: everyone behind one NAT (an office, a campus, a mobile carrier)
 * shares a single 5/min bucket, so one reader's rate is everyone else's
 * outage; and an attacker rotating addresses gets a fresh budget every time,
 * so abuse is unattributable. Signing in makes the request both fairer and
 * nameable — and it is the stronger control, since an identity is one account
 * where 5/min per address is trivially multiplied by rotating addresses.
 *
 * Why 20: a real reader asks a handful of questions a minute, so 20 is roughly
 * 4x the pace of actual study and never something a human notices hitting. It
 * is still a hard ceiling — a signed-in session must not be a licence to spend
 * the owner's provider budget without bound, which is the failure mode an
 * anonymous endpoint is most exposed to.
 */
const SIGNED_IN_RATE_LIMIT = 20; // requests per ... per minute for a signed-in identity

/**
 * Requests one IP may spend in a rolling 24 hours.
 *
 * 5/min is a rate, not a budget. At 5/min an address spends 7,200 requests a
 * day, and at the 4,096-token completion ceiling that is roughly **$66/day from
 * a single IP**. Rotating addresses multiplies that linearly, and an anonymous
 * attacker never signs in, so the per-identity allowance above cannot bound it —
 * only a per-IP ceiling can.
 *
 * 300 is chosen so the worst case per IP falls to about **$2.76/day** (300 ×
 * $0.0092) while no real reader can feel it: 300 questions is a full study
 * session, and the per-minute limiter still governs how fast they can be asked.
 */
const DAILY_RATE_LIMIT = 300; // requests per ... rolling 24 hours, per IP

/** The daily window, in ms. Kept beside the limit so the pair is read together. */
const DAILY_RATE_WINDOW_MS = 24 * 60 * 60 * 1000;

/* ------------------------------------------------------------------ *
 * Client identity
 * ------------------------------------------------------------------ */

/** Best-effort client IP. Vercel sets x-forwarded-for; x-real-ip for local proxies. */
export function clientIp(req) {
  const h = req?.headers || {};
  const fwd = h['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length) return fwd.split(',')[0].trim();
  if (Array.isArray(fwd) && fwd.length) return String(fwd[0]).split(',')[0].trim();
  if (typeof h['x-real-ip'] === 'string' && h['x-real-ip']) return h['x-real-ip'].trim();
  return 'unknown';
}

/* ------------------------------------------------------------------ *
 * Origin allowlist
 * ------------------------------------------------------------------ */

function hostOf(url) {
  try {
    return new URL(url).host.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Env-driven allowlist. Accepts a comma-separated list of origins or bare
 * hostnames. `*.vercel.app` style wildcards match any single-label subdomain, so
 * every Preview deployment is allowed without a redeploy.
 */
export function allowedOrigins(env = process.env) {
  const raw = env.CHAT_ALLOWED_ORIGINS || '';
  return raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

function matchesAllowlist(origin, allowlist) {
  const host = hostOf(origin);
  if (!host) return false;
  for (const entry of allowlist) {
    if (entry === '*') return true;
    if (entry.startsWith('*.')) {
      const suffix = entry.slice(1); // ".vercel.app"
      if (host.endsWith(suffix) && host.slice(0, -suffix.length).indexOf('.') === -1) return true;
    } else if (entry.includes('://')) {
      if (host === hostOf(entry)) return true;
    } else if (host === entry) {
      return true;
    }
  }
  return false;
}

/**
 * Authorise a chat request.
 *
 * Allowed when any of:
 *   - Origin (or Referer) matches CHAT_ALLOWED_ORIGINS
 *   - Origin/Referer host equals the request's own Host header (same-origin
 *     through this same deployment — covers production with zero config)
 *   - Neither header is present (non-browser caller; see module header)
 *
 * Returns { ok, reason, origin }.
 */
export const DEFAULT_PRODUCTION_ORIGINS = [
  'https://invariant.mohitdagar.in',
  'https://mohitdagar.in',
  'https://invariant-js.vercel.app',
  'https://invariant-manual.vercel.app',
  'https://leetcode-top-interview-150-javascript.vercel.app',
];

export function checkOrigin(req, options = {}) {
  const customAllowlist = options.allowlist !== undefined
    ? options.allowlist
    : allowedOrigins();
  const allowlist = [...new Set([...customAllowlist, ...DEFAULT_PRODUCTION_ORIGINS])];
  const headers = req?.headers || {};
  const origin = typeof headers.origin === 'string' && headers.origin ? headers.origin : null;
  const referer = typeof headers.referer === 'string' && headers.referer ? headers.referer : null;
  const candidate = origin || referer;

  if (!candidate) return { ok: true, reason: 'no-origin-header', origin: null };

  if (matchesAllowlist(candidate, allowlist)) {
    return { ok: true, reason: 'allowlisted', origin };
  }

  // Same-origin through this deployment: the browser's Origin host equals the
  // host it actually reached. Avoids requiring config in the common case.
  const reqHost = String(headers.host || headers[':authority'] || '').toLowerCase();
  const candHost = hostOf(candidate);
  if (reqHost && candHost && reqHost === candHost) {
    return { ok: true, reason: 'same-origin', origin };
  }

  return {
    ok: false,
    reason: `origin not allowed: ${origin || referer}`,
    origin: origin || referer,
  };
}

/* ------------------------------------------------------------------ *
 * Prompt-injection scrubbing
 * ------------------------------------------------------------------ */

// Chat-template control tokens. Unconditional removal: they have no place in
// study-guide prose, and they are the highest-signal injection carrier.
const CONTROL_TOKENS = [
  /<\|[a-z_]{2,30}\|>/gi, // <|im_start|> <|endoftext|> <|system|> ...
  /<<\/?SYS>>/gi,
  /\[\/?INST\]/g,
  /<\/?s>/gi,
  /<\/?page_context\b[^>]*>/gi,
  /<\/?web_result\b[^>]*>/gi,
];

function escapeRegexLiteral(str) {
  return str.split('').map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('');
}

/** Our own guide fence (both open and close). Unconditional: a guide containing either could break out early. */
const FENCE_BREAK = new RegExp(
  `${escapeRegexLiteral(CONTEXT_OPEN)}|${escapeRegexLiteral(CONTEXT_CLOSE)}`,
  'gi',
);

/**
 * The tool fence needs the same protection on both open and close delimiters,
 * and for a sharper reason: a fetched web page is fully attacker-controlled,
 * so a page whose text contained our closing delimiter (<<<END_TOOL_CONTENT>>>)
 * could otherwise close the fence early and have the remainder of its contents
 * read as trusted conversation.
 */
const FENCE_BREAK_TOOL = new RegExp(
  `${escapeRegexLiteral(WEB_OPEN)}|${escapeRegexLiteral(WEB_CLOSE)}`,
  'gi',
);

// Line-leading conversational role turns: "System: ...", "assistant: ...".
// The lookahead deliberately skips matches where the value is a quoted string,
// which is the signature of a JS object literal ({ user: 'alice' }) rather than
// a role turn. Without that guard this corrupts legitimate code in the guides.
const ROLE_TURN = /(^|\n)([ \t]*)(system|developer|assistant|user)([ \t]*):(?=\s*[^\s'"`])/gi;

/**
 * Scrub untrusted pageContext text.
 *
 * Returns { text, removed } where `removed` counts how many injection markers
 * were neutralised (for logging — a high rate is a signal, not an error).
 */
export function sanitizeContext(input, { maxChars = 60_000 } = {}) {
  if (typeof input !== 'string' || input.length === 0) {
    return { text: '', removed: 0 };
  }
  let text = input;
  let removed = 0;

  // 1. NUL + C0 control chars (keep \n, \t).
  const controls = text.match(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g);
  if (controls) {
    removed += controls.length;
    text = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  }

  // 2. Chat-template control tokens.
  for (const re of CONTROL_TOKENS) {
    text = text.replace(re, () => {
      removed += 1;
      return '';
    });
  }

  // 3. Fence-break attempts on our own delimiters.
  text = text.replace(FENCE_BREAK, () => {
    removed += 1;
    return '[redacted]';
  });
  text = text.replace(FENCE_BREAK_TOOL, () => {
    removed += 1;
    return '[redacted]';
  });

  // 4. Line-leading role turns.
  text = text.replace(ROLE_TURN, (_m, nl, indent, role) => {
    removed += 1;
    return `${nl}${indent}[${role}-role-marker removed]`;
  });

  // 5. Whitespace: collapse pathological horizontal runs (12+ spaces/tabs) while
  //    preserving 2–8 space code block indentation; cap blank-line runs.
  text = text.replace(/[ \t]{12,}/g, '  ').replace(/\n{3,}/g, '\n\n').trim();

  // 6. Absolute character ceiling as a last-resort bound (token trimming runs
  //    after this, in chat-tokens.mjs).
  if (text.length > maxChars) {
    text = text.slice(0, maxChars);
  }

  return { text, removed };
}

/* ------------------------------------------------------------------ *
 * Rate limiting
 * ------------------------------------------------------------------ */

function restConfig(env) {
  // Prefer dedicated Upstash names, then the Vercel KV vars this repo already
  // uses (api/_lib/kv.mjs) — Vercel KV is Upstash-over-REST.
  const url = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL || null;
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN || null;
  if (!url || !token) return null;
  // @upstash/redis speaks REST. A rediss:// TCP URL (which some providers put in
  // REDIS_URL) is silently unusable, so require an http(s) REST endpoint.
  if (!/^https?:\/\//i.test(url)) return null;
  return { url, token };
}

// One limiter per distinct (limit, window, prefix).
//
// Neither the limit nor the window is a runtime argument to the Upstash client:
// `slidingWindow()` bakes both into the Lua script the limiter evals, so they are
// fixed the moment the Ratelimit is constructed. A single memoised instance
// therefore pins EVERY caller to one ceiling and one window, and a per-call
// option would only ever move the in-memory floor — the wrong layer to be the
// only one that listens. With Redis configured (this project provisions KV for
// the judge, so that is the normal production case) the signed-in and daily
// allowances would have been silently ignored.
//
// The prefix is part of the key because a sliding window derives its storage
// keys from prefix + key + bucket: a per-minute and a per-day limiter sharing a
// prefix would increment the SAME counters, and the daily figure would be
// garbage rather than wrong-looking.
const limiterCache = new Map();

const MINUTE_PREFIX = 'lt150:chat';
const DAY_PREFIX = 'lt150:chat:day';

/**
 * Build the Upstash sliding-window limiter for a given limit, window and prefix.
 * Resolves to null when Redis isn't configured or the client can't be built.
 */
async function resolveLimiter(env, limit, windowMs = DEFAULT_RATE_WINDOW_MS, prefix = MINUTE_PREFIX) {
  const cfg = restConfig(env);
  if (!cfg) return null;
  const cacheKey = `${limit}|${windowMs}|${prefix}`;
  if (!limiterCache.has(cacheKey)) {
    limiterCache.set(cacheKey, (async () => {
      try {
        const [{ Redis }, { Ratelimit }] = await Promise.all([
          import('@upstash/redis'),
          import('@upstash/ratelimit'),
        ]);
        const redis = new Redis({ url: cfg.url, token: cfg.token });
        return new Ratelimit({
          redis,
          limiter: Ratelimit.slidingWindow(limit, `${Math.round(windowMs / 1000)} s`),
          prefix,
          analytics: true,
        });
      } catch {
        return null;
      }
    })());
  }
  return limiterCache.get(cacheKey);
}

/** Test seam: force re-resolution with different env. */
export function resetLimiterCache() {
  limiterCache.clear();
  memoryState.clear();
}

// In-memory floor. Per-instance only, but it means a deploy with no Redis
// configured is still limited rather than unlimited. Mirrors the shape used in
// api/judge/run.mjs so the codebase reads consistently.
const memoryState = new Map();

// The in-memory key is namespaced exactly like the Upstash one. Keying it on the
// request key alone would make the per-minute and per-day limiters SHARE a
// counter for `chat:<ip>`: the day call would find the minute entry, count past
// it, and the next minute check would read the inflated count and 429 a reader
// who has not exceeded anything.
const memoryKey = (key, windowMs, prefix) => `${prefix}|${windowMs}|${key}`;

function checkMemory(key, windowMs, limit, prefix = MINUTE_PREFIX) {
  const slot = memoryKey(key, windowMs, prefix);
  const now = Date.now();
  const entry = memoryState.get(slot);
  if (!entry || now - entry.start >= windowMs) {
    memoryState.set(slot, { start: now, count: 1 });
    return { allowed: true, remaining: limit - 1, reset: now + windowMs };
  }
  entry.count += 1;
  return {
    allowed: entry.count <= limit,
    remaining: Math.max(0, limit - entry.count),
    reset: entry.start + windowMs,
  };
}

/**
 * Rate limit one chat request.
 *
 * Both layers run and BOTH must allow. Upstash is the distributed truth;
 * in-memory is the floor. Returns
 * { ok, remaining, reset, scope } where scope is 'redis' | 'memory' | 'memory+redis'.
 */
export async function rateLimit(key, {
  env = process.env,
  limit = DEFAULT_RATE_LIMIT,
  windowMs = DEFAULT_RATE_WINDOW_MS,
  prefix = MINUTE_PREFIX,
} = {}) {
  const memory = checkMemory(key, windowMs, limit, prefix);
  const limiter = await resolveLimiter(env, limit, windowMs, prefix);
  if (!limiter) {
    return { ...memory, ok: memory.allowed, scope: 'memory' };
  }
  try {
    const res = await limiter.limit(key);
    const ok = memory.allowed && res.success;
    return {
      ok,
      remaining: Math.min(memory.remaining, res.remaining),
      reset: res.reset > memory.reset ? res.reset : memory.reset,
      scope: 'memory+redis',
    };
  } catch {
    // Redis unreachable: keep the in-memory floor rather than failing open.
    return { ...memory, ok: memory.allowed, scope: 'memory' };
  }
}

export {
  DEFAULT_RATE_LIMIT,
  DEFAULT_RATE_WINDOW_MS,
  SIGNED_IN_RATE_LIMIT,
  DAILY_RATE_LIMIT,
  DAILY_RATE_WINDOW_MS,
  MINUTE_PREFIX,
  DAY_PREFIX,
};
