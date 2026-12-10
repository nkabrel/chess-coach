// Google Gemini via the Interactions API (REST, no packages). With no GEMINI_API_KEY the app
// runs in test mode and the callers fall back to simple placeholder output.
//
// GEMINI_MODEL may list several models separated by commas. They are tried in order, so a busy
// or retired model falls through to the next one instead of failing in front of the class.

export const aiMode = () => (process.env.GEMINI_API_KEY ? "gemini" : "test");

const models = () =>
  (process.env.GEMINI_MODEL || "gemini-3.5-flash-lite,gemini-3.6-flash")
    .split(",").map((s) => s.trim()).filter(Boolean);

async function callModel(model, prompt, key) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 28000);
  try {
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ model, input: prompt, store: false }),
      signal: ctrl.signal,
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = data.error?.message || `HTTP ${r.status}`;
      const err = new Error(`${model}: ${msg}`);
      err.retry = [404, 408, 429, 500, 502, 503, 504].includes(r.status);
      throw err;
    }
    const text = (data.steps || [])
      .filter((s) => s.type === "model_output")
      .flatMap((s) => s.content || [])
      .map((c) => c.text || "")
      .join("")
      .trim();
    if (!text) throw Object.assign(new Error(`${model}: empty answer (status ${data.status || "unknown"})`), { retry: true });
    return text;
  } catch (e) {
    if (e.name === "AbortError") throw Object.assign(new Error(`${model}: no answer within 28 s`), { retry: true });
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export async function ask(prompt, { json = false } = {}) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const errors = [];
  const start = Date.now();
  // two rounds through the model list: a "high demand" spike often clears within a few seconds
  for (let round = 0; round < 2; round++) {
    if (round) { if (Date.now() - start > 20000) break; await new Promise((r) => setTimeout(r, 2500)); }
    for (const model of models()) {
      try {
        const text = await callModel(model, prompt, key);
        return json ? parseJson(text) : text;
      } catch (e) {
        errors.push(e.message);
        if (e instanceof SyntaxError) errors[errors.length - 1] = `${model}: answer was not valid JSON`;
        else if (!e.retry) { round = 2; break; }
      }
    }
  }
  throw new Error("Gemini failed. " + errors.join(" | ") + ".");
}

export function parseJson(text) {
  const s = String(text).trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  return JSON.parse(a >= 0 && b > a ? s.slice(a, b + 1) : s);
}
