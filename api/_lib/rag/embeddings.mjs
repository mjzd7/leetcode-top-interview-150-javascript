/**
 * embeddings.mjs — Aligned 128-Dimensional Latent Semantic & Concept Embeddings
 *
 * Provides mathematically aligned, deterministic, zero-network vector representations
 * across documents and queries.
 */

import { tokenize } from './tokenizer.mjs';

export const DIMENSIONS = 128;

// Domain concept semantic feature anchors
export const CONCEPT_DIMENSION_MAP = [
  // 0-19: Algorithmic Paradigms & Patterns
  { dim: 0, terms: ['two', 'pointer', 'opposite', 'converge', 'left', 'right', 'reverse', 'palindrome'] },
  { dim: 1, terms: ['sliding', 'window', 'substring', 'subarray', 'expand', 'shrink', 'longest', 'k_distinct'] },
  { dim: 2, terms: ['fast', 'slow', 'floyd', 'tortoise', 'hare', 'cycle', 'circular', 'loop_detection', 'intersection'] },
  { dim: 3, terms: ['binary', 'search', 'sorted', 'mid', 'partition', 'bisect', 'search_space', 'o_log_n'] },
  { dim: 4, terms: ['bfs', 'breadth', 'queue', 'level', 'shortest', 'path', 'silhouette', 'right_side'] },
  { dim: 5, terms: ['dfs', 'depth', 'recursion', 'stack', 'preorder', 'inorder', 'postorder', 'tree'] },
  { dim: 6, terms: ['backtracking', 'combinations', 'permutations', 'subsets', 'n_queens', 'pruning', 'state'] },
  { dim: 7, terms: ['dp', 'dynamic', 'programming', 'memoization', 'tabulation', 'subproblem', 'transition', 'knapsack'] },
  { dim: 8, terms: ['greedy', 'optimal', 'choice', 'gas', 'station', 'jump', 'game', 'intervals', 'candy'] },
  { dim: 9, terms: ['topological', 'sort', 'kahn', 'indegree', 'dag', 'directed', 'course', 'schedule', 'prerequisites'] },
  { dim: 10, terms: ['union', 'find', 'disjoint', 'set', 'dsu', 'connected', 'components', 'rank', 'path_compression'] },
  { dim: 11, terms: ['trie', 'prefix', 'tree', 'autocomplete', 'dictionary', 'search', 'word', 'startswith'] },
  { dim: 12, terms: ['heap', 'priority', 'queue', 'min_heap', 'max_heap', 'kth', 'largest', 'median', 'stream'] },
  { dim: 13, terms: ['monotonic', 'stack', 'next', 'greater', 'element', 'trapping', 'rain', 'water', 'histogram'] },
  { dim: 14, terms: ['bit', 'manipulation', 'bitwise', 'xor', 'and', 'shift', 'single', 'number', '32_bit', 'hamming'] },
  { dim: 15, terms: ['divide', 'conquer', 'merge', 'sort', 'quick', 'sort', 'partition', 'median_two_sorted'] },
  { dim: 16, terms: ['matrix', '2d', 'grid', 'spiral', 'rotate', 'island', 'surrounded', 'row', 'column'] },
  { dim: 17, terms: ['intervals', 'overlap', 'merge', 'insert', 'non_overlapping', 'arrow', 'balloon'] },
  { dim: 18, terms: ['linked', 'list', 'node', 'next', 'prev', 'dummy', 'sentinel', 'reverse', 'lru', 'cache'] },
  { dim: 19, terms: ['kadane', 'maximum', 'subarray', 'sum', 'continuous', 'largest_sum'] },

  // 20-39: Tree & Graph Data Structures
  { dim: 20, terms: ['ancestor', 'lowest', 'common', 'lca', 'parent', 'family', 'branch', 'shared'] },
  { dim: 21, terms: ['bst', 'search', 'tree', 'validate', 'kth_smallest', 'minimum_absolute_difference'] },
  { dim: 22, terms: ['graph', 'adjacency', 'list', 'vertices', 'edges', 'cloning', 'bipartite', 'o_v_e'] },
  { dim: 23, terms: ['dijkstra', 'shortest_path', 'weighted', 'bellman_ford', 'edge_relaxation'] },
  { dim: 24, terms: ['diameter', 'depth', 'max_depth', 'height', 'balanced', 'symmetric', 'same_tree'] },
  { dim: 25, terms: ['trie_node', 'children', 'is_end', 'character_code', 'word_search'] },
  { dim: 26, terms: ['doubly_linked', 'head', 'tail', 'remove_node', 'insert_head', 'lru', 'eviction'] },
  { dim: 27, terms: ['min_stack', 'getmin', 'push', 'pop', 'constant_time_min', 'plates'] },
  { dim: 28, terms: ['rpn', 'reverse_polish', 'evaluate', 'expression', 'operator', 'operand'] },
  { dim: 29, terms: ['dutch', 'national', 'flag', 'sort_colors', 'three_way', 'partitioning', 'zero_one_two'] },

  // 30-49: JavaScript / V8 Runtime & Foundations
  { dim: 30, terms: ['cantor', 'pairing', 'hash', 'coordinate', 'pair', 'grid_key', 'set_uniqueness'] },
  { dim: 31, terms: ['v8', 'hidden', 'classes', 'packed_smi_elements', 'holey_double', 'shapes', 'transitions'] },
  { dim: 32, terms: ['runtime', 'quirks', 'memory', 'garbage', 'collection', 'hidden_class', 'inline_cache'] },
  { dim: 33, terms: ['polyfill', 'zero_dependency', 'priority_queue', 'fast_queue', 'disjoint_set'] },
  { dim: 34, terms: ['toint32', 'bitwise', 'signed', 'integer', 'overflow', 'sign_bit', 'max_safe_integer'] },
  { dim: 35, terms: ['reference', 'equality', 'map_key', 'set_has', 'object_identity', 'primitive'] },
  { dim: 36, terms: ['array_sort', 'lexicographical', 'comparator', 'numeric_sort', 'timsort'] },
  { dim: 37, terms: ['recursion_limit', 'call_stack', 'maximum_call_stack_exceeded', 'trampoline'] },
  { dim: 38, terms: ['event_loop', 'microtasks', 'macrotasks', 'promise', 'settimeout'] },
  { dim: 39, terms: ['complexity', 'explaining', 'maang', 'interview', 'time_space', 'tradeoffs'] },

  // 40-59: Complexity & Big-O Formulations
  { dim: 40, terms: ['o_1', 'constant', 'instant', 'hash_lookup', 'o_one'] },
  { dim: 41, terms: ['o_log_n', 'logarithmic', 'halving', 'binary_search'] },
  { dim: 42, terms: ['o_n', 'linear', 'single_pass', 'one_pass'] },
  { dim: 43, terms: ['o_n_log_n', 'linearithmic', 'sorting_bound', 'heap_sort', 'merge_sort'] },
  { dim: 44, terms: ['o_n2', 'quadratic', 'nested_loops', 'two_loops', 'matrix_cells'] },
  { dim: 45, terms: ['o_2n', 'exponential', 'subset_generation', 'decision_tree'] },
  { dim: 46, terms: ['o_m_plus_n', 'two_arrays', 'merge_cost'] },
  { dim: 47, terms: ['o_m_mult_n', 'grid_cells', 'lcs_table', 'edit_distance'] },
  { dim: 48, terms: ['o_v_e', 'graph_traversal', 'all_edges_vertices'] },
  { dim: 49, terms: ['space_complexity', 'auxiliary_space', 'in_place', 'stack_space'] },

  // 60-79: Problem Themes & High-Frequency LeetCode Targets
  { dim: 60, terms: ['two_sum', 'target', 'complement', 'hash_map_lookup'] },
  { dim: 61, terms: ['merge_sorted', 'reverse_pointers', 'nums1', 'nums2', 'in_place'] },
  { dim: 62, terms: ['remove_element', 'remove_duplicates', 'two_pointers_slow_fast', 'in_place'] },
  { dim: 63, terms: ['trapping_rain', 'left_max', 'right_max', 'water_volume'] },
  { dim: 64, terms: ['course_schedule', 'cycle_detection', 'prerequisites', 'dag'] },
  { dim: 65, terms: ['median_two_sorted', 'partition_binary_search', 'max_left', 'min_right'] },
  { dim: 66, terms: ['word_break', 'dictionary_dp', 'segmentation'] },
  { dim: 67, terms: ['edit_distance', 'levenshtein', 'insert_delete_replace', 'dp_matrix'] },
  { dim: 68, terms: ['coin_change', 'minimum_coins', 'fewest_coins', 'unbounded_knapsack'] },
  { dim: 69, terms: ['longest_increasing_subsequence', 'lis', 'patience_sorting', 'tails_array'] },
  { dim: 70, terms: ['climbing_stairs', 'fibonacci', 'ways_to_reach', 'base_cases'] },
  { dim: 71, terms: ['best_time_to_buy_and_sell_stock', 'stock', 'valley_peak', 'max_profit'] },
  { dim: 72, terms: ['jump_game', 'furthest_reachable', 'greedy_reach'] },
  { dim: 73, terms: ['candy', 'two_pass_greedy', 'ratings', 'minimum_candies'] },
  { dim: 74, terms: ['number_of_islands', 'grid_flood_fill', 'connected_ones', 'sink_island'] },
  { dim: 75, terms: ['valid_parentheses', 'bracket_matching', 'stack_open_close'] },
  { dim: 76, terms: ['invert_binary_tree', 'swap_left_right', 'mirror_tree'] },
  { dim: 77, terms: ['level_3', 'canonical', 'optimal_solution', 'production_proof'] },
  { dim: 78, terms: ['modern_engineer', 'prompt_engineering', 'agentic', 'hld', 'auditing'] },
  { dim: 79, terms: ['maang_roadmap', 'system_design', 'behavioral', 'google_prep'] },
];

