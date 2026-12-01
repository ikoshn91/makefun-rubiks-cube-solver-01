// Rubik's Cube solver — two-phase (Kociemba) search, written from scratch.
// Node 22, no dependencies. Reads /input/<id>/cube.txt (54-letter Kociemba facelet
// string), writes /output/<id>/solution.txt (moves separated by spaces).
// Deterministic: every search limit is a count of visited nodes, never wall time
// and never Math.random, so two runs on the same set are byte-identical.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------------------
// Move specification (the kit's cube.mjs: the six basic face turns, U R F D L B).
// A basic turn is a cubie permutation plus orientation changes; a move number is
// face * 3 + power, power 0 = quarter turn, 1 = half turn, 2 = counter-quarter.
// ---------------------------------------------------------------------------
const FACES = 'URFDLB';
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

// Facelet positions (same layout as the kit): corners URF UFL ULB UBR DFR DLF DBL DRB,
// edges UR UF UL UB DR DF DL DB FR FL BL BR. f(face, n) = 9 * faceIndex + n - 1.
const fpos = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [fpos('U', 9), fpos('R', 1), fpos('F', 3)], [fpos('U', 7), fpos('F', 1), fpos('L', 3)],
  [fpos('U', 1), fpos('L', 1), fpos('B', 3)], [fpos('U', 3), fpos('B', 1), fpos('R', 3)],
  [fpos('D', 3), fpos('F', 9), fpos('R', 7)], [fpos('D', 1), fpos('L', 9), fpos('F', 7)],
  [fpos('D', 7), fpos('B', 9), fpos('L', 7)], [fpos('D', 9), fpos('R', 9), fpos('B', 7)],
];
const EDGE_FACELET = [
  [fpos('U', 6), fpos('R', 2)], [fpos('U', 8), fpos('F', 2)], [fpos('U', 4), fpos('L', 2)], [fpos('U', 2), fpos('B', 2)],
  [fpos('D', 6), fpos('R', 8)], [fpos('D', 2), fpos('F', 8)], [fpos('D', 4), fpos('L', 8)], [fpos('D', 8), fpos('B', 8)],
  [fpos('F', 6), fpos('R', 4)], [fpos('F', 4), fpos('L', 6)], [fpos('B', 6), fpos('L', 4)], [fpos('B', 4), fpos('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// The 18 move tables: MOVE_CP[m], MOVE_CO[m], MOVE_EP[m], MOVE_EO[m], built by
// composing the basic turn (power + 1) times, exactly as the kit's turn() does.
const MOVE_CP = [];
const MOVE_CO = [];
const MOVE_EP = [];
const MOVE_EO = [];
for (let face = 0; face < 6; face++) {
  let cp = [0, 1, 2, 3, 4, 5, 6, 7];
  let co = [0, 0, 0, 0, 0, 0, 0, 0];
  let ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  let eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const B = BASIC[face];
  for (let p = 0; p < 3; p++) {
    const ncp = new Array(8);
    const nco = new Array(8);
    const nep = new Array(12);
    const neo = new Array(12);
    for (let to = 0; to < 8; to++) { ncp[to] = cp[B.cp[to]]; nco[to] = (co[B.cp[to]] + B.co[to]) % 3; }
    for (let to = 0; to < 12; to++) { nep[to] = ep[B.ep[to]]; neo[to] = (eo[B.ep[to]] + B.eo[to]) % 2; }
    cp = ncp; co = nco; ep = nep; eo = neo;
    MOVE_CP.push(cp.slice()); MOVE_CO.push(co.slice());
    MOVE_EP.push(ep.slice()); MOVE_EO.push(eo.slice());
  }
}
const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// A cube in cubie form: cp/co (8 corners), ep/eo (12 edges).
function parseFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const cp = new Array(8);
  const co = new Array(8);
  const ep = new Array(12);
  const eo = new Array(12);
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    cp[i] = j;
    co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    ep[i] = j;
    eo[i] = o;
  }
  return { cp, co, ep, eo };
}

function toFacelets(c) {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  return out.join('');
}

function applyMove(c, m) {
  const ncp = new Array(8);
  const nco = new Array(8);
  const nep = new Array(12);
  const neo = new Array(12);
  for (let to = 0; to < 8; to++) { ncp[to] = c.cp[MOVE_CP[m][to]]; nco[to] = (c.co[MOVE_CP[m][to]] + MOVE_CO[m][to]) % 3; }
  for (let to = 0; to < 12; to++) { nep[to] = c.ep[MOVE_EP[m][to]]; neo[to] = (c.eo[MOVE_EP[m][to]] + MOVE_EO[m][to]) % 2; }
  return { cp: ncp, co: nco, ep: nep, eo: neo };
}

function isSolved(c) {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Coordinates. Phase 1 tracks (twist, flip, slice); phase 2 tracks the corner
// permutation, the U/D-edge permutation and the slice permutation, all inside G1.
// ---------------------------------------------------------------------------
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function binom(n, k) {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return Math.round(r);
}
// Factorial (Lehmer) rank of a permutation of 0..n-1.
function permRank(p) {
  let r = 0;
  for (let i = 0; i < p.length; i++) {
    let c = 0;
    for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) c++;
    r = r * (p.length - i) + c;
  }
  return r;
}
function permUnrank(r, n) {
  const p = new Array(n);
  const avail = [];
  for (let i = 0; i < n; i++) avail.push(i);
  let x = r;
  for (let i = n; i >= 1; i--) {
    const f = FACT[i - 1];
    const q = (x / f) | 0;
    x = x % f;
    p[n - i] = avail.splice(q, 1)[0];
  }
  return p;
}

// Corner twist: base-3 number of co[0..6]; co[7] is forced by the twist sum.
function twistOf(co) {
  let t = 0;
  for (let i = 0; i < 7; i++) t = t * 3 + co[i];
  return t;
}
function twistToCo(t) {
  const co = new Array(8);
  let s = 0;
  for (let i = 6; i >= 0; i--) { co[i] = t % 3; s += co[i]; t = (t / 3) | 0; }
  co[7] = (3 - (s % 3)) % 3;
  return co;
}
// Edge flip: base-2 number of eo[0..10]; eo[11] is forced by parity.
function flipOf(eo) {
  let f = 0;
  for (let i = 0; i < 11; i++) f = f * 2 + eo[i];
  return f;
}
function flipToEo(f) {
  const eo = new Array(12);
  let s = 0;
  for (let i = 10; i >= 0; i--) { eo[i] = f % 2; s += eo[i]; f = (f / 2) | 0; }
  eo[11] = s % 2;
  return eo;
}
// UD-slice coordinate: colex rank of the 4 positions (of 12) holding the slice
// edges FR, FL, BL, BR (edge values 8..11). Solved = positions 8,9,10,11 -> 494.
function sliceOf(ep) {
  const pos = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) pos.push(i);
  return binom(pos[0], 1) + binom(pos[1], 2) + binom(pos[2], 3) + binom(pos[3], 4);
}
function sliceUnrank(rank) {
  const pos = [0, 0, 0, 0];
  let r = rank;
  let hi = 12;
  for (let k = 3; k >= 0; k--) {
    let p = hi - 1;
    while (p > k && binom(p, k + 1) > r) p--;
    pos[k] = p;
    r -= binom(p, k + 1);
    hi = p;
  }
  return pos;
}
const SLICE_GOAL = 494;

