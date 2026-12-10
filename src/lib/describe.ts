// "Board understanding": plain-language descriptions of positions, lines and principles.
// All deterministic, computed from the position itself.
import { Chess } from 'chess.js';
import {
  type Board,
  type Color,
  type PieceType,
  NAME,
  VALUE,
  opp,
  sqIndex,
  sqName,
  file,
  rank,
  fromFen,
  applyUci,
  attacksFrom,
  attackersOf,
  hangingPieces,
  pieceCounts,
  seeCapture,
  nonPawnMaterial,
} from './board';
import { features } from './motifs';
import type { Phase } from './analysis';

const side = (c: Color) => (c === 'w' ? 'White' : 'Black');
const label = (b: Board, s: number) => `${NAME[b[s]!.type]} on ${sqName(s)}`;
function list(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

// ---------------- evaluation in words ----------------

/** Describe White's win% from one side's point of view. */
export function evalWords(whiteWin: number, pov: Color): string {
  const w = pov === 'w' ? whiteWin : 100 - whiteWin;
  const who = pov === 'w' ? 'White' : 'Black';
  const other = pov === 'w' ? 'Black' : 'White';
  if (w >= 97) return `${who} is completely winning`;
  if (w >= 80) return `${who} is winning`;
  if (w >= 65) return `${who} is clearly better`;
  if (w >= 56) return `${who} is slightly better`;
  if (w > 44) return 'the position is roughly equal';
  if (w > 35) return `${other} is slightly better`;
  if (w > 20) return `${other} is clearly better`;
  if (w > 3) return `${other} is winning`;
  return `${other} is completely winning`;
}

// ---------------- material ----------------

function materialSentence(b: Board): string {
  const w = pieceCounts(b, 'w');
  const k = pieceCounts(b, 'b');
  const types: PieceType[] = ['q', 'r', 'b', 'n', 'p'];
  const extraW: string[] = [];
  const extraB: string[] = [];
  let diff = 0;
  for (const t of types) {
    const d = w[t] - k[t];
    diff += d * VALUE[t];
    const name = (n: number) => (n === 1 ? (t === 'p' ? 'a pawn' : `a ${NAME[t]}`) : `${n} ${NAME[t]}s`);
    if (d > 0) extraW.push(name(d));
    if (d < 0) extraB.push(name(-d));
  }
  if (!extraW.length && !extraB.length) return 'Material is level.';
  if (diff === 0) return `Material is balanced in points (White has ${list(extraW)}, Black has ${list(extraB)}).`;
  const ahead = diff > 0 ? 'White' : 'Black';
  const pts = Math.abs(diff);
  const what = diff > 0 ? extraW : extraB;
  const against = diff > 0 ? extraB : extraW;
  return `${ahead} is up ${pts} point${pts > 1 ? 's' : ''} of material (${list(what)}${against.length ? ` against ${list(against)}` : ''}).`;
}

// ---------------- position overview ----------------

export interface Insight {
  icon: string;
  text: string;
}

/** A short "what's going on" summary of a position, from the side to move's perspective. */
export function positionOverview(fen: string, phase: Phase): Insight[] {
  const b = fromFen(fen);
  const toMove = fen.split(' ')[1] as Color;
  const them = opp(toMove);
  const fullmove = Number(fen.split(' ')[5]);
  const fw = features(b, 'w');
  const fb = features(b, 'b');
  const f = { w: fw, b: fb };
  const out: Insight[] = [];

  out.push({ icon: '±', text: materialSentence(b) });

  // development & castling (opening / early middlegame)
  if (phase === 'opening' || fullmove <= 15) {
    const devW = 4 - fw.undeveloped;
    const devB = 4 - fb.undeveloped;
    const parts: string[] = [];
    if (devW !== devB) parts.push(`${devW > devB ? 'White' : 'Black'} is ahead in development (${Math.max(devW, devB)} minor pieces out against ${Math.min(devW, devB)}).`);
    const castle = (c: Color) => (f[c].castled ? `${side(c)} has castled` : f[c].kingInCenter ? `${side(c)}'s king is still in the centre` : '');
    const c2 = [castle('w'), castle('b')].filter(Boolean);
    if (c2.length) parts.push(`${c2.join('; ')}.`);
    if (parts.length) out.push({ icon: '⇧', text: parts.join(' ') });
  }

  // king safety
  for (const c of ['w', 'b'] as Color[]) {
    const fc = f[c];
    const queensOn = b.some((p) => p?.type === 'q' && p.color !== c);
    if (phase !== 'endgame' && queensOn && (fc.kingAttackers >= 3 || (fc.shelter <= 1 && fc.kingAttackers >= 2) || (fc.openFilesNearKing >= 2 && fc.kingAttackers >= 1))) {
      out.push({
        icon: '♔',
        text: `${side(c)}'s king is under pressure: ${fc.kingAttackers} enemy piece${fc.kingAttackers === 1 ? '' : 's'} aim at the squares around it${fc.shelter <= 1 ? ', and it has little pawn cover' : ''}.`,
      });
    }
  }

  // pawn structure
  const pawnBits: string[] = [];
  for (const c of ['w', 'b'] as Color[]) {
    if (f[c].passed.length) pawnBits.push(`${side(c)} has a passed pawn on ${list(f[c].passed)}`);
    if (f[c].isolated.length) pawnBits.push(`${side(c)} has an isolated pawn on ${list(f[c].isolated)}`);
    const dbl = [...new Set(f[c].doubled.map((s) => s[0]))];
    if (dbl.length) pawnBits.push(`${side(c)} has doubled pawns on the ${list(dbl)}-file`);
  }
  if (pawnBits.length) out.push({ icon: '♙', text: `${pawnBits.slice(0, 3).join('; ')}.` });

  // activity
  if (fw.mobility + fb.mobility > 0) {
    const hi = fw.mobility >= fb.mobility ? 'w' : 'b';
    const lo = opp(hi);
    if (f[hi].mobility >= f[lo].mobility * 1.3 && f[hi].mobility - f[lo].mobility >= 6)
      out.push({
        icon: '✦',
        text: `${side(hi)}'s pieces are more active: they reach ${f[hi].mobility} squares against ${f[lo].mobility}.`,
      });
  }

  // open files & rooks
  const rookBits: string[] = [];
  for (const c of ['w', 'b'] as Color[]) if (f[c].rooksOnOpenFiles) rookBits.push(`${side(c)} has a rook on an open file`);
  if (rookBits.length) out.push({ icon: '♜', text: `${rookBits.join('; ')}.` });

  // tactics in the air
  const mine = hangingPieces(b, toMove);
  const theirs = hangingPieces(b, them);
  if (mine.length)
    out.push({ icon: '⚠︎', text: `Danger: ${side(toMove)}'s ${list(mine.slice(0, 2).map((h) => label(b, h.sq)))} ${mine.length > 1 ? 'are' : 'is'} attacked and not defended well enough.` });
  if (theirs.length)
    out.push({ icon: '◎', text: `Opportunity: ${side(them)}'s ${list(theirs.slice(0, 2).map((h) => label(b, h.sq)))} ${theirs.length > 1 ? 'are' : 'is'} loose and can be won.` });
  if (f[toMove].inCheck) out.push({ icon: '+', text: `${side(toMove)} is in check and must deal with it first.` });

  return out;
}

export const PHASE_PLAN: Record<Phase, string> = {
  opening: 'Opening priorities: develop your knights and bishops, fight for the centre, castle, and connect your rooks. Avoid moving the same piece twice or bringing the queen out early.',
  middlegame: 'Middlegame thinking: first check forcing moves (checks, captures, threats) for both sides. If there are none, find a plan: attack a weakness, improve your worst piece, or open lines towards the enemy king.',
  endgame: 'Endgame principles: activate your king (it is a strong piece now), create and push passed pawns, put rooks behind passed pawns, and trade pieces (not pawns) when you are ahead.',
};

// ---------------- line narration ----------------

export interface NarratedMove {
  label: string; // "7.Qb3" or "7...Bc5"
  note: string; // "attacks the pawns on b7 and f7"
  side: Color;
}

/** Explain a line move by move: what each move does on the board. */
export function narrateLine(fen: string, pv: string[], max = 6): NarratedMove[] {
  const chess = new Chess(fen);
  let b = fromFen(fen);
  const out: NarratedMove[] = [];
  let lastTo = -1;
  for (let i = 0; i < Math.min(max, pv.length); i++) {
    const uci = pv[i];
    const num = Number(chess.fen().split(' ')[5]);
    const turn = chess.turn() as Color;
    const chessInCheckBefore = chess.inCheck();
    let m;
    try {
      m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    } catch {
      break;
    }
    const from = sqIndex(uci.slice(0, 2));
    const to = sqIndex(uci.slice(2, 4));
    const mover = b[from]!;
    const victim = b[to] ?? (m.isEnPassant() ? { type: 'p' as PieceType, color: opp(turn) } : null);
    const after = applyUci(b, uci);
    const notes: string[] = [];
    const enemy = opp(turn);

    if (m.san.endsWith('#')) notes.push('checkmate');
    else {
      if (m.isKingsideCastle() || m.isQueensideCastle()) notes.push('castles, tucking the king away and connecting the rooks');
      if (m.promotion) notes.push(`promotes to a ${NAME[m.promotion as PieceType]}`);
      if (victim) {
        const net = seeCapture(b, from, to);
        if (to === lastTo) notes.push(`recaptures the ${NAME[victim.type]}`);
        else if (net < 0 && VALUE[mover.type] > VALUE[victim.type]) notes.push(`gives up the ${NAME[mover.type]} for the ${NAME[victim.type]} (a sacrifice)`);
        else notes.push(`takes the ${NAME[victim.type]}`);
      }
      if (m.san.includes('+')) notes.push('with check');

      // new attacks by the moved piece
      const beforeHits = new Set(attacksFrom(b, from));
      const targets = attacksFrom(after, to).filter((s) => {
        const t = after[s];
        if (!t || t.color !== enemy || t.type === 'k') return false;
        if (beforeHits.has(s) && from !== to) return false;
        return VALUE[t.type] > VALUE[mover.type] || attackersOf(after, s, enemy).length === 0;
      });
      // also count targets hit through a battery / opened line (newly winnable enemy units)
      const wasLoose = new Set(hangingPieces(b, enemy).map((h) => h.sq));
      for (const h of hangingPieces(after, enemy)) if (!wasLoose.has(h.sq) && !targets.includes(h.sq) && h.sq !== to) targets.push(h.sq);
      if (targets.length && !victim) notes.push(`attacks the ${list(targets.slice(0, 3).map((s) => label(after, s)))}`);
      else if (targets.length && victim) notes.push(`and now hits the ${list(targets.slice(0, 2).map((s) => label(after, s)))}`);

      // defence: our pieces that were loose and no longer are
      if (!notes.length) {
        const was = hangingPieces(b, turn).map((h) => h.sq);
        const now = new Set(hangingPieces(after, turn).map((h) => h.sq));
        const saved = was.filter((s) => !now.has(s) && s !== from);
        if (was.includes(from) && !now.has(to)) notes.push(`moves the ${NAME[mover.type]} out of danger`);
        else if (saved.length) notes.push(`protects the ${label(after, saved[0])}`);
      }

      if (!notes.length) {
        const home = turn === 'w' ? 0 : 7;
        const endgame = nonPawnMaterial(after) <= 26;
        if ((mover.type === 'n' || mover.type === 'b') && rank(from) === home) notes.push(`develops the ${NAME[mover.type]}`);
        else if (mover.type === 'k' && endgame) notes.push('activates the king, heading for the centre');
        else if (mover.type === 'r' && !b.some((p, s) => p?.type === 'p' && file(s) === file(to))) notes.push(`puts the rook on the open ${'abcdefgh'[file(to)]}-file`);
        else if (mover.type === 'p') {
          const passed = features(after, turn).passed.includes(sqName(to));
          if (passed) notes.push('pushes the passed pawn');
          else if ([3, 4].includes(file(to)) && [3, 4].includes(rank(to))) notes.push('claims space in the centre');
          else notes.push('advances the pawn');
        } else if ([2, 3, 4, 5].includes(file(to)) && [2, 3, 4, 5].includes(rank(to)) && !([2, 3, 4, 5].includes(file(from)) && [2, 3, 4, 5].includes(rank(from))))
          notes.push(`centralises the ${NAME[mover.type]}`);
        else if (mover.type === 'k' && chessInCheckBefore) notes.push('gets the king out of check');
        else if (mover.type === 'k') notes.push('steps the king to safety');
        else notes.push(`repositions the ${NAME[mover.type]}`);
      }
    }

    out.push({ label: turn === 'w' ? `${num}.${m.san}` : `${num}...${m.san}`, note: notes.join(', ').replace(', with check', ' with check'), side: turn });
    lastTo = to;
    b = after;
  }
  return out;
}

// ---------------- principles ----------------

export interface Principle {
  title: string;
  text: string;
  good?: boolean;
}

/**
 * Which classic principles does this move follow or break?
 * `earlier` = this side's earlier moves (UCI) in the game, for "same piece twice".
 */
export function principlesFor(opts: {
  fenBefore: string;
  uci: string;
  bestUci: string | null;
  phase: Phase;
  drop: number;
  tags: string[];
  earlier: string[];
}): Principle[] {
  const { fenBefore, uci, bestUci, phase, drop, tags, earlier } = opts;
  const b = fromFen(fenBefore);
  const S = fenBefore.split(' ')[1] as Color;
  const from = sqIndex(uci.slice(0, 2));
  const to = sqIndex(uci.slice(2, 4));
  const mover = b[from];
  if (!mover) return [];
  const fS = features(b, S);
  const fullmove = Number(fenBefore.split(' ')[5]);
  const after = applyUci(b, uci);
  const out: Principle[] = [];
  const bad = drop >= 5;
  const bestPiece = bestUci ? b[sqIndex(bestUci.slice(0, 2))] : null;

  if (bad && tags.includes('ignored_threat'))
    out.push({
      title: 'Ask what your opponent wants',
      text: "Before every move, look at your opponent's last move and ask: what does it attack, and what does it threaten next? Most blunders come from skipping this question.",
    });

  if (phase === 'opening' || fullmove <= 12) {
    if (bad && mover.type === 'q' && fullmove <= 8 && !b[to])
      out.push({
        title: "Don't bring the queen out too early",
        text: 'An early queen becomes a target: your opponent develops pieces with tempo by attacking it, and you lose time retreating.',
      });
    const movedBefore = earlier.some((u) => u.slice(2, 4) === uci.slice(0, 2));
    if (bad && movedBefore && fS.undeveloped >= 2 && mover.type !== 'k' && mover.type !== 'p' && !b[to])
      out.push({
        title: 'One move per piece in the opening',
        text: `This piece has already moved, while ${fS.undeveloped} of your minor pieces are still at home. In the opening, each move should bring a new piece into play.`,
      });
    if (bad && mover.type === 'p' && [0, 1, 6, 7].includes(file(from)) && fS.undeveloped >= 2)
      out.push({
        title: 'Pawn moves on the edge cost time',
        text: "Edge pawn moves don't develop a piece or fight for the centre. Make them only with a specific purpose.",
      });
    if (bad && mover.type === 'q' && b[to]?.type === 'p' && fS.undeveloped >= 2)
      out.push({
        title: 'Beware of pawn-grabbing',
        text: "Grabbing a pawn with the queen while you're behind in development often lets your opponent open lines and attack with tempo.",
      });
    if (fS.kingInCenter && !fS.castled && bestPiece?.type === 'k' && Math.abs(file(sqIndex(bestUci!.slice(0, 2))) - file(sqIndex(bestUci!.slice(2, 4)))) === 2 && bestUci !== uci)
      out.push({
        title: 'Castle early',
        text: 'A king in the centre gets caught when files open. Castling makes the king safe and brings a rook towards the centre.',
      });
    if (!bad && (mover.type === 'n' || mover.type === 'b') && rank(from) === (S === 'w' ? 0 : 7))
      out.push({ title: 'Development', text: 'Bringing a new minor piece into play is exactly what the opening calls for.', good: true });
  }

  if (phase === 'endgame') {
    if (bestPiece?.type === 'k' && mover.type !== 'k' && bad)
      out.push({
        title: 'Activate your king',
        text: 'With fewer pieces on the board the king is safe to come out, and it becomes a strong attacking and defending piece. The engine wanted to bring it into play.',
      });
    if (bestPiece?.type === 'p' && features(b, S).passed.includes(bestUci!.slice(0, 2)) && bad)
      out.push({
        title: 'Passed pawns must be pushed',
        text: 'In endgames, a passed pawn is often worth more than a piece of activity elsewhere. Every step forward forces the opponent to react.',
      });
    if (mover.type === 'r') {
      const fb = features(after, S);
      if (fb.rooksOnOpenFiles > fS.rooksOnOpenFiles && !bad) out.push({ title: 'Active rooks', text: 'Rooks belong on open files and behind passed pawns.', good: true });
    }
  }

  // trading principles
  const victim = b[to];
  if (victim && victim.type !== 'p' && VALUE[victim.type] === VALUE[mover.type]) {
    const myMat = fS.material;
    const theirMat = features(b, opp(S)).material;
    if (myMat - theirMat >= 2)
      out.push({ title: 'Trade when ahead', text: 'You are ahead in material, so trading pieces brings you closer to an easily winning endgame.', good: !bad });
    else if (theirMat - myMat >= 2 && bad)
      out.push({ title: "Don't trade when behind", text: "When you are behind in material, each trade makes your opponent's extra material count for more. Keep pieces on and look for play." });
  }

  // king safety
  if (bad && tags.includes('king_safety') && phase !== 'endgame')
    out.push({
      title: 'Pawns in front of the king',
      text: 'Pawn moves near your own king create holes that can never be repaired. Make them only when necessary.',
    });

  if (bad && tags.includes('hanging_piece'))
    out.push({
      title: 'Blunder check',
      text: 'Before you let go of a piece, ask two questions: can the piece be taken on its new square, and what was it protecting on its old one?',
    });

  return out.slice(0, 3);
}
