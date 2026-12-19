import type { Lang } from "@/lib/i18n";

/* Demo mode: canned model output for the decode route when no
   inference host is configured. Each entry is a plausible raw
   VSR decode (the conformer emits ALL CAPS, drops small words,
   and swaps look-alike visemes) plus its beam candidates. The
   table cycles by utterance index so a short demo shows both a
   confident read and an uncertain one with tappable alternates.
   Entries flow through the same local cleanup as real decodes;
   nothing downstream knows the difference. */

export interface DemoDecode {
  raw: string;
  nbest: string[];
}

const TABLE: Record<Lang, DemoDecode[]> = {
  en: [
    {
      raw: "I AM THIRSTY",
      nbest: ["I AM THIRSTY", "I AM THIRSTY YET", "I AM FIRST TEA"],
    },
    {
      raw: "IT HURTS HERE ON LEFT",
      nbest: [
        "IT HURTS HERE ON LEFT",
        "IT HURTS IN MY CHEST",
        "HURTS HERE ON THE LEFT",
      ],
    },
    {
      raw: "I NEED SUCTION",
      nbest: ["I NEED SUCTION", "I NEED SECTION", "I NEED THE OCEAN"],
    },
    {
      raw: "CALL MY FAMILY",
      nbest: ["CALL MY FAMILY", "CALL MY FAMILY PLEASE", "ALL MY FAMILY"],
    },
    {
      raw: "IS IT MORNING OR NIGHT",
      nbest: ["IS IT MORNING OR NIGHT", "IS IT MORNING", "IS IT NIGHT TIME"],
    },
  ],
  es: [
    {
      raw: "TENGO SED",
      nbest: ["TENGO SED", "TENGO SET", "TENGO USTED"],
    },
    {
      raw: "ME DUELE AQUI EN EL LADO",
      nbest: [
        "ME DUELE AQUI EN EL LADO",
        "ME DUELE EN EL PECHO",
        "ME DUELE MUCHO",
      ],
    },
    {
      raw: "NECESITO QUE ME ASPIREN",
      nbest: [
        "NECESITO QUE ME ASPIREN",
        "NECESITO QUE ME ASPIRE",
        "NECESITO ASPIRAR",
      ],
    },
    {
      raw: "LLAME A MI FAMILIA",
      nbest: ["LLAME A MI FAMILIA", "LLAME A MI FAMILIA YA", "AME A MI FAMILIA"],
    },
    {
      raw: "ES DE DIA O DE NOCHE",
      nbest: ["ES DE DIA O DE NOCHE", "ES DE DIA", "YA ES DE NOCHE"],
    },
  ],
};

/* The decode for the seq-th utterance since page load. */
export function demoDecode(seq: number, lang: Lang): DemoDecode {
  const entries = TABLE[lang];
  const i = Number.isFinite(seq) && seq > 0 ? Math.floor(seq) : 0;
  return entries[i % entries.length];
}

/* Whether the decode route answers from the table above. Demo is
   explicit when INFERENCE_URL is the literal "demo", and the
   default outside production so a fresh clone reads lips with no
   weights, no keys, and no setup. A production build never falls
   back: a missing INFERENCE_URL there stays a 503, because canned
   text silently standing in for a real decode at a bedside would
   be worse than an outage. */
export function demoMode(): boolean {
  const url = process.env.INFERENCE_URL;
  if (url) return url === "demo";
  return process.env.NODE_ENV !== "production";
}
