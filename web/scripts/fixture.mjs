/* Generates the synthetic talking head the fake-camera E2E points
   Chromium at. Chromium's --use-file-for-fake-video-capture reads
   raw Y4M, which is uncompressed and far too large to commit, so
   the clip is drawn here instead: per pixel, no ffmpeg, no canvas,
   no binary in the repo. BlazeFace has to find this face the same
   way it finds a real one, so the drawing keeps real proportions
   and soft lighting rather than flat cartoon shapes.

   Usage: node scripts/fixture.mjs [out.y4m] */

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const WIDTH = 480;
const HEIGHT = 360;
const FPS = 25;
const SECONDS = 4;

/* Everything the drawing needs, in one place. Face measurements
   are fractions of the head ellipse so the whole head can be
   resized by ry alone. */
const HEAD = {
  cx: 0.5 /* of width */,
  cy: 0.54 /* of height */,
  ry: 0.42 /* of height */,
  aspect: 0.76 /* rx / ry */,
  bobX: 0.008 /* of width */,
  bobY: 0.006 /* of height */,
};

const FEATURES = {
  eyeY: -0.14 /* of ry, from head center */,
  eyeX: 0.44 /* of rx */,
  eyeRx: 0.19 /* of rx */,
  eyeRy: 0.09 /* of rx */,
  irisR: 0.075 /* of rx */,
  browY: -0.32 /* of ry */,
  browRx: 0.24 /* of rx */,
  browRy: 0.035 /* of rx */,
  noseY: 0.26 /* of ry */,
  noseW: 0.16 /* of rx */,
  mouthY: 0.58 /* of ry */,
  mouthRx: 0.36 /* of rx */,
  mouthRyClosed: 0.05 /* of ry */,
  mouthRyOpen: 0.14 /* of ry */,
  hairY: -0.56 /* of ry: the hairline */,
};

const COLOR = {
  wallTop: [228, 229, 232],
  wallBottom: [198, 200, 205],
  skin: [223, 184, 156],
  skinShade: [162, 122, 100],
  hair: [56, 47, 42],
  brow: [86, 68, 58],
  sclera: [238, 236, 233],
  iris: [78, 64, 52],
  pupil: [22, 20, 18],
  lip: [186, 128, 116],
  mouthInner: [68, 36, 34],
  shadow: [120, 88, 74],
};

/* Speech: a syllable-rate opening under a slower phrase envelope,
   so the mouth pauses between phrases like a real talker. */
const SYLLABLE_HZ = 3.4;
const PHRASE_HZ = 0.36;
const GRAIN = 3 /* peak luma of the film grain */;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/* Smooth 0..1 ramp; used for every antialiased edge so shapes get
   soft borders without supersampling. */
function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/* Coverage of an axis-aligned ellipse at (px, py), 1 inside. */
function ellipse(px, py, cx, cy, rx, ry, feather) {
  const dx = (px - cx) / rx;
  const dy = (py - cy) / ry;
  const d = Math.sqrt(dx * dx + dy * dy);
  return 1 - smoothstep(1 - feather, 1 + feather, d);
}

function mix(dst, src, a) {
  if (a <= 0) return;
  dst[0] += (src[0] - dst[0]) * a;
  dst[1] += (src[1] - dst[1]) * a;
  dst[2] += (src[2] - dst[2]) * a;
}

/* Deterministic hash noise: the same clip every run, so a failing
   E2E is reproducible. */
function noise(x, y, f) {
  let h = (x * 374761393 + y * 668265263 + f * 1274126177) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295 - 0.5;
}

function mouthOpen(t) {
  const syllable = 0.5 - 0.5 * Math.cos(2 * Math.PI * SYLLABLE_HZ * t);
  const phrase = 0.5 + 0.5 * Math.sin(2 * Math.PI * PHRASE_HZ * t + 1.2);
  return clamp(syllable * (0.3 + 0.7 * phrase), 0, 1);
}

