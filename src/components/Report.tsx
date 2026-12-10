import type { Analysis, Label, Phase } from '../lib/analysis';
import type { Color } from '../lib/board';
import { LABELS } from '../lib/labels';
import { conceptFor, tagLabel, CONSEQUENCE_TAGS } from '../lib/concepts';
import { ConceptCard } from './ConceptCard';

const ORDER: Label[] = ['great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'blunder'];
const PHASES: Phase[] = ['opening', 'middlegame', 'endgame'];

function Ring({ value, label }: { value: number; label: string }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  return (
    <div className="ring">
      <svg viewBox="0 0 72 72">
        <circle cx="36" cy="36" r={r} className="ring-bg" />
        <circle cx="36" cy="36" r={r} className="ring-fg" strokeDasharray={`${(value / 100) * c} ${c}`} transform="rotate(-90 36 36)" />
        <text x="36" y="41" textAnchor="middle">
          {Math.round(value)}
        </text>
      </svg>
      <span>{label}</span>
    </div>
  );
}

export function story(a: Analysis): string[] {
  const { plies, meta, summary, you } = a;
  const me: Color = you ?? 'w';
  const them: Color = me === 'w' ? 'b' : 'w';
  const out: string[] = [];
  const name = (c: Color) => (you ? (c === you ? 'You' : 'Your opponent') : c === 'w' ? 'White' : 'Black');

  if (meta.opening) {
    const n = Math.floor(meta.opening.lastBookPly / 2) + 1;
    out.push(`The game opened with the ${meta.opening.name} (${meta.opening.eco}). Both sides followed known theory until about move ${n}.`);
  }
  const firstBig = plies.find((p) => p.drop >= 10);
  if (firstBig) {
    out.push(
      `The first real slip came on move ${firstBig.moveNumber}: ${name(firstBig.color).toLowerCase() === 'you' ? 'you' : name(firstBig.color)} played ${firstBig.san}${firstBig.explanation ? `, which ${firstBig.explanation.headline.replace(/^\w+: \S+ /, '')}` : ''}.`,
    );
  }
  if (summary.turningPoint !== null) {
    const p = plies[summary.turningPoint];
    if (p !== firstBig)
      out.push(
        `The game turned on move ${p.moveNumber} (${p.san}). ${name(p.color)}'s winning chances went ${p.explanation?.winChange ?? 'down sharply'}.`,
      );
  } else {
    out.push('No single move decided this game. It was a battle of small advantages.');
  }
  const pd = summary.phaseDrop[me];
  const phases = PHASES.filter((ph) => pd[ph].n >= 3);
  if (phases.length >= 2) {
    const worst = phases.reduce((a2, b) => (pd[b].avg > pd[a2].avg ? b : a2));
    const bestPh = phases.reduce((a2, b) => (pd[b].avg < pd[a2].avg ? b : a2));
    if (worst !== bestPh)
      out.push(
        `${you ? 'Your' : `${name(me)}'s`} strongest phase was the ${bestPh}; the ${worst} cost the most (an average loss of ${pd[worst].avg.toFixed(1)}% winning chances per move).`,
      );
  }
  const myBlunders = (summary.counts[me].blunder ?? 0) + (summary.counts[me].mistake ?? 0);
  const theirBlunders = (summary.counts[them].blunder ?? 0) + (summary.counts[them].mistake ?? 0);
  if (you) {
    if (myBlunders === 0) out.push('You made no mistakes or blunders. Excellent discipline.');
    else if (theirBlunders > myBlunders) out.push(`Your opponent made more serious errors (${theirBlunders}) than you did (${myBlunders}).`);
    else out.push(`You made ${myBlunders} serious error${myBlunders > 1 ? 's' : ''}; the lessons below are where the points went.`);
  }
  return out;
}

export function Report({ analysis, youName, onJump }: { analysis: Analysis; youName: string | null; onJump: (i: number) => void }) {
  const { summary, plies, meta, you } = analysis;
  const me: Color = you ?? 'w';
  const tags = Object.entries(summary.tags[me])
    .filter(([t]) => conceptFor(t) && !CONSEQUENCE_TAGS.has(t))
    .sort((a, b) => b[1] - a[1]);
  const concepts = new Map<string, number>();
  for (const [t, n] of tags) {
    const c = conceptFor(t)!;
    concepts.set(c.id, (concepts.get(c.id) ?? 0) + n);
  }
  const moments = summary.critical
    .filter((i) => !you || plies[i].color === you || plies[i].drop >= 15)
    .slice(0, 6)
    .sort((a, b) => a - b);

  return (
    <div className="report">
      <div className="report-top">
        <Ring value={summary.accuracy.w} label={`${meta.white}${you === 'w' ? ' (you)' : ''}`} />
        <div className="report-meta">
          <div className="result-big">{meta.result}</div>
          {meta.opening && <div className="muted small">{meta.opening.name}</div>}
          <div className="muted small">accuracy</div>
        </div>
        <Ring value={summary.accuracy.b} label={`${meta.black}${you === 'b' ? ' (you)' : ''}`} />
      </div>

      <table className="counts">
        <tbody>
          {ORDER.map((l) => (
            <tr key={l}>
              <td className="c">{summary.counts.w[l] ?? 0}</td>
              <td>
                <span className="dot-l" style={{ background: LABELS[l].color }} /> {LABELS[l].name}
              </td>
              <td className="c">{summary.counts.b[l] ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="story">
        <div className="reasons-title">The story of the game</div>
        {story(analysis).map((s, i) => (
          <p key={i}>{s}</p>
        ))}
      </div>

      {moments.length > 0 && (
        <div className="moments">
          <div className="reasons-title">Key moments</div>
          {moments.map((i) => {
            const p = plies[i];
            return (
              <button key={i} className="moment" onClick={() => onJump(i)}>
                <span className="dot-l" style={{ background: LABELS[p.label].color }} />
                <span className="moment-move">
                  {p.moveNumber}
                  {p.color === 'w' ? '.' : '...'}
                  {p.san}
                </span>
                <span className="moment-text">{p.explanation?.headline.replace(/^\w+: /, '') ?? LABELS[p.label].name}</span>
              </button>
            );
          })}
        </div>
      )}

      {concepts.size > 0 && (
        <div className="lessons">
          <div className="reasons-title">{youName ? 'Your lessons from this game' : 'Lessons from this game'}</div>
          {[...concepts.entries()].slice(0, 3).map(([id, n]) => (
            <ConceptCard key={id} c={conceptFor(id)!} count={n} />
          ))}
          <div className="tag-row">
            {tags.map(([t, n]) => (
              <span className="pill" key={t}>
                {tagLabel(t)} · {n}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
