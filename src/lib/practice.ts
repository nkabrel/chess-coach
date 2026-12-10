import type { Analysis, Ply } from './analysis';
import { winPct } from './analysis';
import type { Puzzle } from './store';

/** Moves that are "as good as best" for the side to move (within 3% winning chances). */
export function acceptableMoves(p: Ply): string[] {
  const best = p.lines[0];
  if (!best) return [];
  const sign = p.color === 'w' ? 1 : -1;
  return p.lines.filter((l) => sign * (winPct(best) - winPct(l)) <= 3).map((l) => l.pv[0]);
}

/** Your mistakes become puzzles you can revisit later. */
export function puzzlesFrom(a: Analysis): Puzzle[] {
  if (!a.you) return [];
  return a.plies
    .filter((p) => p.color === a.you && p.drop >= 10 && p.explanation && p.lines[0])
    .map((p) => ({
      id: `${a.id}-${p.index}`,
      gameId: a.id,
      ply: p.index,
      fen: p.fenBefore,
      solutions: acceptableMoves(p),
      bestSan: p.explanation!.bestSan ?? p.san,
      played: p.san,
      headline: p.explanation!.headline,
      tags: p.explanation!.tags,
      box: 0,
      due: Date.now(),
      attempts: 0,
      solved: 0,
    }));
}
