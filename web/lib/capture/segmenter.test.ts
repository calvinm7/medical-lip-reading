import { describe, expect, it } from "vitest";
import { CROP_SIZE } from "./geometry";
import {
  DEFAULT_SEGMENTER_CONFIG,
  UtteranceSegmenter,
} from "./segmenter";

const PIXELS = CROP_SIZE * CROP_SIZE;

/* Frames whose mean abs diff from the previous frame is exactly
   `motion`: alternate between value 0 and value `motion`. */
function makeFrames(motions: number[]): Uint8Array[] {
  const frames: Uint8Array[] = [];
  let value = 0;
  for (const m of motions) {
    value = (value + m) % 256;
    frames.push(new Uint8Array(PIXELS).fill(value));
  }
  return frames;
}

function run(motions: number[]) {
  const events: { type: string; frames?: number; fps?: number }[] = [];
  const seg = new UtteranceSegmenter({
    onSpeechStart: () => events.push({ type: "start" }),
    onSpeechEnd: (frames, fps) =>
      events.push({ type: "end", frames: frames.length, fps }),
    onTooShort: () => events.push({ type: "too-short" }),
  });
  const frames = makeFrames(motions);
  frames.forEach((f, i) => seg.push(f, i * 40));
  return { events, seg };
}

const cfg = DEFAULT_SEGMENTER_CONFIG;
const still = (n: number) => new Array(n).fill(0);
const talking = (n: number) => new Array(n).fill(30);

describe("UtteranceSegmenter", () => {
  it("stays silent on a still mouth", () => {
    const { events } = run(still(100));
    expect(events).toEqual([]);
  });

  it("emits one utterance with preroll and tail for a normal phrase", () => {
    const speech = 50;
    const { events } = run([
      ...still(30),
      ...talking(speech),
      ...still(cfg.stopHoldFrames + 5),
    ]);
    expect(events[0].type).toBe("start");
    expect(events[1].type).toBe("end");
    /* The preroll window absorbs the first startHold - 1 speech
       frames, the trigger frame is kept, and the tail keeps
       tailFrames of the closing stillness. */
    const expected =
      cfg.prerollFrames + speech - cfg.startHoldFrames + 1 + cfg.tailFrames;
    expect(events[1].frames).toBe(expected);
  });

  it("measures fps from timestamps", () => {
    const { events } = run([
      ...still(30),
      ...talking(60),
      ...still(cfg.stopHoldFrames + 2),
    ]);
    const end = events.find((e) => e.type === "end")!;
    /* Timestamps are spaced 40ms apart: 25fps. */
    expect(end.fps).toBeCloseTo(25, 0);
  });

  it("reports a too-short burst instead of dropping it silently", () => {
    const { events } = run([
      ...still(30),
      ...talking(6),
      ...still(cfg.stopHoldFrames + 5),
    ]);
    expect(events[0].type).toBe("start");
    expect(events[1].type).toBe("too-short");
  });

  it("caps runaway speech at maxFrames", () => {
    const { events } = run([...still(30), ...talking(cfg.maxFrames + 60)]);
    const end = events.find((e) => e.type === "end");
    expect(end).toBeDefined();
    expect(end!.frames).toBeLessThanOrEqual(cfg.maxFrames);
  });

  it("flush() emits what it has mid-utterance", () => {
    const events: string[] = [];
    const seg = new UtteranceSegmenter({
      onSpeechStart: () => events.push("start"),
      onSpeechEnd: () => events.push("end"),
      onTooShort: () => events.push("too-short"),
    });
    makeFrames([...still(30), ...talking(50)]).forEach((f, i) =>
      seg.push(f, i * 40),
    );
    expect(events).toEqual(["start"]);
    seg.flush();
    expect(events).toEqual(["start", "end"]);
    expect(seg.isSpeaking).toBe(false);
  });
});