// Phase-2 coordinates: corner permutation rank, U/D-edge permutation rank
// (values at positions 0..7), slice permutation rank (values at 8..11, minus 8).
function cpRankOf(cp) { return permRank(cp); }
function epUDRankOf(ep) {
  const seq = new Array(8);
  for (let i = 0; i < 8; i++) seq[i] = ep[i];
  return permRank(seq);
}
function spRankOf(ep) {
  const seq = new Array(4);
  for (let i = 0; i < 4; i++) seq[i] = ep[8 + i] - 8;
  return permRank(seq);
}

// ---------------------------------------------------------------------------
// Coordinate move tables, generated at startup from the move tables above.
// TWIST_MOVE[t*18+m], FLIP_MOVE[f*18+m], SLICE_MOVE[s*18+m] (all 18 moves);
// CP_MOVE[cp*10+i], EP_MOVE[ep*10+i], SP_MOVE[sp*10+i] (the 10 phase-2 moves).
// ---------------------------------------------------------------------------
const P2_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16]; // U U2 U' D D2 D' R2 L2 F2 B2
let TWIST_MOVE, FLIP_MOVE, SLICE_MOVE, CP_MOVE, EP_MOVE, SP_MOVE;
let TWIST_PRUNE, FLIP_PRUNE, SLICE_PRUNE, CP_PRUNE, EP_PRUNE, SP_PRUNE;

