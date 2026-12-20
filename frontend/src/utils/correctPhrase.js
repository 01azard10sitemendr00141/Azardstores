import { distance } from "./closestTerm";

// Spelling help: fix each typed word against words that really appear in products. Returns the fixed phrase, or "".
// A word that already starts (or sits inside) a known word is left alone, so partial typing like "lap" is never "fixed".
export default function correctPhrase(typed, words) {
  const tokens = String(typed || "").toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length || !words?.length) return "";
  let changed = false;
  const fixed = [];
  for (const token of tokens) {
    if (token.length < 3 || /\d/.test(token) || words.some((word) => word.includes(token))) { fixed.push(token); continue; }
    const allowed = Math.max(1, Math.floor(token.length / 3));
    let best = "";
    let bestScore = Infinity;
    for (const word of words) {
      const score = Math.min(distance(token, word), distance(token, word.slice(0, token.length + 1)) + 0.5);
      if (score <= allowed && score < bestScore) { best = word; bestScore = score; }
    }
    if (!best) return "";
    fixed.push(best);
    changed = true;
  }
  return changed ? fixed.join(" ") : "";
}
