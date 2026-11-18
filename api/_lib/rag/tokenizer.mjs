/**
 * tokenizer.mjs — Domain-Aware DSA Lexical Analyzer & Concept Expander
 *
 * Designed specifically for technical LeetCode & system design queries:
 * 1. Preserves domain short tokens (dp, bfs, dfs, v8, js, l1..l3, o1, etc.).
 * 2. Extracts canonical Big-O tokens (O(1) -> o_1, O(n log n) -> o_n_log_n, etc.).
 * 3. Expands conceptual synonyms (e.g. "family branches" -> "lowest common ancestor lca tree").
 * 4. Lightweight suffix stemmer for plurals and gerunds.
 */

export const PROTECTED_SHORT_TOKENS = new Set([
  'dp', 'js', 'v8', 'gc', 'l1', 'l2', 'l3', '1d', '2d', '3d', 'k', 'n', 'm',
  'bfs', 'dfs', 'bst', 'lca', 'dsu', 'lru', 'dag', 'tle', 'mle', 'oom', 'smi',
  'ast', 'ssa', 'xor', 'msb', 'lsb', 'p1', 'p2', 'ip', 'kv', 'rpn'
]);

export const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'are', 'was',
  'were', 'will', 'would', 'could', 'should', 'about', 'into', 'over', 'after',
  'how', 'what', 'when', 'where', 'which', 'who', 'why', 'can', 'does', 'did',
  'done', 'solve', 'show', 'give', 'walk', 'tell', 'want', 'need', 'using'
]);

/** Canonical Big-O and compound pattern normalizations */
export const BIG_O_MAP = [
  { re: /\bo\s*\(\s*1\s*\)/gi, token: 'o_1' },
  { re: /\bo\s*\(\s*log\s*n\s*\)/gi, token: 'o_log_n' },
  { re: /\bo\s*\(\s*n\s*\)/gi, token: 'o_n' },
  { re: /\bo\s*\(\s*n\s*log\s*n\s*\)/gi, token: 'o_n_log_n' },
  { re: /\bo\s*\(\s*n\^?2\s*\)/gi, token: 'o_n2' },
  { re: /\bo\s*\(\s*n\^?3\s*\)/gi, token: 'o_n3' },
  { re: /\bo\s*\(\s*2\^?n\s*\)/gi, token: 'o_2n' },
  { re: /\bo\s*\(\s*m\s*\+\s*n\s*\)/gi, token: 'o_m_plus_n' },
  { re: /\bo\s*\(\s*m\s*\*\s*n\s*\)/gi, token: 'o_m_mult_n' },
  { re: /\bo\s*\(\s*v\s*\+\s*e\s*\)/gi, token: 'o_v_e' },
  { re: /\blevel\s*1\b/gi, token: 'level_1' },
  { re: /\blevel\s*2\b/gi, token: 'level_2' },
  { re: /\blevel\s*3\b/gi, token: 'level_3' },
  { re: /\b2sum\b/gi, token: 'two_sum' },
  { re: /\b3sum\b/gi, token: 'three_sum' },
  { re: /\b4sum\b/gi, token: 'four_sum' },
  { re: /\b2-sum\b/gi, token: 'two_sum' },
  { re: /\b3-sum\b/gi, token: 'three_sum' }
];

