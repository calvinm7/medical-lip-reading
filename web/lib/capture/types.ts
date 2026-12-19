import type { Lang } from "@/lib/i18n";

/* The capture loop's four states. Exactly one is active and the
   UI shows it as a single small signal. */
export type CaptureState = "searching" | "ready" | "reading" | "decoding";

export type EngineErrorCode =
  | "camera-denied"
  | "camera-failed"
  | "camera-lost"
  | "decode-failed"
  | "offline"
  | "too-short";

export interface Utterance {
  id: string;
  /* Cleaned text shown to the clinician. */
  text: string;
  /* Raw model decode, kept for debugging and review. */
  raw?: string;
  /* Other candidates worth offering when uncertain. */
  alternates?: string[];
  uncertain: boolean;
  /* Came from the demo script, not a model. Travels with the
     text so nothing can display it as a real decode. */
  demo?: boolean;
  lang: Lang;
  at: number;
}

export interface EngineEvents {
  state: (s: CaptureState) => void;
  utterance: (u: Utterance) => void;
  error: (code: EngineErrorCode) => void;
}

export interface CaptureEngine {
  start(video: HTMLVideoElement): Promise<void>;
  stop(): void;
  setLang(lang: Lang): void;
  /* Hold-to-read: lips are read only between these two calls. */
  beginUtterance(): void;
  endUtterance(): void;
  /* Front/rear toggle; resolves to the facing now active. */
  switchCamera(): Promise<"user" | "environment">;
  on<K extends keyof EngineEvents>(event: K, cb: EngineEvents[K]): () => void;
}
