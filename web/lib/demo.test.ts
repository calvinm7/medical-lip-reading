import { afterEach, describe, expect, it, vi } from "vitest";
import { localClean } from "./cleanup";
import { demoDecode, demoMode } from "./demo";

const LANGS = ["en", "es"] as const;

describe("demoMode", () => {
  afterEach(() => vi.unstubAllEnvs());

  const setEnv = (inference: string | undefined, nodeEnv: string) => {
    vi.stubEnv("INFERENCE_URL", inference);
    vi.stubEnv("NODE_ENV", nodeEnv);
  };

  it("is on when explicitly asked for, in any environment", () => {
    setEnv("demo", "production");
    expect(demoMode()).toBe(true);
  });

  it("is the default outside production, so a fresh clone runs", () => {
    setEnv(undefined, "development");
    expect(demoMode()).toBe(true);
  });

  it("never stands in for a misconfigured production deploy", () => {
    setEnv(undefined, "production");
    expect(demoMode()).toBe(false);
  });

  it("never overrides a configured inference host", () => {
    setEnv("https://gpu.example.com", "development");
    expect(demoMode()).toBe(false);
  });
});

describe("demoDecode", () => {
  it("cycles by utterance index and survives junk input", () => {
    expect(demoDecode(5, "en")).toEqual(demoDecode(0, "en"));
    expect(demoDecode(NaN, "en")).toEqual(demoDecode(0, "en"));
    expect(demoDecode(-3, "es")).toEqual(demoDecode(0, "es"));
  });

  it("every entry cleans to non-empty text in both languages", () => {
    for (const lang of LANGS) {
      for (let i = 0; i < 5; i++) {
        const { raw, nbest } = demoDecode(i, lang);
        const res = localClean(raw, nbest, lang);
        expect(res.text.trim()).not.toBe("");
      }
    }
  });

  it("first utterance is a confident phrase-bank read", () => {
    const en = demoDecode(0, "en");
    const resEn = localClean(en.raw, en.nbest, "en");
    expect(resEn.text).toBe("I'm thirsty");
    expect(resEn.uncertain).toBe(false);

    const es = demoDecode(0, "es");
    const resEs = localClean(es.raw, es.nbest, "es");
    expect(resEs.text).toBe("Tengo sed");
    expect(resEs.uncertain).toBe(false);
  });

  it("second utterance is uncertain with tappable alternates", () => {
    const en = demoDecode(1, "en");
    const resEn = localClean(en.raw, en.nbest, "en");
    expect(resEn.uncertain).toBe(true);
    expect(resEn.alternates).toContain("It hurts here");

    const es = demoDecode(1, "es");
    const resEs = localClean(es.raw, es.nbest, "es");
    expect(resEs.uncertain).toBe(true);
    expect(resEs.alternates).toContain("Me duele aquí");
  });

  it("shows both certain and uncertain reads within one cycle", () => {
    for (const lang of LANGS) {
      const flags = [0, 1, 2, 3, 4].map((i) => {
        const { raw, nbest } = demoDecode(i, lang);
        return localClean(raw, nbest, lang).uncertain;
      });
      expect(flags).toContain(true);
      expect(flags).toContain(false);
    }
  });
});
