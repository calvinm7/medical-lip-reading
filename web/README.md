# Web app

Next.js frontend. Captures camera frames at 25fps, runs BlazeFace on
device, aligns and crops 96x96 grayscale mouth regions, and uploads
them gzipped to the decode API while the hold-to-read button is held.
The full face never leaves the phone.

## Commands

```
npm run dev     # local dev server; demo mode unless INFERENCE_URL is set
npm test        # vitest unit tests
npm run build   # production build
npm run e2e     # fake-camera end to end, needs a server on :3000
npm run lint    # eslint
```

`npm run dev` needs no configuration: with no `INFERENCE_URL` the
decode route answers from `lib/demo.ts`, every decode it returns
carries `demo: true`, and the header says Demo. Copy
`../.env.example` to `.env.local` to point at a real inference
host. A production build never falls back to the script; with no
`INFERENCE_URL` the route returns 503.

## Layout

- `app/`: routes. Capture UI in `page.tsx`, decode proxy in
  `api/decode/`, warmup ping in `api/warm/`, pipeline harness in
  `dev/`, recording booth in `record/`.
- `lib/capture/`: camera engine, BlazeFace detector, alignment
  geometry, mouth cropper, utterance segmenter.
- `lib/`: phrase bank, fuzzy matching, decode cleanup, demo script,
  i18n, theme, device TTS.
- `components/`: viewfinder, transcript, hold button, language
  toggle, menu, phrase sheet.
- `public/mediapipe/` and `public/models/`: vendored MediaPipe WASM
  and the BlazeFace model, served same-origin so the app works
  without third-party CDNs.

## Scripts

- `scripts/fixture.mjs` draws a synthetic talking head as raw Y4M,
  the format Chromium's fake camera reads. Generated rather than
  committed: four seconds is 26MB uncompressed.
- `scripts/e2e.mjs` plays that clip as the camera and drives the
  real capture path through to a decode, failing on any console
  error. Screenshots land in `.e2e/`. `--viewport WxH` switches
  between the phone default and a laptop window.
- `scripts/screenshot.mjs` takes the theme and locale shots.
