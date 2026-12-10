import { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { allPuzzles, savePuzzle, schedule, type Puzzle } from '../lib/store';
import { Board } from '../components/Board';
import { conceptFor, tagLabel } from '../lib/concepts';
import { ConceptCard } from '../components/ConceptCard';

export function PracticeView({ onOpenGame }: { onOpenGame: (gameId: string, ply: number) => void }) {
  const [puzzles, setPuzzles] = useState<Puzzle[] | null>(null);
  const [filter, setFilter] = useState<string | null>(null);
  const [current, setCurrent] = useState<Puzzle | null>(null);
  const [fen, setFen] = useState<string>('');
  const [status, setStatus] = useState<'solve' | 'right' | 'wrong' | 'revealed'>('solve');
  const [tries, setTries] = useState(0);

  useEffect(() => {
    void allPuzzles().then(setPuzzles);
  }, []);

  const queue = useMemo(() => {
    if (!puzzles) return [];
    return puzzles
      .filter((p) => !filter || p.tags.some((t) => conceptFor(t)?.id === filter))
      .filter((p) => p.due <= Date.now())
      .sort((a, b) => a.box - b.box || a.due - b.due);
  }, [puzzles, filter]);

  const topics = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of puzzles ?? []) for (const id of new Set(p.tags.map((t) => conceptFor(t)?.id).filter(Boolean) as string[])) m.set(id, (m.get(id) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [puzzles]);

  const startNext = (list = queue) => {
    const p = list.find((x) => x.id !== current?.id) ?? list[0] ?? null;
    setCurrent(p);
    setFen(p?.fen ?? '');
    setStatus('solve');
    setTries(0);
  };

  const finish = async (p: Puzzle, correct: boolean) => {
    const updated = schedule(p, correct);
    await savePuzzle(updated);
    setPuzzles((ps) => ps?.map((x) => (x.id === p.id ? updated : x)) ?? null);
  };

  const onMove = (from: string, to: string): boolean => {
    if (!current || status !== 'solve') return false;
    const c = new Chess(current.fen);
    let m;
    try {
      m = c.move({ from, to, promotion: 'q' });
    } catch {
      return false;
    }
    const uci = m.from + m.to + (m.promotion ?? '');
    setFen(c.fen());
    if (current.solutions.includes(uci)) {
      setStatus('right');
      void finish(current, tries === 0);
    } else {
      setStatus('wrong');
      setTries((t) => t + 1);
      window.setTimeout(() => {
        setFen(current.fen);
        setStatus('solve');
      }, 1100);
    }
    return true;
  };

  if (!puzzles) return <div className="center muted">Loading…</div>;

  if (!puzzles.length)
    return (
      <div className="empty-state">
        <h2>No puzzles yet</h2>
        <p>
          Every mistake and blunder you make in an analysed game becomes a puzzle here. You get the same position back and have to
          find the better move. Puzzles you solve come back later and later (spaced repetition); ones you miss come back soon.
        </p>
        <p className="muted">Analyse a game where you've marked which side you played, and your puzzles will appear here.</p>
      </div>
    );

  const toMove = current ? (current.fen.split(' ')[1] === 'w' ? 'White' : 'Black') : '';
  const mastered = puzzles.filter((p) => p.box >= 3).length;

  return (
    <div className="practice">
      <div className="practice-left">
        {current ? (
          <Board fen={fen} orientation={current.fen.split(' ')[1] === 'w' ? 'white' : 'black'} onMove={status === 'solve' ? onMove : undefined} id="practice" />
        ) : (
          <div className="practice-start card">
            <h2>Train on your own mistakes</h2>
            <p>
              <strong>{queue.length}</strong> puzzle{queue.length === 1 ? '' : 's'} due now · {puzzles.length} in total · {mastered} mastered
            </p>
            <button className="primary big" disabled={!queue.length} onClick={() => startNext()}>
              {queue.length ? 'Start training →' : 'All done for now ✓'}
            </button>
          </div>
        )}
      </div>
      <div className="practice-right">
        <div className="card">
          <div className="reasons-title">Focus</div>
          <div className="tag-row">
            <button className={`pill ${!filter ? 'on' : ''}`} onClick={() => setFilter(null)}>
              All
            </button>
            {topics.map(([id, n]) => (
              <button key={id} className={`pill ${filter === id ? 'on' : ''}`} onClick={() => setFilter(id)}>
                {conceptFor(id)?.title} · {n}
              </button>
            ))}
          </div>
          <div className="muted small">{queue.length} due in this selection</div>
        </div>

        {current && (
          <div className="card puzzle-card">
            <h3>{toMove} to move. Find the best continuation.</h3>
            <p className="muted small">In your game you played {current.played} here.</p>
            {status === 'solve' && tries > 0 && (
              <p className="muted">
                Hint: {current.tags.length ? `think about ${tagLabel(current.tags[0]).toLowerCase().replace('missed: ', '')}.` : 'check every forcing move.'}
              </p>
            )}
            {status === 'wrong' && <p className="try-wrong">Not that one. Try again.</p>}
            {status === 'right' && (
              <p className="try-right">✓ Correct! {tries === 0 ? 'First try.' : `Solved after ${tries} miss${tries > 1 ? 'es' : ''}.`}</p>
            )}
            {status === 'revealed' && (
              <p>
                The answer was <strong>{current.bestSan}</strong>.
              </p>
            )}
            {(status === 'right' || status === 'revealed') && (
              <>
                <p className="headline small">{current.headline}</p>
                {conceptFor(current.tags[0] ?? '') && <ConceptCard c={conceptFor(current.tags[0])!} compact />}
              </>
            )}
            <div className="row">
              {status === 'solve' && (
                <button
                  className="ghost"
                  onClick={() => {
                    setStatus('revealed');
                    void finish(current, false);
                  }}
                >
                  Show answer
                </button>
              )}
              {(status === 'right' || status === 'revealed') && (
                <>
                  <button className="primary" onClick={() => startNext(queue.filter((q) => q.id !== current.id))}>
                    Next puzzle →
                  </button>
                  <button className="ghost" onClick={() => onOpenGame(current.gameId, current.ply)}>
                    Open in game
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
