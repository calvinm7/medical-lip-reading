# Validation harness

Optional, for developers. Checks that the app crops the mouth the
same way the original research code does, so the model sees the
input it expects. Not needed to run the app.

- `validate.py` produces mouth crops from a video two ways, with
  the reference pipeline and with a Python port of the browser
  client, reports how closely the pixels match, and decodes both
  through a running inference server.
- `to_y4m.py` converts a clip to the format Chromium's fake camera
  reads, for end-to-end tests in a real browser.
- `reference/` holds the reference pipeline, taken from
  github.com/mpc001/Visual_Speech_Recognition_for_Multiple_Languages
  (Apache 2.0, Imperial College London).

```
cd server
PRELOAD=en uv run uvicorn app:app --port 8000
uv run --group validate python validation/validate.py --video clip.mp4 --lang en
```