function drawFrame(frameIndex, rgb) {
  const t = frameIndex / FPS;
  const cx = HEAD.cx * WIDTH + Math.sin(2 * Math.PI * 0.21 * t) * HEAD.bobX * WIDTH;
  const cy =
    HEAD.cy * HEIGHT + Math.sin(2 * Math.PI * 0.31 * t + 0.7) * HEAD.bobY * HEIGHT;
  const ry = HEAD.ry * HEIGHT;
  const rx = ry * HEAD.aspect;

  const eyeY = cy + FEATURES.eyeY * ry;
  const eyeDx = FEATURES.eyeX * rx;
  const noseY = cy + FEATURES.noseY * ry;
  const mouthY = cy + FEATURES.mouthY * ry;
  const open = mouthOpen(t);
  const mouthRy =
    (FEATURES.mouthRyClosed +
      (FEATURES.mouthRyOpen - FEATURES.mouthRyClosed) * open) *
    ry;
  const mouthRx = FEATURES.mouthRx * rx * (1 - 0.12 * open);
  const px = [0, 0, 0];

  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      /* Wall: vertical gradient plus a soft vignette, so the head
         does not sit on a flat field. */
      const g = y / HEIGHT;
      px[0] = COLOR.wallTop[0] + (COLOR.wallBottom[0] - COLOR.wallTop[0]) * g;
      px[1] = COLOR.wallTop[1] + (COLOR.wallBottom[1] - COLOR.wallTop[1]) * g;
      px[2] = COLOR.wallTop[2] + (COLOR.wallBottom[2] - COLOR.wallTop[2]) * g;
      const vig =
        0.12 *
        smoothstep(
          0.45,
          1.05,
          Math.hypot((x - WIDTH / 2) / (WIDTH / 2), (y - HEIGHT / 2) / (HEIGHT / 2)),
        );
      px[0] *= 1 - vig;
      px[1] *= 1 - vig;
      px[2] *= 1 - vig;

      /* Neck and shoulders, so the head is not a floating oval. */
      const neck = ellipse(x, y, cx, cy + ry * 1.05, rx * 0.42, ry * 0.5, 0.06);
      mix(px, COLOR.skin, neck * 0.95);
      const shoulders = ellipse(x, y, cx, cy + ry * 2.3, rx * 2.2, ry * 1.1, 0.04);
      mix(px, COLOR.hair, shoulders * 0.9);

      /* Hair behind the head, then the face over it. */
      const hair = ellipse(x, y, cx, cy - ry * 0.07, rx * 1.1, ry * 1.04, 0.03);
      mix(px, COLOR.hair, hair);

      const face = ellipse(x, y, cx, cy, rx, ry, 0.03);
      if (face > 0) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        /* Key light from the upper left, plus rim falloff toward
           the jaw: flat skin reads as a poster, not a face. */
        const lit = clamp(0.5 - 0.35 * nx - 0.4 * ny, 0, 1);
        const rim = smoothstep(0.55, 1.0, Math.hypot(nx, ny));
        const shade = clamp(0.55 * rim + 0.45 * (1 - lit), 0, 1);
        const skin = [
          COLOR.skin[0] + (COLOR.skinShade[0] - COLOR.skin[0]) * shade * 0.75,
          COLOR.skin[1] + (COLOR.skinShade[1] - COLOR.skin[1]) * shade * 0.75,
          COLOR.skin[2] + (COLOR.skinShade[2] - COLOR.skin[2]) * shade * 0.75,
        ];
        mix(px, skin, face);
      }

      /* Hairline: the fringe sits over the forehead. */
      const fringe =
        ellipse(x, y, cx, cy + FEATURES.hairY * ry, rx * 1.02, ry * 0.52, 0.05) *
        smoothstep(cy + FEATURES.hairY * ry + ry * 0.34, cy + FEATURES.hairY * ry, y);
      mix(px, COLOR.hair, fringe);

      if (face > 0.001) {
        for (const side of [-1, 1]) {
          const ex = cx + side * eyeDx;
          /* Eye socket shadow, sclera, iris, pupil, lid. */
          mix(
            px,
            COLOR.shadow,
            ellipse(x, y, ex, eyeY - ry * 0.01, rx * 0.28, rx * 0.16, 0.4) * 0.35,
          );
          const eye = ellipse(
            x,
            y,
            ex,
            eyeY,
            FEATURES.eyeRx * rx,
            FEATURES.eyeRy * rx,
            0.12,
          );
          mix(px, COLOR.sclera, eye);
          mix(px, COLOR.iris, ellipse(x, y, ex, eyeY, FEATURES.irisR * rx, FEATURES.irisR * rx, 0.15) * eye);
          mix(px, COLOR.pupil, ellipse(x, y, ex, eyeY, FEATURES.irisR * rx * 0.45, FEATURES.irisR * rx * 0.45, 0.25) * eye);
          /* Upper lid line. */
          mix(
            px,
            COLOR.brow,
            eye *
              smoothstep(eyeY - FEATURES.eyeRy * rx * 0.55, eyeY - FEATURES.eyeRy * rx, y) *
              0.8,
          );
          /* Brow. */
          mix(
            px,
            COLOR.brow,
            ellipse(
              x,
              y,
              ex,
              cy + FEATURES.browY * ry,
              FEATURES.browRx * rx,
              FEATURES.browRy * rx,
              0.35,
            ),
          );
        }

        /* Nose: a shadow down one side, a soft tip highlight, two
           nostrils. No outline; noses do not have outlines. */
        const noseShade =
          ellipse(x, y, cx + FEATURES.noseW * rx * 0.55, noseY - ry * 0.08, rx * 0.11, ry * 0.2, 0.6) * 0.4;
        mix(px, COLOR.shadow, noseShade * face);
        mix(
          px,
          COLOR.shadow,
          ellipse(x, y, cx, noseY + ry * 0.035, FEATURES.noseW * rx, ry * 0.045, 0.5) * 0.5 * face,
        );
        for (const side of [-1, 1]) {
          mix(
            px,
            COLOR.mouthInner,
            ellipse(
              x,
              y,
              cx + side * FEATURES.noseW * rx * 0.62,
              noseY + ry * 0.03,
              rx * 0.035,
              ry * 0.018,
              0.5,
            ) * 0.85 * face,
          );
        }

        /* Mouth: lips, then the opening that carries the speech. */
        const lips = ellipse(x, y, cx, mouthY, mouthRx * 1.28, mouthRy * 1.75, 0.16);
        mix(px, COLOR.lip, lips * 0.9 * face);
        mix(px, COLOR.mouthInner, ellipse(x, y, cx, mouthY, mouthRx, mouthRy, 0.12) * face);
        /* Chin shadow under the lower lip. */
        mix(
          px,
          COLOR.shadow,
          ellipse(x, y, cx, mouthY + mouthRy * 2.4, mouthRx * 1.1, ry * 0.05, 0.6) * 0.25 * face,
        );
      }

      const n = noise(x, y, frameIndex) * GRAIN;
      const o = (y * WIDTH + x) * 3;
      rgb[o] = clamp(Math.round(px[0] + n), 0, 255);
      rgb[o + 1] = clamp(Math.round(px[1] + n), 0, 255);
      rgb[o + 2] = clamp(Math.round(px[2] + n), 0, 255);
    }
  }
}

