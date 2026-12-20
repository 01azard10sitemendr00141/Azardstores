import { useEffect, useState } from "react";
import api from "../api/client";

let cached = null;
let pending = null;

// Words from the catalogue, loaded once, used for "Did you mean" spelling help.
export default function useSearchWords(enabled = true) {
  const [words, setWords] = useState(cached || []);
  useEffect(() => {
    if (!enabled || cached) return undefined;
    let alive = true;
    pending = pending || api.get("/products/search-words").then((res) => { cached = res.data?.words || []; return cached; }).catch(() => { pending = null; return []; });
    pending.then((list) => { if (alive) setWords(list); });
    return () => { alive = false; };
  }, [enabled]);
  return words;
}
