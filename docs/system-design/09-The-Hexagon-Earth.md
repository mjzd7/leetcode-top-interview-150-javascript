---
title: "09. The Hexagon Earth"
description: "Geospatial ride-hailing demand mapping using Uber's H3 hexagonal grid."
keywords: ["system design", "H3", "hexagon grid", "Geohash", "spatial indexing", "ride hailing"]
tags: ["system-design", "hexagon-grid", "geospatial-index", "ride-hailing"]
sidebar_position: 9
---

# 09. The Hexagon Earth
## System Design Mastery — Chapter 09 (01:39:43 - 01:52:18)

**Source:** Pillow Academy — *Literally Everything There Is to Know About System Design*  
**Timestamp:** `01:39:43 - 01:52:18`  
**Core Focus:** Geospatial indexing — count ride requests per city cell so surge pricing and nearest-driver lookup stay cheap at city and planet scale.

---

## Executive Summary & Chapter Map

> *It is a Friday evening in a big city and it has just started to rain. Within ten minutes, hundreds of people standing in the same few streets take out their phones and ask for a ride. Meanwhile, drivers are scattered across those streets, some heading home. For a ride-hailing company, that moment is a design problem about geography: where exactly is demand rising, where are the cars, and how do you compare the two block by block, many times a minute, in hundreds of cities at once? To answer, you first have to cut the map into pieces — and it turns out the shape of the pieces matters more than you'd expect.* — [01:39:45]

Chapter 9 moves from counting (chapter 8) to **spatial indexing**: dividing the map into equal-area cells so we can answer "which cells contain demand?" and "where is the nearest driver?" with cheap table lookups instead of measuring distance to every car. It introduces Geohash (2008), shows why square grids have uneven neighbor distances (the chessboard flaw), then presents Uber's H3 hexagonal grid (Brodsky, 2018), its icosahedron-based layout on a round Earth, its 16 resolution levels, the $N_k = 2 + 120 \cdot 7^k$ cell-count formula, nearest-driver k-ring search ($3k^2+1$ cells), and driver update load math (250K updates/sec globally).

### Clickable chapter section map with timestamps

