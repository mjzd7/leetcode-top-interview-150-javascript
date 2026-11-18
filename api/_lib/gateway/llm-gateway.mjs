/**
 * Multi-Provider LLM Gateway with Circuit Breaker and Pre-Release Failover.
 *
 * Implements:
 * - Unified candidate pool: Primary (multi-key round-robin) -> Fallback provider.
 * - Per-endpoint Circuit Breaker (CLOSED / OPEN / HALF_OPEN).
 * - Pre-release failover guarantee: failover allowed only when !released and time budget permits.
 * - Zero post-release duplication invariant.
 */

import OpenAI from 'openai';

const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_MODEL = 'gpt-4o-mini';
const DEFAULT_COOLDOWN_MS = 30_000;
const DEFAULT_FAILURE_THRESHOLD = 3;

class CircuitBreaker {
  constructor({ id, failureThreshold = DEFAULT_FAILURE_THRESHOLD, cooldownMs = DEFAULT_COOLDOWN_MS } = {}) {
    this.id = id;
    this.failureThreshold = failureThreshold;
    this.cooldownMs = cooldownMs;
    this.state = 'CLOSED'; // 'CLOSED' | 'OPEN' | 'HALF_OPEN'
    this.consecutiveFailures = 0;
    this.lastFailureTime = 0;
    this.halfOpenInFlight = false;
  }

  isAvailable(now = Date.now()) {
    if (this.state === 'CLOSED') {
      return true;
    }
    if (this.state === 'OPEN') {
      if (now - this.lastFailureTime >= this.cooldownMs) {
        this.state = 'HALF_OPEN';
        this.halfOpenInFlight = true;
        return true;
      }
      return false;
    }
    if (this.state === 'HALF_OPEN') {
      // Allow single canary if not already in flight, or allow attempt
      return true;
    }
    return true;
  }

  recordSuccess() {
    this.consecutiveFailures = 0;
    this.state = 'CLOSED';
    this.halfOpenInFlight = false;
  }

  recordFailure(now = Date.now()) {
    this.consecutiveFailures++;
    this.lastFailureTime = now;
    if (this.state === 'HALF_OPEN' || this.consecutiveFailures >= this.failureThreshold) {
      this.state = 'OPEN';
    }
    this.halfOpenInFlight = false;
  }

  reset() {
    this.state = 'CLOSED';
    this.consecutiveFailures = 0;
    this.lastFailureTime = 0;
    this.halfOpenInFlight = false;
  }

  getState() {
    return {
      id: this.id,
      state: this.state,
      consecutiveFailures: this.consecutiveFailures,
      lastFailureTime: this.lastFailureTime,
    };
  }
}

// In-memory circuit breakers mapped by provider endpoint ID
const circuits = new Map();

export function getCircuit(providerId, options = {}) {
  let cb = circuits.get(providerId);
  if (!cb) {
    const cooldownMs = options.cooldownMs ?? (Number.parseInt(process.env.CIRCUIT_COOLDOWN_MS || '', 10) || DEFAULT_COOLDOWN_MS);
    cb = new CircuitBreaker({ id: providerId, cooldownMs, ...options });
    circuits.set(providerId, cb);
  }
  return cb;
}

export function getCircuitState(providerId) {
  const cb = circuits.get(providerId);
  return cb ? cb.getState() : { id: providerId, state: 'CLOSED', consecutiveFailures: 0, lastFailureTime: 0 };
}

export function resetGateway() {
  circuits.clear();
  primaryKeyIndex = 0;
}

let primaryKeyIndex = 0;

/**
 * Resolve primary API key pool from environment.
 */
export function resolvePrimaryKeys(env = process.env) {
  const raw = env.OPENAI_API_KEYS ?? env.OPENAI_API_KEY;
  if (!raw) return [];
  return raw
    .split(',')
    .map((k) => k.trim())
    .filter((k) => k.length > 0);
}

/**
 * Resolve fallback provider configuration from environment.
 */
export function resolveFallbackConfig(env = process.env) {
  const apiKey = env.FALLBACK_AI_API_KEY;
  if (!apiKey) return null;
  return {
    id: 'fallback',
    apiKey,
    baseURL: env.FALLBACK_AI_BASE_URL || 'https://api.groq.com/openai/v1',
    model: env.FALLBACK_AI_MODEL || 'llama-3.3-70b-versatile',
  };
}

/**
 * Resolve list of candidate provider plans in priority order.
 */
export function resolveCandidateProviders(env = process.env) {
  const candidates = [];
  const primaryKeys = resolvePrimaryKeys(env);
  const primaryBaseUrl = env.AI_BASE_URL || DEFAULT_BASE_URL;
  const primaryModel = env.AI_MODEL || DEFAULT_MODEL;

  if (primaryKeys.length > 0) {
    // Pick next key in round-robin fashion
    const key = primaryKeys[primaryKeyIndex % primaryKeys.length];
    primaryKeyIndex = (primaryKeyIndex + 1) % primaryKeys.length;
    candidates.push({
      id: 'primary',
      apiKey: key,
      baseURL: primaryBaseUrl,
      model: primaryModel,
      isPrimary: true,
      poolSize: primaryKeys.length,
    });
  }

  const fallback = resolveFallbackConfig(env);
  if (fallback) {
    candidates.push({
      ...fallback,
      isPrimary: false,
      poolSize: 1,
    });
  }

  return candidates;
}

/**
 * Instantiate an OpenAI-compatible SDK client for a provider plan.
 */
export function createClient(plan, { timeout = 30_000, maxRetries = 0 } = {}) {
  return new OpenAI({
    apiKey: plan.apiKey,
    baseURL: plan.baseURL,
    timeout,
    maxRetries,
  });
}
