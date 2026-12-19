import type { Lang } from "@/lib/i18n";
import { PHRASES } from "@/lib/phrases";
import { basicCleanup, matchPhrases, similarity } from "@/lib/matching";

/* Turns the raw VSR decode into what the clinician reads:
   Gemini rewrite grounded in the phrase bank when a key is
   configured, with a local fuzzy-match fallback so decoding
   never hard-fails on rate limits or outages. Server-side only. */

export interface CleanResult {
  text: string;
  alternates: string[];
  uncertain: boolean;
}

const GEMINI_TIMEOUT_MS = 6000;

export async function cleanDecode(
  raw: string,
  nbest: string[],
  lang: Lang,
): Promise<CleanResult> {
  const local = localClean(raw, nbest, lang);
  const key = process.env.GEMINI_API_KEY;
  if (!key || !raw.trim()) return local;
  try {
    const llm = await geminiClean(raw, nbest, lang, key);
    if (!llm?.text?.trim()) return local;
    /* Merge: LLM picks the wording; the phrase bank still
       supplies alternates it may have missed. */
    const alternates = dedupeAlternates(llm.text, [
      ...llm.alternates,
      ...local.alternates,
    ]);
    return { text: llm.text, alternates, uncertain: llm.uncertain };
  } catch {
    return local;
  }
}

/* An alternate that barely differs from the main reading ("it
   is" vs "it's") wastes a tap, and a clinician cannot diff two
   long sentences in a glance, so only short, genuinely different
   candidates are offered. */
const MAX_ALTERNATE_CHARS = 60;

function dedupeAlternates(text: string, candidates: string[]): string[] {
  const out: string[] = [];
  for (const c of candidates) {
    if (!c || c.length > MAX_ALTERNATE_CHARS) continue;
    if (similarity(c, text) > 0.82) continue;
    if (out.some((o) => similarity(c, o) > 0.82)) continue;
    out.push(c);
    if (out.length === 2) break;
  }
  return out;
}

/* Exported for demo mode, which must stay deterministic and so
   never consults the LLM. */
export function localClean(raw: string, nbest: string[], lang: Lang): CleanResult {
  /* Match the bank against every beam candidate, not just the
     top one: the intended phrase often hides in second or third
     place. Spanish casts a wider net (44.5% WER model). */
  const floor = lang === "es" ? 0.5 : 0.55;
  const byText = new Map<string, number>();
  for (const cand of [raw, ...nbest]) {
    for (const m of matchPhrases(cand, lang, floor)) {
      byText.set(m.text, Math.max(byText.get(m.text) ?? 0, m.score));
    }
  }
  const matches = [...byText.entries()]
    .map(([text, score]) => ({ text, score }))
    .sort((a, b) => b.score - a.score);
  if (matches[0]?.score >= 0.78) {
    return {
      text: matches[0].text,
      alternates: dedupeAlternates(
        matches[0].text,
        matches.slice(1, 4).map((m) => m.text),
      ),
      uncertain: false,
    };
  }
  const text = basicCleanup(raw);
  const alternates = dedupeAlternates(text, [
    ...matches.slice(0, 2).map((m) => m.text),
    ...nbest.slice(1, 3).map(basicCleanup),
  ]);
  return { text, alternates, uncertain: true };
}

async function geminiClean(
  raw: string,
  nbest: string[],
  lang: Lang,
  key: string,
): Promise<CleanResult | null> {
  const model = process.env.GEMINI_MODEL ?? "gemini-2.5-flash-lite";
  const language = lang === "es" ? "Spanish" : "English";
  const bank = PHRASES.filter((p) => p.priority <= 2)
    .map((p) => p[lang])
    .join("; ");

  const prompt = [
    `A hospitalized patient with a tracheostomy cannot speak. A lip-reading model decoded what they mouthed, in ${language}. The decode contains errors: visually similar sounds get swapped, small words go missing.`,
    `Raw decode: "${raw}"`,
    nbest.length > 1 ? `Other model candidates: ${nbest.slice(1, 4).map((s) => `"${s}"`).join(", ")}` : "",
    `Common things such patients say: ${bank}`,
    `Return the most plausible thing the patient actually said, in ${language}, as short natural patient speech with normal casing. If the decode is close to one of the common phrases, prefer that phrase. Also return up to 2 alternate readings if other interpretations are plausible, and uncertain=true when confidence is low.`,
  ]
    .filter(Boolean)
    .join("\n");

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              text: { type: "STRING" },
              alternates: { type: "ARRAY", items: { type: "STRING" } },
              uncertain: { type: "BOOLEAN" },
            },
            required: ["text", "uncertain"],
          },
        },
      }),
    },
  );
  if (!res.ok) throw new Error(`gemini ${res.status}`);
  const data = await res.json();
  const textPart = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!textPart) return null;
  const parsed = JSON.parse(textPart);
  return {
    text: String(parsed.text ?? ""),
    alternates: Array.isArray(parsed.alternates)
      ? parsed.alternates.map(String).slice(0, 2)
      : [],
    uncertain: Boolean(parsed.uncertain),
  };
}
