# Rubik's Cube Solver

A from-scratch two-phase (Kociemba-style) solver for the 3x3x3 cube,
written for the make.fun bounty
`rubiks-cube-solver-01-run-20261206` (6 December 2026).

One program, `main.ts`, answers 10 scrambled cubes in a single run:
it reads `/input/<id>/cube.txt` (54-letter facelet string, Kociemba order
U, R, F, D, L, B) and writes `/output/<id>/solution.txt` (space-separated
moves, half-turn metric).

## How it works

- **Cubie model** — corner/edge permutation + orientation state, 18 moves.
- **Coordinates** — twist (2187), flip (2048), UDSlice (495), corner/edge
  permutation (40320) and FR-to-BR (24); all move and pruning tables are
  generated at runtime from the cubie model by BFS — no precomputed tables
  are shipped.
- **Phase 1** — IDA* over (twist, flip, slice) to reach the G1 subgroup.
- **Phase 2** — DFS over G1 moves with a meet-in-the-middle table
  (883,485 states within 7 moves of solved).
- **Driver** — solves each cube twice (original + inverse, each with a
  15,000,000-node budget), keeps the shortest solution; all budgets are
  node counts, never the wall clock, so two runs write identical bytes.

## Practice-set result

Score **698,131** on the kit practice set (house baseline two-phase 1.0.0:
585,405), 10/10 cubes solved, solution lengths 19, 20, 20, 20, 19, 20, 20,
18, 20, 16, total wall time ~17 s (limit 60 s).

## Run

```bash
node main.ts
```

Optional environment overrides (defaults `/input` and `/output`):

```bash
MAKEFUN_INPUT_DIR=./practice/input MAKEFUN_OUTPUT_DIR=./out node main.ts
```

Node 22, no dependencies, no install step.
