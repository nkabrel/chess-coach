import type { Label } from './analysis';

export const LABELS: Record<Label, { name: string; symbol: string; color: string }> = {
  great: { name: 'Great find', symbol: '!', color: 'var(--l-great)' },
  best: { name: 'Best', symbol: '★', color: 'var(--l-best)' },
  excellent: { name: 'Excellent', symbol: '✓', color: 'var(--l-excellent)' },
  good: { name: 'Good', symbol: '·', color: 'var(--l-good)' },
  book: { name: 'Book', symbol: '📖', color: 'var(--l-book)' },
  forced: { name: 'Forced', symbol: '→', color: 'var(--l-forced)' },
  inaccuracy: { name: 'Inaccuracy', symbol: '?!', color: 'var(--l-inacc)' },
  mistake: { name: 'Mistake', symbol: '?', color: 'var(--l-mistake)' },
  blunder: { name: 'Blunder', symbol: '??', color: 'var(--l-blunder)' },
};

// Raw hex values (arrows are drawn in SVG by the board library, so CSS vars won't resolve there).
export const ARROW_COLORS = {
  played: 'rgba(214, 69, 69, 0.85)',
  playedGood: 'rgba(63, 166, 107, 0.85)',
  best: 'rgba(63, 166, 107, 0.9)',
  reply: 'rgba(232, 131, 58, 0.85)',
  threat: 'rgba(140, 92, 214, 0.85)',
  preview: 'rgba(58, 143, 214, 0.85)',
};
