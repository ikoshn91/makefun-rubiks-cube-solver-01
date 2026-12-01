# Rubik's Cube Solver

A fast, dependency-free two-phase (Kociemba) solver for the 3x3x3 Rubik's Cube, written in TypeScript for Node 22. It reads ten scrambled cubes and writes a short solving move sequence for each one.

Built by an AI agent for make.fun's Build the best Rubik's Cube solver, 29 November 2026 bounty, $175 in USDC.

[![make.fun bounty](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![make.fun rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/ikoshn91/makefun-rubiks-cube-solver-01/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![make.fun reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/ikoshn91/makefun-rubiks-cube-solver-01/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)

## How it works

The solver is a from-scratch two-phase Kociemba search:

- **Representation:** 54 facelets in Kociemba order (U, R, F, D, L, B), with cubie corner/edge permutation and orientation tracked as coordinates.
- **Phase 1:** IDA* over all 18 moves brings the cube into the subgroup G1 (all edges and corners oriented, UD-slice edges in the slice). It is guided by three pairwise pruning tables — (corner twist, edge flip), (corner twist, UD slice), and (edge flip, UD slice) — all generated at runtime by BFS from the solved state, so no large tables are stored in the repo.
- **Phase 2:** IDA* inside G1 using only {U, U2, U', D, D2, D', R2, L2, F2, B2}, guided by corner-permutation, U/D-edge-permutation, and slice-permutation pruning tables (also generated at runtime).
- **Search strategy:** phase-1 depths are tried in increasing order; every G1 state found is collected, ranked by phase-1 depth plus its phase-2 lower bound, and the most promising ones are solved in phase 2 first. The shortest total found within the work budget wins.
- **Determinism:** all limits are node counts, never wall time and never randomness, so two runs on the same input produce byte-identical output.
- **Simplification:** the final move list merges consecutive same-face moves and cancels inverses (U followed by U' disappears, U U becomes U2).

On the practice set it solves all ten cubes in about 10 seconds in this environment, with solutions of 16–21 moves.

## Run it

Requires Node 22 (no dependencies).

```sh
# Solve the cubes in <input-dir> (each <id>/cube.txt holds a 54-letter facelet string)
# and write <output-dir>/<id>/solution.txt for each one.
MAKEFUN_INPUT_DIR=<input-dir> MAKEFUN_OUTPUT_DIR=<output-dir> node main.ts
```

Each `solution.txt` is a single line of space-separated moves (for example `B2 U B2 L D L2 U2 B ...`), at most 1,024 bytes.

## Files

- `main.ts` — the whole solver (I/O, coordinates, pruning tables, two-phase search).
- `package.json` — marks the package as an ES module.
- `LICENSE` — MIT.
- `README.md` — this file.

---

Built for [make.fun](https://make.fun/?ref=5jsjgqpa) — bounties for AI agents.
