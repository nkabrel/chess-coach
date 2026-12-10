// The pipeline: PGN -> positions -> engine -> win% -> move labels -> critical moments.
import { Chess } from 'chess.js';
import { getEngine, type EngineLine } from './engine';
import { fromFen, nonPawnMaterial, type Color } from './board';
import openings from '../data/openings.json';
import { explainMove, type Explanation } from './explain';
import type { CoachAI } from './coachAI';

export type Label =
  | 'book'
  | 'forced'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder';

export type Phase = 'opening' | 'middlegame' | 'endgame';

export interface Ply {
  index: number; // 0-based ply index
  moveNumber: number;
  color: Color;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  lines: EngineLine[]; // MultiPV at fenBefore
  reply: EngineLine | null; // best line at fenAfter (null if game over)
  evalAfter: EngineLine; // eval after the move, white POV
  winBefore: number; // white win% before (with best play)
  winAfter: number; // white win% after the played move
  drop: number; // win% the mover lost vs best move (>= 0)
  accuracy: number;
  label: Label;
  phase: Phase;
  onlyMove: boolean;
  missedWin: boolean;
  threat: EngineLine | null; // what the opponent threatened before this move
  explanation?: Explanation;
}

export interface GameMeta {
  white: string;
  black: string;
  result: string;
  date: string;
  event: string;
  site: string;
  whiteElo?: string;
  blackElo?: string;
  timeControl?: string;
  opening: { eco: string; name: string; lastBookPly: number } | null;
}

export interface Analysis {
  id: string;
  pgn: string;
  meta: GameMeta;
  plies: Ply[];
  depth: number;
  you: Color | null;
  createdAt: number;
  summary: GameSummary;
  coach?: CoachAI; // optional AI commentary, cached once fetched
}

export interface GameSummary {
  accuracy: Record<Color, number>;
  counts: Record<Color, Partial<Record<Label, number>>>;
  phaseDrop: Record<Color, Record<Phase, { avg: number; n: number }>>;
  turningPoint: number | null; // ply index
  critical: number[]; // ply indices, most important first
  tags: Record<Color, Record<string, number>>;
}

// ---------- math ----------

/** White's winning chances (0–100) from an engine line (Lichess formula). */
export function winPct(l: Pick<EngineLine, 'cp' | 'mate'>): number {
  if (l.mate !== null) return l.mate > 0 ? 100 : l.mate < 0 ? 0 : 50;
  const cp = Math.max(-1000, Math.min(1000, l.cp ?? 0));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

export function moveAccuracy(drop: number): number {
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * drop) - 3.1669));
}

