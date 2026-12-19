import { NextRequest, NextResponse } from "next/server";
import type { Lang } from "@/lib/i18n";
import { PHRASES } from "@/lib/phrases";

/* Board intelligence: predicts what the patient likely wants to
   say next, or completes what they are typing, so the board
   never becomes an endless scroll. Gemini when available, the
   priority phrases of the bank otherwise. */

export const runtime = "nodejs";

const TIMEOUT_MS = 5000;

interface SuggestBody {
  mode?: "next" | "complete";
  lang?: Lang;
  recent?: string[];
  typed?: string;
}

export async function POST(req: NextRequest) {
  let body: SuggestBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad body" }, { status: 400 });
  }
  const lang: Lang = body.lang === "es" ? "es" : "en";
  const mode = body.mode === "complete" ? "complete" : "next";
  const recent = Array.isArray(body.recent)
    ? body.recent.map(String).slice(-6)
    : [];
  const typed = String(body.typed ?? "").slice(0, 120);

  const fallback = PHRASES.filter((p) => p.priority === 1)
    .map((p) => p[lang])
    .filter((t) => !recent.includes(t))
    .slice(0, 4);

  const key = process.env.GEMINI_API_KEY;
  if (!key || (mode === "complete" && typed.trim().length < 2)) {
    return NextResponse.json({ suggestions: fallback });
  }

  const language = lang === "es" ? "Spanish" : "English";
  const prompt =
    mode === "next"
      ? [
          `A hospitalized patient with a tracheostomy communicates through a tap board. Recent things communicated, oldest first: ${
            recent.length ? recent.map((r) => `"${r}"`).join(", ") : "(nothing yet)"
          }.`,
          `Predict the 4 things this patient is most likely to want to say next. Short first-person patient phrases in ${language}. Practical bedside needs, no repeats of the recent list. Start each suggestion with one fitting emoji, then a space.`,
        ].join("\n")
      : [
          `A hospitalized patient with a tracheostomy is typing on a communication board and has typed: "${typed}".`,
          `Complete it into up to 4 short, likely things they mean, in ${language}, first person. Keep their words as the start where possible. Start each with one fitting emoji, then a space.`,
        ].join("\n");

  try {
    const model = process.env.GEMINI_MODEL ?? "gemini-2.5-flash-lite";
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.4,
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                suggestions: { type: "ARRAY", items: { type: "STRING" } },
              },
              required: ["suggestions"],
            },
          },
        }),
      },
    );
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    const parsed = JSON.parse(text);
    const suggestions = Array.isArray(parsed.suggestions)
      ? parsed.suggestions.map(String).filter(Boolean).slice(0, 4)
      : [];
    return NextResponse.json({
      suggestions: suggestions.length ? suggestions : fallback,
    });
  } catch {
    return NextResponse.json({ suggestions: fallback });
  }
}
