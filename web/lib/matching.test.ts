import { describe, expect, it } from "vitest";
import { basicCleanup, matchPhrases, normalize, similarity } from "./matching";
import { cleanDecode } from "./cleanup";

describe("normalize", () => {
  it("strips accents, case, and punctuation but keeps enye", () => {
    expect(normalize("¿Dónde está mi familia?")).toBe("donde esta mi familia");
    expect(normalize("MAÑANA")).toBe("mañana");
  });
});

describe("similarity", () => {
  it("is 1 for equal strings and low for unrelated ones", () => {
    expect(similarity("tengo dolor", "Tengo dolor")).toBe(1);
    expect(similarity("tengo dolor", "xyz qq")).toBeLessThan(0.3);
  });
});

describe("matchPhrases", () => {
  it("finds the phrase behind a noisy ALL-CAPS decode", () => {
    const m = matchPhrases("TENGO DOLOR", "es");
    expect(m[0].text).toBe("Tengo dolor");
    expect(m[0].score).toBeGreaterThan(0.9);
  });

  it("matches viseme-style corruption in English", () => {
    const m = matchPhrases("I NEED SUCTION", "en");
    expect(m[0].text).toBe("I need suction");
  });

  it("returns nothing for unrelated text", () => {
    expect(matchPhrases("the weather is nice today", "en")).toEqual([]);
  });
});

describe("basicCleanup", () => {
  it("sentence-cases the raw decode", () => {
    expect(basicCleanup("I NEED SUCTION")).toBe("I need suction");
    expect(basicCleanup("  ")).toBe("");
  });

  it("collapses degenerate repetition loops", () => {
    expect(
      basicCleanup("LAS COSAS EN LAS COSAS EN LAS COSAS EN LAS COSAS"),
    ).toBe("Las cosas en las cosas");
    expect(basicCleanup("I WANT WATER")).toBe("I want water");
  });
});

describe("cleanDecode without a Gemini key", () => {
  it("promotes a strong phrase match and clears uncertainty", async () => {
    delete process.env.GEMINI_API_KEY;
    const res = await cleanDecode("TENGO SED", ["TENGO SED"], "es");
    expect(res.text).toBe("Tengo sed");
    expect(res.uncertain).toBe(false);
  });

  it("falls back to cleaned raw text, uncertain, with distinct alternates", async () => {
    delete process.env.GEMINI_API_KEY;
    const res = await cleanDecode(
      "WHEN ENGLISH IS VERY COMPLICATED",
      ["WHEN ENGLISH IS VERY COMPLICATED", "WHEN ENGLISH IS VERY COMPLEX"],
      "en",
    );
    expect(res.text).toBe("When english is very complicated");
    expect(res.uncertain).toBe(true);
    /* The near-duplicate n-best entry must not appear. */
    expect(res.alternates).not.toContain("When english is very complex");
  });
});
