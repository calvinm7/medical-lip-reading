import type { Lang } from "@/lib/i18n";
import { CROP_SIZE } from "./geometry";

export interface DecodeResponse {
  text: string;
  raw: string;
  alternates: string[];
  uncertain: boolean;
  /* Whether this particular reading came from the demo script
     rather than a model. Carried on the decode itself, not just
     on the status call below, so the UI cannot show scripted
     text without its label. */
  demo?: boolean;
}

const FRAME_BYTES = CROP_SIZE * CROP_SIZE;

/* Ships one utterance (N grayscale 96x96 frames) to /api/decode
   as a single gzipped byte payload. `seq` is the utterance's
   index in this session: a live decode ignores it, the demo
   decoder uses it to walk its script in order. */
export async function decodeUtterance(
  frames: Uint8Array[],
  lang: Lang,
  fps: number,
  seq = 0,
): Promise<DecodeResponse> {
  const raw = new Uint8Array(frames.length * FRAME_BYTES);
  frames.forEach((f, i) => raw.set(f, i * FRAME_BYTES));

  let body: ArrayBuffer = raw.buffer as ArrayBuffer;
  let encoding = "identity";
  if (typeof CompressionStream !== "undefined") {
    const gz = new Response(
      new Blob([raw]).stream().pipeThrough(new CompressionStream("gzip")),
    );
    body = await gz.arrayBuffer();
    encoding = "gzip";
  }

  const params = new URLSearchParams({
    lang,
    fps: String(fps),
    frames: String(frames.length),
    seq: String(seq),
  });
  const res = await fetch(`/api/decode?${params}`, {
    method: "POST",
    headers: {
      "content-type": "application/octet-stream",
      "x-encoding": encoding,
    },
    body,
  });
  if (!res.ok) throw new Error(`decode failed: ${res.status}`);
  return res.json();
}

/* Nudges the inference host awake while the clinician frames the
   shot, so the first real decode does not pay the cold start. */
export function warmup(): void {
  void fetch("/api/warm", { method: "POST" }).catch(() => {});
}

/* Whether the decode route is answering from the demo script
   instead of a real inference host. The server decides; the UI
   only reports it. */
export async function fetchDemoMode(): Promise<boolean> {
  const res = await fetch("/api/decode");
  if (!res.ok) return false;
  const data: { demo?: boolean } = await res.json();
  return data.demo === true;
}
