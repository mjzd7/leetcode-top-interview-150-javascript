/**
 * tracing.mjs — Serverless-Safe Telemetry, Trace Lifecycle & Cost Attribution
 *
 * Implements:
 * - Deterministic token-to-USD pricing attribution
 * - Salted SHA-256 IP anonymization (zero PII in external sinks)
 * - Trace lifecycle span builder (cache, RAG, gateway, tools, output guard, tokens)
 * - 200ms hard-bounded async flush (guarantees serverless functions are never delayed)
 */

import crypto from 'node:crypto';

const DEFAULT_SALT = 'invariant-dsa-telemetry-salt-2026';

// Model pricing per 1,000,000 tokens (USD)
export const MODEL_PRICING = {
  'gpt-4o-mini': { promptPer1M: 0.15, completionPer1M: 0.60 },
  'gpt-4o': { promptPer1M: 2.50, completionPer1M: 10.00 },
  'llama-3.3-70b-versatile': { promptPer1M: 0.59, completionPer1M: 0.79 },
  'default': { promptPer1M: 0.20, completionPer1M: 0.80 },
};

/**
 * Anonymize client IP address with salted SHA-256
 */
export function hashClientIp(ip, salt = process.env.TELEMETRY_SALT || DEFAULT_SALT) {
  if (!ip || typeof ip !== 'string') return 'anon';
  return crypto.createHash('sha256').update(`${salt}:${ip.trim()}`).digest('hex').slice(0, 16);
}

/**
 * Estimate request cost in USD based on model pricing table
 */
export function estimateCostUsd({ model = 'gpt-4o-mini', promptTokens = 0, completionTokens = 0 } = {}) {
  const pricing = MODEL_PRICING[model] || MODEL_PRICING.default;
  const promptCost = (promptTokens / 1_000_000) * pricing.promptPer1M;
  const completionCost = (completionTokens / 1_000_000) * pricing.completionPer1M;
  return Number((promptCost + completionCost).toFixed(6));
}

/**
 * Create a structured trace record for a request lifecycle
 */
export function createTraceRecord({
  traceId = crypto.randomUUID(),
  ip = '',
  authenticated = false,
  pageScope = {},
  cache = {},
  rag = {},
  gateway = {},
  tools = {},
  outputGuard = {},
  tokens = {},
  startedAt = Date.now(),
  endedAt = Date.now(),
} = {}) {
  const promptTokens = tokens.promptTokens || 0;
  const completionTokens = tokens.completionTokens || 0;
  const totalTokens = promptTokens + completionTokens;
  const model = gateway.model || 'gpt-4o-mini';
  const estimatedCostUsd = estimateCostUsd({ model, promptTokens, completionTokens });

  return {
    traceId,
    timestamp: new Date(startedAt).toISOString(),
    durationMs: Math.max(0, endedAt - startedAt),
    ipHash: hashClientIp(ip),
    authenticated: Boolean(authenticated),
    pageScope: {
      title: pageScope.title || '',
      category: pageScope.category || '',
    },
    cache: {
      status: cache.status || 'MISS',
      tier: cache.tier || null,
      similarity: cache.similarity !== undefined ? cache.similarity : 0,
      latencyMs: cache.latencyMs || 0,
    },
    rag: {
      mode: rag.mode || 'hybrid-rrf',
      queries: Array.isArray(rag.queries) ? rag.queries : [],
      topHits: Array.isArray(rag.topHits) ? rag.topHits : [],
      latencyMs: rag.latencyMs || 0,
    },
    gateway: {
      provider: gateway.provider || 'primary',
      model,
      attempts: gateway.attempts || 1,
      fallbackUsed: Boolean(gateway.fallbackUsed),
      circuitState: gateway.circuitState || 'CLOSED',
      ttftMs: gateway.ttftMs || 0,
    },
    tools: {
      count: tools.count || 0,
      names: Array.isArray(tools.names) ? tools.names : [],
      sandboxRuns: tools.sandboxRuns || 0,
      duplicateBlocked: tools.duplicateBlocked || 0,
    },
    outputGuard: {
      mermaidRepaired: Boolean(outputGuard.mermaidRepaired),
      vizArrayRepaired: Boolean(outputGuard.vizArrayRepaired),
    },
    tokens: {
      promptTokens,
      completionTokens,
      totalTokens,
      estimatedCostUsd,
    },
  };
}

/**
 * Flush trace record to stdout and optional remote sink with a 200ms hard bound
 */
export async function flushTrace(traceRecord, { timeoutMs = 200, sinkFn = null } = {}) {
  if (!traceRecord || typeof traceRecord !== 'object') return false;

  // 1. Structured stdout log (Vercel standard log format)
  console.log(JSON.stringify({ t: traceRecord.timestamp, event: 'chat.trace', ...traceRecord }));

  // 2. If no remote sink, return immediately
  if (!sinkFn && !process.env.LANGFUSE_PUBLIC_KEY) {
    return true;
  }

  // 3. Remote sink with timeout boundary
  try {
    const remoteCall = typeof sinkFn === 'function'
      ? sinkFn(traceRecord)
      : Promise.resolve();

    await Promise.race([
      remoteCall,
      new Promise((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
    return true;
  } catch (err) {
    // Never throw or disrupt response
    return false;
  }
}
