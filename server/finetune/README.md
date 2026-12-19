# Fine-tuning data prep

The Spanish model was trained on about 16 hours of video. Scripted
recordings of the phrase bank, from the speakers who will use the
app, are the most useful data for closing that gap.

## 1. Record

Open `/record` in the web app, pick a language, tap Start, and
mouth each phrase as it appears, then tap Next. One pass takes
about ten minutes and downloads a video and a segments JSON. Keep
each pair of files together in one folder.

## 2. Prepare

```
cd server
uv run --group validate python finetune/prep_recordings.py --sessions <folder> --out finetune/data
```

This cuts each phrase take, runs the production mouth-crop
pipeline, and writes training-ready `.npz` files plus a manifest.
Recordings and derived data are git-ignored.
