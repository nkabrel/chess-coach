import type { Ply } from '../lib/analysis';
import { LABELS } from '../lib/labels';

interface Props {
  plies: Ply[];
  current: number; // ply index (-1 = start)
  onSelect: (i: number) => void;
  you: 'w' | 'b' | null;
}

/** White's winning chances over the game; dots mark mistakes. Click to jump. */
export function EvalGraph({ plies, current, onSelect, you }: Props) {
  const W = 600;
  const H = 120;
  const n = plies.length;
  const x = (i: number) => ((i + 1) / n) * W;
  const y = (win: number) => H - (win / 100) * H;
  const pts = [`0,${y(plies[0]?.winBefore ?? 50)}`, ...plies.map((p, i) => `${x(i)},${y(p.winAfter)}`)];
  const area = `M0,${H} L${pts.join(' L')} L${W},${H} Z`;
  const line = `M${pts.join(' L')}`;
  const marks = plies.filter((p) => ['blunder', 'mistake', 'inaccuracy', 'great'].includes(p.label));

  const onClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width) * n) - 1;
    onSelect(Math.max(-1, Math.min(n - 1, i)));
  };

  return (
    <div className="graph">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" onClick={onClick} role="img" aria-label="Winning chances over the game">
        <rect x="0" y="0" width={W} height={H} className="graph-bg" />
        <path d={area} className="graph-area" />
        <line x1="0" x2={W} y1={H / 2} y2={H / 2} className="graph-mid" />
        <path d={line} className="graph-line" vectorEffect="non-scaling-stroke" />
        {current >= 0 && <line x1={x(current)} x2={x(current)} y1="0" y2={H} className="graph-cursor" vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="graph-dots">
        {marks.map((p) => (
          <button
            key={p.index}
            className={`graph-dot ${you && p.color !== you ? 'theirs' : ''}`}
            style={{ left: `${(x(p.index) / W) * 100}%`, top: `${(y(p.winAfter) / H) * 100}%`, background: LABELS[p.label].color }}
            title={`${p.moveNumber}${p.color === 'w' ? '.' : '...'}${p.san} · ${LABELS[p.label].name}`}
            onClick={() => onSelect(p.index)}
          />
        ))}
      </div>
    </div>
  );
}
