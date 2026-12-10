import { useState } from 'react';
import type { Analysis } from '../lib/analysis';
import { splitPgns } from '../lib/analysis';
import type { Color } from '../lib/board';
import { fetchChessCom, fetchLichess, type RemoteGame } from '../lib/importers';
import type { Settings } from '../lib/store';
import { checkCode } from '../lib/coachAI';

interface Props {
  games: Analysis[];
  settings: Settings;
  onSettings: (s: Settings) => void;
  onAnalyse: (pgn: string, you: Color | null) => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
}

const DEPTHS = [
  { d: 12, name: 'Quick', note: 'about 30–60 s per game' },
  { d: 14, name: 'Standard', note: 'about 1–2 min per game' },
  { d: 17, name: 'Deep', note: 'about 3–5 min per game' },
];

function guessYou(pgn: string, usernames: string[]): Color | null {
  const w = /\[White "([^"]*)"\]/.exec(pgn)?.[1]?.toLowerCase();
  const b = /\[Black "([^"]*)"\]/.exec(pgn)?.[1]?.toLowerCase();
  const names = usernames.map((u) => u.toLowerCase());
  if (w && names.includes(w)) return 'w';
  if (b && names.includes(b)) return 'b';
  return null;
}

export function ImportView({ games, settings, onSettings, onAnalyse, onOpen, onDelete }: Props) {
  const [text, setText] = useState('');
  const [side, setSide] = useState<'auto' | Color>('auto');
  const [source, setSource] = useState<'lichess' | 'chess.com'>('lichess');
  const [user, setUser] = useState(settings.usernames[0] ?? '');
  const [remote, setRemote] = useState<RemoteGame[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [code, setCode] = useState(settings.coachCode);
  const [codeMsg, setCodeMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const saveCode = async () => {
    const c = code.trim();
    if (!c) {
      onSettings({ ...settings, coachCode: '' });
      setCodeMsg({ ok: true, text: 'AI coach switched off. The built-in coach still explains everything.' });
      return;
    }
    setCodeMsg({ ok: true, text: 'Checking…' });
    const r = await checkCode(c);
    if (r.ok) {
      onSettings({ ...settings, coachCode: c });
      setCodeMsg({ ok: true, text: '✓ Code accepted. New analyses will include the coach’s commentary.' });
    } else setCodeMsg({ ok: false, text: r.error ?? 'Code not accepted.' });
  };

  const pgns = splitPgns(text);

  const start = (pgn: string) => {
    const you = side === 'auto' ? guessYou(pgn, settings.usernames) : side;
    onAnalyse(pgn, you);
  };

  const fetchGames = async () => {
    if (!user.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const list = source === 'lichess' ? await fetchLichess(user.trim()) : await fetchChessCom(user.trim());
      setRemote(list);
      const names = [...new Set([user.trim(), ...settings.usernames])].slice(0, 6);
      onSettings({ ...settings, usernames: names });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  const onFile = async (f: File) => setText(await f.text());

  return (
    <div className="import">
      <section className="hero">
        <h1>
          Understand your games,
          <br />
          <em>not just their numbers.</em>
        </h1>
        <p>
          Paste a PGN or pull your recent games. Stockfish checks every move, and the coach explains in plain words what happened, why it
          mattered, and what habit fixes it. Everything runs in your browser.
        </p>
      </section>

      <div className="import-grid">
        <section
          className={`card drop ${drag ? 'drag' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            const f = e.dataTransfer.files[0];
            if (f) void onFile(f);
          }}
        >
          <h2>Paste a PGN</h2>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={'[Event "…"]\n[White "…"]\n\n1. e4 e5 2. Nf3 …\n\nor drop a .pgn file here'}
            spellCheck={false}
          />
          <div className="row">
            <label className="file">
              <input type="file" accept=".pgn,text/plain" onChange={(e) => e.target.files?.[0] && void onFile(e.target.files[0])} />
              Choose file…
            </label>
            <div className="seg" role="group" aria-label="Which side were you">
              <span className="muted small">I played</span>
              {(['auto', 'w', 'b'] as const).map((s) => (
                <button key={s} className={side === s ? 'on' : ''} onClick={() => setSide(s)}>
                  {s === 'auto' ? 'Auto' : s === 'w' ? 'White' : 'Black'}
                </button>
              ))}
            </div>
          </div>
          {pgns.length > 1 ? (
            <div className="multi">
              <div className="muted small">{pgns.length} games found. Pick one:</div>
              {pgns.slice(0, 30).map((p, i) => (
                <button key={i} className="game-row" onClick={() => start(p)}>
                  {/\[White "([^"]*)"\]/.exec(p)?.[1] ?? '?'} – {/\[Black "([^"]*)"\]/.exec(p)?.[1] ?? '?'}{' '}
                  <span className="muted">{/\[Result "([^"]*)"\]/.exec(p)?.[1]}</span>
                </button>
              ))}
            </div>
          ) : (
            <button className="primary big" disabled={!pgns.length} onClick={() => start(pgns[0])}>
              Analyse game →
            </button>
          )}
        </section>

        <section className="card">
          <h2>Or fetch your recent games</h2>
          <div className="seg">
            {(['lichess', 'chess.com'] as const).map((s) => (
              <button key={s} className={source === s ? 'on' : ''} onClick={() => setSource(s)}>
                {s === 'lichess' ? 'Lichess' : 'Chess.com'}
              </button>
            ))}
          </div>
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              void fetchGames();
            }}
          >
            <input value={user} onChange={(e) => setUser(e.target.value)} placeholder="username" autoComplete="off" />
            <button className="primary" disabled={loading || !user.trim()}>
              {loading ? 'Loading…' : 'Fetch'}
            </button>
          </form>
          {error && <p className="error">{error}</p>}
          {remote && (
            <div className="remote">
              {remote.length === 0 && <p className="muted">No games found.</p>}
              {remote.map((g, i) => {
                const meWhite = g.white.toLowerCase() === user.trim().toLowerCase();
                const won = (meWhite && g.result === '1-0') || (!meWhite && g.result === '0-1');
                const draw = g.result === '1/2-1/2';
                return (
                  <button key={i} className="game-row" onClick={() => onAnalyse(g.pgn, meWhite ? 'w' : 'b')}>
                    <span className={`res ${won ? 'win' : draw ? 'draw' : 'loss'}`}>{won ? 'W' : draw ? '½' : 'L'}</span>
                    <span className="vs">
                      vs {meWhite ? g.black : g.white} <span className="muted">({meWhite ? 'white' : 'black'})</span>
                    </span>
                    <span className="muted small">
                      {g.speed} · {g.date}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          <div className="depth">
            <div className="muted small">Analysis depth</div>
            <div className="seg">
              {DEPTHS.map((d) => (
                <button key={d.d} className={settings.depth === d.d ? 'on' : ''} onClick={() => onSettings({ ...settings, depth: d.d })} title={d.note}>
                  {d.name}
                </button>
              ))}
            </div>
            <div className="muted small">{DEPTHS.find((d) => d.d === settings.depth)?.note}</div>
          </div>
          <div className="depth">
            <div className="muted small">AI coach commentary (optional): enter your access code</div>
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                void saveCode();
              }}
            >
              <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="access code" autoComplete="off" type="password" />
              <button className="ghost">{settings.coachCode ? 'Update' : 'Save'}</button>
            </form>
            {codeMsg && <div className={`small ${codeMsg.ok ? 'muted' : 'error'}`}>{codeMsg.text}</div>}
          </div>
        </section>
      </div>

      {games.length > 0 && (
        <section className="card library">
          <h2>Your analysed games</h2>
          {games.map((g) => {
            const me = g.you;
            const acc = me ? g.summary.accuracy[me] : null;
            const errs = me ? (g.summary.counts[me].blunder ?? 0) + (g.summary.counts[me].mistake ?? 0) : null;
            return (
              <div className="lib-row" key={g.id}>
                <button className="game-row" onClick={() => onOpen(g.id)}>
                  <span className="vs">
                    {g.meta.white} – {g.meta.black}
                  </span>
                  <span className="muted small">{g.meta.result}</span>
                  <span className="muted small">{g.meta.opening?.name ?? ''}</span>
                  {acc !== null && <span className="pill">{Math.round(acc)}% acc</span>}
                  {errs !== null && errs > 0 && <span className="pill warn">{errs} errors</span>}
                </button>
                <button className="ghost small" title="Delete" onClick={() => onDelete(g.id)}>
                  ✕
                </button>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
