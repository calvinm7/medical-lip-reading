import type { Lang } from "@/lib/i18n";

/* Reads an utterance aloud with the phone's built-in voices, so
   the patient's words can be heard, not just read. Free and on
   device. Must be called from a tap: iOS requires a gesture. */
export function speak(text: string, lang: Lang, onDone?: () => void): void {
  if (typeof speechSynthesis === "undefined") return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang === "es" ? "es-MX" : "en-US";
  u.rate = 0.95;
  if (onDone) {
    u.onend = onDone;
    u.onerror = onDone;
  }
  speechSynthesis.speak(u);
}
