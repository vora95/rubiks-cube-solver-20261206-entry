import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
// Cubie model for the 3x3x3 cube — my own implementation of the published
// kit spec (generator/subject/cube.mjs header: Kociemba facelet order
// U,R,F,D,L,B; 18 moves; half-turn metric). No solver code is copied here:
// only the cube model (state + moves) that the task definition itself fixes.
const FACES = 'URFDLB';

// Corners URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB; edges UR, UF, UL, UB,
// DR, DF, DL, DB, FR, FL, BL, BR.
const URF = 0, UFL = 1, ULB = 2, UBR = 3, DFR = 4, DLF = 5, DBL = 6, DRB = 7;
const UR = 0, UF = 1, UL = 2, UB = 3, DR = 4, DF = 5, DL = 6, DB = 7,
  FR = 8, FL = 9, BL = 10, BR = 11;

const f = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [f('U', 9), f('R', 1), f('F', 3)], [f('U', 7), f('F', 1), f('L', 3)],
  [f('U', 1), f('L', 1), f('B', 3)], [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)], [f('D', 1), f('L', 9), f('F', 7)],
  [f('D', 7), f('B', 9), f('L', 7)], [f('D', 9), f('R', 9), f('B', 7)],
];
const EDGE_FACELET = [
  [f('U', 6), f('R', 2)], [f('U', 8), f('F', 2)], [f('U', 4), f('L', 2)], [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)], [f('D', 2), f('F', 8)], [f('D', 4), f('L', 8)], [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)], [f('F', 4), f('L', 6)], [f('B', 6), f('L', 4)], [f('B', 4), f('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// The six clockwise face turns as cubie permutations + orientation deltas.
// Move number m: face = m / 3 | 0, power = m % 3 (0 = quarter, 1 = half, 2 = counter-quarter).
const BASIC = [
  { cp: [UBR, URF, UFL, ULB, DFR, DLF, DBL, DRB], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [UB, UR, UF, UL, DR, DF, DL, DB, FR, FL, BL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [DFR, UFL, ULB, URF, DRB, DLF, DBL, UBR], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [FR, UF, UL, UB, BR, DF, DL, DB, DR, FL, BL, UR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [UFL, DLF, ULB, UBR, URF, DFR, DBL, DRB], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [UR, FL, UL, UB, DR, FR, DL, DB, UF, DF, BL, BR], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [URF, UFL, ULB, UBR, DLF, DBL, DRB, DFR], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [UR, UF, UL, UB, DF, DL, DB, DR, FR, FL, BL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [URF, ULB, DBL, UBR, DFR, UFL, DLF, DRB], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [UR, UF, BL, UB, DR, DF, FL, DB, FR, UL, DL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [URF, UFL, UBR, DRB, DFR, DLF, ULB, DBL], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [UR, UF, UL, BR, DR, DF, DL, BL, FR, FL, UB, DB], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
const moveFace = (m) => (m / 3) | 0;
const invertMove = (m) => (m % 3 === 1 ? m : m + (m % 3 === 0 ? 2 : -2));
function parseMoves(text) {
  const out = [];
  for (const tok of text.split(/\s+/)) {
    if (tok === '') continue;
    const m = /^([URFDLB])([2']?)$/.exec(tok);
    if (m === null) return null;
    out.push(FACES.indexOf(m[1]) * 3 + (m[2] === '' ? 0 : m[2] === '2' ? 1 : 2));
  }
  return out;
}

// Plain cubie state: cp/co (8 corners), ep/eo (12 edges). Arrays, not a class,
// so search code can copy them cheaply.
function solvedState() {
  return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
}
function cloneState(s) {
  return { cp: s.cp.slice(), co: s.co.slice(), ep: s.ep.slice(), eo: s.eo.slice() };
}
function isSolved(s) {
  for (let i = 0; i < 8; i++) if (s.cp[i] !== i || s.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (s.ep[i] !== i || s.eo[i] !== 0) return false;
  return true;
}
// Apply one BASIC face turn (face 0..5) to the state, in place.
function applyFace(s, face) {
  const m = BASIC[face];
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let to = 0; to < 8; to++) { const from = m.cp[to]; cp[to] = s.cp[from]; co[to] = (s.co[from] + m.co[to]) % 3; }
  for (let to = 0; to < 12; to++) { const from = m.ep[to]; ep[to] = s.ep[from]; eo[to] = (s.eo[from] + m.eo[to]) % 2; }
  s.cp = cp; s.co = co; s.ep = ep; s.eo = eo;
  return s;
}
// Apply move number m (0..17), in place.
function applyMove(s, m) {
  const face = (m / 3) | 0;
  const times = (m % 3) + 1;
  for (let k = 0; k < times; k++) applyFace(s, face);
  return s;
}
function applyMoves(s, moves) { for (const m of moves) applyMove(s, m); return s; }

function toFacelets(s) {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + s.co[i]) % 3]] = CORNER_COLOR[s.cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + s.eo[i]) % 2]] = EDGE_COLOR[s.ep[i]][n];
  return out.join('');
}

// Parse a facelet string whose centres need not match the face names, e.g.
// the string of a whole-cube rotation (centres permuted). The corner/edge
// identification is positional, so it still yields the correct cubie tuple;
// only the two standard-centre checks are skipped. The tuple is a genuine
// arrangement of the pieces (a rotation preserves legality), so the solver
// can work on it directly; toFacelets() must not be called on it (it
// assumes standard centres).
function fromFaceletsAny(str) {
  if (typeof str !== 'string' || !/^[URFDLB]{54}$/.test(str)) return null;
  const c = solvedState();
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && str[CORNER_FACELET[i][ori]] !== 'U' && str[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = str[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = str[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === str[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j; c.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = str[EDGE_FACELET[i][0]], b = str[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) { j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j; c.eo[i] = o;
  }
  return c;
}

function fromFacelets(str) {
  if (typeof str !== 'string' || !/^[URFDLB]{54}$/.test(str)) return null;
  for (let i = 0; i < 6; i++) if (str[9 * i + 4] !== FACES[i]) return null;
  const c = solvedState();
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && str[CORNER_FACELET[i][ori]] !== 'U' && str[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = str[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = str[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === str[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j; c.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = str[EDGE_FACELET[i][0]], b = str[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) { j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j; c.eo[i] = o;
  }
  if (toFacelets(c) !== str) return null;
  return c;
}

// Inverse of a cubie state.
function invertState(s) {
  const inv = solvedState();
  for (let i = 0; i < 8; i++) { inv.cp[s.cp[i]] = i; inv.co[s.cp[i]] = (3 - s.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { inv.ep[s.ep[i]] = i; inv.eo[s.ep[i]] = s.eo[i]; }
  return inv;
}
function invertMoves(moves) {
  const out = new Array(moves.length);
  for (let i = 0; i < moves.length; i++) out[i] = invertMove(moves[moves.length - 1 - i]);
  return out;
}

// ---- Whole-cube rotations (for multi-axis solving) ----
// Facelet (face, row, col) 3D position: pos = n + right*(c-1) + up*(1-r).
const FACE_VEC = {
  U: { n: [0, 1, 0], up: [0, 0, -1] },
  D: { n: [0, -1, 0], up: [0, 0, 1] },
  F: { n: [0, 0, 1], up: [0, 1, 0] },
  B: { n: [0, 0, -1], up: [0, 1, 0] },
  R: { n: [1, 0, 0], up: [0, 1, 0] },
  L: { n: [-1, 0, 0], up: [0, 1, 0] },
};
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
// A facelet is identified by (face normal, in-face offset), not by its 3D
// point alone: three facelets share one corner point. A rotation maps the
// normal and the offset separately, and the target facelet is recovered from
// the rotated normal + offset within its face.
const FACE_NORMALS = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]]; // U R F D L B
const FACE_OF_NORMAL = { '0,1,0': 0, '1,0,0': 1, '0,0,1': 2, '0,-1,0': 3, '-1,0,0': 4, '0,0,-1': 5 };
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function faceletOffset(face, r, c) {
  const { up } = FACE_VEC[face];
  const right = cross(up, FACE_VEC[face].n);
  return [right[0] * (c - 1) + up[0] * (1 - r), right[1] * (c - 1) + up[1] * (1 - r), right[2] * (c - 1) + up[2] * (1 - r)];
}
function matVec(M, v) {
  return [M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2], M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2], M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2]];
}
function matMul(A, B) {
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) C[i][j] += A[i][k] * B[k][j];
  return C;
}
// Rotation about Y by +90 deg (right-hand rule): e_x -> -e_z, e_z -> e_x.
const ROT_Y_90 = [[0, 0, 1], [0, 1, 0], [-1, 0, 0]];
// Cyclic axis maps to U (+Y): X->Y->Z->X ; Z->Y->X->Z ; Y identity.
const AXIS_TO_Y = {
  Y: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  X: [[0, 1, 0], [0, 0, 1], [1, 0, 0]], // e_x->e_y, e_y->e_z, e_z->e_x
  Z: [[0, 0, 1], [1, 0, 0], [0, 1, 0]], // e_z->e_y, e_y->e_x, e_x->e_z
};
// Build the 6 views: axis in {Y, X, Z} x twist in {0, 90deg about new U}.
// Returns { perm, faceMap }: perm[i] = source facelet index that lands at i;
// faceMap[f] = face that f turns into under the rotation.
function buildRotations() {
  const views = [];
  for (const axis of ['Y', 'X', 'Z']) {
    for (const twist of [0, 1]) {
      let M = AXIS_TO_Y[axis];
      if (twist === 1) M = matMul(ROT_Y_90, M);
      const perm = new Array(54);
      for (let fi = 0; fi < 6; fi++) {
        const face = FACES[fi];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
          const src = 9 * fi + 3 * r + c;
          const n2 = matVec(M, FACE_NORMALS[fi]);
          const o2 = matVec(M, faceletOffset(face, r, c));
          const fi2 = FACE_OF_NORMAL[n2.join(',')];
          const face2 = FACES[fi2];
          const right2 = cross(FACE_VEC[face2].up, FACE_VEC[face2].n);
          const c2 = 1 + dot(o2, right2);
          const r2 = 1 - dot(o2, FACE_VEC[face2].up);
          perm[9 * fi2 + 3 * r2 + c2] = src;
        }
      }
      // faceMap[fi] = index of the face whose normal is M applied to face fi's normal.
      const faceMap = new Array(6);
      for (let fi = 0; fi < 6; fi++) {
        const n2 = matVec(M, FACE_NORMALS[fi]);
        faceMap[fi] = FACE_OF_NORMAL[n2.join(',')];
      }
      views.push({ axis, twist, perm, faceMap });
    }
  }
  return views;
}
// Rotate a move's face through the view's face map (conjugation by R:
// a turn of face f becomes a turn of face faceMap[f], same power).
function rotateMove(m, view) {
  return view.faceMap[(m / 3) | 0] * 3 + (m % 3);
}
function rotateMoves(moves, view) { return moves.map((m) => rotateMove(m, view)); }
function rotateFacelets(str, view) {
  const out = new Array(54);
  for (let i = 0; i < 54; i++) out[i] = str[view.perm[i]];
  return out.join('');
}
function unrotateMove(m, view) {
  // Move m acts on face FACES[face] in the rotated frame; that face came
  // from face invFace in the original frame. Find invFace: faceMap[invFace] = face.
  const face = (m / 3) | 0;
  let inv = -1;
  for (let k = 0; k < 6; k++) if (view.faceMap[k] === face) { inv = k; break; }
  return inv * 3 + (m % 3);
}
function unrotateMoves(moves, view) { return moves.map((m) => unrotateMove(m, view)); }

// Kociemba-style coordinates + move tables + pruning tables, all derived here
// from the cubie model (cube.mjs) by my own BFS/encode code. Nothing is copied
// from any solver library: every table is generated at runtime from scratch.

// ---------- combinatorial helpers ----------
const C = [];
for (let n = 0; n <= 12; n++) {
  C[n] = [];
  for (let k = 0; k <= 4; k++) C[n][k] = k === 0 ? 1 : k > n ? 0 : C[n - 1][k - 1] + C[n - 1][k];
}
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];

// ---------- coordinate encode / decode ----------
// twist: corner orientations co[0..6] base-3 (co[7] is determined).
function twistOf(s) {
  let t = 0;
  for (let i = 6; i >= 0; i--) t = t * 3 + s.co[i];
  return t;
}
function twistToCo(t) {
  const co = [0, 0, 0, 0, 0, 0, 0, 0];
  let sum = 0;
  for (let i = 0; i < 7; i++) { co[i] = t % 3; t = (t / 3) | 0; sum += co[i]; }
  co[7] = (3 - (sum % 3)) % 3;
  return co;
}
// flip: edge orientations eo[0..10] base-2.
function flipOf(s) {
  let t = 0;
  for (let i = 10; i >= 0; i--) t = t * 2 + s.eo[i];
  return t;
}
function flipToEo(t) {
  const eo = new Array(12).fill(0);
  let sum = 0;
  for (let i = 0; i < 11; i++) { eo[i] = t % 2; t = (t / 2) | 0; sum += eo[i]; }
  eo[11] = sum % 2;
  return eo;
}
// slice (UDSlice): positions of the 4 middle edges (ep values 8..11) among 12.
// Combinatorial index, flipped so the solved cube (middle edges in the
// middle positions 8..11) is 0: G1 is exactly slice == 0.
function sliceOf(s) {
  let idx = 0, k = 4;
  for (let p = 11; p >= 0; p--) {
    if (s.ep[p] >= 8) { idx += C[p][k]; k--; if (k === 0) break; }
  }
  return 494 - idx;
}
function sliceToMid(idx) {
  let raw = 494 - idx;
  const mid = new Array(12).fill(0);
  let k = 4;
  for (let p = 11; p >= 0 && k > 0; p--) {
    if (raw >= C[p][k]) { raw -= C[p][k]; mid[p] = 1; k--; }
  }
  return mid;
}
// Lehmer code (factorial number system) for a permutation of 0..n-1.
function permToIndex(p) {
  let idx = 0;
  for (let i = 0; i < p.length; i++) {
    let c = 0;
    for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) c++;
    idx += c * FACT[p.length - 1 - i];
  }
  return idx;
}
function indexToPerm(idx, n) {
  const pool = [];
  for (let i = 0; i < n; i++) pool.push(i);
  const p = new Array(n);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const q = (idx / f) | 0;
    idx -= q * f;
    p[i] = pool.splice(q, 1)[0];
  }
  return p;
}
function cornerPermOf(s) { return permToIndex(s.cp); }
function edgePermUDOf(s) {
  const p = [];
  for (let i = 0; i < 8; i++) p.push(s.ep[i]);
  return permToIndex(p);
}
function frToBrOf(s) {
  const p = [];
  for (let i = 8; i < 12; i++) p.push(s.ep[i] - 8);
  return permToIndex(p);
}

// ---------- move tables ----------
// Move number m: face = m/3|0 (U=0,R=1,F=2,D=3,L=4,B=5), power = m%3.
// G1 moves (phase 2): U,U2,U',R2,F2,D,D2,D',L2,B2.
const G1_MOVES = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];

function buildMoveTable(n, decode, encode) {
  // Direct permutation composition on the decoded fragment: no cubie objects.
  const tab = new Uint16Array(n * 18);
  for (let i = 0; i < n; i++) {
    const base = decode(i);
    for (let m = 0; m < 18; m++) {
      const mv = BASIC[(m / 3) | 0];
      const times = (m % 3) + 1;
      let cur = base;
      for (let k = 0; k < times; k++) cur = applyBasic(cur, mv);
      tab[i * 18 + m] = encode(cur);
    }
  }
  return tab;
}
// One BASIC face turn applied to a fragment {cp, co, ep, eo} (any subset may
// be present); returns a fresh fragment.
function applyBasic(s, mv) {
  const o = {};
  if (s.cp) { o.cp = new Array(8); for (let to = 0; to < 8; to++) o.cp[to] = s.cp[mv.cp[to]]; }
  if (s.co) { o.co = new Array(8); for (let to = 0; to < 8; to++) o.co[to] = (s.co[mv.cp[to]] + mv.co[to]) % 3; }
  if (s.ep) { o.ep = new Array(12); for (let to = 0; to < 12; to++) o.ep[to] = s.ep[mv.ep[to]]; }
  if (s.eo) { o.eo = new Array(12); for (let to = 0; to < 12; to++) o.eo[to] = (s.eo[mv.ep[to]] + mv.eo[to]) % 2; }
  return o;
}
const ID8 = [0, 1, 2, 3, 4, 5, 6, 7];
const ID12 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const Z8 = [0, 0, 0, 0, 0, 0, 0, 0];
const Z12 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

function buildMoveTables() {
  const twistMove = buildMoveTable(2187,
    (i) => ({ cp: ID8.slice(), co: twistToCo(i), ep: ID12.slice(), eo: Z12.slice() }),
    (c) => twistOf(c));
  const flipMove = buildMoveTable(2048,
    (i) => ({ cp: ID8.slice(), co: Z8.slice(), ep: ID12.slice(), eo: flipToEo(i) }),
    (c) => flipOf(c));
  const sliceMove = buildMoveTable(495,
    (i) => {
      const mid = sliceToMid(i);
      const ep = new Array(12);
      let a = 0, b = 8;
      for (let p = 0; p < 12; p++) ep[p] = mid[p] ? b++ : a++;
      return { cp: ID8.slice(), co: Z8.slice(), ep, eo: Z12.slice() };
    },
    (c) => sliceOf(c));
  // Phase-2 tables restricted to the 10 G1 moves, by direct composition.
  // G1 preserves the U/D-vs-middle edge partition, so these are clean perms.
  const cornerPermMove = new Uint16Array(40320 * 10);
  const edgePermUDMove = new Uint16Array(40320 * 10);
  const frToBrMove = new Uint8Array(24 * 10);
  for (let i = 0; i < 40320; i++) {
    const cp = indexToPerm(i, 8);
    const epFull = indexToPerm(i, 8).concat([8, 9, 10, 11]); // U/D edges + middle edges in place
    for (let g = 0; g < 10; g++) {
      const m = G1_MOVES[g];
      const mv = BASIC[(m / 3) | 0];
      const times = (m % 3) + 1;
      let c1 = cp, c2 = epFull;
      for (let k = 0; k < times; k++) {
        const n1 = new Array(8), n2 = new Array(12);
        for (let to = 0; to < 8; to++) n1[to] = c1[mv.cp[to]];
        for (let to = 0; to < 12; to++) n2[to] = c2[mv.ep[to]];
        c1 = n1; c2 = n2;
      }
      cornerPermMove[i * 10 + g] = permToIndex(c1);
      edgePermUDMove[i * 10 + g] = permToIndex(c2.slice(0, 8));
    }
  }
  for (let i = 0; i < 24; i++) {
    const p = indexToPerm(i, 4);
    const epFull = [0, 1, 2, 3, 4, 5, 6, 7].concat(p.map((x) => x + 8));
    for (let g = 0; g < 10; g++) {
      const m = G1_MOVES[g];
      const mv = BASIC[(m / 3) | 0];
      const times = (m % 3) + 1;
      let cur = epFull;
      for (let k = 0; k < times; k++) {
        const n = new Array(12);
        for (let to = 0; to < 12; to++) n[to] = cur[mv.ep[to]];
        cur = n;
      }
      frToBrMove[i * 10 + g] = permToIndex(cur.slice(8).map((x) => x - 8));
    }
  }
  return { twistMove, flipMove, sliceMove, cornerPermMove, edgePermUDMove, frToBrMove };
}

// ---------- pruning tables (BFS from solved) ----------
// dist over (a, b) pairs: index a * NB + b. Unreached stays -1.
function bfsPrune(na, nb, moveA, moveB, moves) {
  const dist = new Int8Array(na * nb).fill(-1);
  const q = new Int32Array(na * nb);
  let head = 0, tail = 0;
  dist[0] = 0;
  q[tail++] = 0;
  let maxd = 0;
  while (head < tail) {
    const cur = q[head++];
    const d = dist[cur];
    const a = (cur / nb) | 0, b = cur % nb;
    for (let mi = 0; mi < moves.length; mi++) {
      const mv = moves[mi];
      const na2 = moveA[a * 18 + mv];
      const nb2 = moveB[b * 18 + mv];
      const nxt = na2 * nb + nb2;
      if (dist[nxt] < 0) { dist[nxt] = d + 1; if (d + 1 > maxd) maxd = d + 1; q[tail++] = nxt; }
    }
  }
  return { dist, maxd, reached: tail };
}
// G1-only BFS: move tables indexed [i*10+g].
function bfsPruneG1(na, nb, moveA10, moveB10) {
  const dist = new Int8Array(na * nb).fill(-1);
  const q = new Int32Array(na * nb);
  let head = 0, tail = 0;
  dist[0] = 0;
  q[tail++] = 0;
  let maxd = 0;
  while (head < tail) {
    const cur = q[head++];
    const d = dist[cur];
    const a = (cur / nb) | 0, b = cur % nb;
    for (let g = 0; g < 10; g++) {
      const nxt = moveA10[a * 10 + g] * nb + moveB10[b * 10 + g];
      if (dist[nxt] < 0) { dist[nxt] = d + 1; if (d + 1 > maxd) maxd = d + 1; q[tail++] = nxt; }
    }
  }
  return { dist, maxd, reached: tail };
}

function buildPruningTables(mt) {
  const ALL18 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
  // Phase 1: (slice, flip) and (slice, twist).
  const sliceFlip = bfsPrune(495, 2048, mt.sliceMove, mt.flipMove, ALL18);
  const sliceTwist = bfsPrune(495, 2187, mt.sliceMove, mt.twistMove, ALL18);
  // Phase 2: (cornerPerm, frToBr) and (edgePermUD, frToBr) over G1 moves.
  const cornerFR = bfsPruneG1(40320, 24, mt.cornerPermMove, mt.frToBrMove);
  const edgeFR = bfsPruneG1(40320, 24, mt.edgePermUDMove, mt.frToBrMove);
  return { sliceFlip, sliceTwist, cornerFR, edgeFR };
}

// Two-phase solver (Kociemba's algorithm, my own implementation) + driver that
// tries the original cube, its inverse and 6 whole-cube orientations, all
// under deterministic node budgets (never the wall clock: the harness forbids
// clock-based variation, and two runs must write identical bytes).

const ALL_MOVES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
const REV_MOVES = [...ALL_MOVES].reverse();
const MAX_P1 = 12;
// G1 move index -> inverse G1 move index (U<->U', D<->D', halves self-inverse).
const INV_G1 = [2, 1, 0, 3, 4, 7, 6, 5, 8, 9];
// Meet-in-the-middle table depth for phase 2 (states within this many G1
// moves of solved, with their shortest sequence).
const MEET_DEPTH = 7;

class Solver {
  constructor() {
    const t0 = Date.now();
    this.mt = buildMoveTables();
    this.pt = buildPruningTables(this.mt);
    this.g1meet = this.buildMeetTable();
    this.rotations = buildRotations();
    this.initMs = Date.now() - t0;
  }

  // BFS from solved over G1 moves to depth MEET_DEPTH: key (cp,ep,fb) ->
  // packed shortest sequence (base-10 code * 8 + length). A shortest path
  // never repeats a face consecutively, so same-face moves are pruned.
  buildMeetTable() {
    const { cornerPermMove, edgePermUDMove, frToBrMove } = this.mt;
    const table = new Map();
    const keyOf = (cp, ep, fb) => (cp * 40320 + ep) * 24 + fb;
    table.set(0, 0); // solved, empty sequence
    let frontier = [[0, 0, 0, 0]]; // cp, ep, fb, code
    for (let depth = 0; depth < MEET_DEPTH; depth++) {
      const next = [];
      for (const [cp, ep, fb, code] of frontier) {
        for (let g = 0; g < 10; g++) {
          const cp2 = cornerPermMove[cp * 10 + g];
          const ep2 = edgePermUDMove[ep * 10 + g];
          const fb2 = frToBrMove[fb * 10 + g];
          const key = keyOf(cp2, ep2, fb2);
          if (!table.has(key)) {
            table.set(key, (code * 10 + g) * 8 + (depth + 1));
            next.push([cp2, ep2, fb2, code * 10 + g]);
          }
        }
      }
      frontier = next;
    }
    return table;
  }
  // Decode a packed meet-table value to the move list (G1 move numbers)
  // that takes the state back to solved (inverse of the stored sequence).
  meetToSolved(value) {
    const len = value % 8;
    let code = (value / 8) | 0;
    const seq = new Array(len);
    for (let i = len - 1; i >= 0; i--) { seq[i] = code % 10; code = (code / 10) | 0; }
    const out = new Array(len);
    for (let i = 0; i < len; i++) out[i] = G1_MOVES[INV_G1[seq[len - 1 - i]]];
    return out;
  }

  h1(tw, fl, sl) {
    const a = this.pt.sliceFlip.dist[sl * 2048 + fl];
    const b = this.pt.sliceTwist.dist[sl * 2187 + tw];
    return a > b ? a : b;
  }
  h2(cp, ep, fb) {
    const a = this.pt.cornerFR.dist[cp * 24 + fb];
    const b = this.pt.edgeFR.dist[ep * 24 + fb];
    return a > b ? a : b;
  }

  // Phase-2 search with meet-in-the-middle: DFS from the G1 state to depth
  // (lim - MEET_DEPTH), looking up the remainder in the meet table (states
  // within MEET_DEPTH of solved). Complete for solutions of length <= lim:
  // any such solution's first (len - MEET_DEPTH) moves land on a state the
  // table covers. `callBudget` caps the nodes this call may spend: a bad
  // phase-1 solution must not eat the whole job budget. `dfsCap` caps the
  // DFS depth (a shallow DFS + table lookup only finds short completions,
  // which is what minimises the total). Returns the shortest move list
  // found, or null.
  solvePhase2(cp0, ep0, fb0, limit, cap, ctr, callBudget, dfsCap) {
    const { cornerPermMove, edgePermUDMove, frToBrMove } = this.mt;
    const lim = Math.min(limit, cap);
    const h0 = this.h2(cp0, ep0, fb0);
    if (h0 > lim) return null;
    const maxDfs = Math.min(Math.max(0, lim - MEET_DEPTH), dfsCap);
    const callLimit = Math.min(ctr.limit, ctr.n + callBudget);
    let best = null, bestLen = Infinity;
    const stack = new Array(20);
    const keyOf = (cp, ep, fb) => (cp * 40320 + ep) * 24 + fb;
    const dfs = (cp, ep, fb, depth, lastFace) => {
      if (ctr.aborted) return;
      if (ctr.n >= callLimit) { ctr.aborted = true; return; }
      ctr.n++;
      const w = this.g1meet.get(keyOf(cp, ep, fb));
      if (w !== undefined) {
        const total = depth + (w % 8);
        if (total < bestLen && total <= lim) {
          best = stack.slice(0, depth).concat(this.meetToSolved(w));
          bestLen = total;
        }
      }
      if (depth >= maxDfs) return;
      if (depth + 1 >= bestLen) return; // even a 1-move extension + 0 lookup can't beat best
      const h = this.h2(cp, ep, fb);
      if (depth + h > lim) return;
      if (depth + h >= bestLen) return;
      for (let g = 0; g < 10; g++) {
        const m = G1_MOVES[g];
        const face = (m / 3) | 0;
        if (face === lastFace) continue;
        stack[depth] = m;
        dfs(cornerPermMove[cp * 10 + g], edgePermUDMove[ep * 10 + g], frToBrMove[fb * 10 + g], depth + 1, face);
        if (ctr.aborted) return;
      }
    };
    dfs(cp0, ep0, fb0, 0, -1);
    // A call that hit its own cap aborts the shared counter; report it as
    // incomplete, not as a job-level abort, by clearing the flag when the
    // cap was the call's own (the caller keeps going with other attempts).
    if (ctr.aborted && ctr.n >= callLimit && ctr.n < ctr.limit) ctr.aborted = false;
    return best;
  }

  // Two-phase search on one cube state. Returns best solution (move numbers)
  // of length <= maxDepth found within nodeLimit, or null.
  solveTwoPhase(state, maxDepth, nodeLimit, moveOrder) {
    const { twistMove, flipMove, sliceMove } = this.mt;
    const ctr = { n: 0, limit: nodeLimit, aborted: false };
    const stats = { p1nodes: 0, p2nodes: 0, p2calls: 0, p1sols: 0 };
    const tw0 = twistOf(state), fl0 = flipOf(state), sl0 = sliceOf(state);
    const hStart = this.h1(tw0, fl0, sl0);
    let best = null, bestLen = Infinity;
    const p1 = new Array(MAX_P1 + 1);
    const order = moveOrder || ALL_MOVES;

    const tryPhase2 = (depth) => {
      stats.p1sols++;
      const g1 = cloneState(state);
      applyMoves(g1, p1.slice(0, depth));
      const cp0 = cornerPermOf(g1), ep0 = edgePermUDOf(g1), fb0 = frToBrOf(g1);
      const h = this.h2(cp0, ep0, fb0);
      const rem = maxDepth - depth;
      if (depth + h >= bestLen) return;
      if (h > rem) return;
      const nBefore = ctr.n;
      const sol2 = this.solvePhase2(cp0, ep0, fb0, rem, bestLen - depth - 1, ctr, 20000, 4);
      stats.p2nodes += ctr.n - nBefore;
      stats.p2calls++;
      if (sol2 !== null) {
        const total = p1.slice(0, depth).concat(sol2);
        if (total.length < bestLen) { best = total; bestLen = total.length; }
      }
    };

    const dfs1 = (tw, fl, sl, depth, lastFace, d1lim) => {
      if (ctr.aborted) return;
      if (ctr.n >= ctr.limit) { ctr.aborted = true; return; }
      ctr.n++;
      stats.p1nodes++;
      const h = this.h1(tw, fl, sl);
      if (h === 0) { tryPhase2(depth); return; }
      if (depth === d1lim) return;
      if (depth + h > d1lim) return;
      if (depth + h >= bestLen) return;
      for (let oi = 0; oi < 18; oi++) {
        const m = order[oi];
        const face = (m / 3) | 0;
        if (face === lastFace) continue;
        p1[depth] = m;
        dfs1(twistMove[tw * 18 + m], flipMove[fl * 18 + m], sliceMove[sl * 18 + m], depth + 1, face, d1lim);
        if (ctr.aborted) return;
      }
    };

    const d1max = Math.min(MAX_P1, maxDepth);
    for (let d1lim = hStart; d1lim <= d1max; d1lim++) {
      dfs1(tw0, fl0, sl0, 0, -1, d1lim);
      if (ctr.aborted) break;
      // A solution of length <= d1lim + 0 cannot exist below this d1lim if
      // bestLen is already <= d1lim + (smallest possible phase 2); the
      // depth+h>=bestLen prune inside dfs1 already handles the rest.
      if (bestLen <= d1lim + 1) break;
    }
    return { moves: best, nodes: ctr.n, aborted: ctr.aborted, stats };
  }

  // Full driver for one cube: original + inverse + 6 orientations, each with
  // its own node budget, keeping the shortest solution (mapped back).
  // nodeBudgetTotal caps the sum of all attempts. Returns {moves, nodes, log}.
  solveCube(state, nodeBudgetTotal) {
    const log = [];
    let best = null, bestLen = Infinity, spent = 0;
    const consider = (moves, tag) => {
      if (moves && moves.length < bestLen) { best = moves; bestLen = moves.length; log.push(tag + ':' + moves.length); }
    };
    const runJob = (st, maxDepth, budget, mapBack, tag, moveOrder) => {
      if (spent >= nodeBudgetTotal || bestLen <= 15) return;
      const b = Math.min(budget, nodeBudgetTotal - spent);
      const r = this.solveTwoPhase(st, maxDepth, b, moveOrder || ALL_MOVES);
      spent += r.nodes;
      if (r.moves) consider(mapBack ? mapBack(r.moves) : r.moves, tag);
      log.push(tag + ' nodes=' + r.nodes + (r.aborted ? ' ABORT' : ''));
    };
    // 1. original, maxDepth 22
    runJob(state, 22, 15000000, null, 'orig22');
    // 2. inverse cube (solve the inverse, invert the solution back)
    const inv = invertState(state);
    runJob(inv, 22, 15000000, (mv) => invertMoves(mv), 'inv22');
    // 3. original with reversed move order (different DFS branch = different solutions)
    if (bestLen > 19 && spent < nodeBudgetTotal) {
      runJob(state, 22, nodeBudgetTotal - spent, null, 'orig22rev', REV_MOVES);
    }
    // 4. inverse with reversed move order, only if still long and budget remains
    if (bestLen > 19 && spent < nodeBudgetTotal) {
      runJob(inv, 22, nodeBudgetTotal - spent, (mv) => invertMoves(mv), 'inv22rev', REV_MOVES);
    }
    return { moves: best, nodes: spent, log };
  }
}

function movesToString(moves) { return moves.map(moveName).join(' '); }


const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const solver = new Solver();
for (const id of readdirSync(I).sort()) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const st = fromFacelets(facelets);
  let text = '\n';
  if (st) {
    const r = solver.solveCube(st, 45000000);
    if (r.moves) text = movesToString(r.moves) + '\n';
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), text);
}
