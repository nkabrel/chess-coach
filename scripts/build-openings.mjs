// Builds src/data/openings.json from the Lichess chess-openings TSV files (CC0).
// Usage: node scripts/build-openings.mjs <dir-with-a..e.tsv>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { Chess } from 'chess.js';

const dir = process.argv[2];
if (!dir) throw new Error('pass the folder containing a.tsv … e.tsv');

const out = {};
for (const f of ['a', 'b', 'c', 'd', 'e']) {
  const lines = readFileSync(join(dir, `${f}.tsv`), 'utf8').trim().split('\n').slice(1);
  for (const line of lines) {
    const [eco, name, pgn] = line.split('\t');
    const chess = new Chess();
    chess.loadPgn(pgn);
    const key = chess.fen().split(' ').slice(0, 4).join(' ');
    // Keep the most specific (longest) name for a position.
    if (!out[key] || out[key][1].length < name.length) out[key] = [eco, name];
  }
}
mkdirSync('src/data', { recursive: true });
writeFileSync('src/data/openings.json', JSON.stringify(out));
console.log(`wrote ${Object.keys(out).length} opening positions`);
