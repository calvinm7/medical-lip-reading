import { PHRASES } from "@/lib/phrases";
import type { Lang } from "@/lib/i18n";

/* Fuzzy matching of a raw lip-reading decode against the
   clinical phrase bank. Visual speech decoding confuses
   look-alike phonemes, so plain edit distance over normalized
   text is a solid, dependency-free scorer at this scale. */

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    /* NFD turns enye into n plus a combining tilde; recompose it
       before stripping accent marks or Spanish loses its enye. */
    .replace(/ñ/g, "ñ")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zñ' ]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = new Array(n + 1);
  let cur = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    [prev, cur] = [cur, prev];
  }
  return prev[n];
}

export function similarity(a: string, b: string): number {
  const na = normalize(a);
  const nb = normalize(b);
  const maxLen = Math.max(na.length, nb.length);
  if (maxLen === 0) return 0;
  return 1 - levenshtein(na, nb) / maxLen;
}

export interface PhraseMatch {
  text: string;
  score: number;
}

/* Best phrase-bank matches for a decode, best first. Candidates
   below `floor` are dropped. */
export function matchPhrases(
  decoded: string,
  lang: Lang,
  floor = 0.55,
): PhraseMatch[] {
  const scored = PHRASES.map((p) => ({
    text: p[lang],
    score: similarity(decoded, p[lang]) + (p.priority === 1 ? 0.02 : 0),
  }))
    .filter((m) => m.score >= floor)
    .sort((x, y) => y.score - x.score);
  const seen = new Set<string>();
  return scored.filter((m) =>
    seen.has(m.text) ? false : (seen.add(m.text), true),
  );
}

/* Minimal local cleanup for when the LLM is unavailable: the
   model emits ALL CAPS without punctuation, and a struggling
   decode can loop the same words ("en las cosas en las cosas
   en..."), which reads as noise, not speech. */
export function basicCleanup(raw: string): string {
  let t = raw.trim().toLowerCase();
  if (!t) return "";
  let prev = "";
  while (prev !== t) {
    prev = t;
    t = t.replace(/\b(.{3,40}?)(\s+\1\b)+/g, "$1");
  }
  return t.charAt(0).toUpperCase() + t.slice(1);
}
