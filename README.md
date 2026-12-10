# Chess Coach

Upload a PGN (or pull your recent Lichess / Chess.com games) and get a coach that explains what happened, not just "+1.34".

Everything runs in the browser: no server, no API keys, no accounts, no running costs. Your games are stored in your own browser (IndexedDB).

## How it works

```
PGN → chess.js (replay) → Stockfish 19 WASM (MultiPV 3 per position)
    → win% (Lichess formula) → move labels (inaccuracy / mistake / blunder …)
    → null-move threat search → static detectors (SEE, forks, double attacks, pins,
      skewers, discovered attacks, removing the defender, back rank, pawn structure,
      king safety, development, activity)
    → template explanations + concept cards + puzzles from your mistakes
```

| File | What it does |
|---|---|
| `src/lib/engine.ts` | Stockfish over UCI in a Web Worker (multi-threaded when cross-origin isolated) |
| `src/lib/analysis.ts` | The pipeline: evals, win%, accuracy, labels, phases, summary |
| `src/lib/board.ts` | Tiny board model: attack maps, static exchange evaluation, hanging pieces |
| `src/lib/motifs.ts` | Tactical motif and positional feature detectors |
| `src/lib/explain.ts` | Turns facts into sentences ("It allows Qb3, which creates a double attack …") |
| `src/lib/concepts.ts` | Teaching cards (what / how to spot / habit) |
| `src/lib/practice.ts`, `store.ts` | Puzzles from your mistakes with spaced repetition; local storage |

## Develop

```bash
npm install
npm run dev          # http://localhost:3003
npx tsx scripts/test-pipeline.ts samples/opera.pgn 14   # print the coach's output in the terminal
```

Opening names come from `src/data/openings.json`, built from the Lichess chess-openings TSVs (CC0) with `scripts/build-openings.mjs`.

## Deploy

It's a static site: `npm run build` → `dist/`. On Vercel it deploys with zero configuration; `vercel.json` adds the cross-origin isolation headers that let Stockfish use several CPU threads.

## Licences

Stockfish is GPL-3.0 (see `public/engine/STOCKFISH-LICENSE.txt`). Because the engine is distributed with the app, keep this repository's source available if you publish the app.
