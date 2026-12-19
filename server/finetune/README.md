# Fine-tuning data prep

Optional. For better results, you can train the model on scripted
recordings from the phrase bank. This folder turns those recordings
into training data. The training step itself is not included.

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
