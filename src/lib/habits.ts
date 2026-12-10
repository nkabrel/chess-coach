// Game-level habits: the "zoom out" report card (opening discipline, safety, endgame technique).
import type { Analysis } from './analysis';
import { fromFen, sqIndex, rank, type Color } from './board';
import { features } from './motifs';

export interface HabitItem {
  label: string;
  ok: boolean | null; // null = not applicable
  detail: string;
}

export interface Habits {
  castledMove: number | null;
  developedBy10: number | null;
  earlyQueenMoves: number;
  samePieceTwice: number;
  ignoredThreats: number;
  loosePieceErrors: number;
  missedTactics: number;
  reachedEndgame: boolean;
  items: HabitItem[];
}

export function gameHabits(a: Analysis, you: Color): Habits {
  const mine = a.plies.filter((p) => p.color === you);
  const castle = mine.find((p) => p.san.startsWith('O-O'));
  const castledMove = castle ? castle.moveNumber : null;

  const at10 = mine.find((p) => p.moveNumber === 10) ?? (mine.length && mine[mine.length - 1].moveNumber < 10 ? null : undefined);
  const developedBy10 = at10 ? 4 - features(fromFen(at10.fenAfter), you).undeveloped : null;

  let earlyQueenMoves = 0;
  let samePieceTwice = 0;
  const landed: string[] = [];
  for (const p of mine) {
    if (p.moveNumber > 10) break;
    const b = fromFen(p.fenBefore);
    const piece = b[sqIndex(p.uci.slice(0, 2))];
    const capture = !!b[sqIndex(p.uci.slice(2, 4))];
    if (piece?.type === 'q' && p.moveNumber < 8 && !capture) earlyQueenMoves++;
    if (piece && piece.type !== 'p' && piece.type !== 'k' && !capture && landed.includes(p.uci.slice(0, 2)) && features(b, you).undeveloped >= 2)
      samePieceTwice++;
    landed.push(p.uci.slice(2, 4));
  }

  const tags = (t: string) => mine.filter((p) => p.explanation?.tags.includes(t)).length;
  const ignoredThreats = tags('ignored_threat');
  const loosePieceErrors = tags('hanging_piece');
  const missedTactics = mine.filter((p) => p.explanation?.tags.some((t) => /^missed_(fork|pin|skewer|discovered_attack|hanging_piece|checkmate|removing_defender)/.test(t))).length;
  const endPlies = mine.filter((p) => p.phase === 'endgame');
  const reachedEndgame = endPlies.length >= 4;
  const endDrop = reachedEndgame ? endPlies.reduce((s, p) => s + p.drop, 0) / endPlies.length : 0;
  const kingMovesInEnd = endPlies.filter((p) => {
    const piece = fromFen(p.fenBefore)[sqIndex(p.uci.slice(0, 2))];
    return piece?.type === 'k';
  }).length;
  const gameLen = mine.length;

  const items: HabitItem[] = [];
  if (gameLen >= 8) {
    items.push({
      label: 'Castled early',
      ok: castledMove !== null && castledMove <= 10,
      detail: castledMove === null ? 'You never castled in this game.' : castledMove <= 10 ? `Castled on move ${castledMove}.` : `Castled only on move ${castledMove}. Aim for move 10 or earlier.`,
    });
  }
  if (developedBy10 !== null)
    items.push({
      label: 'Developed by move 10',
      ok: developedBy10 >= 4,
      detail: developedBy10 >= 4 ? 'All four minor pieces were out by move 10.' : `Only ${developedBy10} of 4 minor pieces were out by move 10.`,
    });
  if (gameLen >= 6)
    items.push({
      label: 'Avoided early queen moves',
      ok: earlyQueenMoves === 0,
      detail: earlyQueenMoves === 0 ? 'No early queen adventures.' : `The queen moved ${earlyQueenMoves}× before move 8. Early queen moves let the opponent develop with tempo.`,
    });
  if (gameLen >= 6)
    items.push({
      label: 'One move per piece in the opening',
      ok: samePieceTwice === 0,
      detail: samePieceTwice === 0 ? "You didn't waste time moving the same piece twice." : `You moved an already-developed piece ${samePieceTwice}× while others were still at home.`,
    });
  items.push({
    label: "Checked the opponent's threats",
    ok: ignoredThreats === 0,
    detail: ignoredThreats === 0 ? 'No threats were ignored.' : `${ignoredThreats} time${ignoredThreats > 1 ? 's' : ''} a threat went unanswered.`,
  });
  items.push({
    label: 'Kept pieces protected',
    ok: loosePieceErrors === 0,
    detail: loosePieceErrors === 0 ? 'No pieces were left hanging.' : `${loosePieceErrors} move${loosePieceErrors > 1 ? 's' : ''} left a piece loose.`,
  });
  items.push({
    label: 'Spotted tactics for yourself',
    ok: missedTactics === 0,
    detail: missedTactics === 0 ? 'No clear tactical shots were missed.' : `${missedTactics} winning tactic${missedTactics > 1 ? 's were' : ' was'} missed.`,
  });
  if (reachedEndgame)
    items.push({
      label: 'Endgame technique',
      ok: endDrop < 4,
      detail: `Average loss in the endgame: ${endDrop.toFixed(1)}% per move${kingMovesInEnd === 0 ? ", and the king never moved. In endgames it should join the fight" : ''}.`,
    });

  void rank;
  return { castledMove, developedBy10, earlyQueenMoves, samePieceTwice, ignoredThreats, loosePieceErrors, missedTactics, reachedEndgame, items };
}

/** Deterministic "next game, focus on…" from the habits that failed. */
export function focusPoints(h: Habits): string[] {
  const out: string[] = [];
  for (const it of h.items) {
    if (it.ok !== false) continue;
    const tip: Record<string, string> = {
      'Castled early': 'Castle within the first 10 moves unless there is a concrete reason not to.',
      'Developed by move 10': 'In the opening, count your developed pieces. Every move should bring out a new one.',
      'Avoided early queen moves': 'Develop knights and bishops before the queen.',
      'One move per piece in the opening': 'Avoid moving the same piece twice in the opening unless you win something.',
      "Checked the opponent's threats": "After every opponent move, ask: what does it threaten? Answer that before playing your own idea.",
      'Kept pieces protected': 'Before letting go of a piece: is it safe on its new square, and what did it protect on the old one?',
      'Spotted tactics for yourself': 'Look at every check, capture and threat for yourself on each move. That is how the missed shots get found.',
      'Endgame technique': 'In endgames: activate the king, push passed pawns, keep rooks active.',
    };
    if (tip[it.label]) out.push(tip[it.label]);
  }
  return out.slice(0, 3);
}
