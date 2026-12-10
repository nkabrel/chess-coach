// Local persistence: everything lives in this browser (IndexedDB), so there is no server to maintain.
import type { Analysis } from './analysis';

const DB = 'chess-coach';
const VERSION = 1;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('games')) db.createObjectStore('games', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('puzzles')) db.createObjectStore('puzzles', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const r = fn(t.objectStore(store));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export const saveGame = (a: Analysis) => tx('games', 'readwrite', (s) => s.put(a));
export const deleteGame = (id: string) => tx('games', 'readwrite', (s) => s.delete(id));
export const getGame = (id: string) => tx<Analysis | undefined>('games', 'readonly', (s) => s.get(id));
export const allGames = async () =>
  (await tx<Analysis[]>('games', 'readonly', (s) => s.getAll())).sort((a, b) => b.createdAt - a.createdAt);

// ---- puzzles from your own mistakes (Leitner-style spaced repetition) ----

export interface Puzzle {
  id: string;
  gameId: string;
  ply: number;
  fen: string;
  solutions: string[]; // acceptable UCI moves
  bestSan: string;
  played: string;
  headline: string;
  tags: string[];
  box: number; // 0..5, higher = known better
  due: number; // timestamp
  attempts: number;
  solved: number;
}

const BOX_DAYS = [0, 1, 3, 7, 16, 35];

export const savePuzzle = (p: Puzzle) => tx('puzzles', 'readwrite', (s) => s.put(p));
export const allPuzzles = () => tx<Puzzle[]>('puzzles', 'readonly', (s) => s.getAll());
export const deletePuzzlesOfGame = async (gameId: string) => {
  for (const p of await allPuzzles()) if (p.gameId === gameId) await tx('puzzles', 'readwrite', (s) => s.delete(p.id));
};

export function schedule(p: Puzzle, correct: boolean): Puzzle {
  const box = correct ? Math.min(5, p.box + 1) : 0;
  return {
    ...p,
    box,
    attempts: p.attempts + 1,
    solved: p.solved + (correct ? 1 : 0),
    due: Date.now() + BOX_DAYS[box] * 86400000 + (correct ? 0 : 10 * 60000),
  };
}

// ---- settings (localStorage, tiny) ----

export interface Settings {
  usernames: string[];
  depth: number;
  coachCode: string;
}

export function loadSettings(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem('cc-settings') ?? '{}');
    return { usernames: s.usernames ?? [], depth: s.depth ?? 14, coachCode: s.coachCode ?? '' };
  } catch {
    return { usernames: [], depth: 14, coachCode: '' };
  }
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem('cc-settings', JSON.stringify(s));
  } catch {
    /* private mode */
  }
}
