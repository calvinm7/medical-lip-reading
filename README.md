# Medical Lip Reading

[![CI](https://github.com/calvinm7/medical-lip-reading/actions/workflows/ci.yml/badge.svg)](https://github.com/calvinm7/medical-lip-reading/actions/workflows/ci.yml)

Lip reading for patients who cannot speak. A clinician points a phone at the
patient, holds a button while they mouth a phrase, and the words appear as
text, in English or Spanish.

## Motivation

My mom is a nurse, and after she told me how hard it can be to communicate
with tracheostomy patients, I built this lip-reading tool. Five nurses now use
it, with over 30 unique patients, and 150+ conversations!

<p align="center">
  <img src="docs/demo.png" alt="The app reading a phrase mouthed by a tracheostomy patient" width="320">
</p>
<p align="center"><sub>For illustrative purposes only.</sub></p>

## Setup

Needs [uv](https://docs.astral.sh/uv/) and Node 22.

```sh
# 1. Inference server
cd server
uv sync
uv run python download_models.py   # about 1.5 GB of weights, into server/models/
uv run uvicorn app:app --port 8000

# 2. Web app, in a second terminal
cd web
npm install
cp ../.env.example .env.local      # points INFERENCE_URL at the server above
npm run dev
```

Open http://localhost:3000, start the camera, and hold the button while
mouthing a phrase. On a laptop CPU a reading takes tens of seconds; for
real-time use, deploy the server to a GPU with `server/modal_app.py` and set
`INFERENCE_URL` and `INFERENCE_TOKEN` in `web/.env.local`.

Without `web/.env.local` the app runs in demo mode: the camera and mouth
tracking are real, but the readings are scripted.

## How it works

```mermaid
flowchart LR
    subgraph device ["Phone or edge device"]
        A["Camera<br/>25 fps"] --> B["Face detection<br/>BlazeFace, on device"] --> C["Mouth crops<br/>96×96 grayscale"]
    end
    subgraph server ["Server"]
        D["VSR Conformer<br/>beam search + LM"] -->|"top 5 hypotheses"| E["Phrase cleanup<br/>LLM + clinical phrase bank"]
    end
    C -->|"gzipped frames"| D
    E -->|"text, alternates,<br/>uncertainty flag"| F["Display and<br/>text-to-speech"]
```

1. The device finds the face and crops the mouth. Only grayscale mouth crops
   are uploaded; the full face never leaves the device.
2. A visual speech recognition model turns the crops into candidate sentences.
3. The candidates are checked against a bank of common clinical phrases.
   Uncertain results are flagged so the clinician can confirm with the patient.

## License

MIT. Vendored ESPnet code in `server/espnet/` is Apache 2.0. The pretrained
model weights are licensed for non-commercial research use only.
