// Fetch recent games from public APIs (no keys, no accounts needed).

export interface RemoteGame {
  pgn: string;
  white: string;
  black: string;
  result: string;
  date: string;
  speed: string;
  source: 'lichess' | 'chess.com';
}

function header(pgn: string, name: string): string {
  return new RegExp(`\\[${name} "([^"]*)"\\]`).exec(pgn)?.[1] ?? '';
}

export async function fetchLichess(user: string, max = 25): Promise<RemoteGame[]> {
  const res = await fetch(
    `https://lichess.org/api/games/user/${encodeURIComponent(user)}?max=${max}&clocks=false&evals=false&opening=false`,
    { headers: { Accept: 'application/x-chess-pgn' } },
  );
  if (res.status === 404) throw new Error(`No Lichess user called "${user}".`);
  if (!res.ok) throw new Error(`Lichess answered ${res.status}. Try again in a minute.`);
  const text = await res.text();
  return text
    .split(/\n\n(?=\[Event )/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((pgn) => ({
      pgn,
      white: header(pgn, 'White'),
      black: header(pgn, 'Black'),
      result: header(pgn, 'Result'),
      date: header(pgn, 'UTCDate') || header(pgn, 'Date'),
      speed: header(pgn, 'Event').replace(/^Rated |^Casual /, '').replace(/ game$/, ''),
      source: 'lichess' as const,
    }));
}

export async function fetchChessCom(user: string, max = 25): Promise<RemoteGame[]> {
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}`;
  const arch = await fetch(`${base}/games/archives`);
  if (arch.status === 404) throw new Error(`No Chess.com user called "${user}".`);
  if (!arch.ok) throw new Error(`Chess.com answered ${arch.status}. Try again in a minute.`);
  const { archives } = (await arch.json()) as { archives: string[] };
  const out: RemoteGame[] = [];
  for (const url of [...archives].reverse()) {
    const r = await fetch(url);
    if (!r.ok) break;
    const { games } = (await r.json()) as { games: { pgn?: string; time_class: string; rules: string }[] };
    for (const g of [...games].reverse()) {
      if (!g.pgn || g.rules !== 'chess') continue;
      out.push({
        pgn: g.pgn,
        white: header(g.pgn, 'White'),
        black: header(g.pgn, 'Black'),
        result: header(g.pgn, 'Result'),
        date: header(g.pgn, 'Date'),
        speed: g.time_class,
        source: 'chess.com',
      });
      if (out.length >= max) return out;
    }
    if (out.length >= max) break;
  }
  return out;
}
