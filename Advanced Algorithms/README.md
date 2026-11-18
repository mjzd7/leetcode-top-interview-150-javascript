# Harvard CS 224: Advanced Algorithms — Master Course Compendium

**Instructor:** Prof. Jelani Nelson (Harvard University / UC Berkeley)  
**Course Code:** CS 224 / COMPSCI 224  
**Lecture Video Playlist:** [YouTube - Harvard CS 224: Advanced Algorithms](https://www.youtube.com/playlist?list=PL2SOU6wwxB0uP4rJgf5ayhHWgw7akUWSf)  
**Target Repository:** `LeetCode Solutions Manual / Advanced Algorithms`

---

## Course Vision & Philosophy

Undergraduate algorithms (CS 124 at Harvard, 6.046 at MIT, CS 170 at Berkeley) teaches core algorithmic paradigms—divide and conquer, greedy algorithms, dynamic programming, basic graph traversals, and network flows. However, standard undergraduate curricula analyze algorithms under heavily simplified, comparison-based or unit-cost black-box models. 

**CS 224 (Advanced Algorithms)** goes dramatically deeper into:
1. **Realistic Models of Computation**: Operating directly on machine words (Word RAM model, Cell Probe model, External Memory / Cache-Oblivious models).
2. **Breaking Classical Barriers**: Circumventing $\Omega(n \log n)$ sorting and $\Omega(\log n)$ search through non-comparison integer data structures.
3. **Core Paradigms of Modern Theoretical Computer Science**:
   - Advanced Data Structures (van Emde Boas Trees, Y-Fast Tries, Fusion Trees, Splay Trees, Link-Cut Trees, Tango Trees).
   - Spectral Graph Theory & Laplacian Solvers ($O(m \log^c n)$ max flow and random walks).
   - Linear Programming & Semidefinite Programming (Interior Point methods, Ellipsoid algorithm, Multiplicative Weights Update).
   - Approximation Algorithms & Metric Embeddings (Goemans-Williamson MAX-CUT, Bourgain embedding).
   - Streaming Algorithms & Sketching (Count-Min, AMS Sketch, HyperLogLog, Johnson-Lindenstrauss Lemma).

---

## Lecture Index & Curriculum Roadmap

| Lecture # | Topic & Core Breakthroughs | Primary Data Structures & Theorems | Master Notes Link | Video Link | Status |
|---|---|---|---|---|---|
| **Lecture 01** | **Word RAM Model, Predecessor Problem, van Emde Boas Trees & Y-Fast Tries** | Word RAM, Bit-Splitting, vEB Recursive Trees, Hashed vEB, X-Fast Tries, Y-Fast Tries, Indirection Paradigm | [Lecture 01 Notes](./01-Lecture-01-Word-RAM-Predecessor-vEB-Trees-and-Y-Fast-Tries.md) | [YouTube (0JUN9aDxVmI)](https://www.youtube.com/watch?v=0JUN9aDxVmI) | Complete |
| **Lecture 02** | **Fusion Trees & Integer Sorting** | Fredman-Willard Fusion Trees, Sketching, Parallel Comparison via Word-RAM multiplication, $O(\log_w n)$ Search | *Upcoming* | [YouTube](https://www.youtube.com/playlist?list=PL2SOU6wwxB0uP4rJgf5ayhHWgw7akUWSf) | Queued |

---

## Repository Structure

```text
Advanced Algorithms/
├── README.md                                             # Course syllabus, index & roadmaps
├── 01-Lecture-01-Word-RAM-Predecessor-vEB-Trees-and-Y-Fast-Tries.md # Master Lecture 1 Chapter
├── transcripts/                                          # Downloaded timestamped transcripts
│   ├── README.md                                         # Transcript manifest
│   └── 01 - Advanced Algorithms (COMPSCI 224), Lecture 1 [0JUN9aDxVmI].txt
├── video-assets/
│   └── lecture-01-0JUN9aDxVmI/
│       └── frames/                                       # 20 curated blackboard snapshots
└── diagrams/                                             # Compiled high-res SVG & Mermaid sources
    ├── 01-lecture1-roadmap.svg
    ├── 02-word-ram-bit-decomposition.svg
    ├── 03-veb-tree-architecture.svg
    ├── 04-veb-predecessor-flowchart.svg
    ├── 05-veb-insert-flowchart.svg
    ├── 06-veb-delete-flowchart.svg
    ├── 07-x-fast-trie-architecture.svg
    └── 08-y-fast-trie-indirection.svg
```
