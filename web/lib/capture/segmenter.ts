/* NOTE: not currently wired into the engine. The app moved to
   hold-to-read capture (engine.beginUtterance/endUtterance); this
   motion-based segmenter remains as the tested alternative if an
   automatic mode ever returns. */

import { CROP_SIZE } from "./geometry";

const FRAME_PIXELS = CROP_SIZE * CROP_SIZE;

export interface SegmenterCallbacks {
  onSpeechStart: () => void;
  /* Fired with the full utterance (preroll + speech + a short
     tail) and the measured capture rate, ready for the decoder.
     The measured fps matters: iOS drops camera fps in dim rooms
     and under thermal throttling, and the model must know. */
  onSpeechEnd: (frames: Uint8Array[], fps: number) => void;
  /* Motion was detected but the utterance was too brief to
     decode; the UI should coach rather than stay silent. */
  onTooShort: () => void;
}

export interface SegmenterConfig {
  fps: number;
  prerollFrames: number;
  startHoldFrames: number;
  stopHoldFrames: number;
  tailFrames: number;
  minFrames: number;
  maxFrames: number;
}

export const DEFAULT_SEGMENTER_CONFIG: SegmenterConfig = {
  fps: 25,
  prerollFrames: 10 /* 400ms before first motion */,
  startHoldFrames: 4 /* 160ms of motion to trigger */,
  stopHoldFrames: 18 /* 720ms of stillness to end */,
  tailFrames: 8 /* stillness kept after speech */,
  minFrames: 26 /* about 1s, shorter cannot decode */,
  maxFrames: 200 /* 8s hard cap */,
};

interface StampedFrame {
  gray: Uint8Array;
  at: number;
}

/* Detects when the patient is mouthing something by watching
   motion energy in the aligned mouth crop. The crop is already
   stabilized against head motion by the similarity warp, so
   inter-frame difference is dominated by lip and jaw movement.
   Thresholds ride on an adaptive noise floor learned while the
   mouth is still, so sensor noise and lighting do not need
   per-phone tuning. */
export class UtteranceSegmenter {
  private prev: Uint8Array | null = null;
  private noiseFloor = 1.0;
  private aboveCount = 0;
  private belowCount = 0;
  private speaking = false;
  private preroll: StampedFrame[] = [];
  private collected: StampedFrame[] = [];

  constructor(
    private cb: SegmenterCallbacks,
    private cfg: SegmenterConfig = DEFAULT_SEGMENTER_CONFIG,
  ) {}

  get isSpeaking(): boolean {
    return this.speaking;
  }

  push(gray: Uint8Array, at: number): void {
    const frame: StampedFrame = { gray, at };
    const motion = this.prev ? meanAbsDiff(gray, this.prev) : 0;
    this.prev = gray;

    const startThreshold = Math.max(1.2, this.noiseFloor * 2.8);
    const stopThreshold = Math.max(0.8, this.noiseFloor * 1.8);

    if (!this.speaking) {
      /* Learn the noise floor only from quiet frames. */
      if (motion < startThreshold) {
        this.noiseFloor = 0.95 * this.noiseFloor + 0.05 * motion;
      }
      this.preroll.push(frame);
      if (this.preroll.length > this.cfg.prerollFrames) this.preroll.shift();

      this.aboveCount = motion >= startThreshold ? this.aboveCount + 1 : 0;
      if (this.aboveCount >= this.cfg.startHoldFrames) {
        this.speaking = true;
        this.aboveCount = 0;
        this.belowCount = 0;
        /* The earlier hold frames already sit in the preroll;
           the triggering frame itself must not be dropped. */
        this.collected = [...this.preroll, frame];
        this.preroll = [];
        this.cb.onSpeechStart();
      }
      return;
    }

    this.collected.push(frame);
    this.belowCount = motion < stopThreshold ? this.belowCount + 1 : 0;

    const ended = this.belowCount >= this.cfg.stopHoldFrames;
    const full = this.collected.length >= this.cfg.maxFrames;
    if (ended || full) {
      const frames = ended
        ? this.collected.slice(
            0,
            this.collected.length -
              (this.cfg.stopHoldFrames - this.cfg.tailFrames),
          )
        : this.collected;
      this.finishUtterance(frames);
    }
  }

  /* Face lost or capture stopping: flush what we have. */
  flush(): void {
    if (this.speaking) this.finishUtterance(this.collected);
  }

  reset(): void {
    this.prev = null;
    this.speaking = false;
    this.aboveCount = 0;
    this.belowCount = 0;
    this.preroll = [];
    this.collected = [];
  }

  private finishUtterance(frames: StampedFrame[]): void {
    this.speaking = false;
    this.collected = [];
    this.belowCount = 0;
    if (frames.length < this.cfg.minFrames) {
      this.cb.onTooShort();
      return;
    }
    const spanMs = frames[frames.length - 1].at - frames[0].at;
    const fps =
      spanMs > 0
        ? Math.min(60, Math.max(10, ((frames.length - 1) * 1000) / spanMs))
        : this.cfg.fps;
    this.cb.onSpeechEnd(
      frames.map((f) => f.gray),
      Math.round(fps * 10) / 10,
    );
  }
}

function meanAbsDiff(a: Uint8Array, b: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < FRAME_PIXELS; i++) {
    const d = a[i] - b[i];
    sum += d < 0 ? -d : d;
  }
  return sum / FRAME_PIXELS;
}