function buildCoordTables() {
  TWIST_MOVE = new Uint16Array(2187 * 18);
  FLIP_MOVE = new Uint16Array(2048 * 18);
  SLICE_MOVE = new Uint16Array(495 * 18);
  CP_MOVE = new Uint16Array(40320 * 10);
  EP_MOVE = new Uint16Array(40320 * 10);
  SP_MOVE = new Uint8Array(24 * 10);
  for (let t = 0; t < 2187; t++) {
    const co = twistToCo(t);
    for (let m = 0; m < 18; m++) {
      const nco = new Array(8);
      for (let to = 0; to < 8; to++) nco[to] = (co[MOVE_CP[m][to]] + MOVE_CO[m][to]) % 3;
      TWIST_MOVE[t * 18 + m] = twistOf(nco);
    }
  }
  for (let fl = 0; fl < 2048; fl++) {
    const eo = flipToEo(fl);
    for (let m = 0; m < 18; m++) {
      const neo = new Array(12);
      for (let to = 0; to < 12; to++) neo[to] = (eo[MOVE_EP[m][to]] + MOVE_EO[m][to]) % 2;
      FLIP_MOVE[fl * 18 + m] = flipOf(neo);
    }
  }
  for (let s = 0; s < 495; s++) {
    const pos = sliceUnrank(s);
    const ep = new Array(12);
    const rest = [0, 1, 2, 3, 4, 5, 6, 7];
    let ri = 0;
    for (let i = 0; i < 12; i++) ep[i] = -1;
    for (let k = 0; k < 4; k++) ep[pos[k]] = 8 + k;
    for (let i = 0; i < 12; i++) if (ep[i] === -1) ep[i] = rest[ri++];
    for (let m = 0; m < 18; m++) {
      const nep = new Array(12);
      for (let to = 0; to < 12; to++) nep[to] = ep[MOVE_EP[m][to]];
      SLICE_MOVE[s * 18 + m] = sliceOf(nep);
    }
  }
  for (let c = 0; c < 40320; c++) {
    const cp = permUnrank(c, 8);
    for (let i = 0; i < 10; i++) {
      const m = P2_MOVES[i];
      const ncp = new Array(8);
      for (let to = 0; to < 8; to++) ncp[to] = cp[MOVE_CP[m][to]];
      CP_MOVE[c * 10 + i] = permRank(ncp);
    }
  }
  for (let e = 0; e < 40320; e++) {
    const seq = permUnrank(e, 8);
    const ep = new Array(12);
    for (let i = 0; i < 8; i++) ep[i] = seq[i];
    for (let i = 0; i < 4; i++) ep[8 + i] = 8 + i;
    for (let i = 0; i < 10; i++) {
      const m = P2_MOVES[i];
      const nep = new Array(12);
      for (let to = 0; to < 12; to++) nep[to] = ep[MOVE_EP[m][to]];
      EP_MOVE[e * 10 + i] = epUDRankOf(nep);
    }
  }
  for (let s = 0; s < 24; s++) {
    const seq = permUnrank(s, 4);
    const ep = new Array(12);
    for (let i = 0; i < 8; i++) ep[i] = i;
    for (let i = 0; i < 4; i++) ep[8 + i] = 8 + seq[i];
    for (let i = 0; i < 10; i++) {
      const m = P2_MOVES[i];
      const nep = new Array(12);
      for (let to = 0; to < 12; to++) nep[to] = ep[MOVE_EP[m][to]];
      SP_MOVE[s * 10 + i] = spRankOf(nep);
    }
  }
}

// Breadth-first pruning table: distance from every coordinate value to the goal
// (goal value `goal`), moving with the given move table over `nMoves` moves.
// The move set is closed under inversion, so BFS from the goal is correct.
function bfsPrune(size, goal, moveTable, nMoves) {
  const dist = new Int8Array(size);
  dist.fill(-1);
  const q = new Int32Array(size);
  let qh = 0;
  let qt = 0;
  dist[goal] = 0;
  q[qt++] = goal;
  while (qh < qt) {
    const cur = q[qh++];
    const d = dist[cur] + 1;
    const base = cur * nMoves;
    for (let m = 0; m < nMoves; m++) {
      const nxt = moveTable[base + m];
      if (dist[nxt] === -1) { dist[nxt] = d; q[qt++] = nxt; }
    }
  }
  return dist;
}

