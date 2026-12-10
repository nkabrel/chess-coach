import { useMemo } from 'react';
import type { Explanation } from '../lib/explain';
import type { Phase } from '../lib/analysis';
import type { Color } from '../lib/board';
import { conceptFor, CONSEQUENCE_TAGS } from '../lib/concepts';
import { narrateLine, positionOverview, principlesFor, evalWords, positionPriority, PHASE_PLAN } from '../lib/describe';
import { ConceptCard } from './ConceptCard';

export interface DetailInput {
  e: Explanation | null;
  fenBefore: string;
  fenAfter: string;
  san: string;
  uci: string;
  color: Color;
  phase: Phase;
  drop: number;
  winBefore: number;
  winAfter: number;
  bestPv: string[] | null;
  replyPv: string[] | null;
  threatPv: string[] | null;
  earlier: string[];
  onLine: (base: string, pv: string[], title: string, step?: number) => void;
}

function nullMoveFen(fen: string) {
  const p = fen.split(' ');
  p[1] = p[1] === 'w' ? 'b' : 'w';
  p[3] = '-';
  return p.join(' ');
}

function Steps({ title, kind, base, pv, onLine }: { title: string; kind: string; base: string; pv: string[]; onLine: DetailInput['onLine'] }) {
  const steps = useMemo(() => narrateLine(base, pv, 6), [base, pv]);
  if (!steps.length) return null;
  return (
    <div className={`steps ${kind}`}>
      <button className="steps-title" onClick={() => onLine(base, pv.slice(0, 10), title, 1)}>
        {title} <span>▶ play on board</span>
      </button>
      <ol>
        {steps.map((s, i) => (
          <li key={i}>
            <button onClick={() => onLine(base, pv.slice(0, 10), title, i + 1)}>
              <b>{s.label}</b> {s.note}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function CoachDetails(d: DetailInput) {
  const { e } = d;
  const overview = useMemo(() => positionOverview(d.fenBefore, d.phase), [d.fenBefore, d.phase]);
  const principles = useMemo(
    () =>
      principlesFor({
        fenBefore: d.fenBefore,
        uci: d.uci,
        bestUci: d.bestPv?.[0] ?? null,
        phase: d.phase,
        drop: d.drop,
        tags: e?.tags ?? [],
        earlier: d.earlier,
      }),
    [d.fenBefore, d.uci, d.bestPv, d.phase, d.drop, e, d.earlier],
  );
  const priority = useMemo(
    () =>
      positionPriority({
        fenBefore: d.fenBefore,
        uci: d.uci,
        san: d.san,
        phase: d.phase,
        threatened: !!e?.threatLine,
        ignoredThreat: !!e?.tags.includes('ignored_threat'),
        drop: d.drop,
      }),
    [d.fenBefore, d.uci, d.san, d.phase, e],
  );
  const concepts = e
    ? [...new Map(e.tags.filter((t) => !CONSEQUENCE_TAGS.has(t)).map((t) => conceptFor(t)).filter(Boolean).map((c) => [c!.id, c!])).values()].slice(0, 2)
    : [];
  const playedBest = d.bestPv?.[0] === d.uci;

  return (
    <div className="details">
      <p className="bigpicture">
        Before {d.san}, {evalWords(d.winBefore, d.color)} ({Math.round(d.color === 'w' ? d.winBefore : 100 - d.winBefore)}% winning chances
        for {d.color === 'w' ? 'White' : 'Black'}). After it, {evalWords(d.winAfter, d.color)}
        {Math.abs(d.winAfter - d.winBefore) >= 1 ? ` (${Math.round(d.color === 'w' ? d.winAfter : 100 - d.winAfter)}%)` : ''}.
      </p>

      <details className="overview" open={d.drop >= 5}>
        <summary>Reading the position before {d.san}</summary>
        <ul>
          {e?.threatLine && (
            <li>
              <span className="ov-icon">◎</span>
              {d.color === 'w' ? 'Black' : 'White'} is threatening {e.threatLine}. Any move that ignores this loses.
            </li>
          )}
          {overview.map((o, i) => (
            <li key={i}>
              <span className="ov-icon">{o.icon}</span>
              {o.text}
            </li>
          ))}
        </ul>
        <p className="phase-plan">
          <b>{d.phase[0].toUpperCase() + d.phase.slice(1)}.</b> {PHASE_PLAN[d.phase].replace(/^[^:]+: (.)/, (_m, c: string) => c.toUpperCase())}
        </p>
      </details>

      {priority && (
        <div className={`priority ${priority.served === true ? 'ok' : priority.served === false ? 'miss' : ''}`}>
          <div className="reasons-title">Zoom out: what the position asked for</div>
          <p>{priority.need}</p>
          <p className="verdict">{priority.verdict}</p>
        </div>
      )}

      {e && e.bad.length > 0 && (
        <div className="reasons bad">
          <div className="reasons-title">What went wrong</div>
          <ul>
            {e.bad.map((r, i) => (
              <li key={i}>{r.text}</li>
            ))}
          </ul>
        </div>
      )}
      {d.replyPv && d.replyPv.length > 0 && (d.drop >= 5 || !playedBest) && (
        <Steps title={`What happens after ${d.san}`} kind="reply" base={d.fenAfter} pv={d.replyPv} onLine={d.onLine} />
      )}

      {e && e.good.length > 0 && (
        <div className="reasons good">
          <div className="reasons-title">{e.bestSan ? `Why ${e.bestSan} is better` : 'Why it works'}</div>
          <ul>
            {e.good.map((r, i) => (
              <li key={i}>{r.text}</li>
            ))}
          </ul>
        </div>
      )}
      {d.bestPv && d.bestPv.length > 0 && (
        <Steps title={playedBest ? 'How the game should continue' : `The better line, starting with ${e?.bestSan ?? 'the engine move'}`} kind="best" base={d.fenBefore} pv={d.bestPv} onLine={d.onLine} />
      )}
      {d.threatPv && e?.threatLine && (
        <Steps title="What the opponent was threatening" kind="threat" base={nullMoveFen(d.fenBefore)} pv={d.threatPv.slice(0, 4)} onLine={d.onLine} />
      )}

      {principles.length > 0 && (
        <div className="principles">
          <div className="reasons-title">Chess principles at work</div>
          {principles.map((p, i) => (
            <div key={i} className={`principle ${p.good ? 'good' : ''}`}>
              <b>
                {p.good ? '✓' : '✗'} {p.title}
              </b>
              <p>{p.text}</p>
            </div>
          ))}
        </div>
      )}

      {concepts.length > 0 && (
        <div className="concepts">
          <div className="reasons-title">The lesson</div>
          {concepts.map((c) => (
            <ConceptCard key={c.id} c={c} compact />
          ))}
        </div>
      )}
    </div>
  );
}