/* BT.601 RGB to planar I420, the colour space Y4M declares. */
function toI420(rgb, y, u, v) {
  const cw = WIDTH >> 1;
  for (let j = 0; j < HEIGHT; j++) {
    for (let i = 0; i < WIDTH; i++) {
      const o = (j * WIDTH + i) * 3;
      const r = rgb[o];
      const g = rgb[o + 1];
      const b = rgb[o + 2];
      y[j * WIDTH + i] = clamp(Math.round(0.299 * r + 0.587 * g + 0.114 * b), 0, 255);
      if ((i & 1) === 0 && (j & 1) === 0) {
        /* Average the 2x2 block for the chroma planes. */
        let sr = 0;
        let sg = 0;
        let sb = 0;
        for (let dj = 0; dj < 2; dj++) {
          for (let di = 0; di < 2; di++) {
            const p = ((j + dj) * WIDTH + i + di) * 3;
            sr += rgb[p];
            sg += rgb[p + 1];
            sb += rgb[p + 2];
          }
        }
        sr /= 4;
        sg /= 4;
        sb /= 4;
        const c = (j >> 1) * cw + (i >> 1);
        u[c] = clamp(Math.round(-0.169 * sr - 0.331 * sg + 0.5 * sb + 128), 0, 255);
        v[c] = clamp(Math.round(0.5 * sr - 0.419 * sg - 0.081 * sb + 128), 0, 255);
      }
    }
  }
}

function main() {
  const out = process.argv[2] ?? ".fixtures/talking-head.y4m";
  mkdirSync(dirname(out), { recursive: true });

  const frames = FPS * SECONDS;
  const rgb = new Uint8Array(WIDTH * HEIGHT * 3);
  const yPlane = new Uint8Array(WIDTH * HEIGHT);
  const uPlane = new Uint8Array((WIDTH >> 1) * (HEIGHT >> 1));
  const vPlane = new Uint8Array((WIDTH >> 1) * (HEIGHT >> 1));

  const header = Buffer.from(
    `YUV4MPEG2 W${WIDTH} H${HEIGHT} F${FPS}:1 Ip A1:1 C420mpeg2\n`,
  );
  const frameTag = Buffer.from("FRAME\n");
  const parts = [header];
  for (let f = 0; f < frames; f++) {
    drawFrame(f, rgb);
    toI420(rgb, yPlane, uPlane, vPlane);
    parts.push(
      frameTag,
      Buffer.from(yPlane),
      Buffer.from(uPlane),
      Buffer.from(vPlane),
    );
  }
  writeFileSync(out, Buffer.concat(parts));
  console.log(`wrote ${out}: ${frames} frames ${WIDTH}x${HEIGHT} @${FPS}fps`);
}

main();