- [01:39:43] Chapter 9 intro — the rainy Friday ride-hailing surge — [`#the-ride-hailing-surge`](#the-ride-hailing-surge)
- [01:41:01] Grid the Earth: Geohash & the square-grid flaw — [`#grid-the-earth-geohash--the-square-grid-flaw`](#grid-the-earth-geohash--the-square-grid-flaw)
- [01:42:51] Hexagons win: Uber's H3 grid — [`#hexagons-win-ubers-h3-grid`](#hexagons-win-ubers-h3-grid)
- [01:44:23] Icosahedron on a round Earth — [`#icosahedron-on-a-round-earth`](#icosahedron-on-a-round-earth)
- [01:45:37] Sixteen resolution levels — [`#sixteen-resolution-levels`](#sixteen-resolution-levels)
- [01:47:06] Trade-off: seven small hexagons cannot fit exactly — [`#trade-off-seven-small-hexagons-cannot-fit-exactly`](#trade-off-seven-small-hexagons-cannot-fit-exactly)
- [01:48:41] Finding nearest drivers with k rings — [`#finding-nearest-drivers-with-k-rings`](#finding-nearest-drivers-with-k-rings)
- [01:49:43] Driver update load & surge pricing — [`#driver-update-load--surge-pricing`](#driver-update-load--surge-pricing)
- [01:51:51] Trade-offs, failure modes & takeaways — [`#trade-offs-failure-modes--takeaways`](#trade-offs-failure-modes--takeaways)
- [Chapter Navigation] — next: [10. Leaving the Cloud](#docs_system-design_10-Leaving-the-Cloud)

---

## The Ride-Hailing Surge [01:39:43]

At [01:39:45] the narrator opens Chapter 9 on a rainy Friday evening: hundreds of people standing in the same few streets pull out their phones and ask for a ride, while drivers are scattered across the city — some heading home. That moment is a design problem about **geography**:

- Where exactly is demand rising?
- Where are the cars?
- How do you compare the two block by block, many times a minute, in hundreds of cities at once?

To answer, you first cut the map into pieces, and **the shape of the pieces matters**. The obvious option — neighborhoods — is wildly uneven: one neighborhood can be ten times the size of the next, with oddly shaped borders following rivers and old parish lines. Comparing demand in one neighborhood with demand in another is comparing apples and orchards. Engineers reach for a **grid**: cut the world into equal cells and give each cell a name.

**[01:39:45]** Friday evening rain. Hundreds of riders request rides in the same few streets within ten minutes.
**[01:40:00]** Drivers are scattered across the city, some heading home — demand and supply are both dynamic.
**[01:40:04]** The ride-hailing company's design problem: geography — block-by-block comparison of demand vs. supply.
**[01:40:16]** First principle: cut the map into pieces; shape matters more than expected.

---

## Grid the Earth: Geohash & the Square-Grid Flaw [01:41:01]

**[01:41:01]** Engineers reach for a grid: equal cells, each with a name. One well-known grid is **Geohash**, published in **2008** by programmer Gustavo Niemeyer.

### Geohash: recursive halving

Geohash slices the map in half, then in half again, alternating between longitude and latitude, and writes down which half each point fell into. Every point on Earth becomes a short string of letters and digits. Each extra character narrows the cell by a factor of 32. Points sharing opening characters are usually close together — handy for quick lookups.

A square grid has a quiet flaw visible on a chessboard:

- Any square has **four edge-neighbors** (straight up, down, left, right).
- It has **four corner-neighbors** touching only at diagonals.
- Edge-neighbor centers are one step apart; corner-neighbor centers are about **1.41 steps** apart ($\sqrt{2}$).

So asking "which cells are near this one?" gives different answers depending on direction — a rider in a corner cell is noticeably farther away than a rider in an edge cell, even though both are "neighbors".

**[01:41:15]** Geohash alternates bisection between longitude and latitude; each extra character narrows cell by 32×.
**[01:41:55]** Square grid: four edge-neighbors + four corner-neighbors.
**[01:42:14]** Corner-neighbor distance $\approx \sqrt{2} \approx 1.41\times$ edge-neighbor distance.
**[01:42:36]** Same opening Geohash prefix usually means physically close.

---

## Hexagons Win: Uber's H3 Grid [01:42:51]

In **June 2018**, Uber engineer Isaac Brodsky wrote a post explaining the grid Uber had built to avoid exactly this flaw, recently released for anyone to use. It was called **H3**, and it was made of **hexagons**.

A hexagon has **six neighbors**, and every one shares a full edge. Every neighbor's center is exactly the same distance away. There are no corners, no diagonals, no second-class neighbors — bees worked this out long ago. A honeycomb tiles space with no gaps, each cell touching its neighbors evenly.

Another quiet benefit: a hexagon is about as close to a circle as a shape can be while still fitting together with copies of itself. And a circle is what you usually want when you ask "what's near here?" — everything within a certain distance. The engineers who first sketched mobile phone networks in 1947 drew their cells as hexagons too, for much the same reason. Hexagons turn up in bathroom floor tiles, wasps' nests, and the basalt columns of the Giant's Causeway. Wherever something needs to pack evenly and touch its neighbors fairly.

**[01:42:51]** Uber's Brodsky (June 2018) released H3 — a hexagonal grid.
**[01:42:55]** Hexagon: six neighbors, every one shares a full edge; equal center-to-center distance everywhere.
**[01:43:18]** Honeycomb tiles space with no gaps; every cell touches neighbors evenly.
**[01:43:32]** Hexagon ≈ circle while tiling — exactly what "within a certain distance" queries want.

![Hexagonal grid — six equal neighbors share full edges](./diagrams/sd-ch09-hexagon-grid.svg)

![Seven small hexagons cannot fit exactly into one parent](./diagrams/sd-ch09-cell-children.svg)

---

## Icosahedron on a Round Earth [01:44:23]

There's a problem tiling the Earth in hexagons: **the Earth is round**, and you cannot wrap a ball completely in hexagons. Something has to give.

H3's solution starts with an **icosahedron** — a shape with 20 triangular faces, like a 20-sided die. Imagine that die inflated until it nearly matches the globe. H3 lays its grid across those faces.

To make hexagons close up around the ball, H3 uses exactly **12 pentagons** — five-sided cells, one at each corner of the icosahedron. That is the same trick a soccer ball uses with pentagons among hexagons. A small charming design decision: the icosahedron is turned so all 12 awkward pentagons fall in the **ocean**, where hardly anyone will ever ask for a ride.

From those **122 cells** at the coarsest level (resolution 0), each level down divides the world more finely: each cell at one level covers about seven cells at the next, shrinking to about a seventh of the area each time.

**[01:44:23]** Earth round → cannot tile a ball purely with hexagons; something gives.
**[01:44:32]** H3 starts with an icosahedron — 20 triangular faces, like a 20-sided die, inflated to match the globe.
**[01:44:51]** 12 pentagons at icosahedron corners; soccer-ball trick; pentagons placed in the ocean.
**[01:45:02]** Coarsest level: whole Earth covered by 122 cells (resolution 0).

![Icosahedron unfolded — 20 faces, 12 pentagons, pentagons over ocean](./diagrams/sd-ch09-icosahedron-unfolded.svg)

---

## Sixteen Resolution Levels [01:45:37]

H3 has **16 levels**, called **resolutions**, numbered 0 to 15. Count them — the arithmetic is neat:

The number of cells at any resolution $k$ is:

$$N_k = 2 + 120 \cdot 7^k$$

The **2** comes from the pentagons, which have fewer children than hexagons do.

| Resolution | Cells ($2 + 120 \cdot 7^k$) | Characteristic size |
|---|---|---|
| 0 | 122 | whole Earth (~122 cells) |
| 1 | 842 | continents |
| 9 | ~4.84 billion | ~0.1 km² — a couple hundred meters, few city blocks |
| 15 | astronomically many | < 1 m² — name every paving slab |

**[01:45:41]** Count them: resolution $k$ has $2 + 120 \cdot 7^k$ cells.
**[01:46:02]** Resolution 0: $2 + 120 = 122$ cells.
**[01:46:14]** Resolution 1: $2 + 840 = 842$ cells.
**[01:46:20]** Resolution 9: $7^9 \approx 40$ million; $120 \cdot 7^9 + 2 \approx 4.84$ billion cells.
**[01:46:33]** Earth surface ≈ 510 million km²; ÷ 4.84 billion ≈ **0.1 km² per cell** at resolution 9 — a couple hundred meters across, roughly a few city blocks.
**[01:46:57]** Resolution 15: cells smaller than a square meter — name every paving slab.

At resolution 9 — often used for city work — $7^9$ is about 40 million cells. Times 120 plus 2 gives ~4.84 billion cells. Divide Earth's ~510 million km² by 4.84 billion and each resolution-9 cell covers on average about **a tenth of a square kilometer**, a cell a couple hundred meters across, roughly a few city blocks. At resolution 15, the finest, cells are smaller than a square meter: you could name every paving slab.

![Cell count by resolution — $N_k = 2 + 120·7^k$](./diagrams/sd-ch09-resolution-levels.svg)

---

## Trade-off: Seven Small Hexagons Cannot Fit Exactly [01:47:06]

There's one honest imperfection, Brodsky's post was open about it: **seven small hexagons cannot be fitted exactly inside one larger hexagon**. The edges never quite line up. So, in H3, a cell's children sit only approximately inside their parent, with little slivers poking out at the edges. The designers accepted that small untidiness in exchange for **even neighbors at every level**. It's a trade, like everything tonight.

The hierarchy pays its way when you want to describe a big area compactly. Brodsky's example: a region shaped like California needs **10,633 hexagons at resolution 6**. But wherever seven small cells fill a parent completely, you can swap them for that single larger parent. Do that everywhere you can, and the same region needs only **901 cells** — big cells in the middle, small cells only at the ragged edges, like a mosaic artist using large tiles for the sky and tiny ones for the coastline.

Every cell has a single **64-bit number** for its name — the same size as a snowflake ID. So a driver's location, the demand on a street, a price, can all be filed under one compact number.

**[01:47:09]** Imperfection: 7 small hexagons cannot fit exactly in one larger hexagon — edges never line up.
**[01:47:20]** Children sit approximately inside parent with slivers at edges; accepted untidiness for even neighbors.
**[01:47:46]** California example: 10,633 hexagons at resolution 6; swappable parents → 901 cells.
**[01:48:22]** Every cell = one 64-bit name (snowflake ID size).

![Seven small hexagons cannot fit exactly — parent/child tiling trade-off](./diagrams/sd-ch09-cell-children.svg)

---

## Finding Nearest Drivers with k Rings [01:48:41]

Say a rider is standing in one resolution-9 cell. The simplest search covers everything within one step of here: the rider's own cell and the **six around it** — **seven cells, one ring**.

- Two rings out adds another **12**, making **19**.
- Three rings makes **37**.
- The pattern is:

$$c(k) = 3k^2 + 1$$

for $k$ rings ($k=1 \to 7$, $k=2 \to 19$, $k=3 \to 37$, …).

Nineteen cells, at about a tenth of a square kilometer each, cover about **two square kilometers around the rider**. And because every cell has a simple ID, the system keeps in memory a list of drivers currently in each cell. Finding nearby drivers becomes **19 quick lookups in a table**, rather than measuring distance to every car in the city.

**[01:48:43]** Rider in one res-9 cell; simplest search = own cell + six neighbors (7 cells, one ring).
**[01:48:53]** Two rings adds 12 → 19 cells; three rings → 37 cells.
**[01:49:03]** Pattern: $3k^2 + 1$ cells for $k$ rings.
**[01:49:10]** 19 cells ≈ 2 km² around rider — 19 table lookups vs. distance-to-every-car.

![Nearest-driver search — k rings pattern $3k^2+1$](./diagrams/sd-ch09-k-ring-search.svg)

---

## Driver Update Load & Surge Pricing [01:49:43]

Driver apps report their position every few seconds. Say **a million drivers** are online around the world, each reporting every **four seconds**:

$$\text{updates/sec} = \frac{1{,}000{,}000}{4} = 250{,}000$$

That's **250,000 location updates a second**. Each one is small — a driver ID, a cell ID, a time — and each one just moves a driver from one list to another. It's a lot of updates, but each is tiny, and they spread naturally across cities and machines.

### Surge pricing

Back to the rainy Friday. Brodsky's post described Uber supply and demand in hexagons in each city. Count the ride requests in each cell over the last few minutes; count the available drivers. Where requests far outnumber cars, prices rise a little — encouraging nearby drivers to head that way and gently discouraging trips that can wait.

Take a city of, say, **600 square kilometers**. At resolution 8, where each cell is about **three-quarters of a square kilometer**, that comes to roughly **800 cells**. **800 small tallies**, refreshed every minute or so. That's hardly a big data problem — more a spreadsheet's worth of numbers recomputed constantly.

Demand in one cell is rarely independent of its neighbors, so a sensible system blends each cell's numbers a little with its six neighbors. Because all six neighbors are the same distance away, the blend is fair in every direction.

**[01:49:43]** Million drivers × report every 4 s = 250,000 updates/sec globally.
**[01:50:29]** Each update: driver ID + cell ID + time; moves driver from one cell list to another.
**[01:50:43]** City 600 km² at res 8 (~¾ km² per cell) → ~800 cells — spreadsheet-sized tallies.
**[01:51:17]** Smooth each cell's numbers with its six equal-distance neighbors — fair blend every direction.

![Driver update stream — 250K updates/sec globally](./diagrams/sd-ch09-driver-updates.svg)

---

## Mermaid Diagrams

### Geohash recursive halving flow

```mermaid
flowchart TD
    Earth["Whole Earth map"] --> HalveX["Slice in half along longitude"]
    HalveX --> HalveY["Slice each half along latitude"]
    HalveY --> Repeat["Repeat alternating X/Y"]
    Repeat --> Cell["Equal-area grid cell"]
    Cell --> CellId["Geohash id string - longer string = smaller cell"]
    subgraph Flaw
        Corner["Corner neighbors — √2 × farther - (uneven distances)"] --> Grid["Square grid flaw"]
    end
```

### Ride-hailing demand pipeline

```mermaid
flowchart TD
    Rider["Rider requests ride - in cell C"] --> Count["Increment demand tally - for cell C"]
    Count --> Compare["Compare demand vs drivers - in cell C"]
    Compare --> Surge{"Demand >> supply?"}
    Surge -- yes --> Price["Raise price slightly"]
    Surge -- no --> Normal["Keep normal price"]
    Price --> Drivers["Nearby drivers shift to cell C"]
    Drivers --> Supply["Driver tally updated - every few seconds"]
    Supply --> Compare
```

### k-ring nearest-driver search

```mermaid
flowchart TD
    RiderCell["Rider's own cell"] --> Ring1["Ring 1: own cell + 6 neighbors = 7 cells"]
    Ring1 --> Ring2["Ring 2: add 12 more = 19 cells"]
    Ring2 --> Ring3["Ring 3: add 18 more = 37 cells"]
    Ring3 --> Formula["Pattern: 3·k² + 1 cells"]
    Formula -->     Lookups["19 table lookups instead of distance to every car"]
```

---

## Tables & Numeric Comparisons

| Quantity | Value | Source / Derivation | Why it matters |
|---|---|---|---|
| Cells at resolution $k$ | $N_k = 2 + 120 \cdot 7^k$ | Transcript [01:45:47] | H3 cell budget per level |
| Resolution 0 cells | 122 | $2 + 120 \cdot 7^0$ | Coarsest whole-Earth grid |
| Resolution 1 cells | 842 | $2 + 120 \cdot 7^1$ | First subdivision |
| Resolution 9 cells | ~4.84 billion | $2 + 120 \cdot 7^9$ | City-scale work level |
| Cell area at res 9 | ~0.1 km² | 510M km² ÷ 4.84B | Few city blocks per cell |
| Resolution 15 cell | < 1 m² | Transcript [01:46:57] | Name every paving slab |
| k-ring cell count | $3k^2 + 1$ | Transcript [01:49:03] | 7 / 19 / 37 for k = 1 / 2 / 3 |
| Cells in one ring | 7 | Transcript [01:48:55] | Nearest-driver base search |
| Cells in two rings | 19 | $3·2²+1$ | ~2 km² around rider |
| Cells in three rings | 37 | $3·3²+1$ | Wider nearest-driver search |
| Driver updates/sec | 250,000 | 1,000,000 ÷ 4 s | Global location reporting |
| Cells per 600 km² city at res 8 | ~800 | 600 ÷ ~0.75 km² | Spreadsheet-sized tallies |

---

## Trade Offs, Failure Modes & Takeaways

| Temptation | Failure mode | Discipline this chapter teaches |
|---|---|---|
| Draw one square grid over every city | Corner cells $\sqrt{2}\times$ farther than edge cells — uneven comparison | Equal neighbors beat equal shape alone |
| Wrap a flat grid onto a sphere | Pentagons/seams forced somewhere; distortion | Place the 12 pentagons where nobody rides (ocean) |
| Pick finer resolution everywhere | Cell count explodes as $120 \cdot 7^k$; tiny tallies | Match resolution to city block size |
| Fit 7 children exactly inside parent | Impossible for hexagons; edges never line up | Accept sliver mismatch for even neighbor distances |
| Search "nearby" by distance to every car | O(city cars) per query — too slow at scale | k-ring cell lookup: O(3k²+1) table lookups |
| Treat demand cells as independent | Neighbors are correlated; smooth demand | Blend each cell with its six equal-distance neighbors |

**Takeaways to carry forward:**

1. **Shape matters.** Uneven pieces make every comparison awkward; even pieces with even neighbors make the arithmetic almost boring — which in system design is high praise. [01:51:51]
2. **Hexagons beat squares for proximity.** Six equal-distance neighbors, no corners or diagonals — "within a certain distance" queries stay fair in every direction. [01:42:55]
3. **Round Earth needs pentagons.** H3 tiles the icosahedron's 20 faces, uses exactly 12 pentagons at corners, all rotated into the ocean; coarsest grid is 122 cells. [01:44:23]
4. **Resolution arithmetic is clean.** $N_k = 2 + 120 \cdot 7^k$: resolution 9 ≈ 4.84B cells ≈ 0.1 km² each — a few city blocks; resolution 15 < 1 m². [01:45:41]
5. **Seven children won't fit exactly.** Parent/child hexagons don't nest perfectly; accept slivers at edges to keep neighbor distances even at every level. [01:47:06]
6. **k-rings give fast nearest-neighbor search.** $3k^2+1$ cells per ring — one ring = 7 cells, three rings = 37 — nearest-driver lookup becomes table lookups, not distance math. [01:49:03]
7. **Update load is tiny per cell.** 1M drivers reporting every 4 s = 250K updates/sec globally; each update is a driver ID + cell ID + time, moving a driver between cell lists — spreadsheet-sized tallies per city. [01:49:43]
8. **Compact names.** Every cell gets one 64-bit ID (snowflake-ID sized) so location, demand, and price file under one number. [01:48:22]
9. **Divide the problem right.** Choosing the right way to divide a map makes every later step simpler — even neighbors make the arithmetic almost boring. [01:51:51]

---

## Chapter Navigation

- **Previous:** [08. Counting the Crowd](#docs_system-design_08-Counting-the-Crowd)
- **Next:** [10. Leaving the Cloud](#docs_system-design_10-Leaving-the-Cloud)

---

## Appendix: Diagram References

All diagrams are standalone SVGs in `./diagrams/sd-ch09-*.svg`, rendered with the portal's dark card style (`#0D1017` fill, `#1E293B` stroke, `rx="12"`, font ≥ 12px):

![Hexagonal grid — six equal neighbors share full edges](./diagrams/sd-ch09-hexagon-grid.svg)

![Seven small hexagons cannot fit exactly into one parent](./diagrams/sd-ch09-cell-children.svg)

![Icosahedron unfolded — 20 faces, 12 pentagons, pentagons over ocean](./diagrams/sd-ch09-icosahedron-unfolded.svg)

![Cell count by resolution — $N_k = 2 + 120·7^k$](./diagrams/sd-ch09-resolution-levels.svg)

![Nearest-driver search — k rings pattern $3k^2+1$](./diagrams/sd-ch09-k-ring-search.svg)

![Driver update stream — 250K updates/sec globally](./diagrams/sd-ch09-driver-updates.svg)

![Geohash recursive halving — square grid flaw](./diagrams/sd-ch09-geohash-map.svg)

*End of Chapter 09.*