/** Concept Synonym & Analogy Expansion Graph */
export const CONCEPT_EXPANSION_RULES = [
  {
    pattern: /family\s+branch|shared\s+parent|common\s+ancestor|shared\s+ancestor/i,
    expansions: ['lowest', 'common', 'ancestor', 'lca', 'binary', 'tree']
  },
  {
    pattern: /tortoise\s+and\s+hare|runner\s+catching\s+up|circular\s+track|cycle\s+detection/i,
    expansions: ['floyd', 'cycle', 'linked', 'list', 'fast', 'slow']
  },
  {
    pattern: /stack\s+of\s+plates|absolute\s+minimum|minimum\s+item\s+in\s+constant/i,
    expansions: ['min', 'stack', 'getmin', 'o_1']
  },
  {
    pattern: /auto-?complete|dictionary\s+word|prefix\s+tree/i,
    expansions: ['trie', 'prefix', 'tree', 'word', 'search']
  },
  {
    pattern: /dutch\s+national\s+flag|three-?way\s+partition|colored\s+elements/i,
    expansions: ['dutch', 'national', 'flag', 'partition', 'sort', 'colors']
  },
  {
    pattern: /empty\s+tank|gas\s+circuit|gas\s+station|circular\s+tour/i,
    expansions: ['gas', 'station', 'surplus', 'greedy']
  },
  {
    pattern: /largest\s+continuous\s+sum|reset\s+when\s+negative|maximum\s+subarray/i,
    expansions: ['kadane', 'maximum', 'subarray', 'sum']
  },
  {
    pattern: /tree\s+from\s+right|right\s+side\s+silhouette|rightmost\s+nodes/i,
    expansions: ['right', 'side', 'view', 'bfs', 'queue', 'level']
  },
  {
    pattern: /cantor|2d\s+matrix\s+coordinate|pair\s+hash|coordinate\s+key/i,
    expansions: ['cantor', 'coordinate', 'hash', 'runtime', 'quirks', 'set']
  },
  {
    pattern: /packed_smi|holey|elements\s+kind|hidden\s+class/i,
    expansions: ['packed_smi_elements', 'v8', 'hidden', 'classes', 'runtime', 'quirks']
  },
  {
    pattern: /disjoint\s*set|union\s*find|path\s+compression/i,
    expansions: ['disjointsetunion', 'dsu', 'union', 'find', 'polyfills']
  },
  {
    pattern: /bitwise|32-?bit|signed\s+integer\s+overflow|toint32/i,
    expansions: ['bitwise', '32-bit', 'signed', 'overflow', 'runtime', 'quirks']
  }
];

/**
 * Lightweight English algorithmic stemmer
 */
export function stem(word) {
  if (!word || word.length <= 3) return word;
  let w = word.toLowerCase();
  if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
  if (w.endsWith('es') && w.length > 4 && (w.endsWith('sses') || w.endsWith('shes') || w.endsWith('ches') || w.endsWith('xes'))) {
    return w.slice(0, -2);
  }
  if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) return w.slice(0, -1);
  if (w.endsWith('ing') && w.length > 5) return w.slice(0, -3);
  if (w.endsWith('ed') && w.length > 4) return w.slice(0, -2);
  return w;
}

/**
 * Tokenize a text string with domain protections and concept expansion
 */
export function tokenize(text, { expand = true } = {}) {
  if (!text || typeof text !== 'string') return [];

  let normalized = text;
  const canonicalExtracted = [];

  // Extract Big-O & compound tokens
  for (const { re, token } of BIG_O_MAP) {
    if (re.test(normalized)) {
      canonicalExtracted.push(token);
      normalized = normalized.replace(re, ' ');
    }
  }

  // Check concept expansion rules
  const expansions = [];
  if (expand) {
    for (const rule of CONCEPT_EXPANSION_RULES) {
      if (rule.pattern.test(text)) {
        expansions.push(...rule.expansions);
      }
    }
  }

  // Tokenize alphanumeric tokens with length >= 1
  const rawWords = normalized
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const tokens = [];
  for (const w of rawWords) {
    if (STOP_WORDS.has(w)) continue;
    if (w.length >= 3 || PROTECTED_SHORT_TOKENS.has(w) || w.startsWith('o_') || /^\d+$/.test(w)) {
      tokens.push(stem(w));
    }
  }

  // Append extracted canonical tokens & concept expansions
  tokens.push(...canonicalExtracted);
  for (const exp of expansions) {
    tokens.push(stem(exp));
  }

  return tokens;
}

/**
 * Extract unique query terms as a Set
 */
export function queryTerms(text) {
  return new Set(tokenize(text, { expand: true }));
}
