// A tiny, self-contained board model for static analysis (attack maps, SEE, motifs).
// chess.js handles legality; this handles "what attacks what" quickly and transparently.

export type Color = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export interface Piece {
  type: PieceType;
  color: Color;
}
export type Board = (Piece | null)[]; // index 0 = a1, 7 = h1, 56 = a8

export const VALUE: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
export const NAME: Record<PieceType, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

export const opp = (c: Color): Color => (c === 'w' ? 'b' : 'w');
export const sqName = (i: number) => 'abcdefgh'[i % 8] + String(Math.floor(i / 8) + 1);
export const sqIndex = (s: string) => s.charCodeAt(0) - 97 + (Number(s[1]) - 1) * 8;
export const file = (i: number) => i % 8;
export const rank = (i: number) => Math.floor(i / 8);

export function fromFen(fen: string): Board {
  const b: Board = new Array(64).fill(null);
  const rows = fen.split(' ')[0].split('/');
  rows.forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else {
        const color: Color = ch === ch.toUpperCase() ? 'w' : 'b';
        b[(7 - r) * 8 + f] = { type: ch.toLowerCase() as PieceType, color };
        f++;
      }
    }
  });
  return b;
}

const KNIGHT = [
  [1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2],
];
const KING = [
  [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1],
];
export const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];
export const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

function step(i: number, df: number, dr: number): number {
  const f = file(i) + df;
  const r = rank(i) + dr;
  return f < 0 || f > 7 || r < 0 || r > 7 ? -1 : r * 8 + f;
}

export function rayDirs(t: PieceType): number[][] {
  if (t === 'b') return DIAG;
  if (t === 'r') return ORTHO;
  if (t === 'q') return [...ORTHO, ...DIAG];
  return [];
}

/** Squares attacked by the piece standing on `from`. */
export function attacksFrom(b: Board, from: number): number[] {
  const p = b[from];
  if (!p) return [];
  const out: number[] = [];
  if (p.type === 'p') {
    const dr = p.color === 'w' ? 1 : -1;
    for (const df of [-1, 1]) {
      const s = step(from, df, dr);
      if (s >= 0) out.push(s);
    }
  } else if (p.type === 'n' || p.type === 'k') {
    for (const [df, dr] of p.type === 'n' ? KNIGHT : KING) {
      const s = step(from, df, dr);
      if (s >= 0) out.push(s);
    }
  } else {
    for (const [df, dr] of rayDirs(p.type)) {
      let s = step(from, df, dr);
      while (s >= 0) {
        out.push(s);
        if (b[s]) break;
        s = step(s, df, dr);
      }
    }
  }
  return out;
}

/** All squares of `color` pieces attacking `target`. */
export function attackersOf(b: Board, target: number, color: Color): number[] {
  const out: number[] = [];
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (p && p.color === color && attacksFrom(b, i).includes(target)) out.push(i);
  }
  return out;
}

export function kingSquare(b: Board, c: Color): number {
  return b.findIndex((p) => p?.type === 'k' && p.color === c);
}

export function inCheck(b: Board, c: Color): boolean {
  const k = kingSquare(b, c);
  return k >= 0 && attackersOf(b, k, opp(c)).length > 0;
}

/** Apply a UCI move without legality checks (handles castling, promotion, en passant). */
export function applyUci(b: Board, uci: string): Board {
  const nb = b.slice();
  const from = sqIndex(uci.slice(0, 2));
  const to = sqIndex(uci.slice(2, 4));
  const p = nb[from];
  if (!p) return nb;
  // en passant: pawn moves diagonally onto an empty square
  if (p.type === 'p' && file(from) !== file(to) && !nb[to]) nb[rank(from) * 8 + file(to)] = null;
  // castling: king moves two files
  if (p.type === 'k' && Math.abs(file(from) - file(to)) === 2) {
    const r = rank(from) * 8;
    if (file(to) === 6) {
      nb[r + 5] = nb[r + 7];
      nb[r + 7] = null;
    } else {
      nb[r + 3] = nb[r + 0];
      nb[r + 0] = null;
    }
  }
  nb[to] = uci.length > 4 ? { type: uci[4] as PieceType, color: p.color } : p;
  nb[from] = null;
  return nb;
}

function leastValuableAttacker(b: Board, sq: number, color: Color): number {
  let best = -1;
  for (const a of attackersOf(b, sq, color)) {
    if (best < 0 || VALUE[b[a]!.type] < VALUE[b[best]!.type]) best = a;
  }
  return best;
}

/**
 * Static Exchange Evaluation: material `side` can win by starting a capture
 * sequence on `sq` (both sides always recapture with the cheapest piece and may stop).
 * Returns >= 0; 0 means "no profitable capture".
 */
export function seeGain(b: Board, sq: number, side: Color): number {
  const target = b[sq];
  if (!target || target.color === side) return 0;
  const from = leastValuableAttacker(b, sq, side);
  if (from < 0) return 0;
  return Math.max(0, seeCapture(b, from, sq));
}

/** Net material for the side making the capture from->sq, after best recaptures. */
export function seeCapture(b: Board, from: number, sq: number): number {
  const target = b[sq];
  const mover = b[from];
  if (!mover) return 0;
  const captured = target ? (target.type === 'k' ? 100 : VALUE[target.type]) : 0;
  const nb = b.slice();
  nb[sq] = mover.type === 'p' && (rank(sq) === 0 || rank(sq) === 7) ? { type: 'q', color: mover.color } : mover;
  nb[from] = null;
  const other = opp(mover.color);
  const reply = leastValuableAttacker(nb, sq, other);
  if (reply < 0) return captured;
  // a king may not recapture into a defended square
  if (nb[reply]!.type === 'k' && attackersOf(nb, sq, mover.color).length > 0) return captured;
  return captured - Math.max(0, seeCapture(nb, reply, sq));
}

/** Pieces of `color` that the opponent can win by exchange right now. */
export function hangingPieces(b: Board, color: Color): { sq: number; gain: number }[] {
  const out: { sq: number; gain: number }[] = [];
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (!p || p.color !== color || p.type === 'k') continue;
    const gain = seeGain(b, i, opp(color));
    if (gain > 0) out.push({ sq: i, gain });
  }
  return out.sort((a, b2) => b2.gain - a.gain);
}

export function material(b: Board, c: Color): number {
  return b.reduce((s, p) => (p && p.color === c && p.type !== 'k' ? s + VALUE[p.type] : s), 0);
}

export function nonPawnMaterial(b: Board): number {
  return b.reduce((s, p) => (p && p.type !== 'k' && p.type !== 'p' ? s + VALUE[p.type] : s), 0);
}

export function pieceCounts(b: Board, c: Color): Record<PieceType, number> {
  const out: Record<PieceType, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };
  for (const p of b) if (p && p.color === c) out[p.type]++;
  return out;
}
