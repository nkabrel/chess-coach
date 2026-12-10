// Runs the full pipeline in Node with native-WASM Stockfish, for checking explanations.
// Usage: npx tsx scripts/test-pipeline.ts <file.pgn> [depth]
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { setEngine, type EngineLine, type AnalyseOptions } from '../src/lib/engine';
import { analyseGame, formatEval } from '../src/lib/analysis';

const require = createRequire(import.meta.url);
const sfFactory = require('stockfish');

function makeEngine() {
  let listener: ((l: string) => void) | null = null;
  const sf = sfFactory('lite-single', (line: string) => listener?.(line));
  let chain: Promise<unknown> = Promise.resolve();
  const wait = (prefix: string, on?: (l: string) => void) =>
    new Promise<void>((res) => {
      listener = (l) => {
        on?.(l);
        if (l.startsWith(prefix)) { listener = null; res(); }
      };
    });
  const ready = (async () => { const w = wait('uciok'); sf.processCommand('uci'); await w; })();
  return {
    analyse(fen: string, o: AnalyseOptions): Promise<EngineLine[]> {
      const run = async () => {
        await ready;
        const sign = fen.split(' ')[1] === 'w' ? 1 : -1;
        const lines = new Map<number, EngineLine>();
        sf.processCommand(`setoption name MultiPV value ${o.multipv ?? 1}`);
        sf.processCommand(`position fen ${fen}`);
        const done = wait('bestmove', (line) => {
          if (!line.startsWith('info') || !line.includes(' pv ') || /bound/.test(line)) return;
          const mpv = Number(/ multipv (\d+)/.exec(line)?.[1] ?? 1);
          const cp = / score cp (-?\d+)/.exec(line); const mate = / score mate (-?\d+)/.exec(line);
          lines.set(mpv, { multipv: mpv, depth: Number(/ depth (\d+)/.exec(line)![1]), cp: cp ? sign * +cp[1] : null, mate: mate ? sign * +mate[1] : null, pv: line.split(' pv ')[1].trim().split(' ') });
        });
        sf.processCommand(`go depth ${o.depth}`);
        await done;
        return [...lines.values()].sort((a, b) => a.multipv - b.multipv);
      };
      const p = chain.then(run, run); chain = p.catch(() => 0); return p;
    },
    quit: () => sf.terminate?.(),
  };
}

const eng = makeEngine();
setEngine(eng);
const pgn = readFileSync(process.argv[2], 'utf8');
const a = await analyseGame(pgn, { depth: Number(process.argv[3] ?? 12), you: null });
console.log(a.meta.opening, 'accuracy', a.summary.accuracy);
for (const p of a.plies) {
  const tag = `${p.moveNumber}${p.color === 'w' ? '.' : '...'}${p.san}`.padEnd(12);
  console.log(`${tag} ${p.label.padEnd(10)} ${formatEval(p.evalAfter).padStart(6)} drop ${p.drop.toFixed(1)}`);
  if (p.explanation) {
    const e = p.explanation;
    console.log('   >>', e.headline);
    e.bad.forEach((r) => console.log('   -', `[${r.tag}]`, r.text));
    e.good.forEach((r) => console.log('   +', `[${r.tag}]`, r.text));
    console.log('   tags', e.tags.join(','), '| best', e.bestSan, '|', e.winChange);
  }
}
console.log('critical', a.summary.critical, 'turning', a.summary.turningPoint, 'tags', a.summary.tags);
process.exit(0);
