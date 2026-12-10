import { useCallback, useEffect, useState } from 'react';
import { analyseGame, type Analysis, type Progress, summarise } from './lib/analysis';
import type { Color } from './lib/board';
import { allGames, deleteGame, deletePuzzlesOfGame, getGame, loadSettings, saveGame, savePuzzle, saveSettings, type Settings } from './lib/store';
import { puzzlesFrom } from './lib/practice';
import { requestCoach } from './lib/coachAI';
import { ImportView } from './views/ImportView';
import { ReviewView } from './views/ReviewView';
import { PracticeView } from './views/PracticeView';
import { ProgressView } from './views/ProgressView';
import { LearnView } from './views/LearnView';

type Route = { view: 'home' } | { view: 'review'; id: string; ply?: number } | { view: 'practice' } | { view: 'progress' } | { view: 'learn' };

function parseHash(): Route {
  const [, view, id, ply] = location.hash.replace(/^#/, '').split('/');
  if (view === 'review' && id) return { view, id, ply: ply ? Number(ply) : undefined };
  if (view === 'practice' || view === 'progress' || view === 'learn') return { view };
  return { view: 'home' };
}

export default function App() {
  const [route, setRoute] = useState<Route>(parseHash);
  const [games, setGames] = useState<Analysis[]>([]);
  const [settings, setSettingsState] = useState<Settings>(loadSettings);
  const [current, setCurrent] = useState<Analysis | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [coachStatus, setCoachStatus] = useState<Record<string, { loading: boolean; error?: string }>>({});

  // summaries are cheap, so always recompute them (keeps old saves in line with the latest scoring)
  const fresh = (g: Analysis): Analysis => ({ ...g, summary: summarise(g.plies) });
  const refresh = useCallback(() => allGames().then((gs) => setGames(gs.map(fresh))), []);
  useEffect(() => {
    void refresh();
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [refresh]);

  useEffect(() => {
    if (route.view === 'review' && current?.id !== route.id) void getGame(route.id).then((g) => setCurrent(g ? fresh(g) : null));
  }, [route, current]);

  const nav = (hash: string) => {
    location.hash = hash;
  };

  const setSettings = (s: Settings) => {
    setSettingsState(s);
    saveSettings(s);
  };

  // Optional AI commentary (only with an access code). Runs in the background; the rule-based coach is always there.
  const fetchCoach = async (a: Analysis, code = settings.coachCode) => {
    if (!code) return;
    setCoachStatus((m) => ({ ...m, [a.id]: { loading: true } }));
    try {
      const coach = await requestCoach(a, code);
      const updated = { ...a, coach };
      await saveGame(updated);
      setCurrent((cur) => (cur && cur.id === a.id ? { ...cur, coach } : cur));
      setCoachStatus((m) => ({ ...m, [a.id]: { loading: false } }));
      void refresh();
    } catch (e) {
      setCoachStatus((m) => ({ ...m, [a.id]: { loading: false, error: e instanceof Error ? e.message : String(e) } }));
    }
  };

  const analyse = async (pgn: string, you: Color | null) => {
    setError(null);
    setProgress({ stage: 'Starting the engine', done: 0, total: 1 });
    try {
      const a = await analyseGame(pgn, { depth: settings.depth, you, onProgress: setProgress });
      await saveGame(a);
      for (const p of puzzlesFrom(a)) await savePuzzle(p);
      await refresh();
      setCurrent(a);
      nav(`/review/${a.id}`);
      if (a.you) void fetchCoach(a);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setProgress(null);
    }
  };

  const setYou = async (c: Color) => {
    if (!current) return;
    const a = { ...current, you: c, summary: summarise(current.plies), coach: undefined };
    await saveGame(a);
    for (const p of puzzlesFrom(a)) await savePuzzle(p);
    setCurrent(a);
    void refresh();
    void fetchCoach(a);
  };

  const remove = async (id: string) => {
    if (!confirm('Delete this game and its puzzles from this browser?')) return;
    await deleteGame(id);
    await deletePuzzlesOfGame(id);
    void refresh();
  };

  return (
    <div className="app">
      <header className="top">
        <a className="brand" href="#/">
          <span className="logo">♞</span> <span className="brand-text">Chess Coach</span>
        </a>
        <nav>
          <a className={route.view === 'home' ? 'on' : ''} href="#/">
            Games
          </a>
          {current && (
            <a className={route.view === 'review' ? 'on' : ''} href={`#/review/${current.id}`}>
              Review
            </a>
          )}
          <a className={route.view === 'practice' ? 'on' : ''} href="#/practice">
            Practice
          </a>
          <a className={route.view === 'progress' ? 'on' : ''} href="#/progress">
            Progress
          </a>
          <a className={route.view === 'learn' ? 'on' : ''} href="#/learn">
            Learn
          </a>
        </nav>
      </header>

      <main>
        {progress ? (
          <div className="analysing">
            <div className="analysing-card">
              <div className="knight-spin">♞</div>
              <h2>{progress.stage}…</h2>
              <div className="progressbar">
                <i style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} />
              </div>
              <p className="muted small">
                {progress.done}/{progress.total}. Stockfish runs on your own computer, so nothing is uploaded.
              </p>
            </div>
          </div>
        ) : (
          <>
            {error && (
              <div className="error-banner">
                Couldn't analyse that game: {error} <button onClick={() => setError(null)}>✕</button>
              </div>
            )}
            {route.view === 'home' && (
              <ImportView games={games} settings={settings} onSettings={setSettings} onAnalyse={analyse} onOpen={(id) => nav(`/review/${id}`)} onDelete={remove} />
            )}
            {route.view === 'review' &&
              (current && current.id === route.id ? (
                <ReviewView
                  key={`${current.id}-${current.you}-${route.ply ?? ''}`}
                  analysis={current}
                  onSetYou={setYou}
                  initialPly={route.ply}
                  coach={{
                    hasCode: !!settings.coachCode,
                    loading: !!coachStatus[current.id]?.loading,
                    error: coachStatus[current.id]?.error,
                    request: () => void fetchCoach(current),
                  }}
                />
              ) : (
                <div className="center muted">Loading game…</div>
              ))}
            {route.view === 'practice' && <PracticeView onOpenGame={(id, ply) => nav(`/review/${id}/${ply}`)} />}
            {route.view === 'progress' && <ProgressView games={games} onOpen={(id) => nav(`/review/${id}`)} />}
            {route.view === 'learn' && <LearnView games={games} />}
          </>
        )}
      </main>
      <footer>
        Engine: Stockfish 19 (GPL-3.0) running locally · Opening names: Lichess chess-openings (CC0) · Your games are stored only in this
        browser.
      </footer>
    </div>
  );
}