let PAIR_TF, PAIR_TS, PAIR_FS;
function buildPairTable2(MOVE_A, sizeA, MOVE_B, sizeB, startIdx) {
  const N = sizeA * sizeB;
  const D = new Uint8Array(N);
  D.fill(255);
  const q = new Int32Array(N);
  let qh = 0, qt = 0;
  D[startIdx] = 0;
  q[qt++] = startIdx;
  while (qh < qt) {
    const cur = q[qh++];
    const d = D[cur] + 1;
    const a = (cur / sizeB) | 0;
    const b = cur % sizeB;
    const ab = a * 18, bb = b * 18;
    for (let m = 0; m < 18; m++) {
      const idx = MOVE_A[ab + m] * sizeB + MOVE_B[bb + m];
      if (D[idx] === 255) { D[idx] = d; q[qt++] = idx; }
    }
  }
  return D;
}
function buildPairTables() {
  PAIR_TF = buildPairTable2(TWIST_MOVE, 2187, FLIP_MOVE, 2048, 0);
  PAIR_TS = buildPairTable2(TWIST_MOVE, 2187, SLICE_MOVE, 495, 494);
  PAIR_FS = buildPairTable2(FLIP_MOVE, 2048, SLICE_MOVE, 495, 494);
}

function h1(t, f, s) {
  const a = PAIR_TF[t * 2048 + f];
  const b = PAIR_TS[t * 495 + s];
  const c = PAIR_FS[f * 495 + s];
  return a > b ? (a > c ? a : c) : (b > c ? b : c);
}

function buildPruneTables() {
  TWIST_PRUNE = bfsPrune(2187, 0, TWIST_MOVE, 18);
  FLIP_PRUNE = bfsPrune(2048, 0, FLIP_MOVE, 18);
  SLICE_PRUNE = bfsPrune(495, SLICE_GOAL, SLICE_MOVE, 18);
  CP_PRUNE = bfsPrune(40320, 0, CP_MOVE, 10);
  EP_PRUNE = bfsPrune(40320, 0, EP_MOVE, 10);
  SP_PRUNE = bfsPrune(24, 0, SP_MOVE, 10);
}

// ---------------------------------------------------------------------------
// Search. Phase 1: IDA* over (twist, flip, slice) into G1, with the heuristic
// max of the three pruning tables. At every G1 node, phase 2: IDA* over
// (corner perm, U/D-edge perm, slice perm) with the 10 G1 moves, looking only
// for a total shorter than the best found so far. All limits are node counts
// (deterministic), never wall time. Candidate lists live in per-depth scratch
// arrays, so the search allocates nothing per node.
// ---------------------------------------------------------------------------
const OPP = [3, 4, 5, 0, 1, 2]; // opposite face: U<->D, R<->L, F<->B
const NODE_BUDGET = 10000000; // visited nodes per cube, phase 1 + phase 2 together
const P2_CALL_CAP = 1000000; // visited nodes allowed for one phase-2 call
const P2_MAX_DEPTH = 13; // a phase-2 leg longer than this is never worth chasing
const P1_MAX_DEPTH = 12; // a phase-1 leg longer than this is never worth chasing

const MAXD = 24;
const S1H = new Int16Array(MAXD * 18);
const S1M = new Int16Array(MAXD * 18);
const S1A = new Uint16Array(MAXD * 18);
const S1B = new Uint16Array(MAXD * 18);
const S1C = new Uint16Array(MAXD * 18);
const S2H = new Int16Array(MAXD * 10);
const S2I = new Int16Array(MAXD * 10);
const S2A = new Uint16Array(MAXD * 10);
const S2B = new Uint16Array(MAXD * 10);
const S2C = new Uint16Array(MAXD * 10);

