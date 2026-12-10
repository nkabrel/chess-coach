// Optional AI layer: sends the engine-based facts of a game to /api/coach and gets
// conversational commentary back. The analysis itself never comes from the model.
import type { Analysis, Ply } from './analysis';
import type { Color } from './board';
import { narrateLine, positionOverview, positionPriority, principlesFor, evalWords } from './describe';
import { gameHabits, focusPoints } from './habits';

export interface CoachAI {
  summary: string;
  takeaways: string[];
  moments: { ply: number; coach: string; general: string }[];
  at: number;
}

const moveLabel = (p: Ply) => `${p.moveNumber}${p.color === 'w' ? '.' : '...'}${p.san}`;
const lineText = (fen: string, pv: string[] | undefined) =>
  pv?.length ? narrateLine(fen, pv, 6).map((s) => `${s.label} (${s.note})`).join(', ') : '';

function pickMoments(a: Analysis): Ply[] {
  const you = a.you;
  const explained = a.plies.filter((p) => p.explanation);
  const mine = explained.filter((p) => !you || p.color === you);
  const errors = mine.filter((p) => p.drop >= 5).sort((x, y) => y.drop - x.drop).slice(0, 6);
  const great = mine.filter((p) => p.label === 'great').slice(0, 1);
  const theirs = you ? explained.filter((p) => p.color !== you && p.drop >= 15).sort((x, y) => y.drop - x.drop).slice(0, 2) : [];
  return [...errors, ...great, ...theirs].sort((x, y) => x.index - y.index);
}

export function buildFacts(a: Analysis) {
  const you: Color | null = a.you;
  const name = (c: Color) => (c === 'w' ? a.meta.white : a.meta.black);
  const habits = you ? gameHabits(a, you) : null;
  return {
    game: {
      white: a.meta.white,
      black: a.meta.black,
      player: you ? `${name(you)} (${you === 'w' ? 'White' : 'Black'})` : 'unknown (explain for both sides)',
      result: a.meta.result,
      opening: a.meta.opening?.name ?? 'unknown',
      accuracy: { white: a.summary.accuracy.w, black: a.summary.accuracy.b },
      moves: Math.ceil(a.plies.length / 2),
    },
    habits: habits?.items.map((i) => `${i.ok ? 'OK' : 'NEEDS WORK'}: ${i.label}. ${i.detail}`) ?? [],
    suggestedFocus: habits ? focusPoints(habits) : [],
    moments: pickMoments(a).map((p) => {
      const e = p.explanation!;
      const earlier = a.plies.filter((q) => q.color === p.color && q.index < p.index).map((q) => q.uci);
      const pr = positionPriority({
        fenBefore: p.fenBefore,
        uci: p.uci,
        san: p.san,
        phase: p.phase,
        threatened: !!e.threatLine,
        ignoredThreat: e.tags.includes('ignored_threat'),
        drop: p.drop,
      });
      const principles = principlesFor({ fenBefore: p.fenBefore, uci: p.uci, bestUci: p.lines[0]?.pv[0] ?? null, phase: p.phase, drop: p.drop, tags: e.tags, earlier });
      return {
        ply: p.index,
        move: moveLabel(p),
        playedBy: you ? (p.color === you ? 'the player' : 'the opponent') : p.color === 'w' ? 'White' : 'Black',
        verdict: p.label,
        phase: p.phase,
        before: evalWords(p.winBefore, p.color),
        after: evalWords(p.winAfter, p.color),
        headline: e.headline,
        positionBeforeTheMove: positionOverview(p.fenBefore, p.phase).map((o) => o.text).slice(0, 5),
        opponentThreat: e.threatLine,
        whatThePositionAskedFor: pr ? `${pr.need} ${pr.verdict}` : null,
        whatWentWrong: e.bad.map((r) => r.text),
        betterMove: e.bestSan,
        whyBetter: e.good.map((r) => r.text),
        betterLineStepByStep: lineText(p.fenBefore, p.lines[0]?.pv),
        whatHappenedAfterStepByStep: lineText(p.fenAfter, p.reply?.pv),
        principles: principles.map((x) => `${x.good ? 'Followed' : 'Broke'}: ${x.title}. ${x.text}`),
      };
    }),
  };
}

export async function requestCoach(a: Analysis, code: string): Promise<CoachAI> {
  const res = await fetch('/api/coach', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code, facts: buildFacts(a) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `The coach answered ${res.status}.`);
  return { ...data, at: Date.now() } as CoachAI;
}

export async function checkCode(code: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/coach', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code, check: true }),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok ? { ok: true } : { ok: false, error: data.error || `Error ${res.status}` };
  } catch {
    return { ok: false, error: 'Could not reach the coach server.' };
  }
}
