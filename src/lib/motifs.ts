// Deterministic detectors for tactical motifs and positional features.
import {
  type Board,
  type Color,
  type Piece,
  VALUE,
  NAME,
  opp,
  sqName,
  sqIndex,
  file,
  rank,
  attacksFrom,
  attackersOf,
  applyUci,
  kingSquare,
  inCheck,
  rayDirs,
  seeCapture,
  seeGain,
  hangingPieces,
  fromFen,
} from './board';

export type MotifKind =
  | 'fork'
  | 'double_attack'
  | 'pin'
  | 'skewer'
  | 'discovered'
  | 'double_check'
  | 'hanging_capture'
  | 'removes_defender'
  | 'promotion'
  | 'back_rank';

export interface Motif {
  kind: MotifKind;
  piece: Piece; // the piece doing it
  square: string; // where that piece stands
  targets: { piece: Piece; square: string }[];
  text: string; // human description, continues "<move> ..."
  short: string; // headline fragment, e.g. "a fork" / "wins the knight"
}

const label = (p: Piece, sq: number | string) =>
  `${NAME[p.type]} on ${typeof sq === 'number' ? sqName(sq) : sq}`;

function list(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** Pin / skewer relations created by sliders of `side` (keyed for before/after comparison). */
function lineRelations(b: Board, side: Color) {
  const rels: { kind: 'pin' | 'skewer'; from: number; front: number; back: number; key: string }[] = [];
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (!p || p.color !== side || !['b', 'r', 'q'].includes(p.type)) continue;
    for (const [df, dr] of rayDirs(p.type)) {
      let f = file(i) + df;
      let r = rank(i) + dr;
      let front = -1;
      while (f >= 0 && f < 8 && r >= 0 && r < 8) {
        const s = r * 8 + f;
        const q = b[s];
        if (q) {
          if (front < 0) {
            if (q.color === side) break;
            front = s;
          } else {
            if (q.color !== side) {
              const frontP = b[front]!;
              const fv = VALUE[frontP.type];
              const bv = VALUE[q.type];
              // pin: a real piece (not a pawn) shielding something more valuable
              if (bv > fv && frontP.type !== 'p' && (q.type === 'k' || bv > VALUE[p.type])) {
                rels.push({ kind: 'pin', from: i, front, back: s, key: `pin${i}-${front}-${s}` });
              } else if (
                fv > bv &&
                (frontP.type === 'k' || fv > VALUE[p.type]) &&
                (frontP.type === 'k' || frontP.type === 'q' || frontP.type === 'r')
              ) {
                // skewer only counts if the piece behind can actually be won once the front one moves
                const moved = b.slice();
                moved[front] = null;
                if (seeCapture(moved, i, s) > 0) rels.push({ kind: 'skewer', from: i, front, back: s, key: `sk${i}-${front}-${s}` });
              }
            }
            break;
          }
        }
        f += df;
        r += dr;
      }
    }
  }
  return rels;
}

/**
 * What tactical ideas does the move `uci` (played from `before`) create?
 * Looks only at the position right after the move.
 */
