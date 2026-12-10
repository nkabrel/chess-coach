// Turns engine output + static detectors into plain-language coaching.
// Everything here is deterministic: each sentence is backed by a computed fact.
import { Chess } from 'chess.js';
import type { EngineLine } from './engine';
import {
  type Board,
  type Color,
  type PieceType,
  NAME,
  VALUE,
  opp,
  sqIndex,
  sqName,
  fromFen,
  applyUci,
  attackersOf,
  seeGain,
  hangingPieces,
  pieceCounts,
} from './board';
import { motifsOfMove, backRankWeak, features, type Motif } from './motifs';

export interface Arrow {
  from: string;
  to: string;
  kind: 'played' | 'best' | 'reply' | 'threat';
}

export interface Reason {
  short: string; // for headlines: "hangs the knight"
  text: string; // full sentence
  tag: string; // for statistics and concept cards
}

export interface Explanation {
  headline: string;
  bad: Reason[];
  good: Reason[];
  bestSan: string | null;
  bestLine: string;
  replyLine: string;
  threatLine: string | null;
  winChange: string;
  tags: string[];
  arrows: Arrow[];
  highlights: { square: string; kind: 'danger' | 'target' }[];
}

export interface ExplainInput {
  fenBefore: string;
  uci: string;
  san: string;
  lines: EngineLine[];
  reply: EngineLine | null;
  threat: EngineLine | null;
  drop: number;
  winBefore: number;
  winAfter: number;
  label: string;
  onlyMove: boolean;
  missedWin: boolean;
}

// ---------- helpers ----------

/** Convert a UCI line to numbered SAN, e.g. "18...Qxd4 19.Nc3 Qb4". */
export function pvToSan(fen: string, pv: string[], max = 6): string {
  const c = new Chess(fen);
  const out: string[] = [];
  for (let i = 0; i < Math.min(max, pv.length); i++) {
    const turn = c.turn();
    const num = Number(c.fen().split(' ')[5]);
    let m;
    try {
      m = c.move({ from: pv[i].slice(0, 2), to: pv[i].slice(2, 4), promotion: pv[i][4] });
    } catch {
      break;
    }
    if (turn === 'w') out.push(`${num}.${m.san}`);
    else out.push(i === 0 ? `${num}...${m.san}` : m.san);
  }
  return out.join(' ');
}

export function uciToSan(fen: string, uci: string): string {
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
  } catch {
    return uci;
  }
}

const isCapture = (b: Board, uci: string) => {
  const from = b[sqIndex(uci.slice(0, 2))];
  const to = sqIndex(uci.slice(2, 4));
  return !!b[to] || (from?.type === 'p' && uci[0] !== uci[2]);
};

/** Material change for `side` along a line, stopping at a quiet moment (no capture pending). */
function materialAlongLine(fen: string, pv: string[], side: Color, maxPlies = 8) {
  let b = fromFen(fen);
  const start = { mine: pieceCounts(b, side), theirs: pieceCounts(b, opp(side)) };
  let settled = b;
  const n = Math.min(maxPlies, pv.length);
  for (let i = 0; i < n; i++) {
    b = applyUci(b, pv[i]);
    const nextIsCapture = i + 1 < pv.length && isCapture(b, pv[i + 1]);
    if (!nextIsCapture || i + 1 === n) settled = b;
  }
  const end = { mine: pieceCounts(settled, side), theirs: pieceCounts(settled, opp(side)) };
  const types: PieceType[] = ['q', 'r', 'b', 'n', 'p'];
  const lost: PieceType[] = [];
  const won: PieceType[] = [];
  for (const t of types) {
    for (let k = 0; k < start.mine[t] - end.mine[t]; k++) lost.push(t);
    for (let k = 0; k < start.theirs[t] - end.theirs[t]; k++) won.push(t);
    // promotions show up as "gaining" a piece; treat as winning that value
    for (let k = 0; k < end.mine[t] - start.mine[t]; k++) if (t !== 'p') won.push(t);
  }
  // cancel out like-for-like trades ("a queen and a pawn for a queen" -> "a pawn")
  for (let i = won.length - 1; i >= 0; i--) {
    const j = lost.indexOf(won[i]);
    if (j >= 0) {
      lost.splice(j, 1);
      won.splice(i, 1);
    }
  }
  const val = (xs: PieceType[]) => xs.reduce((s, t) => s + VALUE[t], 0);
  return { delta: val(won) - val(lost), lost, won };
}

const article = (t: PieceType) => (t === 'p' ? 'a pawn' : `a ${NAME[t]}`);