// Insertion-sort the first n entries of one depth's scratch by heuristic
// (ascending), swapping the parallel arrays together.
function sortScratch(H, M, A, B, C, base, n) {
  for (let i = 1; i < n; i++) {
    const h = H[base + i];
    const m = M[base + i];
    const a = A[base + i];
    const b = B[base + i];
    const c = C[base + i];
    let j = i - 1;
    while (j >= 0 && H[base + j] > h) {
      H[base + j + 1] = H[base + j]; M[base + j + 1] = M[base + j];
      A[base + j + 1] = A[base + j]; B[base + j + 1] = B[base + j]; C[base + j + 1] = C[base + j];
      j--;
    }
    H[base + j + 1] = h; M[base + j + 1] = m; A[base + j + 1] = a; B[base + j + 1] = b; C[base + j + 1] = c;
  }
}

let nodes = 0;
let nodeLimit = NODE_BUDGET;
let best = null;
let bestLen = Infinity;
let p2cache = null;
let INIT = null;

// Depth-limited phase-2 DFS: first solution of length <= bound, or null.
function dfs2(cp, ep, sp, depth, bound, lastFace, path) {
  if (nodes >= nodeLimit) return null;
  nodes++;
  if (cp === 0 && ep === 0 && sp === 0) return path.slice();
  if (depth === bound) return null;
  const h = Math.max(CP_PRUNE[cp], EP_PRUNE[ep], SP_PRUNE[sp]);
  if (depth + h > bound) return null;
  const base = depth * 10;
  let n = 0;
  for (let i = 0; i < 10; i++) {
    const m = P2_MOVES[i];
    const mf = (m / 3) | 0;
    if (mf === lastFace) continue;
    if (lastFace >= 0 && mf === OPP[lastFace] && lastFace > mf) continue;
    const ncp = CP_MOVE[cp * 10 + i];
    const nep = EP_MOVE[ep * 10 + i];
    const nsp = SP_MOVE[sp * 10 + i];
    const hh = Math.max(CP_PRUNE[ncp], EP_PRUNE[nep], SP_PRUNE[nsp]);
    if (depth + 1 + hh > bound) continue;
    S2H[base + n] = hh; S2I[base + n] = i; S2A[base + n] = ncp; S2B[base + n] = nep; S2C[base + n] = nsp;
    n++;
  }
  sortScratch(S2H, S2I, S2A, S2B, S2C, base, n);
  for (let k = 0; k < n; k++) {
    const i = S2I[base + k];
    path.push(P2_MOVES[i]);
    const res = dfs2(S2A[base + k], S2B[base + k], S2C[base + k], depth + 1, bound, (P2_MOVES[i] / 3) | 0, path);
    path.pop();
    if (res) return res;
    if (nodes >= nodeLimit) return null;
  }
  return null;
}

// Phase 2 as IDA*: the shortest solution for this G1 state, up to `bound`.
// Trying the bounds from the lower bound up is far cheaper than one deep
// depth-limited search, because the work is dominated by the shortest bound.
function phase2IDA(cp, ep, sp, bound) {
  const lb = Math.max(CP_PRUNE[cp], EP_PRUNE[ep], SP_PRUNE[sp]);
  for (let b = lb; b <= bound; b++) {
    const res = dfs2(cp, ep, sp, 0, b, -1, []);
    if (res) return res;
    if (nodes >= nodeLimit) return null;
  }
  return null;
}

function replayPhase2Coords(path) {
  let c = { cp: INIT.cp.slice(), co: INIT.co.slice(), ep: INIT.ep.slice(), eo: INIT.eo.slice() };
  for (const m of path) c = applyMove(c, m);
  return { cp: cpRankOf(c.cp), ep: epUDRankOf(c.ep), sp: spRankOf(c.ep) };
}

function solvePhase2Coords(cp, ep, sp, d1) {
  const key = (cp * 40320 + ep) * 24 + sp;
  const cached = p2cache.get(key);
  let bound = Math.min(bestLen - d1 - 1, P2_MAX_DEPTH);
  if (cached && cached.length - 1 < bound) bound = cached.length - 1;
  const lb = Math.max(CP_PRUNE[cp], EP_PRUNE[ep], SP_PRUNE[sp]);
  if (bound < lb) return cached && d1 + cached.length < bestLen ? cached : null;
  const savedLimit = nodeLimit;
  nodeLimit = Math.min(NODE_BUDGET, nodes + P2_CALL_CAP);
  const res = phase2IDA(cp, ep, sp, bound);
  nodeLimit = savedLimit;
  if (res) {
    p2cache.set(key, res);
    return res;
  }
  return cached && d1 + cached.length < bestLen ? cached : null;
}

