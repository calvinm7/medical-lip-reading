# Inference server

Decodes preprocessed mouth-crop frames into text using the mpc001
VSR conformers (EN: LRS3 19.1% WER; ES: CMU-MOSEAS 44.5% WER).
The browser client does all face detection and cropping; this
service is a pure model forward pass plus beam search.

`espnet/` is vendored from
github.com/mpc001/Visual_Speech_Recognition_for_Multiple_Languages
(Apache 2.0, Imperial College London), minus the matplotlib-only
plot module. The pretrained weights are research/non-commercial
licensed and are never committed; `download_models.py` fetches
them.

## Local development

```
uv sync
uv run python download_models.py --langs en,es
PRELOAD=en uv run uvicorn app:app --port 8000
```

Point the web app at it with `INFERENCE_URL=http://127.0.0.1:8000`
in `web/.env.local`. On a laptop CPU a decode takes tens of
seconds at full beam; set `BEAM_EN=5 BEAM_ES=5` for faster local
plumbing tests (quality drops, so never in production).

## Developer tooling

Neither folder is needed to run the service.

- `finetune/`: for better results, you can train the model on
  scripted recordings from the phrase bank. This prepares them as
  training data. See `finetune/README.md`.
- `validation/`: for developers. Checks that the app crops the mouth
  the way the model expects. See `validation/README.md`.

## API

- `GET /health`: liveness, reports loaded languages.
- `POST /decode?lang=en&fps=25&frames=N`: body is N raw 96x96
  grayscale frames (uint8, row-major), gzipped when the
  `x-encoding: gzip` header is set. Returns
  `{raw, nbest, ms, frames}`.

If the `INFERENCE_TOKEN` env var is set, both endpoints require
`Authorization: Bearer <token>`.

## Production (Modal)

```
modal secret create sotto-inference INFERENCE_TOKEN=<random string>
modal run modal_app.py::download
modal deploy modal_app.py
```
