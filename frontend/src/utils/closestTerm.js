// "Did you mean": the closest known name (category, subcategory or brand) to what was typed, or "".
export function distance(a, b) {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i += 1) {
    const cur = [i];
    for (let j = 1; j <= n; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

export default function closestTerm(typed, names) {
  const query = String(typed || "").trim().toLowerCase();
  if (query.length < 3) return "";
  const words = query.split(/\s+/);
  let best = "";
  let bestScore = Infinity;
  for (const name of names) {
    const candidate = String(name || "").trim();
    const lower = candidate.toLowerCase();
    if (!lower || lower === query) continue;
    const tries = [[query, lower], ...words.filter((w) => w.length >= 4).map((w) => [w, lower])];
    for (const [typedPart, target] of tries) {
      const allowed = Math.max(1, Math.floor(Math.min(typedPart.length, target.length) / 4));
      const d = distance(typedPart, target);
      if (d > 0 && d <= allowed && d < bestScore) { best = candidate; bestScore = d; }
    }
  }
  return best;
}
