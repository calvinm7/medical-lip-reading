import { NextResponse, after } from "next/server";
import { demoMode } from "@/lib/demo";

/* Pokes the inference host so it boots while the clinician is
   still framing the shot. The fetch runs via after(): a plain
   fire-and-forget promise can be frozen with the serverless
   instance before the request ever leaves the box. Demo mode has
   nothing to wake. */

export const runtime = "nodejs";

export async function POST() {
  const inferenceUrl = process.env.INFERENCE_URL;
  if (inferenceUrl && !demoMode()) {
    after(
      fetch(`${inferenceUrl.replace(/\/$/, "")}/health`, {
        signal: AbortSignal.timeout(60_000),
        ...(process.env.INFERENCE_TOKEN
          ? {
              headers: {
                authorization: `Bearer ${process.env.INFERENCE_TOKEN}`,
              },
            }
          : {}),
      }).catch(() => {}),
    );
  }
  return new NextResponse(null, { status: 204 });
}
