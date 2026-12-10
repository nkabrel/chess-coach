// Thin wrapper around Stockfish (WASM) speaking UCI in a Web Worker.
// All scores returned here are from WHITE's point of view.

export interface EngineLine {
  multipv: number;
  depth: number;
  cp: number | null; // centipawns, white POV (null when mate)
  mate: number | null; // moves to mate, white POV (+ = white mates)
  pv: string[]; // UCI moves
}

export interface AnalyseOptions {
  depth: number;
  multipv?: number;
  searchmoves?: string[];
  movetime?: number; // ms cap; the search stops at whichever limit comes first
}

export class Engine {
  private worker: Worker;
  private ready: Promise<void>;
  private chain: Promise<unknown> = Promise.resolve();
  private listener: ((line: string) => void) | null = null;
  readonly threaded: boolean;

  constructor() {
    this.threaded = typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated;
    const file = this.threaded ? 'stockfish-19-lite.js' : 'stockfish-19-lite-single.js';
    this.worker = new Worker(`${import.meta.env.BASE_URL}engine/${file}`);
    this.worker.onmessage = (e: MessageEvent) => {
      const text = typeof e.data === 'string' ? e.data : String(e.data);
      for (const line of text.split('\n')) if (line && this.listener) this.listener(line);
    };
    this.ready = this.init();
  }

  private send(cmd: string) {
    this.worker.postMessage(cmd);
  }

  private waitFor(prefix: string, onLine?: (l: string) => void): Promise<string> {
    return new Promise((resolve) => {
      this.listener = (line) => {
        onLine?.(line);
        if (line.startsWith(prefix)) {
          this.listener = null;
          resolve(line);
        }
      };
    });
  }

  private async init() {
    const ok = this.waitFor('uciok');
    this.send('uci');
    await ok;
    if (this.threaded) {
      const threads = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
      this.send(`setoption name Threads value ${threads}`);
    }
    this.send('setoption name Hash value 64');
    const r = this.waitFor('readyok');
    this.send('isready');
    await r;
  }

  /** Analyse a position. Calls are queued, so callers can fire many at once. */
  analyse(fen: string, opts: AnalyseOptions): Promise<EngineLine[]> {
    const run = async () => {
      await this.ready;
      const whiteToMove = fen.split(' ')[1] === 'w';
      const sign = whiteToMove ? 1 : -1;
      const multipv = opts.multipv ?? 1;
      this.send(`setoption name MultiPV value ${multipv}`);
      this.send(`position fen ${fen}`);
      const lines = new Map<number, EngineLine>();
      const done = this.waitFor('bestmove', (line) => {
        if (!line.startsWith('info') || !line.includes(' pv ')) return;
        const depth = Number(/ depth (\d+)/.exec(line)?.[1] ?? 0);
        const mpv = Number(/ multipv (\d+)/.exec(line)?.[1] ?? 1);
        const cpM = / score cp (-?\d+)/.exec(line);
        const mateM = / score mate (-?\d+)/.exec(line);
        if (/ (lowerbound|upperbound)/.test(line)) return;
        const pv = line.split(' pv ')[1].trim().split(' ');
        lines.set(mpv, {
          multipv: mpv,
          depth,
          cp: cpM ? sign * Number(cpM[1]) : null,
          mate: mateM ? sign * Number(mateM[1]) : null,
          pv,
        });
      });
      let go = `go depth ${opts.depth}`;
      if (opts.movetime) go += ` movetime ${opts.movetime}`;
      if (opts.searchmoves?.length) go += ` searchmoves ${opts.searchmoves.join(' ')}`;
      this.send(go);
      // Safety net: never let one position hang the whole review.
      const timer = setTimeout(() => this.send('stop'), 20000);
      await done;
      clearTimeout(timer);
      return [...lines.values()].sort((a, b) => a.multipv - b.multipv);
    };
    const p = this.chain.then(run, run);
    this.chain = p.catch(() => undefined);
    return p;
  }

  terminate() {
    this.worker.terminate();
  }
}

export interface EngineLike {
  analyse(fen: string, opts: AnalyseOptions): Promise<EngineLine[]>;
}

let shared: EngineLike | null = null;
export function getEngine(): EngineLike {
  if (!shared) shared = new Engine();
  return shared;
}
/** For tests / alternative engines. */
export function setEngine(e: EngineLike) {
  shared = e;
}