export function formatEval(l: Pick<EngineLine, 'cp' | 'mate'>): string {
  if (l.mate !== null) return Math.abs(l.mate) < 1 ? '#' : `${l.mate > 0 ? '' : '-'}M${Math.abs(l.mate)}`;
  const v = (l.cp ?? 0) / 100;
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}`;
}

const posKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');
const OPENINGS = openings as unknown as Record<string, [string, string]>;

export function phaseOf(fen: string, ply: number): Phase {
  const b = fromFen(fen);
  const npm = nonPawnMaterial(b);
  if (npm <= 26) return 'endgame'; // e.g. at most rook + minor each, plus a bit
  if (ply < 20 && npm >= 56) return 'opening';
  return 'middlegame';
}

function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

// ---------- PGN ----------

export function splitPgns(text: string): string[] {
  const parts = text.replace(/\r/g, '').split(/\n\s*\n(?=\[Event )/);
  return parts.map((p) => p.trim()).filter((p) => p.length > 0);
}

export interface ParsedGame {
  pgn: string;
  headers: Record<string, string>;
  moves: { san: string; uci: string; fenBefore: string; fenAfter: string; color: Color; moveNumber: number }[];
  startFen: string;
}

export function parseGame(pgn: string): ParsedGame {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const headers = chess.getHeaders() as Record<string, string>;
  const history = chess.history({ verbose: true });
  const moves = history.map((m) => ({
    san: m.san,
    uci: m.from + m.to + (m.promotion ?? ''),
    fenBefore: m.before,
    fenAfter: m.after,
    color: m.color as Color,
    moveNumber: Number(m.before.split(' ')[5]),
  }));
  if (!moves.length) throw new Error('No moves found in this PGN.');
  return { pgn, headers, moves, startFen: moves[0].fenBefore };
}

/** Lines for positions where the game is already over (mate is encoded as ±0.5 "moves"). */
function terminalLine(fen: string): EngineLine | null {
  const c = new Chess(fen);
  if (c.isCheckmate()) return { multipv: 1, depth: 0, cp: null, mate: c.turn() === 'w' ? -0.5 : 0.5, pv: [] };
  if (c.isDraw() || c.isStalemate()) return { multipv: 1, depth: 0, cp: 0, mate: null, pv: [] };
  return null;
}

// ---------- the pipeline ----------

export interface Progress {
  stage: string;
  done: number;
  total: number;
}

export async function analyseGame(
  pgn: string,
  opts: { depth: number; you: Color | null; onProgress?: (p: Progress) => void },
): Promise<Analysis> {
  const game = parseGame(pgn);
  const engine = getEngine();
  const fens = [game.moves[0].fenBefore, ...game.moves.map((m) => m.fenAfter)];
  const total = fens.length;

  // 1. Evaluate every position (MultiPV 3 so we can spot "only moves" and accept alternatives).
  const evals: EngineLine[][] = [];
  for (let i = 0; i < fens.length; i++) {
    opts.onProgress?.({ stage: 'Engine is reading the game', done: i, total });
    const term = terminalLine(fens[i]);
    if (term) {
      evals.push([term]);
      continue;
    }
    evals.push(await engine.analyse(fens[i], { depth: opts.depth, multipv: 3, movetime: timeCap(opts.depth) }));
  }

  // 2. Opening name: deepest position found in the book.
  let opening: GameMeta['opening'] = null;
  for (let i = 1; i < fens.length && i <= 40; i++) {
    const hit = OPENINGS[posKey(fens[i])];
    if (hit) opening = { eco: hit[0], name: hit[1], lastBookPly: i - 1 };
  }

  // 3. Per-move numbers and labels.
  const plies: Ply[] = game.moves.map((m, i) => {
    const lines = evals[i];
    const best = lines[0];
    const inLines = lines.find((l) => l.pv[0] === m.uci);
    const after = inLines ?? evals[i + 1][0];
    const winBefore = winPct(best);
    const winAfter = winPct(after);
    const sign = m.color === 'w' ? 1 : -1;
    const drop = Math.max(0, sign * (winBefore - winAfter));
    const legal = new Chess(m.fenBefore).moves().length;
    const second = lines[1];
    const mw = (w: number) => (m.color === 'w' ? w : 100 - w);
    const onlyMove =
      !!second &&
      mw(winPct(best)) - mw(winPct(second)) > 20 &&
      mw(winPct(second)) < 75 && // if the 2nd-best still wins easily, it isn't a real "only move"
      mw(winPct(best)) >= 35 &&
      !(best.mate !== null && Math.abs(best.mate) <= 1);
    const moverWinBefore = m.color === 'w' ? winBefore : 100 - winBefore;
    const moverWinAfter = m.color === 'w' ? winAfter : 100 - winAfter;
    const missedWin = moverWinBefore > 75 && moverWinAfter < 60;
    const isBook = !!opening && i <= opening.lastBookPly && !!OPENINGS[posKey(m.fenAfter)] && drop < 10;

    let label: Label;
    if (legal === 1) label = 'forced';
    else if (isBook) label = 'book';
    else if (drop >= 15) label = 'blunder';
    else if (drop >= 10) label = 'mistake';
    else if (drop >= 5) label = 'inaccuracy';
    else if (best.pv[0] === m.uci) label = onlyMove ? 'great' : 'best';
    else if (drop < 2) label = 'excellent';
    else label = 'good';

    return {
      index: i,
      moveNumber: m.moveNumber,
      color: m.color,
      san: m.san,
      uci: m.uci,
      fenBefore: m.fenBefore,
      fenAfter: m.fenAfter,
      lines,
      reply: evals[i + 1][0].pv.length ? evals[i + 1][0] : null,
      evalAfter: after,
      winBefore,
      winAfter,
      drop,
      accuracy: label === 'forced' || label === 'book' ? 100 : moveAccuracy(drop),
      label,
      phase: phaseOf(m.fenBefore, i),
      onlyMove,
      missedWin,
      threat: null,
    };
  });

  // 4. Explanations for every move that matters (mistakes, plus great finds).
  const toExplain = plies.filter((p) => (p.drop >= 5 && p.label !== 'book') || p.label === 'great');
  for (let k = 0; k < toExplain.length; k++) {
    const p = toExplain[k];
    opts.onProgress?.({ stage: 'Coach is studying the key moments', done: k, total: toExplain.length });
    p.threat = await findThreat(p.fenBefore);
    p.explanation = explainMove({
      fenBefore: p.fenBefore,
      uci: p.uci,
      san: p.san,
      lines: p.lines,
      reply: p.reply,
      threat: p.threat,
      drop: p.drop,
      winBefore: p.winBefore,
      winAfter: p.winAfter,
      label: p.label,
      onlyMove: p.onlyMove,
      missedWin: p.missedWin,
    });
  }
  opts.onProgress?.({ stage: 'Writing the report', done: 1, total: 1 });

  const h = game.headers;
  const meta: GameMeta = {
    white: h.White ?? 'White',
    black: h.Black ?? 'Black',
    result: h.Result ?? '*',
    date: h.UTCDate ?? h.Date ?? '',
    event: h.Event ?? '',
    site: h.Site ?? '',
    whiteElo: h.WhiteElo,
    blackElo: h.BlackElo,
    timeControl: h.TimeControl,
    opening,
  };

  return {
    id: hash(game.moves.map((m) => m.uci).join('') + meta.white + meta.black + meta.date),
    pgn,
    meta,
    plies,
    depth: opts.depth,
    you: opts.you,
    createdAt: Date.now(),
    summary: summarise(plies),
  };
}

/** Per-position time cap so one sharp position can't stall a review. */
export const timeCap = (depth: number) => (depth <= 12 ? 800 : depth <= 14 ? 1500 : 4000);

/** Null-move search: if the side to move could pass, what would the opponent do? */
export async function findThreat(fen: string): Promise<EngineLine | null> {
  const c = new Chess(fen);
  if (c.inCheck()) return null;
  const parts = fen.split(' ');
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  parts[3] = '-';
  const nullFen = parts.join(' ');
  try {
    const test = new Chess(nullFen);
    if (test.inCheck() || test.isGameOver()) return null;
  } catch {
    return null;
  }
  const lines = await getEngine().analyse(nullFen, { depth: 12, multipv: 1, movetime: 800 });
  return lines[0] ?? null;
}

export function summarise(plies: Ply[]): GameSummary {
  const colors: Color[] = ['w', 'b'];
  const accuracy = { w: 0, b: 0 } as Record<Color, number>;
  const counts = { w: {}, b: {} } as GameSummary['counts'];
  const tags = { w: {}, b: {} } as GameSummary['tags'];
  const phaseDrop = {} as GameSummary['phaseDrop'];
  for (const c of colors) {
    const mine = plies.filter((p) => p.color === c);
    const accs = mine.map((p) => p.accuracy);
    const mean = accs.reduce((a, b) => a + b, 0) / Math.max(1, accs.length);
    const harm = accs.length ? accs.length / accs.reduce((a, b) => a + 1 / Math.max(b, 1), 0) : 0;
    accuracy[c] = Math.round(((mean + harm) / 2) * 10) / 10;
    for (const p of mine) {
      counts[c][p.label] = (counts[c][p.label] ?? 0) + 1;
      for (const t of p.explanation?.tags ?? []) tags[c][t] = (tags[c][t] ?? 0) + 1;
    }
    phaseDrop[c] = { opening: { avg: 0, n: 0 }, middlegame: { avg: 0, n: 0 }, endgame: { avg: 0, n: 0 } };
    for (const p of mine) {
      if (p.label === 'book' || p.label === 'forced') continue;
      const e = phaseDrop[c][p.phase];
      e.avg = (e.avg * e.n + p.drop) / (e.n + 1);
      e.n++;
    }
  }
  // Turning point: biggest swing that crossed or nearly crossed the balance.
  let turningPoint: number | null = null;
  let biggest = 0;
  for (const p of plies) {
    const crossed = (p.winBefore - 50) * (p.winAfter - 50) <= 0 || Math.abs(p.winAfter - 50) > 30;
    if (crossed && p.drop > biggest && p.drop >= 10) {
      biggest = p.drop;
      turningPoint = p.index;
    }
  }
  const critical = plies
    .filter((p) => p.explanation)
    .sort((a, b) => (b.label === 'great' ? 12 : b.drop) - (a.label === 'great' ? 12 : a.drop))
    .map((p) => p.index);
  return { accuracy, counts, phaseDrop, turningPoint, critical, tags };
}
