import type { Analysis, Phase } from '../lib/analysis';
import { conceptFor, CONCEPTS, CONSEQUENCE_TAGS } from '../lib/concepts';
import { ConceptCard } from '../components/ConceptCard';
import { gameHabits } from '../lib/habits';

const PHASES: Phase[] = ['opening', 'middlegame', 'endgame'];

export function ProgressView({ games, onOpen }: { games: Analysis[]; onOpen: (id: string) => void }) {
  const mine = games.filter((g) => g.you).sort((a, b) => a.createdAt - b.createdAt);
  if (mine.length === 0)
    return (
      <div className="empty-state">
        <h2>Your progress shows up here</h2>
        <p>
          Once you've analysed a few games where the coach knows which side you played, this page shows your patterns: which
          tactics you keep falling for, which chances you keep missing, which phase of the game costs you most, and how your openings
          are going.
        </p>
      </div>
    );

  const acc = mine.map((g) => g.summary.accuracy[g.you!]);
  const avgAcc = acc.reduce((a, b) => a + b, 0) / acc.length;
  const errs = mine.map((g) => (g.summary.counts[g.you!].blunder ?? 0) + (g.summary.counts[g.you!].mistake ?? 0));
  const avgErr = errs.reduce((a, b) => a + b, 0) / errs.length;

  // tags aggregated by concept: allowed (fell for) vs missed (didn't see)
  const fell = new Map<string, number>();
  const missed = new Map<string, number>();
  for (const g of mine)
    for (const [t, n] of Object.entries(g.summary.tags[g.you!])) {
      const c = conceptFor(t);
      if (!c || CONSEQUENCE_TAGS.has(t)) continue;
      const m = t.startsWith('missed_') ? missed : fell;
      m.set(c.id, (m.get(c.id) ?? 0) + n);
    }
  const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]);
  const maxTag = Math.max(1, ...fell.values(), ...missed.values());

  const phase = PHASES.map((ph) => {
    let sum = 0;
    let n = 0;
    for (const g of mine) {
      const e = g.summary.phaseDrop[g.you!][ph];
      sum += e.avg * e.n;
      n += e.n;
    }
    return { ph, avg: n ? sum / n : 0, n };
  });
  const maxPhase = Math.max(1, ...phase.map((p) => p.avg));

  const openings = new Map<string, { n: number; score: number; acc: number; color: string }>();
  for (const g of mine) {
    const name = g.meta.opening?.name.split(':')[0] ?? 'Unknown opening';
    const key = `${name}|${g.you}`;
    const o = openings.get(key) ?? { n: 0, score: 0, acc: 0, color: g.you === 'w' ? 'White' : 'Black' };
    const r = g.meta.result;
    const s = r === '1/2-1/2' ? 0.5 : (r === '1-0') === (g.you === 'w') && r !== '*' ? 1 : 0;
    o.acc = (o.acc * o.n + g.summary.accuracy[g.you!]) / (o.n + 1);
    o.n++;
    o.score += s;
    openings.set(key, o);
  }

  const focus = top(fell)[0]?.[0] ?? top(missed)[0]?.[0];

  // sparkline
  const W = 300;
  const H = 60;
  const spark = acc.map((a, i) => `${acc.length === 1 ? W / 2 : (i / (acc.length - 1)) * W},${H - (a / 100) * H}`).join(' ');

  return (
    <div className="progress">
      <div className="stats">
        <div className="card stat">
          <div className="stat-num">{mine.length}</div>
          <div className="muted small">games analysed</div>
        </div>
        <div className="card stat">
          <div className="stat-num">{avgAcc.toFixed(1)}%</div>
          <div className="muted small">average accuracy</div>
          <svg viewBox={`0 0 ${W} ${H}`} className="spark" preserveAspectRatio="none">
            <polyline points={spark} />
          </svg>
        </div>
        <div className="card stat">
          <div className="stat-num">{avgErr.toFixed(1)}</div>
          <div className="muted small">mistakes + blunders per game</div>
        </div>
      </div>

      {focus && (
        <div className="card focus">
          <div className="reasons-title">Your #1 thing to work on</div>
          <ConceptCard c={CONCEPTS[focus]} count={(fell.get(focus) ?? 0) + (missed.get(focus) ?? 0)} />
        </div>
      )}

      <div className="card">
        <div className="reasons-title">Your habits across games</div>
        {(() => {
          const all = mine.map((g) => gameHabits(g, g.you!));
          const labels = [...new Set(all.flatMap((h) => h.items.map((i) => i.label)))];
          return labels.map((l) => {
            const xs = all.flatMap((h) => h.items.filter((i) => i.label === l && i.ok !== null));
            const ok = xs.filter((i) => i.ok).length;
            return (
              <div className="bar-row" key={l}>
                <span>{l}</span>
                <div className="bar">
                  <i className="good" style={{ width: `${(ok / Math.max(1, xs.length)) * 100}%`, background: 'var(--l-best)' }} />
                </div>
                <b>
                  {ok}/{xs.length}
                </b>
              </div>
            );
          });
        })()}
      </div>

      <div className="two-col">
        <div className="card">
          <div className="reasons-title">What you keep allowing</div>
          {top(fell).length === 0 && <p className="muted">Nothing recurring yet.</p>}
          {top(fell).map(([id, n]) => (
            <div className="bar-row" key={id}>
              <span>{CONCEPTS[id].title}</span>
              <div className="bar">
                <i className="bad" style={{ width: `${(n / maxTag) * 100}%` }} />
              </div>
              <b>{n}</b>
            </div>
          ))}
        </div>
        <div className="card">
          <div className="reasons-title">Chances you keep missing</div>
          {top(missed).length === 0 && <p className="muted">Nothing recurring yet.</p>}
          {top(missed).map(([id, n]) => (
            <div className="bar-row" key={id}>
              <span>{CONCEPTS[id].title}</span>
              <div className="bar">
                <i className="good" style={{ width: `${(n / maxTag) * 100}%` }} />
              </div>
              <b>{n}</b>
            </div>
          ))}
        </div>
      </div>

      <div className="two-col">
        <div className="card">
          <div className="reasons-title">Where your points go (avg. winning chances lost per move)</div>
          {phase.map((p) => (
            <div className="bar-row" key={p.ph}>
              <span style={{ textTransform: 'capitalize' }}>{p.ph}</span>
              <div className="bar">
                <i className="warn" style={{ width: `${(p.avg / maxPhase) * 100}%` }} />
              </div>
              <b>{p.n ? `${p.avg.toFixed(1)}%` : '–'}</b>
            </div>
          ))}
        </div>
        <div className="card">
          <div className="reasons-title">Your openings</div>
          <table className="openings">
            <thead>
              <tr>
                <th>Opening</th>
                <th>as</th>
                <th>games</th>
                <th>score</th>
                <th>acc.</th>
              </tr>
            </thead>
            <tbody>
              {[...openings.entries()]
                .sort((a, b) => b[1].n - a[1].n)
                .map(([k, o]) => (
                  <tr key={k}>
                    <td>{k.split('|')[0]}</td>
                    <td>{o.color}</td>
                    <td>{o.n}</td>
                    <td>{Math.round((o.score / o.n) * 100)}%</td>
                    <td>{Math.round(o.acc)}%</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div className="reasons-title">Recent games</div>
        {[...mine].reverse().slice(0, 10).map((g) => (
          <button key={g.id} className="game-row" onClick={() => onOpen(g.id)}>
            <span className="vs">
              {g.meta.white} – {g.meta.black}
            </span>
            <span className="muted small">{g.meta.result}</span>
            <span className="pill">{Math.round(g.summary.accuracy[g.you!])}%</span>
          </button>
        ))}
      </div>
    </div>
  );
}