export function motifsOfMove(before: Board, uci: string): Motif[] {
  const from = sqIndex(uci.slice(0, 2));
  const to = sqIndex(uci.slice(2, 4));
  const mover = before[from];
  if (!mover) return [];
  const side = mover.color;
  const enemy = opp(side);
  const after = applyUci(before, uci);
  const piece = after[to]!;
  const out: Motif[] = [];

  // Winning a piece that wasn't protected enough
  const victim = before[to];
  if (victim && victim.color === enemy) {
    const net = seeCapture(before, from, to);
    if (net > 0 && net >= VALUE[victim.type] - 0.5 && attackersOf(before, to, enemy).length === 0) {
      out.push({
        kind: 'hanging_capture',
        piece,
        square: sqName(to),
        targets: [{ piece: victim, square: sqName(to) }],
        text: `wins the undefended ${label(victim, to)}`,
        short: `wins the ${NAME[victim.type]}`,
      });
    } else if (net > 0) {
      out.push({
        kind: 'hanging_capture',
        piece,
        square: sqName(to),
        targets: [{ piece: victim, square: sqName(to) }],
        text: `wins material on ${sqName(to)}: the ${NAME[victim.type]} was attacked more times than it was defended`,
        short: `wins material on ${sqName(to)}`,
      });
    }
  }

  // Checks
  const enemyKing = kingSquare(after, enemy);
  const checkers = enemyKing >= 0 ? attackersOf(after, enemyKing, side) : [];
  if (checkers.length >= 2) {
    out.push({
      kind: 'double_check',
      piece,
      square: sqName(to),
      targets: [{ piece: after[enemyKing]!, square: sqName(enemyKing) }],
      text: 'gives a double check: the king must move, nothing can block or capture both checkers',
      short: 'a double check',
    });
  }

  // Fork: the moved piece hits two or more valuable/undefended targets,
  // and it can't simply be taken for free.
  const takers = attackersOf(after, to, enemy);
  const moverLostCheaply =
    takers.length > 0 &&
    (attackersOf(after, to, side).length === 0 || takers.some((t) => VALUE[after[t]!.type] < VALUE[piece.type]));
  const forkTargets = attacksFrom(after, to)
    .filter((s) => after[s] && after[s]!.color === enemy)
    .filter((s) => {
      const t = after[s]!;
      if (t.type === 'k') return true;
      if (VALUE[t.type] > VALUE[piece.type]) return true;
      return t.type !== 'p' && attackersOf(after, s, enemy).length === 0;
    });
  const givesCheck = forkTargets.some((s) => after[s]!.type === 'k');
  if (forkTargets.length >= 2 && (!moverLostCheaply || givesCheck)) {
    const names = forkTargets.map((s) => label(after[s]!, s));
    out.push({
      kind: 'fork',
      piece,
      square: sqName(to),
      targets: forkTargets.map((s) => ({ piece: after[s]!, square: sqName(s) })),
      text: `forks the ${list(names)} with the ${NAME[piece.type]}`,
      short: `a ${NAME[piece.type]} fork`,
    });
  }

  // Double attack (incl. batteries): two or more enemy units become winnable at once.
  if (!out.some((m) => m.kind === 'fork')) {
    const before2 = new Set(hangingPieces(before, enemy).map((h) => h.sq));
    const fresh = hangingPieces(after, enemy).filter((h) => !before2.has(h.sq));
    const moverSafe = seeGain(after, to, enemy) === 0;
    if (fresh.length >= 2 && moverSafe) {
      out.push({
        kind: 'double_attack',
        piece,
        square: sqName(to),
        targets: fresh.map((h) => ({ piece: after[h.sq]!, square: sqName(h.sq) })),
        text: `creates a double attack: the ${list(fresh.map((h) => label(after[h.sq]!, h.sq)))} are both under fire, and only one can be saved`,
        short: 'a double attack',
      });
    }
  }

  // Discovered attack: another of our sliders now hits something it didn't before.
  for (let i = 0; i < 64; i++) {
    const s = after[i];
    if (!s || s.color !== side || i === to || !['b', 'r', 'q'].includes(s.type)) continue;
    const beforeHits = new Set(attacksFrom(before, i));
    const newHits = attacksFrom(after, i).filter(
      (t) =>
        !beforeHits.has(t) &&
        after[t] &&
        after[t]!.color === enemy &&
        (after[t]!.type === 'k' || VALUE[after[t]!.type] > VALUE[s.type] || attackersOf(after, t, enemy).length === 0) &&
        after[t]!.type !== 'p',
    );
    if (newHits.length) {
      const isCheck = newHits.some((t) => after[t]!.type === 'k');
      out.push({
        kind: 'discovered',
        piece: s,
        square: sqName(i),
        targets: newHits.map((t) => ({ piece: after[t]!, square: sqName(t) })),
        text: isCheck
          ? `uncovers a discovered check from the ${label(s, i)}`
          : `uncovers a discovered attack: the ${label(s, i)} now hits the ${list(newHits.map((t) => label(after[t]!, t)))}`,
        short: isCheck ? 'a discovered check' : 'a discovered attack',
      });
    }
  }

  // New pins and skewers
  const oldRel = new Set(lineRelations(before, side).map((r) => r.key));
  for (const r of lineRelations(after, side)) {
    if (oldRel.has(r.key)) continue;
    const front = after[r.front]!;
    const back = after[r.back]!;
    out.push({
      kind: r.kind,
      piece: after[r.from]!,
      square: sqName(r.from),
      targets: [
        { piece: front, square: sqName(r.front) },
        { piece: back, square: sqName(r.back) },
      ],
      text:
        r.kind === 'pin'
          ? back.type === 'k'
            ? `pins the ${label(front, r.front)} to the king: it is not allowed to move`
            : `pins the ${label(front, r.front)} to the ${label(back, r.back)} behind it`
          : `skewers the ${label(front, r.front)}: once it steps aside, the ${label(back, r.back)} behind it falls`,
      short: r.kind === 'pin' ? 'a pin' : 'a skewer',
    });
  }

  // Removing the defender: a capture that leaves another enemy piece hanging
  if (victim && victim.color === enemy) {
    const wasHanging = new Set(hangingPieces(before, enemy).map((h) => h.sq));
    const guarded = new Set(attacksFrom(before, to)); // squares the captured piece was defending
    const nowHanging = hangingPieces(after, enemy).filter(
      (h) => !wasHanging.has(h.sq) && h.sq !== to && guarded.has(h.sq),
    );
    if (nowHanging.length) {
      const h = nowHanging[0];
      out.push({
        kind: 'removes_defender',
        piece,
        square: sqName(to),
        targets: [{ piece: after[h.sq]!, square: sqName(h.sq) }],
        text: `removes the defender: the ${NAME[victim.type]} on ${sqName(to)} was guarding the ${label(after[h.sq]!, h.sq)}`,
        short: 'removes the defender',
      });
    }
  }

  if (uci.length > 4) {
    out.push({
      kind: 'promotion',
      piece,
      square: sqName(to),
      targets: [],
      text: `promotes the pawn to a ${NAME[uci[4] as keyof typeof NAME]}`,
      short: 'promotes',
    });
  }
  return out;
}

