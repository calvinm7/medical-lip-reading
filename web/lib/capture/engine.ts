import type { Lang } from "@/lib/i18n";
import { decodeUtterance, warmup } from "./client";
import { MouthCropper } from "./cropper";
import { createFaceDetector, detectKeypoints } from "./detector";
import type { FaceDetector } from "@mediapipe/tasks-vision";
import type { Keypoints4 } from "./geometry";
import type {
  CaptureEngine,
  CaptureState,
  EngineErrorCode,
  EngineEvents,
  Utterance,
} from "./types";

const TARGET_FPS = 25;
const SAMPLE_S = 1 / TARGET_FPS;
/* While reading, the detector runs every 2nd sampled frame
   (12.5Hz); idle, every 4th (6.25Hz) just to aim the shot. The
   smoothing window interpolates the gaps, and lighter inference
   keeps a held-up phone cool. */
const DETECT_HELD = 2;
const DETECT_IDLE = 4;
/* Crops lag capture by the half smoothing window; after release
   the loop keeps running this many frames to drain them. */
const DRAIN_FRAMES = 6;
const FACE_LOST_MS = 1000;
const MIN_FRAMES = 26 /* about 1s, shorter cannot decode */;
const MAX_FRAMES = 200 /* 8s hard cap */;
const KEEP_WARM_MS = 4 * 60 * 1000;

class LipCaptureEngine implements CaptureEngine {
  private video: HTMLVideoElement | null = null;
  private stream: MediaStream | null = null;
  private track: MediaStreamTrack | null = null;
  private detector: FaceDetector | null = null;
  private wakeLock: WakeLockSentinel | null = null;
  private lang: Lang = "en";
  private facing: "environment" | "user" = "environment";
  private running = false;
  private starting = false;

  private cropper: MouthCropper | null = null;
  private nextSampleTime = 0;
  private sampleCount = 0;
  private lastDetectTs = 0;
  private lastFaceSeen = 0;
  private gotFrames = false;
  private lastW = 0;
  private lastH = 0;

  /* Hold-to-read collection. */
  private collecting = false;
  private drainLeft = 0;
  private collected: Uint8Array[] = [];
  private firstCropTs = 0;
  private lastCropTs = 0;
  private utteranceLang: Lang = "en";

  private decodeActive = false;
  private decodeSeq = 0;
  private waitingDecode: {
    frames: Uint8Array[];
    fps: number;
    lang: Lang;
  } | null = null;

  private lastState: CaptureState | null = null;
  private rvfcHandle = 0;
  private intervalHandle: ReturnType<typeof setInterval> | null = null;
  private warmHandle: ReturnType<typeof setInterval> | null = null;

  private listeners: { [K in keyof EngineEvents]: Set<EngineEvents[K]> } = {
    state: new Set(),
    utterance: new Set(),
    error: new Set(),
  };

  private onVisibility = () => {
    if (document.visibilityState !== "visible") return;
    void this.acquireWakeLock();
    if (!this.running) return;
    /* iOS pauses capture in the background; returning must not
       leave a frozen frame or a dead track unnoticed. */
    if (this.track && this.track.readyState === "ended") {
      this.handleCameraLost();
    } else {
      void this.video?.play().catch(() => {});
    }
  };

  private onTrackEnded = () => {
    if (this.running) this.handleCameraLost();
  };

  async start(video: HTMLVideoElement): Promise<void> {
    if (this.running || this.starting) return;
    this.starting = true;
    try {
      this.video = video;
      /* Camera first: the preview goes live while the detector
         (a ~12MB WASM fetch on first visit) loads in parallel. */
      this.stream = await navigator.mediaDevices.getUserMedia(
        cameraConstraints(this.facing),
      );
      video.srcObject = this.stream;
      await video.play();
      this.track = this.stream.getVideoTracks()[0] ?? null;
      this.track?.addEventListener("ended", this.onTrackEnded);

      if (!this.detector) {
        try {
          this.detector = await createFaceDetector();
        } catch (e) {
          this.releaseCamera();
          throw e;
        }
      }

      this.cropper = new MouthCropper();
      this.nextSampleTime = 0;
      this.sampleCount = 0;
      this.lastFaceSeen = 0;
      this.gotFrames = false;
      this.lastW = 0;
      this.lastH = 0;
      this.collecting = false;
      this.drainLeft = 0;
      this.collected = [];
      this.running = true;

      void this.acquireWakeLock();
      document.addEventListener("visibilitychange", this.onVisibility);
      warmup();
      this.warmHandle = setInterval(warmup, KEEP_WARM_MS);
      this.updateState(true);
      this.scheduleLoop();
    } finally {
      this.starting = false;
    }
  }

