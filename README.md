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

## Try it

```sh
cd web
npm install
npm run dev
```

Open http://localhost:3000. This runs in demo mode: the camera and mouth
tracking are real, the readings are scripted. To decode real speech, see
[`server/`](server/README.md).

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