function countPhrase(xs: PieceType[]): string {
  const byType = new Map<PieceType, number>();
  for (const t of xs) byType.set(t, (byType.get(t) ?? 0) + 1);
  const words = ['', '', 'two', 'three', 'four'];
  return [...byType.entries()]
    .map(([t, n]) => (n === 1 ? article(t) : `${words[n] ?? n} ${NAME[t]}s`))
    .join(' and ');
}

/** "a knight", "the exchange", "a rook for a bishop" … from the receiver's point of view. */
function materialPhrase(won: PieceType[], lost: PieceType[]): string {
  const minor = (t: PieceType) => t === 'n' || t === 'b';
  if (won.length === 1 && lost.length === 1 && won[0] === 'r' && minor(lost[0])) return 'the exchange (a rook for a minor piece)';
  if (!lost.length) return countPhrase(won);
  return `${countPhrase(won)} for ${countPhrase(lost)}`;
}

const sideName = (c: Color) => (c === 'w' ? 'White' : 'Black');
const mateSign = (l: EngineLine | null, c: Color) => !!l && l.mate !== null && (c === 'w' ? l.mate > 0 : l.mate < 0);

const MOTIF_TAG: Record<string, string> = {
  fork: 'fork',
  double_attack: 'fork',
  pin: 'pin',
  skewer: 'skewer',
  discovered: 'discovered_attack',
  double_check: 'discovered_attack',
  hanging_capture: 'hanging_piece',
  removes_defender: 'removing_defender',
  promotion: 'passed_pawn',
};

// ---------- the explainer ----------

