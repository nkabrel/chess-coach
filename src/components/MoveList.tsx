import { useEffect, useRef } from 'react';
import type { Ply } from '../lib/analysis';
import { LABELS } from '../lib/labels';

const SHOW_SYMBOL = new Set(['blunder', 'mistake', 'inaccuracy', 'great', 'best', 'book']);

export function MoveList({ plies, current, onSelect }: { plies: Ply[]; current: number; onSelect: (i: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // scroll only inside the list, never the page
    const box = ref.current;
    const el = box?.querySelector<HTMLElement>('.mv.active');
    if (!box || !el) return;
    const top = el.offsetTop;
    if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - 30) box.scrollTop = top - box.clientHeight / 2;
  }, [current]);

  const rows: { num: number; w?: Ply; b?: Ply }[] = [];
  for (const p of plies) {
    if (p.color === 'w' || !rows.length) rows.push({ num: p.moveNumber, [p.color]: p });
    else rows[rows.length - 1].b = p;
  }
  const cell = (p?: Ply) =>
    p ? (
      <button className={`mv ${p.index === current ? 'active' : ''} l-${p.label}`} onClick={() => onSelect(p.index)}>
        <span className="mv-san">{p.san}</span>
        {SHOW_SYMBOL.has(p.label) && (
          <span className="mv-sym" style={{ color: LABELS[p.label].color }} title={LABELS[p.label].name}>
            {p.label === 'best' ? '' : LABELS[p.label].symbol}
          </span>
        )}
      </button>
    ) : (
      <span className="mv empty" />
    );
  return (
    <div className="movelist" ref={ref}>
      {rows.map((r) => (
        <div className="mv-row" key={r.num}>
          <span className="mv-num">{r.num}.</span>
          {cell(r.w)}
          {cell(r.b)}
        </div>
      ))}
    </div>
  );
}
