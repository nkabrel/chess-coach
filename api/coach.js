// POST /api/coach  { code, check? , facts? }
// Turns the engine-based facts of a game into conversational coaching with Gemini (free tier).
// The model only rephrases and connects the facts it is given; it never analyses the position itself.
import { ask, aiMode } from '../server/ai.js';
import { readBody, send } from '../server/http.js';

const DAILY_LIMIT = Number(process.env.COACH_DAILY_LIMIT || 150); // per server instance, a safety net
let day = '';
let used = 0;

function clip(s, n) {
  return String(s ?? '').slice(0, n);
}

function buildPrompt(facts) {
  return `You are a warm, clear and encouraging chess coach talking to a club player (roughly 800–1600 rating).
Below are FACTS about one of their games. They were computed by the Stockfish engine and a rule-based analyser, and they are correct.

STRICT RULES
- Use only the facts given. Never invent moves, variations, tactics, evaluations or piece positions that are not in the facts.
- When you mention a move, copy it exactly as written in the facts (e.g. "7.Qb3", "Qf6"). Never mention "ply" numbers; refer to moves by their move label.
- Don't combine facts from different moments into one claim (e.g. don't call a bishop move a pawn move).
- Speak directly to the player ("you"). Plain English, no jargon without a short explanation.
- Don't repeat the numbers mechanically; use words like "slightly better" or "losing".
- Connect the specific move to the general idea: what the position called for, and the principle or habit behind it.

WHAT TO WRITE (as JSON, nothing else)
{
  "summary": "4–6 sentences: the story of the game from the player's point of view: how the opening went, where it turned, what decided it.",
  "takeaways": ["3 short, concrete things, phrased for this player and tied to moments of this game, to do differently in the next games, based on the habits and the recurring mistakes"],
  "moments": [
    {
      "ply": <the ply number from the facts>,
      "coach": "3–5 sentences explaining this moment like a coach at the board: what the move tried to do (only if it is obvious from the facts), what it overlooked, why the better move works, and what happens after the mistake.",
      "general": "One sentence starting with 'In general,' that turns this moment into a rule the player can reuse in other games."
    }
  ]
}
Write one entry in "moments" for every moment in the facts, using the same ply numbers.

FACTS
${JSON.stringify(facts)}`;
}

function sanitize(out, plies) {
  const moments = Array.isArray(out?.moments) ? out.moments : [];
  return {
    summary: clip(out?.summary, 2500),
    takeaways: (Array.isArray(out?.takeaways) ? out.takeaways : []).slice(0, 5).map((t) => clip(t, 400)),
    moments: moments
      .filter((m) => plies.has(Number(m?.ply)))
      .slice(0, 12)
      .map((m) => ({ ply: Number(m.ply), coach: clip(m.coach, 1500), general: clip(m.general, 400) })),
  };
}

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });
    const body = await readBody(req);
    const code = process.env.COACH_CODE;
    if (code && String(body.code || '').trim().toLowerCase() !== code.trim().toLowerCase())
      return send(res, 401, { error: 'Wrong access code.' });
    if (aiMode() !== 'gemini') return send(res, 503, { error: 'The AI coach is not set up on this server (no GEMINI_API_KEY).' });
    if (body.check) return send(res, 200, { ok: true });

    const facts = body.facts;
    if (!facts || !Array.isArray(facts.moments)) return send(res, 400, { error: 'Missing facts.' });
    if (facts.moments.length > 12) facts.moments = facts.moments.slice(0, 12);

    const today = new Date().toISOString().slice(0, 10);
    if (today !== day) {
      day = today;
      used = 0;
    }
    if (++used > DAILY_LIMIT) return send(res, 429, { error: 'The coach has reached its daily limit. Try again tomorrow.' });

    const out = await ask(buildPrompt(facts), { json: true });
    const plies = new Set(facts.moments.map((m) => Number(m.ply)));
    return send(res, 200, sanitize(out, plies));
  } catch (e) {
    const status = e.status || 502;
    return send(res, status, { error: status === 413 ? 'Game too long to send.' : `The AI coach is busy right now. ${String(e.message || e).slice(0, 300)}` });
  }
}