/** Back-rank weakness: the king is stuck on its first rank behind its own pawns. */
export function backRankWeak(b: Board, c: Color): boolean {
  const k = kingSquare(b, c);
  if (k < 0) return false;
  const home = c === 'w' ? 0 : 7;
  if (rank(k) !== home) return false;
  const fwd = c === 'w' ? 1 : -1;
  for (const df of [-1, 0, 1]) {
    const f = file(k) + df;
    if (f < 0 || f > 7) continue;
    const s = (home + fwd) * 8 + f;
    const p = b[s];
    if (!p || p.color !== c) {
      if (attackersOf(b, s, opp(c)).length === 0) return false;
    }
  }
  return true;
}

// ---------------- Positional features ----------------

export interface Features {
  material: number;
  isolated: string[];
  doubled: string[];
  passed: string[];
  shelter: number; // own pawns in front of the king (0–3)
  openFilesNearKing: number;
  kingAttackers: number; // enemy pieces attacking squares around the king
  mobility: number; // squares attacked by pieces (not pawns)
  undeveloped: number; // minor pieces still on their starting squares
  castled: boolean;
  kingInCenter: boolean;
  bishopPair: boolean;
  rooksOnOpenFiles: number;
  centerControl: number;
  inCheck: boolean;
}

const pawnsOnFile = (b: Board, c: Color, f: number) => {
  const out: number[] = [];
  for (let r = 0; r < 8; r++) {
    const p = b[r * 8 + f];
    if (p && p.type === 'p' && p.color === c) out.push(r * 8 + f);
  }
  return out;
};

