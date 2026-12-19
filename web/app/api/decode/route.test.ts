import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

/* The safety property this route exists to hold: canned text is
   only ever served when the deployment asked for it, and it is
   never served without saying so. A fabricated reading passed
   off as a real one at a bedside is the worst thing this app can
   do, so it is pinned here rather than left to review. */

const FRAMES = 30;
const payload = new Uint8Array(FRAMES * 96 * 96);

function decodeRequest(lang = "en", seq = 0): NextRequest {
  return new NextRequest(
    `http://localhost/api/decode?lang=${lang}&fps=25&frames=${FRAMES}&seq=${seq}`,
    {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: payload,
    },
  );
}

function setEnv(inference: string | undefined, nodeEnv: string) {
  vi.stubEnv("INFERENCE_URL", inference);
  vi.stubEnv("NODE_ENV", nodeEnv);
  vi.stubEnv("GEMINI_API_KEY", undefined);
}

describe("decode route", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("refuses rather than inventing text when production has no host", async () => {
    setEnv(undefined, "production");
    const res = await POST(decodeRequest());
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.text).toBeUndefined();
    expect(body.raw).toBeUndefined();
    expect(await GET().then((r) => r.json())).toEqual({ demo: false });
  });

  it("serves the script only when asked, and labels every reading", async () => {
    setEnv("demo", "production");
    const res = await POST(decodeRequest());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.demo).toBe(true);
    expect(body.text).toBe("I'm thirsty");
    expect(await GET().then((r) => r.json())).toEqual({ demo: true });
  });

  it("marks a real decode as not demo", async () => {
    setEnv("https://gpu.example.com", "production");
    vi.stubGlobal("fetch", async () =>
      Response.json({ raw: "I AM THIRSTY", nbest: ["I AM THIRSTY"] }),
    );
    const res = await POST(decodeRequest());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.demo).toBe(false);
    expect(body.text).toBe("I'm thirsty");
  });

  it("does not reach for the demo script when the host is down", async () => {
    setEnv("https://gpu.example.com", "production");
    vi.stubGlobal("fetch", async () => {
      throw new Error("unreachable");
    });
    const res = await POST(decodeRequest());
    expect(res.status).toBe(504);
    expect((await res.json()).text).toBeUndefined();
  });

  it("keeps the payload checks in front of the demo script", async () => {
    setEnv("demo", "development");
    const bad = new NextRequest(
      "http://localhost/api/decode?lang=en&fps=25&frames=0",
      {
        method: "POST",
        headers: { "content-type": "application/octet-stream" },
        body: payload,
      },
    );
    expect((await POST(bad)).status).toBe(400);
  });
});