/**
 * Generate a 128-dimensional dense unit vector for given text
 */
export function embed(text) {
  const vec = new Float32Array(DIMENSIONS);
  if (!text || typeof text !== 'string') return vec;

  const tokens = tokenize(text, { expand: true });
  if (tokens.length === 0) return vec;

  const tokenFreqs = new Map();
  for (const t of tokens) {
    tokenFreqs.set(t, (tokenFreqs.get(t) || 0) + 1);
  }

  // Project tokens onto semantic concept feature dimensions
  for (const item of CONCEPT_DIMENSION_MAP) {
    let score = 0;
    for (const term of item.terms) {
      if (tokenFreqs.has(term)) {
        score += tokenFreqs.get(term) * 1.5;
      }
    }
    if (score > 0) {
      vec[item.dim] += score;
    }
  }

  // Fallback hash projection for remaining general tokens across dimensions 80-127
  for (const [token, count] of tokenFreqs.entries()) {
    let hash = 0;
    for (let i = 0; i < token.length; i++) {
      hash = (hash * 31 + token.charCodeAt(i)) | 0;
    }
    const targetDim = 80 + (Math.abs(hash) % 48);
    vec[targetDim] += count * 0.5;
  }

  // Normalize to unit L2 sphere: ||v|| = 1.0
  let normSq = 0;
  for (let i = 0; i < DIMENSIONS; i++) {
    normSq += vec[i] * vec[i];
  }

  if (normSq > 0) {
    const invNorm = 1.0 / Math.sqrt(normSq);
    for (let i = 0; i < DIMENSIONS; i++) {
      vec[i] *= invNorm;
    }
  }

  return vec;
}

/**
 * Compute cosine similarity between two unit vectors (dot product)
 */
export function cosineSimilarity(vecA, vecB) {
  if (!vecA || !vecB || vecA.length !== vecB.length) return 0;
  let dot = 0;
  for (let i = 0; i < vecA.length; i++) {
    dot += vecA[i] * vecB[i];
  }
  return dot;
}