export function features(b: Board, c: Color): Features {
  const enemy = opp(c);
  const isolated: string[] = [];
  const doubled: string[] = [];
  const passed: string[] = [];
  for (let f = 0; f < 8; f++) {
    const mine = pawnsOnFile(b, c, f);
    if (!mine.length) continue;
    const neighbours = [f - 1, f + 1].filter((x) => x >= 0 && x < 8).flatMap((x) => pawnsOnFile(b, c, x));
    if (!neighbours.length) isolated.push(...mine.map(sqName));
    if (mine.length > 1) doubled.push(...mine.map(sqName));
    for (const s of mine) {
      const blockers = [f - 1, f, f + 1]
        .filter((x) => x >= 0 && x < 8)
        .flatMap((x) => pawnsOnFile(b, enemy, x))
        .filter((e) => (c === 'w' ? rank(e) > rank(s) : rank(e) < rank(s)));
      if (!blockers.length) passed.push(sqName(s));
    }
  }

  const k = kingSquare(b, c);
  const fwd = c === 'w' ? 1 : -1;
  let shelter = 0;
  let openNear = 0;
  let kingAttackers = 0;
  if (k >= 0) {
    for (const df of [-1, 0, 1]) {
      const f = file(k) + df;
      if (f < 0 || f > 7) continue;
      const own = pawnsOnFile(b, c, f);
      if (own.some((s) => (rank(s) - rank(k)) * fwd > 0 && (rank(s) - rank(k)) * fwd <= 2)) shelter++;
      if (!own.length) openNear++;
    }
    const zone = new Set<number>([k]);
    for (let i = 0; i < 64; i++) if (Math.abs(file(i) - file(k)) <= 1 && Math.abs(rank(i) - rank(k)) <= 1) zone.add(i);
    for (let i = 0; i < 64; i++) {
      const p = b[i];
      if (p && p.color === enemy && p.type !== 'p' && p.type !== 'k' && attacksFrom(b, i).some((s) => zone.has(s))) kingAttackers++;
    }
  }

  let mobility = 0;
  let rooksOpen = 0;
  let center = 0;
  const centerSq = ['d4', 'e4', 'd5', 'e5'].map(sqIndex);
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (!p || p.color !== c) continue;
    const att = attacksFrom(b, i);
    center += att.filter((s) => centerSq.includes(s)).length;
    if (p.type !== 'p' && p.type !== 'k') mobility += att.filter((s) => !b[s] || b[s]!.color !== c).length;
    if (p.type === 'r' && pawnsOnFile(b, c, file(i)).length === 0) rooksOpen++;
  }

  const home = c === 'w' ? 0 : 7;
  const minorHome = c === 'w' ? ['b1', 'g1', 'c1', 'f1'] : ['b8', 'g8', 'c8', 'f8'];
  const undeveloped = minorHome.filter((s) => {
    const p = b[sqIndex(s)];
    return p && p.color === c && (p.type === 'n' || p.type === 'b');
  }).length;
  const castled = k >= 0 && rank(k) === home && (file(k) >= 6 || file(k) <= 2);
  const kingInCenter = k >= 0 && file(k) >= 3 && file(k) <= 5;
  const bishops = b.filter((p) => p && p.color === c && p.type === 'b').length;

  return {
    material: b.reduce((s, p) => (p && p.color === c && p.type !== 'k' ? s + VALUE[p.type] : s), 0),
    isolated,
    doubled,
    passed,
    shelter,
    openFilesNearKing: openNear,
    kingAttackers,
    mobility,
    undeveloped,
    castled,
    kingInCenter,
    bishopPair: bishops >= 2,
    rooksOnOpenFiles: rooksOpen,
    centerControl: center,
    inCheck: inCheck(b, c),
  };
}

export function featuresFromFen(fen: string, c: Color) {
  return features(fromFen(fen), c);
}