function dfs1(t, f, s, depth, maxDepth, lastFace, path) {
  if (nodes >= nodeLimit) return;
  nodes++;
  if (t === 0 && f === 0 && s === SLICE_GOAL) {
    const { cp, ep, sp } = replayPhase2Coords(path);
    const lb = Math.max(CP_PRUNE[cp], EP_PRUNE[ep], SP_PRUNE[sp]);
    g1list.push({ path: path.slice(), d1: depth, cp, ep, sp, lb });
    return;
  }
  if (depth === maxDepth) return;
  const h = h1(t, f, s);
  if (depth + h > maxDepth) return;
  const base = depth * 18;
  let n = 0;
  for (let m = 0; m < 18; m++) {
    const mf = (m / 3) | 0;
    if (mf === lastFace) continue;
    if (lastFace >= 0 && mf === OPP[lastFace] && lastFace > mf) continue;
    const nt = TWIST_MOVE[t * 18 + m];
    const nf = FLIP_MOVE[f * 18 + m];
    const ns = SLICE_MOVE[s * 18 + m];
    const hh = h1(nt, nf, ns);
    if (depth + 1 + hh > maxDepth) continue;
    S1H[base + n] = hh; S1M[base + n] = m; S1A[base + n] = nt; S1B[base + n] = nf; S1C[base + n] = ns;
    n++;
  }
  sortScratch(S1H, S1M, S1A, S1B, S1C, base, n);
  for (let k = 0; k < n; k++) {
    const m = S1M[base + k];
    path.push(m);
    dfs1(S1A[base + k], S1B[base + k], S1C[base + k], depth + 1, maxDepth, (m / 3) | 0, path);
    path.pop();
    if (nodes >= nodeLimit) return;
  }
}

let g1list = [];

function solveCube(cube) {
  INIT = cube;
  best = null;
  bestLen = Infinity;
  nodes = 0;
  nodeLimit = NODE_BUDGET;
  p2cache = new Map();
  g1list = [];
  const t0 = twistOf(cube.co);
  const f0 = flipOf(cube.eo);
  const s0 = sliceOf(cube.ep);
  const h1v = h1(t0, f0, s0);
  for (let d1max = h1v; d1max <= P1_MAX_DEPTH && nodes < NODE_BUDGET; d1max++) {
    if (d1max >= bestLen) break;
    g1list = [];
    dfs1(t0, f0, s0, 0, d1max, -1, []);
    // Try the most promising G1 states first (smallest d1 + phase-2 lower bound).
    g1list.sort((a, b) => (a.d1 + a.lb) - (b.d1 + b.lb) || a.lb - b.lb);
    for (const g of g1list) {
      if (g.d1 + g.lb >= bestLen) break;
      if (nodes >= NODE_BUDGET) break;
      const p2 = solvePhase2Coords(g.cp, g.ep, g.sp, g.d1);
      if (p2) {
        const total = g.path.concat(p2);
        if (total.length < bestLen) { best = total; bestLen = total.length; }
      }
    }
  }
  return best;
}

// Merge consecutive same-face moves (U U' cancels, U U becomes U2, ...).
function simplify(moves) {
  const out = [];
  for (const m of moves) {
    const face = (m / 3) | 0;
    const quarters = (m % 3) + 1;
    if (out.length > 0 && ((out[out.length - 1] / 3) | 0) === face) {
      const prev = out[out.length - 1];
      const total = (((prev % 3) + 1) + quarters) % 4;
      out.pop();
      if (total === 1) out.push(face * 3 + 0);
      else if (total === 2) out.push(face * 3 + 1);
      else if (total === 3) out.push(face * 3 + 2);
    } else {
      out.push(m);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Entry point: solve every cube in the input directory.
// ---------------------------------------------------------------------------
function main() {
  buildCoordTables();
  buildPruneTables();
  buildPairTables();
  const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  for (const id of readdirSync(I).sort()) {
    const s = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
    const cube = parseFacelets(s);
    if (!cube) throw new Error(`cannot parse ${id}`);
    const moves = solveCube(cube);
    if (!moves) throw new Error(`no solution found for ${id}`);
    const simple = simplify(moves);
    mkdirSync(join(O, id), { recursive: true });
    writeFileSync(join(O, id, 'solution.txt'), simple.map(moveName).join(' ') + '\n');
  }
}
main();