  stop(): void {
    this.running = false;
    if (this.rvfcHandle && this.video?.cancelVideoFrameCallback) {
      this.video.cancelVideoFrameCallback(this.rvfcHandle);
    }
    this.rvfcHandle = 0;
    if (this.intervalHandle) clearInterval(this.intervalHandle);
    this.intervalHandle = null;
    if (this.warmHandle) clearInterval(this.warmHandle);
    this.warmHandle = null;
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.collecting = false;
    this.drainLeft = 0;
    this.collected = [];
    this.cropper?.dispose();
    this.cropper = null;
    this.releaseCamera();
    void this.wakeLock?.release().catch(() => {});
    this.wakeLock = null;
  }

  setLang(lang: Lang): void {
    this.lang = lang;
  }

  /* iOS allows one active camera, so the old track stops before
     the other lens opens; on failure the previous camera comes
     back rather than leaving a black viewfinder. */
  async switchCamera(): Promise<"user" | "environment"> {
    if (!this.running || !this.video) return this.facing;
    const previous = this.facing;
    this.facing = previous === "environment" ? "user" : "environment";
    this.track?.removeEventListener("ended", this.onTrackEnded);
    this.stream?.getTracks().forEach((t) => t.stop());
    try {
      this.stream = await navigator.mediaDevices.getUserMedia(
        cameraConstraints(this.facing),
      );
    } catch {
      this.facing = previous;
      try {
        this.stream = await navigator.mediaDevices.getUserMedia(
          cameraConstraints(this.facing),
        );
      } catch {
        this.handleCameraLost();
        return this.facing;
      }
    }
    this.track = this.stream.getVideoTracks()[0] ?? null;
    this.track?.addEventListener("ended", this.onTrackEnded);
    this.video.srcObject = this.stream;
    await this.video.play().catch(() => {});
    this.cropper?.reset();
    return this.facing;
  }

  /* ---- hold-to-read ---------------------------------------- */

  beginUtterance(): void {
    if (!this.running || this.collecting) return;
    /* A fresh ring: the window must not mix in stale idle-rate
       keypoints from before the press. */
    this.cropper?.reset();
    this.collecting = true;
    this.drainLeft = 0;
    this.collected = [];
    this.firstCropTs = 0;
    this.lastCropTs = 0;
    this.utteranceLang = this.lang;
    this.updateState();
  }

  endUtterance(): void {
    if (!this.collecting) return;
    this.collecting = false;
    this.drainLeft = DRAIN_FRAMES;
    this.updateState();
  }

  on<K extends keyof EngineEvents>(event: K, cb: EngineEvents[K]): () => void {
    this.listeners[event].add(cb);
    return () => this.listeners[event].delete(cb);
  }

  /* ---- camera lifecycle ------------------------------------ */

