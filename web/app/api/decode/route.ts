import { NextRequest, NextResponse } from "next/server";
import { cleanDecode, localClean } from "@/lib/cleanup";
import { demoDecode, demoMode } from "@/lib/demo";
import type { Lang } from "@/lib/i18n";

/* Receives one utterance as gzipped grayscale 96x96 frames,
   forwards it to the inference host, then cleans the raw decode.
   Keys and the inference URL stay server-side. */

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_FRAMES = 220;
const MAX_BODY = 4 * 1024 * 1024;
/* A warm GPU takes a couple of seconds. The stub answers in
   microseconds, which would flash past the thinking state the UI
   is built around, so it holds the request roughly as long. */
const DEMO_DECODE_MS = 600;

/* Lets the client say out loud that it is running on the demo
   script instead of a model, before the first decode. Every
   decode below repeats the answer, so the label cannot lag the
   text it describes even if this call was missed. */
export async function GET() {
  return NextResponse.json({ demo: demoMode() });
}

export async function POST(req: NextRequest) {
  const demo = demoMode();
  const lang: Lang = req.nextUrl.searchParams.get("lang") === "es" ? "es" : "en";
  const fps = Number(req.nextUrl.searchParams.get("fps") ?? 25);
  const frames = Number(req.nextUrl.searchParams.get("frames") ?? 0);
  if (
    !Number.isFinite(frames) ||
    frames < 1 ||
    frames > MAX_FRAMES ||
    !Number.isFinite(fps) ||
    fps < 10 ||
    fps > 60
  ) {
    return NextResponse.json({ error: "bad parameters" }, { status: 400 });
  }

  const body = await req.arrayBuffer();
  if (body.byteLength === 0 || body.byteLength > MAX_BODY) {
    return NextResponse.json({ error: "bad payload size" }, { status: 400 });
  }

  if (demo) {
    /* Everything above this line ran for real: BlazeFace crops,
       the gzipped upload, the frame and payload checks. Only the
       model is replaced, by a fixed script that advances one
       entry per utterance and is cleaned through the same phrase
       bank as a live decode, so the demo shows real behaviour,
       including an uncertain read with alternates. */
    const seq = Number(req.nextUrl.searchParams.get("seq") ?? 0);
    const { raw, nbest } = demoDecode(seq, lang);
    await new Promise((resolve) => setTimeout(resolve, DEMO_DECODE_MS));
    const cleaned = localClean(raw, nbest, lang);
    return NextResponse.json({
      text: cleaned.text,
      raw,
      alternates: cleaned.alternates,
      uncertain: cleaned.uncertain,
      demo: true,
    });
  }

  const inferenceUrl = process.env.INFERENCE_URL;
  if (!inferenceUrl) {
    return NextResponse.json(
      { error: "INFERENCE_URL is not configured" },
      { status: 503 },
    );
  }

  let upstream: Response;
  try {
    upstream = await fetch(
      `${inferenceUrl.replace(/\/$/, "")}/decode?lang=${lang}&fps=${fps}&frames=${frames}`,
      {
        method: "POST",
        headers: {
          "content-type": "application/octet-stream",
          "x-encoding": req.headers.get("x-encoding") ?? "identity",
          ...(process.env.INFERENCE_TOKEN
            ? { authorization: `Bearer ${process.env.INFERENCE_TOKEN}` }
            : {}),
        },
        body,
        signal: AbortSignal.timeout(110_000),
      },
    );
  } catch {
    /* Timeout or unreachable host: a clean gateway error, which
       the client shows as its transient decode notice. */
    return NextResponse.json({ error: "inference timed out" }, { status: 504 });
  }
  if (!upstream.ok) {
    return NextResponse.json(
      { error: `inference failed: ${upstream.status}` },
      { status: 502 },
    );
  }

  const decoded: { raw?: string; nbest?: string[] } = await upstream.json();
  const raw = decoded.raw ?? "";
  const nbest = Array.isArray(decoded.nbest) ? decoded.nbest.map(String) : [];
  const cleaned = await cleanDecode(raw, nbest.length ? nbest : [raw], lang);

  return NextResponse.json({
    text: cleaned.text,
    raw,
    alternates: cleaned.alternates,
    uncertain: cleaned.uncertain,
    demo: false,
  });
}
