import type { Concept } from '../lib/concepts';

export function ConceptCard({ c, count, compact }: { c: Concept; count?: number; compact?: boolean }) {
  return (
    <div className={`concept ${compact ? 'compact' : ''}`}>
      <div className="concept-head">
        <span className="concept-icon" aria-hidden>
          {c.icon}
        </span>
        <h4>{c.title}</h4>
        {count !== undefined && <span className="pill">{count}×</span>}
      </div>
      <p>{c.what}</p>
      {compact ? (
        <details className="more">
          <summary>How to spot it & more theory</summary>
          <ul>
            {c.spot.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          {c.theory && <p className="theory">{c.theory}</p>}
        </details>
      ) : (
        <>
          <div className="concept-sub">How to spot it</div>
          <ul>
            {c.spot.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          {c.theory && (
            <details className="more">
              <summary>More theory</summary>
              <p className="theory">{c.theory}</p>
            </details>
          )}
        </>
      )}
      <div className="habit">
        <strong>Habit:</strong> {c.habit}
      </div>
    </div>
  );
}
