import type { Analysis } from '../lib/analysis';
import { CONCEPTS, conceptFor, CONSEQUENCE_TAGS } from '../lib/concepts';
import { ConceptCard } from '../components/ConceptCard';

const GROUPS: { title: string; ids: string[] }[] = [
  { title: 'Tactics', ids: ['hanging_piece', 'ignored_threat', 'fork', 'pin', 'skewer', 'discovered_attack', 'removing_defender', 'back_rank', 'checkmate', 'material'] },
  { title: 'Strategy', ids: ['development', 'centre', 'king_safety', 'pawn_structure', 'passed_pawn', 'activity', 'attack', 'defence', 'positional', 'conversion'] },
];

export function LearnView({ games }: { games: Analysis[] }) {
  const counts = new Map<string, number>();
  for (const g of games) {
    if (!g.you) continue;
    for (const [t, n] of Object.entries(g.summary.tags[g.you])) {
      const c = conceptFor(t);
      if (c && !CONSEQUENCE_TAGS.has(t)) counts.set(c.id, (counts.get(c.id) ?? 0) + n);
    }
  }
  return (
    <div className="learn">
      <section className="hero small">
        <h1>
          The ideas behind <em>the explanations</em>
        </h1>
        <p>
          Each card is something the coach can detect in your games. The number shows how often it came up in your games so far.
        </p>
      </section>
      {GROUPS.map((g) => (
        <section key={g.title}>
          <h2 className="group-title">{g.title}</h2>
          <div className="concept-grid">
            {g.ids.map((id) => (
              <ConceptCard key={id} c={CONCEPTS[id]} count={counts.get(id)} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
