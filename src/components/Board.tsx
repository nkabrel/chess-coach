import { Chessboard } from 'react-chessboard';
import type { CSSProperties } from 'react';

export interface BoardArrow {
  from: string;
  to: string;
  color: string;
}

interface Props {
  fen: string;
  orientation: 'white' | 'black';
  arrows?: BoardArrow[];
  lastMove?: { from: string; to: string } | null;
  highlights?: { square: string; kind: 'danger' | 'target' }[];
  whiteWin?: number | null; // 0–100 for the eval bar
  evalText?: string;
  onMove?: (from: string, to: string) => boolean;
  id?: string;
}

export function Board({ fen, orientation, arrows = [], lastMove, highlights = [], whiteWin, evalText, onMove, id = 'board' }: Props) {
  const squareStyles: Record<string, CSSProperties> = {};
  if (lastMove) {
    squareStyles[lastMove.from] = { background: 'var(--sq-last)' };
    squareStyles[lastMove.to] = { background: 'var(--sq-last)' };
  }
  for (const h of highlights) {
    squareStyles[h.square] = {
      ...(squareStyles[h.square] ?? {}),
      boxShadow: h.kind === 'danger' ? 'inset 0 0 0 4px rgba(214,69,69,.85)' : 'inset 0 0 0 4px rgba(63,166,107,.9)',
    };
  }
  const w = whiteWin ?? 50;
  const flip = orientation === 'black';
  return (
    <div className="board-wrap">
      {whiteWin !== undefined && (
        <div className={`evalbar ${flip ? 'flip' : ''}`} aria-label={`Evaluation ${evalText ?? ''}`}>
          <div className="evalbar-white" style={{ height: `${w}%` }} />
          <span className={`evalbar-text ${w >= 50 ? 'on-white' : 'on-black'}`}>{evalText}</span>
        </div>
      )}
      <div className="board">
        <Chessboard
          options={{
            id,
            position: fen,
            boardOrientation: orientation,
            arrows: arrows.map((a) => ({ startSquare: a.from, endSquare: a.to, color: a.color })),
            squareStyles,
            allowDragging: !!onMove,
            allowDrawingArrows: true,
            clearArrowsOnPositionChange: true,
            animationDurationInMs: 180,
            darkSquareStyle: { backgroundColor: 'var(--sq-dark)' },
            lightSquareStyle: { backgroundColor: 'var(--sq-light)' },
            boardStyle: { borderRadius: '6px', overflow: 'hidden', boxShadow: 'var(--board-shadow)' },
            onPieceDrop: ({ sourceSquare, targetSquare }) =>
              !!onMove && !!targetSquare && onMove(sourceSquare, targetSquare),
          }}
        />
      </div>
    </div>
  );
}