  private releaseCamera(): void {
    this.track?.removeEventListener("ended", this.onTrackEnded);
    this.track = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.video) this.video.srcObject = null;
  }

  private handleCameraLost(): void {
    this.stop();
    this.emitError("camera-lost");
  }

  /* ---- capture loop ---------------------------------------- */

  private scheduleLoop(): void {
    const video = this.video!;
    if (typeof video.requestVideoFrameCallback === "function") {
      const onFrame = (_now: number, meta: VideoFrameCallbackMetadata) => {
        if (!this.running || !this.video) return;
        if (meta.mediaTime >= this.nextSampleTime) {
          this.nextSampleTime =
            meta.mediaTime > this.nextSampleTime + SAMPLE_S
              ? meta.mediaTime + SAMPLE_S
              : this.nextSampleTime + SAMPLE_S;
          this.processSampledFrame();
        }
        this.rvfcHandle = this.video.requestVideoFrameCallback(onFrame);
      };
      this.rvfcHandle = video.requestVideoFrameCallback(onFrame);
    } else {
      this.intervalHandle = setInterval(() => {
        if (this.running) this.processSampledFrame();
      }, SAMPLE_S * 1000);
    }
  }

  private processSampledFrame(): void {
    const video = this.video!;
    const w = video.videoWidth;
    const h = video.videoHeight;
    if (!w || !h || !this.detector || !this.cropper) return;
    this.gotFrames = true;

    /* Rotation or track reconfiguration changes the coordinate
       space; a collection spanning it would warp garbage. */
    if (this.lastW && (w !== this.lastW || h !== this.lastH)) {
      this.cropper.reset();
      if (this.collecting || this.drainLeft > 0) {
        this.collecting = false;
        this.drainLeft = 0;
        this.collected = [];
        this.emitError("too-short");
      }
    }
    this.lastW = w;
    this.lastH = h;

    const active = this.collecting || this.drainLeft > 0;
    const cadence = active ? DETECT_HELD : DETECT_IDLE;
    let kp: Keypoints4 | null = null;
    if (this.sampleCount % cadence === 0) {
      const ts = Math.max(Math.round(performance.now()), this.lastDetectTs + 1);
      this.lastDetectTs = ts;
      try {
        kp = detectKeypoints(this.detector, video, ts);
      } catch {
        kp = null;
      }
      if (kp) this.lastFaceSeen = performance.now();
    }
    this.sampleCount += 1;

    if (active) {
      const { gray } = this.cropper.push(video, w, h, kp);
      if (gray) {
        const now = performance.now();
        if (this.collected.length === 0) this.firstCropTs = now;
        this.lastCropTs = now;
        this.collected.push(gray);
        if (this.collected.length >= MAX_FRAMES && this.collecting) {
          /* Runaway hold: decode what we have. */
          this.collecting = false;
          this.drainLeft = 0;
          this.finalizeUtterance();
        }
      }
      if (this.drainLeft > 0) {
        this.drainLeft -= 1;
        if (this.drainLeft === 0) this.finalizeUtterance();
      }
    }
    this.updateState();
  }

  private finalizeUtterance(): void {
    const frames = this.collected;
    this.collected = [];
    if (frames.length < MIN_FRAMES) {
      if (frames.length > 0 || this.gotFrames) this.emitError("too-short");
      this.updateState();
      return;
    }
    const spanMs = this.lastCropTs - this.firstCropTs;
    const fps =
      spanMs > 0
        ? Math.round(
            Math.min(60, Math.max(10, ((frames.length - 1) * 1000) / spanMs)) *
              10,
          ) / 10
        : TARGET_FPS;
    this.enqueueDecode(frames, fps);
  }

  /* ---- decode ---------------------------------------------- */

  /* Newest wins: one decode runs, at most one waits. If new
     utterances arrive while the server is slow, stale ones are
     dropped instead of building a backlog the clinician watches
     drain. */
  private enqueueDecode(frames: Uint8Array[], fps: number): void {
    this.waitingDecode = { frames, fps, lang: this.utteranceLang };
    this.updateState();
    void this.pumpDecode();
  }

  private async pumpDecode(): Promise<void> {
    if (this.decodeActive || !this.waitingDecode) return;
    this.decodeActive = true;
    const { frames, fps, lang } = this.waitingDecode;
    this.waitingDecode = null;
    /* Counted at send time, not at capture time, so dropped
       backlog utterances do not leave gaps in the sequence. */
    const seq = this.decodeSeq++;
    try {
      const res = await decodeUtterance(frames, lang, fps, seq);
      if (res.text.trim()) {
        const utterance: Utterance = {
          id:
            typeof crypto.randomUUID === "function"
              ? crypto.randomUUID()
              : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          text: res.text,
          raw: res.raw,
          alternates: res.alternates,
          uncertain: res.uncertain,
          demo: res.demo === true,
          lang,
          at: Date.now(),
        };
        this.listeners.utterance.forEach((cb) => cb(utterance));
      }
    } catch {
      this.emitError(
        typeof navigator !== "undefined" && !navigator.onLine
          ? "offline"
          : "decode-failed",
      );
    } finally {
      this.decodeActive = false;
      this.updateState();
      void this.pumpDecode();
    }
  }

  /* ---- state ----------------------------------------------- */

  private updateState(force = false): void {
    const faceLost =
      performance.now() - this.lastFaceSeen > FACE_LOST_MS;
    const next: CaptureState =
      this.collecting || this.drainLeft > 0
        ? "reading"
        : this.decodeActive || this.waitingDecode
          ? "decoding"
          : faceLost || !this.gotFrames
            ? "searching"
            : "ready";
    if (force || next !== this.lastState) {
      this.lastState = next;
      this.listeners.state.forEach((cb) => cb(next));
    }
  }

  private emitError(code: EngineErrorCode): void {
    this.listeners.error.forEach((cb) => cb(code));
  }

  private async acquireWakeLock(): Promise<void> {
    /* The phone is held up at a bedside; the screen must not
       sleep mid-utterance. */
    try {
      this.wakeLock = (await navigator.wakeLock?.request("screen")) ?? null;
    } catch {
      this.wakeLock = null;
    }
  }
}

function cameraConstraints(
  facing: "environment" | "user",
): MediaStreamConstraints {
  return {
    audio: false,
    video: {
      facingMode: { ideal: facing },
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 30 },
    },
  };
}

export function createCaptureEngine(): CaptureEngine {
  return new LipCaptureEngine();
}