export function explainMove(inp: ExplainInput): Explanation {
  const { fenBefore, uci, san, lines } = inp;
  const before = fromFen(fenBefore);
  const S: Color = fenBefore.split(' ')[1] as Color;
  const O = opp(S);
  const after = applyUci(before, uci);
  const best = lines[0];
  const bestUci = best?.pv[0] ?? null;
  const playedBest = bestUci === uci;
  const bestSan = bestUci ? uciToSan(fenBefore, bestUci) : null;
  const bestLine = best ? pvToSan(fenBefore, best.pv, 7) : '';
  const fenAfter = (() => {
    const c = new Chess(fenBefore);
    c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return c.fen();
  })();
  const reply = inp.reply;
  const replyLine = reply ? pvToSan(fenAfter, reply.pv, 7) : '';
  const replyUci = reply?.pv[0] ?? null;
  const replySan = replyUci ? uciToSan(fenAfter, replyUci) : null;

  const bad: Reason[] = [];
  const good: Reason[] = [];
  const arrows: Arrow[] = [{ from: uci.slice(0, 2), to: uci.slice(2, 4), kind: 'played' }];
  const highlights: Explanation['highlights'] = [];
  const to = sqIndex(uci.slice(2, 4));
  const from = sqIndex(uci.slice(0, 2));
  const moved = before[from]!;
  const moverWin = (w: number) => Math.round(S === 'w' ? w : 100 - w);

  if (bestUci && !playedBest) arrows.push({ from: bestUci.slice(0, 2), to: bestUci.slice(2, 4), kind: 'best' });

  // Threat analysis (null move): what was the opponent threatening before this move?
  let threatLine: string | null = null;
  let threatMaterial = 0;
  let threatIsMate = false;
  if (inp.threat?.pv.length) {
    const parts = fenBefore.split(' ');
    parts[1] = O;
    parts[3] = '-';
    const nullFen = parts.join(' ');
    threatIsMate = mateSign(inp.threat, O);
    threatMaterial = materialAlongLine(nullFen, inp.threat.pv, O, 6).delta;
    if (threatIsMate || threatMaterial >= 2) threatLine = pvToSan(nullFen, inp.threat.pv, 4);
  }

  if (inp.drop >= 5) {
    // 1. Allows mate
    if (mateSign(reply, O)) {
      const n = Math.abs(Math.round(reply!.mate!));
      const backRank = backRankWeak(after, S);
      bad.push({
        short: `allows mate in ${n}`,
        text: `It allows a forced mate in ${n}: ${replyLine}.${backRank ? ' Your king is trapped on the back rank behind its own pawns, so a single heavy piece check is deadly.' : ''}`,
        tag: backRank ? 'back_rank' : 'king_safety',
      });
    }

    // 2. The moved piece itself hangs
    if (moved.type !== 'k') {
      const g = seeGain(after, to, O);
      if (g >= 1 && (!replyUci || replyUci.slice(2, 4) === sqName(to) || g >= 2)) {
        const a = attackersOf(after, to, O).length;
        const d = attackersOf(after, to, S).length;
        bad.push({
          short: `hangs the ${NAME[moved.type]}`,
          text:
            d === 0
              ? `The ${NAME[moved.type]} on ${sqName(to)} is left undefended and can simply be taken.`
              : `The ${NAME[moved.type]} on ${sqName(to)} is attacked ${a}× but defended only ${d}×, so ${sideName(O)} wins material there.`,
          tag: 'hanging_piece',
        });
        highlights.push({ square: sqName(to), kind: 'danger' });
      }
    }

    // 3. Something else is now unprotected (we moved a defender away)
    const wasHanging = new Set(hangingPieces(before, S).map((h) => h.sq));
    const newly = hangingPieces(after, S).filter((h) => h.sq !== to && !wasHanging.has(h.sq));
    if (newly.length && !bad.some((r) => r.tag === 'hanging_piece')) {
      const h = newly[0];
      const p = after[h.sq]!;
      const pinned = attackersOf(before, h.sq, S).includes(from);
      bad.push({
        short: `leaves the ${NAME[p.type]} unprotected`,
        text: pinned
          ? `The ${NAME[moved.type]} on ${sqName(from)} was defending your ${NAME[p.type]} on ${sqName(h.sq)}. Once it moved away, that ${NAME[p.type]} is loose.`
          : `After this move your ${NAME[p.type]} on ${sqName(h.sq)} is attacked more times than it is defended.`,
        tag: 'hanging_piece',
      });
      highlights.push({ square: sqName(h.sq), kind: 'danger' });
    }

    // 4. Ignored a threat
    if (threatLine && inp.threat && replyUci) {
      const tUci = inp.threat.pv[0];
      if (tUci === replyUci || tUci.slice(2, 4) === replyUci.slice(2, 4)) {
        bad.push({
          short: 'ignores the threat',
          text: `${sideName(O)} was already threatening ${threatLine}${threatIsMate ? ' with mate' : ''}. ${san} doesn't deal with that threat. Before each move, ask yourself what your opponent wants to do next.`,
          tag: 'ignored_threat',
        });
        arrows.push({ from: tUci.slice(0, 2), to: tUci.slice(2, 4), kind: 'threat' });
      }
    }

    // 5. The reply contains a tactic
    if (replyUci && !mateSign(reply, O)) {
      const motifs = motifsOfMove(after, replyUci).filter((m) => m.kind !== 'hanging_capture' && m.kind !== 'promotion');
      const m = pickMotif(motifs);
      if (m) {
        bad.push({
          short: `allows ${m.short}`,
          text: `It allows ${replySan}, which ${m.text}.`,
          tag: MOTIF_TAG[m.kind] ?? m.kind,
        });
        m.targets.forEach((t) => highlights.push({ square: t.square, kind: 'danger' }));
      }
      arrows.push({ from: replyUci.slice(0, 2), to: replyUci.slice(2, 4), kind: 'reply' });
    }

    // 6. Material consequence along the reply line
    if (reply && !mateSign(reply, O)) {
      const mat = materialAlongLine(fenAfter, reply.pv, O, 8);
      if (mat.delta >= 1) {
        const phrase = materialPhrase(mat.won, mat.lost);
        const already = bad.length > 0;
        bad.push({
          short: `loses ${phrase}`,
          text: `${already ? 'In the end, after' : 'After'} ${replyLine}, ${sideName(O)} wins ${phrase}.`,
          tag: 'material',
        });
      }
    }

    // 7. Positional consequences (compared with the best move)
    if (bestUci) {
      const afterBest = applyUci(before, bestUci);
      const fPlayed = features(after, S);
      const fBest = features(afterBest, S);
      const fBefore = features(before, S);
      if (fPlayed.shelter < fBefore.shelter && fPlayed.shelter < fBest.shelter && fPlayed.kingAttackers + 1 >= fBest.kingAttackers) {
        bad.push({
          short: 'weakens the king',
          text: 'It weakens your king: one of the pawns that shelter it has moved, so your opponent has a way in.',
          tag: 'king_safety',
        });
      }
      const newIso = fPlayed.isolated.filter((s) => !fBest.isolated.includes(s));
      const newDbl = fPlayed.doubled.filter((s) => !fBest.doubled.includes(s));
      if (newIso.length || newDbl.length) {
        bad.push({
          short: 'damages the pawns',
          text: `It damages your pawn structure (${[
            newIso.length ? `isolated pawn on ${newIso.join(', ')}` : '',
            newDbl.length ? `doubled pawns on ${newDbl.join(', ')}` : '',
          ]
            .filter(Boolean)
            .join('; ')}). Weak pawns become long-term targets.`,
          tag: 'pawn_structure',
        });
      }
      const oBest = features(afterBest, O);
      const oPlayed = features(after, O);
      if (oPlayed.passed.length > oBest.passed.length) {
        bad.push({
          short: 'allows a passed pawn',
          text: `It lets ${sideName(O)} get a passed pawn (${oPlayed.passed.filter((s) => !oBest.passed.includes(s)).join(', ')}): no pawn of yours can stop it any more.`,
          tag: 'passed_pawn',
        });
      }
      if (fBest.mobility - fPlayed.mobility >= 5 && bad.length === 0) {
        bad.push({
          short: 'puts a piece on a passive square',
          text: `Your pieces end up more passive: they cover ${fBest.mobility - fPlayed.mobility} fewer squares than after ${bestSan}.`,
          tag: 'activity',
        });
      }
      if (fBefore.kingInCenter && !fBefore.castled && fPlayed.kingInCenter && fBest.castled) {
        bad.push({
          short: 'leaves the king in the centre',
          text: 'Your king stays in the centre. Once the centre opens up it becomes a target, so castling was the priority.',
          tag: 'development',
        });
      }
    }

    if (inp.missedWin) {
      bad.push({
        short: 'lets the win slip',
        text: `You had a winning position (about ${moverWin(inp.winBefore)}% winning chances). After this move it's about ${moverWin(inp.winAfter)}%.`,
        tag: 'conversion',
      });
    }

    if (!bad.length) {
      bad.push({
        short: 'gives the opponent time',
        text: replyLine
          ? `There's no immediate tactic here, but it gives ${sideName(O)} a free tempo to improve: ${replyLine}.`
          : 'It gives your opponent time to improve their position.',
        tag: 'positional',
      });
    }
  }

  // ---- Why the best move is better (or why the played move was great) ----
  const subjectUci = playedBest ? uci : bestUci;
  const subjectSan = playedBest ? san : bestSan;
  const subjectLine = playedBest ? best : best;
  if (subjectUci && subjectSan && subjectLine) {
    const lineText = pvToSan(fenBefore, subjectLine.pv, 7);
    if (mateSign(subjectLine, S)) {
      const n = Math.abs(Math.round(subjectLine.mate!));
      good.push({ short: `mate in ${n}`, text: `${subjectSan} forces mate in ${n}: ${lineText}.`, tag: 'checkmate' });
    }
    const motifs = mateSign(subjectLine, S) ? [] : motifsOfMove(before, subjectUci);
    for (const m of rankMotifs(motifs).slice(0, 2)) {
      good.push({ short: m.short, text: `${subjectSan} ${m.text}.`, tag: MOTIF_TAG[m.kind] ?? m.kind });
      m.targets.forEach((t) => highlights.push({ square: t.square, kind: 'target' }));
    }
    if (threatLine && inp.threat && subjectLine.pv[1] !== inp.threat.pv[0]) {
      good.push({
        short: 'meets the threat',
        text: `${subjectSan} also takes care of ${sideName(O)}'s threat (${threatLine}${threatIsMate ? ', a mating idea' : ''}).`,
        tag: 'defence',
      });
    }
    if (!mateSign(subjectLine, S)) {
      const mat = materialAlongLine(fenBefore, subjectLine.pv, S, 8);
      if (mat.delta >= 1 && !good.some((g) => g.tag === 'hanging_piece')) {
        good.push({
          short: `wins ${materialPhrase(mat.won, mat.lost)}`,
          text: `After ${lineText}, you win ${materialPhrase(mat.won, mat.lost)}.`,
          tag: good[0]?.tag ?? 'material',
        });
      }
    }
    // positional reasons for the best move
    if (good.length === 0) {
      const afterBest = applyUci(before, subjectUci);
      const fB = features(afterBest, S);
      const f0 = features(before, S);
      const fP = features(after, S);
      const piece = before[sqIndex(subjectUci.slice(0, 2))]!;
      const passedBefore = features(before, S).passed;
      if (piece.type === 'p' && passedBefore.includes(subjectUci.slice(0, 2))) {
        good.push({
          short: 'pushes the passed pawn',
          text: `${subjectSan} pushes your passed pawn. Every step forward forces ${sideName(O)} to commit more pieces to stopping it.`,
          tag: 'passed_pawn',
        });
      }
      if (!f0.castled && fB.castled) {
        good.push({ short: 'castles', text: `${subjectSan} castles: your king gets to safety and your rooks connect.`, tag: 'development' });
      } else if (fB.undeveloped < f0.undeveloped && fB.undeveloped < fP.undeveloped) {
        good.push({ short: 'develops', text: `${subjectSan} develops another piece, so it can join the game.`, tag: 'development' });
      }
      if (fB.rooksOnOpenFiles > f0.rooksOnOpenFiles) {
        good.push({ short: 'rook to open file', text: `${subjectSan} puts a rook on an open file, where it has room to work.`, tag: 'activity' });
      }
      if (fB.mobility - fP.mobility >= 4 && good.length === 0) {
        good.push({
          short: 'activates pieces',
          text: `${subjectSan} activates your pieces: they control ${fB.mobility - fP.mobility} more squares than after ${san}.`,
          tag: 'activity',
        });
      }
      const oB = features(afterBest, O);
      const oP = features(after, O);
      if (oB.shelter < oP.shelter || oB.kingAttackers > oP.kingAttackers + 1) {
        good.push({ short: 'pressures the king', text: `${subjectSan} increases the pressure on ${sideName(O)}'s king.`, tag: 'attack' });
      }
      if (fB.centerControl - fP.centerControl >= 2 && good.length === 0) {
        good.push({ short: 'controls the centre', text: `${subjectSan} gives you more control of the central squares.`, tag: 'centre' });
      }
      if (!good.length && bad.some((r) => r.tag === 'material' || r.tag === 'hanging_piece')) {
        good.push({
          short: 'keeps material level',
          text: `${subjectSan} avoids all of that and keeps the material balanced. The main line is ${lineText}.`,
          tag: 'positional',
        });
      }
      if (!good.length) {
        good.push({
          short: 'keeps the position together',
          text: `${subjectSan} keeps everything under control. The main line is ${lineText}.`,
          tag: 'positional',
        });
      }
    }
  }

  // ---- headline ----
  const labelWord = inp.label.charAt(0).toUpperCase() + inp.label.slice(1);
  let headline: string;
  if (playedBest && inp.onlyMove)
    headline =
      moverWin(inp.winBefore) >= 60
        ? `Great find! ${san} was the only move that keeps your advantage`
        : `Great find! ${san} was the only move that holds the position`;
  else if (playedBest) headline = `${san} is the engine's top choice`;
  else {
    const primaryBad = bad.find((r) => r.tag !== 'positional' && r.tag !== 'conversion') ?? bad[0];
    const primaryGood =
      good.find((g) => g.tag === 'checkmate') ?? good.find((g) => g.short.startsWith('wins')) ?? good[0];
    if ((!primaryBad || primaryBad.tag === 'positional') && primaryGood && primaryGood.tag !== 'positional') {
      const verb = /^(wins|mate|forks|pins|skewers|uncovers|gives|removes|promotes|pushes|castles|develops|activates|increases|puts|controls)/.test(primaryGood.short)
        ? primaryGood.short
        : `creates ${primaryGood.short}`;
      headline = `${labelWord}: missed ${bestSan}, which ${verb.replace(/^mate in/, 'forces mate in')}`;
      const generic = bad.find((r) => r.tag === 'positional');
      if (generic)
        generic.text = replyLine
          ? `${san} lets that chance slip, and ${sideName(O)} gets time to fix the problem: ${replyLine}.`
          : `${san} lets that chance slip.`;
      bad.forEach((r) => {
        if (r.tag === 'positional') r.tag = `missed_${primaryGood.tag}`;
      });
    } else headline = `${labelWord}: ${san} ${primaryBad?.short ?? 'is inaccurate'}`;
  }

  // missed-opportunity tags (for statistics)
  const tags = new Set<string>();
  bad.forEach((r) => tags.add(r.tag));
  if (!playedBest) good.filter((g) => g.tag !== 'positional' && g.tag !== 'defence').forEach((g) => tags.add(`missed_${g.tag}`));

  return {
    headline,
    bad,
    good,
    bestSan: playedBest ? null : bestSan,
    bestLine,
    replyLine,
    threatLine,
    winChange: `${moverWin(inp.winBefore)}% → ${moverWin(inp.winAfter)}%`,
    tags: [...tags],
    arrows,
    highlights,
  };
}

const MOTIF_RANK: Record<string, number> = {
  double_check: 9,
  fork: 8,
  double_attack: 7.5,
  skewer: 7,
  discovered: 6,
  pin: 5,
  removes_defender: 4,
  hanging_capture: 3,
  promotion: 2,
  back_rank: 1,
};
function rankMotifs(ms: Motif[]): Motif[] {
  return [...ms].sort((a, b) => (MOTIF_RANK[b.kind] ?? 0) - (MOTIF_RANK[a.kind] ?? 0));
}
function pickMotif(ms: Motif[]): Motif | undefined {
  return rankMotifs(ms)[0];
}
