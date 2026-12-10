import { useCallback, useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import type { Analysis, Ply } from '../lib/analysis';
import { formatEval, winPct, findThreat, timeCap } from '../lib/analysis';
import type { Color } from '../lib/board';
import { getEngine } from '../lib/engine';
import { explainMove, pvToSan, type Explanation } from '../lib/explain';
import { conceptFor } from '../lib/concepts';
import { LABELS, ARROW_COLORS } from '../lib/labels';
import { acceptableMoves } from '../lib/practice';
import { Board, type BoardArrow } from '../components/Board';
import { EvalGraph } from '../components/EvalGraph';
import { MoveList } from '../components/MoveList';
import { ConceptCard } from '../components/ConceptCard';
import { Report } from '../components/Report';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

interface Preview {
  baseFen: string;
  pv: string[];
  step: number;
  title: string;
}
interface Explore {
  fen: string;
  fenAfter: string;
  uci: string;
  san: string;
  loading: boolean;
  explanation?: Explanation;
  label?: string;
  evalText?: string;
  whiteWin?: number;
  replyPv?: string[];
}
interface Try {
  ply: number;
  status: 'thinking' | 'correct' | 'wrong';
  attemptFen?: string;
  attemptSan?: string;
}

function fenAfterLine(fen: string, pv: string[], steps: number) {
  const c = new Chess(fen);
  let last: { from: string; to: string } | null = null;
  for (let i = 0; i < steps && i < pv.length; i++) {
    try {
      const m = c.move({ from: pv[i].slice(0, 2), to: pv[i].slice(2, 4), promotion: pv[i][4] });
      last = { from: m.from, to: m.to };
    } catch {
      break;
    }
  }
  return { fen: c.fen(), last };
}

const moveName = (p: Ply) => `${p.moveNumber}${p.color === 'w' ? '.' : '...'}${p.san}`;
const sideName = (c: Color) => (c === 'w' ? 'White' : 'Black');

export function ReviewView({ analysis, onSetYou, initialPly }: { analysis: Analysis; onSetYou: (c: Color) => void; initialPly?: number }) {
  const { plies, meta, you } = analysis;
  const [current, setCurrent] = useState<number>(() => initialPly ?? -1);
  const [tab, setTab] = useState<'coach' | 'report'>(initialPly !== undefined ? 'coach' : 'report');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [explore, setExplore] = useState<Explore | null>(null);
  const [tryMode, setTryMode] = useState<Try | null>(null);
  const [flipped, setFlipped] = useState(you === 'b');

  const ply = current >= 0 ? plies[current] : null;
  const orientation = flipped ? 'black' : 'white';

  const go = useCallback(
    (i: number) => {
      setPreview(null);
      setExplore(null);
      setTryMode(null);
      setCurrent(Math.max(-1, Math.min(plies.length - 1, i)));
      setTab('coach');
    },
    [plies.length],
  );

  const keyMoments = useMemo(
    () => [...analysis.summary.critical].filter((i) => !you || plies[i].color === you).sort((a, b) => a - b),
    [analysis, you, plies],
  );

  // keyboard navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
      if (preview) {
        if (e.key === 'ArrowRight') setPreview({ ...preview, step: Math.min(preview.pv.length, preview.step + 1) });
        else if (e.key === 'ArrowLeft') setPreview({ ...preview, step: Math.max(0, preview.step - 1) });
        else if (e.key === 'Escape') setPreview(null);
        else return;
      } else {
        if (e.key === 'ArrowRight') go(current + 1);
        else if (e.key === 'ArrowLeft') go(current - 1);
        else if (e.key === 'Home') go(-1);
        else if (e.key === 'End') go(plies.length - 1);
        else if (e.key === 'ArrowDown') go(keyMoments.find((i) => i > current) ?? current);
        else if (e.key === 'ArrowUp') go([...keyMoments].reverse().find((i) => i < current) ?? current);
        else if (e.key === 'Escape') {
          setExplore(null);
          setTryMode(null);
        } else return;
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [preview, current, go, plies.length, keyMoments]);

  // ---------- what the board shows ----------
  let fen = ply ? ply.fenAfter : (plies[0]?.fenBefore ?? START);
  let lastMove: { from: string; to: string } | null = ply ? { from: ply.uci.slice(0, 2), to: ply.uci.slice(2, 4) } : null;
  let arrows: BoardArrow[] = [];
  let highlights: { square: string; kind: 'danger' | 'target' }[] = [];
  let whiteWin: number | null = ply ? ply.winAfter : (plies[0] ? plies[0].winBefore : 50);
  let evalText = ply ? formatEval(ply.evalAfter) : plies[0] ? formatEval(plies[0].lines[0]) : '0.0';
  let onMove: ((from: string, to: string) => boolean) | undefined;

  if (tryMode) {
    const tp = plies[tryMode.ply];
    fen = tryMode.attemptFen ?? tp.fenBefore;
    lastMove = null;
    whiteWin = null;
    if (tryMode.status !== 'correct') onMove = (from, to) => attempt(tp, from, to);
  } else if (preview) {
    const r = fenAfterLine(preview.baseFen, preview.pv, preview.step);
    fen = r.fen;
    lastMove = r.last;
    const next = preview.pv[preview.step];
    if (next) arrows = [{ from: next.slice(0, 2), to: next.slice(2, 4), color: ARROW_COLORS.preview }];
  } else if (explore) {
    fen = explore.fenAfter;
    lastMove = { from: explore.uci.slice(0, 2), to: explore.uci.slice(2, 4) };
    if (explore.whiteWin !== undefined) {
      whiteWin = explore.whiteWin;
      evalText = explore.evalText ?? '';
    }
    if (explore.explanation) {
      arrows = arrowsFor(explore.explanation, ['best', 'excellent', 'good'].includes(explore.label ?? ''));
      highlights = explore.explanation.highlights;
    }
    onMove = (from, to) => tryExplore(explore.fen, from, to);
  } else {
    if (ply?.explanation) {
      arrows = arrowsFor(ply.explanation, ply.drop < 5);
      highlights = ply.explanation.highlights;
    } else if (ply && ply.lines[0] && ply.lines[0].pv[0] !== ply.uci && ply.label !== 'book' && ply.label !== 'forced') {
      const b = ply.lines[0].pv[0];
      arrows = [{ from: b.slice(0, 2), to: b.slice(2, 4), color: 'rgba(63,166,107,.55)' }];
    }
    onMove = (from, to) => tryExplore(fen, from, to);
  }

  function arrowsFor(e: Explanation, playedWasGood: boolean): BoardArrow[] {
    return e.arrows
      .filter((a) => !(playedWasGood && a.kind === 'played'))
      .map((a) => ({
        from: a.from,
        to: a.to,
        color:
          a.kind === 'played' ? ARROW_COLORS.played : a.kind === 'best' ? ARROW_COLORS.best : a.kind === 'reply' ? ARROW_COLORS.reply : ARROW_COLORS.threat,
      }));
  }

  // ---------- explore: "what if I play this instead?" ----------
  function tryExplore(fromFen: string, from: string, to: string): boolean {
    const c = new Chess(fromFen);
    let m;
    try {
      m = c.move({ from, to, promotion: 'q' });
    } catch {
      return false;
    }
    const uci = m.from + m.to + (m.promotion ?? '');
    const state: Explore = { fen: fromFen, fenAfter: c.fen(), uci, san: m.san, loading: true };
    setPreview(null);
    setExplore(state);
    setTab('coach');
    void (async () => {
      const engine = getEngine();
      const next = plies.find((p) => p.fenBefore === fromFen);
      const lines = next?.lines ?? (await engine.analyse(fromFen, { depth: analysis.depth, multipv: 3, movetime: timeCap(analysis.depth) }));
      const over = c.isGameOver();
      const reply = over ? null : (await engine.analyse(c.fen(), { depth: analysis.depth, multipv: 1, movetime: timeCap(analysis.depth) }))[0];
      const evalLine = c.isCheckmate()
        ? { cp: null, mate: c.turn() === 'w' ? -0.5 : 0.5 }
        : reply ?? { cp: 0, mate: null };
      const threat = await findThreat(fromFen);
      const S = fromFen.split(' ')[1] as Color;
      const sign = S === 'w' ? 1 : -1;
      const winBefore = winPct(lines[0]);
      const winAfter = winPct(evalLine);
      const drop = Math.max(0, sign * (winBefore - winAfter));
      const label = lines[0].pv[0] === uci ? 'best' : drop >= 15 ? 'blunder' : drop >= 10 ? 'mistake' : drop >= 5 ? 'inaccuracy' : drop < 2 ? 'excellent' : 'good';
      const explanation = explainMove({
        fenBefore: fromFen,
        uci,
        san: m.san,
        lines,
        reply: reply && reply.pv.length ? reply : null,
        threat,
        drop,
        winBefore,
        winAfter,
        label,
        onlyMove: false,
        missedWin: false,
      });
      setExplore((cur) =>
        cur && cur.uci === uci && cur.fen === fromFen
          ? { ...cur, loading: false, explanation, label, evalText: formatEval(evalLine), whiteWin: winAfter, replyPv: reply?.pv }
          : cur,
      );
    })();
    return true;
  }

  // ---------- try mode: find the better move yourself ----------
  function attempt(tp: Ply, from: string, to: string): boolean {
    const c = new Chess(tp.fenBefore);
    let m;
    try {
      m = c.move({ from, to, promotion: 'q' });
    } catch {
      return false;
    }
    const uci = m.from + m.to + (m.promotion ?? '');
    const ok = acceptableMoves(tp).includes(uci);
    if (ok) {
      setTryMode({ ply: tp.index, status: 'correct', attemptFen: c.fen(), attemptSan: m.san });
      return true;
    }
    setTryMode({ ply: tp.index, status: 'wrong', attemptFen: c.fen(), attemptSan: m.san });
    window.setTimeout(() => setTryMode((t) => (t && t.status === 'wrong' ? { ply: t.ply, status: 'thinking' } : t)), 1400);
    return true;
  }

  // ---------- render ----------
  const youName = you ? (you === 'w' ? meta.white : meta.black) : null;

  return (
    <div className="review">
      <div className="review-left">
        <PlayerLine color={flipped ? 'w' : 'b'} name={flipped ? meta.white : meta.black} elo={flipped ? meta.whiteElo : meta.blackElo} you={you} result={meta.result} />
        <Board
          fen={fen}
          orientation={orientation}
          arrows={arrows}
          lastMove={lastMove}
          highlights={highlights}
          whiteWin={whiteWin}
          evalText={evalText}
          onMove={onMove}
        />
        <PlayerLine color={flipped ? 'b' : 'w'} name={flipped ? meta.black : meta.white} elo={flipped ? meta.blackElo : meta.whiteElo} you={you} />
        <div className="controls">
          <button onClick={() => go(-1)} title="Start (Home)">⏮</button>
          <button onClick={() => go(current - 1)} title="Back (←)">◀</button>
          <button onClick={() => go(current + 1)} title="Forward (→)">▶</button>
          <button onClick={() => go(plies.length - 1)} title="End (End)">⏭</button>
          <span className="sep" />
          <button onClick={() => go([...keyMoments].reverse().find((i) => i < current) ?? current)} title="Previous key moment (↑)">
            ↑ key
          </button>
          <button onClick={() => go(keyMoments.find((i) => i > current) ?? current)} title="Next key moment (↓)">
            key ↓
          </button>
          <span className="sep" />
          <button onClick={() => setFlipped((f) => !f)} title="Flip board">⇅</button>
        </div>
        <EvalGraph plies={plies} current={current} onSelect={go} you={you} />
        <div className="legend">
          <span><i style={{ background: ARROW_COLORS.played }} /> your move</span>
          <span><i style={{ background: ARROW_COLORS.best }} /> better</span>
          <span><i style={{ background: ARROW_COLORS.reply }} /> their reply</span>
          <span><i style={{ background: ARROW_COLORS.threat }} /> threat</span>
          <span className="muted">Drag any piece to ask "what if?"</span>
        </div>
      </div>

      <div className="review-right">
        {!you && (
          <div className="banner">
            Which side were you?
            <button onClick={() => onSetYou('w')}>White ({meta.white})</button>
            <button onClick={() => onSetYou('b')}>Black ({meta.black})</button>
          </div>
        )}
        <div className="tabs">
          <button className={tab === 'report' ? 'on' : ''} onClick={() => setTab('report')}>
            Game report
          </button>
          <button className={tab === 'coach' ? 'on' : ''} onClick={() => setTab('coach')}>
            Coach
          </button>
        </div>

        {tab === 'report' ? (
          <Report analysis={analysis} youName={youName} onJump={go} />
        ) : (
          <div className="coach">
            {preview && !tryMode && (
              <div className="preview-bar">
                <span>
                  ▶ {preview.title}: move {preview.step}/{preview.pv.length}
                </span>
                <button onClick={() => setPreview({ ...preview, step: Math.max(0, preview.step - 1) })}>◀</button>
                <button onClick={() => setPreview({ ...preview, step: Math.min(preview.pv.length, preview.step + 1) })}>▶</button>
                <button onClick={() => setPreview(null)}>✕ close</button>
              </div>
            )}
            {tryMode ? (
              <TryPanel
                ply={plies[tryMode.ply]}
                t={tryMode}
                onReveal={() => {
                  setTryMode(null);
                  setCurrent(tryMode.ply);
                }}
              />
            ) : explore ? (
              <ExplorePanel e={explore} onBack={() => setExplore(null)} onLine={(pv, title, base) => setPreview({ baseFen: base, pv, step: 1, title })} />
            ) : (
              <>
                {ply ? (
                  <PlyPanel
                    ply={ply}
                    you={you}
                    onLine={(base, pv, title) => setPreview({ baseFen: base, pv, step: 1, title })}
                    onTry={() => {
                      setPreview(null);
                      setTryMode({ ply: ply.index, status: 'thinking' });
                      setFlipped(ply.color === 'b');
                    }}
                    opening={meta.opening && ply.index <= meta.opening.lastBookPly ? meta.opening.name : null}
                  />
                ) : (
                  <div className="coach-empty">
                    <h3>Ready when you are</h3>
                    <p>
                      Use → to step through the game, or <strong>key ↓</strong> to jump straight to the moments that decided it. The dots on
                      the graph mark mistakes, too.
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        )}
        <MoveList plies={plies} current={current} onSelect={go} />
      </div>
    </div>
  );
}

// ---------------- panels ----------------

function PlayerLine({ color, name, elo, you, result }: { color: Color; name: string; elo?: string; you: Color | null; result?: string }) {
  return (
    <div className="players">
      <span className="player">
        <span className={`dot ${color === 'w' ? 'white' : 'black'}`} /> {name} {elo && <em>{elo}</em>}
        {you === color && <span className="pill">you</span>}
      </span>
      {result && <span className="result">{result}</span>}
    </div>
  );
}

function Badge({ label }: { label: string }) {
  const l = LABELS[label as keyof typeof LABELS];
  if (!l) return null;
  return (
    <span className="badge" style={{ background: l.color }}>
      {l.symbol} {l.name}
    </span>
  );
}

function Lines({
  e,
  fenBefore,
  fenAfter,
  lines,
  reply,
  threat,
  onLine,
}: {
  e: Explanation;
  fenBefore: string;
  fenAfter: string;
  lines: { pv: string[] }[];
  reply: { pv: string[] } | null;
  threat: { pv: string[] } | null;
  onLine: (base: string, pv: string[], title: string) => void;
}) {
  const nullFen = (() => {
    const p = fenBefore.split(' ');
    p[1] = p[1] === 'w' ? 'b' : 'w';
    p[3] = '-';
    return p.join(' ');
  })();
  return (
    <div className="lines">
      {e.bestSan && lines[0] && (
        <button className="line best" onClick={() => onLine(fenBefore, lines[0].pv.slice(0, 10), 'Better line')}>
          <b>Better line</b> {e.bestLine}
        </button>
      )}
      {reply && e.replyLine && (
        <button className="line reply" onClick={() => onLine(fenAfter, reply.pv.slice(0, 10), 'What happens next')}>
          <b>What happens next</b> {e.replyLine}
        </button>
      )}
      {threat && e.threatLine && (
        <button className="line threat" onClick={() => onLine(nullFen, threat.pv.slice(0, 6), 'The threat')}>
          <b>The threat</b> {e.threatLine}
        </button>
      )}
    </div>
  );
}

function Explained({ e }: { e: Explanation }) {
  const concepts = [...new Set(e.tags.map((t) => conceptFor(t)).filter(Boolean))].slice(0, 2);
  return (
    <>
      {e.bad.length > 0 && (
        <div className="reasons bad">
          <div className="reasons-title">What went wrong</div>
          <ul>
            {e.bad.map((r, i) => (
              <li key={i}>{r.text}</li>
            ))}
          </ul>
        </div>
      )}
      {e.good.length > 0 && (
        <div className="reasons good">
          <div className="reasons-title">{e.bestSan ? `Why ${e.bestSan} is better` : 'Why it works'}</div>
          <ul>
            {e.good.map((r, i) => (
              <li key={i}>{r.text}</li>
            ))}
          </ul>
        </div>
      )}
      {concepts.length > 0 && (
        <div className="concepts">
          <div className="reasons-title">The lesson</div>
          {concepts.map((c) => (
            <ConceptCard key={c!.id} c={c!} compact />
          ))}
        </div>
      )}
    </>
  );
}

function PlyPanel({
  ply,
  you,
  onLine,
  onTry,
  opening,
}: {
  ply: Ply;
  you: Color | null;
  onLine: (base: string, pv: string[], title: string) => void;
  onTry: () => void;
  opening: string | null;
}) {
  const e = ply.explanation;
  const yours = !you || ply.color === you;
  const best = ply.lines[0];
  const bestSan = best ? pvToSan(ply.fenBefore, best.pv, 1).replace(/^\d+\.+/, '') : '';
  return (
    <div className="ply-panel">
      <div className="ply-head">
        <span className="ply-move">{moveName(ply)}</span>
        <Badge label={ply.label} />
        <span className="ply-eval">{formatEval(ply.evalAfter)}</span>
        {!yours && <span className="pill">{sideName(ply.color)}'s move</span>}
      </div>
      {e ? (
        <>
          <h3 className="headline">{e.headline}</h3>
          <div className="winchange">
            {sideName(ply.color)}'s winning chances: <strong>{e.winChange}</strong>
          </div>
          {yours && ply.drop >= 5 && (
            <button className="primary try" onClick={onTry}>
              🎯 Find the better move yourself
            </button>
          )}
          <Explained e={e} />
          <Lines e={e} fenBefore={ply.fenBefore} fenAfter={ply.fenAfter} lines={ply.lines} reply={ply.reply} threat={ply.threat} onLine={onLine} />
        </>
      ) : (
        <div className="quiet">
          {ply.label === 'book' && <p>Book move{opening ? `: ${opening}` : ''}. This is standard opening theory.</p>}
          {ply.label === 'forced' && <p>The only legal move.</p>}
          {ply.label === 'best' && <p>The engine's top choice. Nothing to add.</p>}
          {(ply.label === 'excellent' || ply.label === 'good') && (
            <p>
              A solid move. The engine slightly preferred <strong>{bestSan}</strong>, but the difference is small (
              {ply.drop.toFixed(1)}% winning chances).
            </p>
          )}
          {best && ply.label !== 'best' && ply.label !== 'book' && ply.label !== 'forced' && (
            <button className="line best" onClick={() => onLine(ply.fenBefore, best.pv.slice(0, 10), 'Engine line')}>
              <b>Engine line</b> {pvToSan(ply.fenBefore, best.pv, 7)}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function ExplorePanel({
  e,
  onBack,
  onLine,
}: {
  e: Explore;
  onBack: () => void;
  onLine: (pv: string[], title: string, base: string) => void;
}) {
  return (
    <div className="ply-panel explore">
      <div className="ply-head">
        <span className="ply-move">What if {e.san}?</span>
        {e.label && <Badge label={e.label} />}
        {e.evalText && <span className="ply-eval">{e.evalText}</span>}
        <button className="ghost" onClick={onBack}>
          ✕ back to game
        </button>
      </div>
      {e.loading || !e.explanation ? (
        <p className="thinking">
          <span className="spinner" /> Calculating…
        </p>
      ) : (
        <>
          <h3 className="headline">
            {e.label === 'best' || e.label === 'excellent'
              ? `${e.san} is a strong idea, as good as the engine's choice.`
              : e.label === 'good'
                ? `${e.san} is fine, but ${e.explanation.bestSan} was a little more precise.`
                : e.explanation.headline.replace(/^\w+: /, '')}
          </h3>
          <Explained e={e.explanation} />
          <div className="lines">
            {e.explanation.replyLine && e.replyPv && (
              <button className="line reply" onClick={() => onLine(e.replyPv!.slice(0, 10), 'What happens next', e.fenAfter)}>
                <b>What happens next</b> {e.explanation.replyLine}
              </button>
            )}
          </div>
        </>
      )}
      <p className="muted small">Keep dragging pieces to try more ideas from this position.</p>
    </div>
  );
}

function TryPanel({ ply, t, onReveal }: { ply: Ply; t: Try; onReveal: () => void }) {
  return (
    <div className="ply-panel try-panel">
      <div className="ply-head">
        <span className="ply-move">Your turn: {sideName(ply.color)} to move</span>
      </div>
      <h3 className="headline">
        In the game you played {ply.san}. Can you find something better?
      </h3>
      {t.status === 'thinking' && <p>Drag a piece on the board. Check the opponent's threats first, then look at your checks, captures and threats.</p>}
      {t.status === 'wrong' && (
        <p className="try-wrong">
          {t.attemptSan} isn't it. Try again…
        </p>
      )}
      {t.status === 'correct' && (
        <p className="try-right">
          ✓ Yes! <strong>{t.attemptSan}</strong> is the move.
        </p>
      )}
      <button className={t.status === 'correct' ? 'primary' : 'ghost'} onClick={onReveal}>
        {t.status === 'correct' ? 'See the full explanation →' : 'Show me the answer'}
      </button>
    </div>
  );
}
