"""Fetches the pretrained checkpoints into MODELS_DIR.

Weights are research/non-commercial licensed (Imperial College
London) and stay out of git. English comes from a Hugging Face
rehost; Spanish comes from the original Google Drive links via
gdown. Layout produced:

  models/en/model.pth      LRS3_V_WER19.1 (955MB)
  models/en/model.json
  models/en_lm/model.pth   English subword transformer LM (205MB)
  models/en_lm/model.json
  models/es/model.pth      CMUMOSEAS_V_ES_WER44.5 (186MB)
  models/es/model.json
  models/es_lm/model.pth   Spanish LM (180MB)
  models/es_lm/model.json
"""

import argparse
import os
import shutil
import sys
import tempfile
import urllib.request
import zipfile

MODELS_DIR = os.environ.get(
    "MODELS_DIR", os.path.join(os.path.dirname(__file__), "models")
)

HF_EN = {
    "en": "https://huggingface.co/Amanvir/LRS3_V_WER19.1/resolve/main/",
    "en_lm": "https://huggingface.co/Amanvir/lm_en_subword/resolve/main/",
}
DRIVE_ES = {
    "es": "17VZMnMcsR4rqhQkqxEQNFCOh7Y8NAzFJ",
    "es_lm": "1TNweJfgMEIrXJhzY02IxhWuu-2QWc1eU",
}


def done(name: str) -> bool:
    base = os.path.join(MODELS_DIR, name)
    return os.path.isfile(os.path.join(base, "model.pth")) and os.path.isfile(
        os.path.join(base, "model.json")
    )


def fetch_url(url: str, dest: str, attempts: int = 6) -> None:
    """Resumable download with size verification: silent
    truncation on a dropped connection must not pass."""
    print(f"  {url}")
    tmp = dest + ".part"
    with urllib.request.urlopen(urllib.request.Request(url, method="HEAD")) as r:
        expected = int(r.headers.get("Content-Length", 0))
    for attempt in range(attempts):
        have = os.path.getsize(tmp) if os.path.exists(tmp) else 0
        if expected and have == expected:
            break
        req = urllib.request.Request(url)
        if have:
            req.add_header("Range", f"bytes={have}-")
        try:
            with urllib.request.urlopen(req) as r:
                # A server that ignores Range restarts the body;
                # appending would corrupt the file forever.
                mode = "ab" if have and r.status == 206 else "wb"
                with open(tmp, mode) as f:
                    shutil.copyfileobj(r, f, length=1 << 20)
        except OSError as e:
            print(f"  retry {attempt + 1}: {e}")
    got = os.path.getsize(tmp) if os.path.exists(tmp) else 0
    if expected and got != expected:
        raise RuntimeError(f"{dest}: got {got} bytes, expected {expected}")
    os.replace(tmp, dest)


def fetch_en(name: str) -> None:
    base = os.path.join(MODELS_DIR, name)
    os.makedirs(base, exist_ok=True)
    for fname in ("model.json", "model.pth"):
        fetch_url(HF_EN[name] + fname, os.path.join(base, fname))


def fetch_es(name: str) -> None:
    import gdown

    base = os.path.join(MODELS_DIR, name)
    os.makedirs(base, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        out = gdown.download(id=DRIVE_ES[name], output=os.path.join(tmp, "dl"), quiet=False)
        if out is None:
            raise RuntimeError(f"gdown failed for {name}")
        if zipfile.is_zipfile(out):
            with zipfile.ZipFile(out) as z:
                z.extractall(tmp)
            os.remove(out)
        found = {}
        # Exact names win; a stray metadata JSON in the archive
        # must not become the model config.
        candidates = []
        for root, _dirs, files in os.walk(tmp):
            for f in files:
                candidates.append((f, os.path.join(root, f)))
        for fname, path in sorted(
            candidates, key=lambda c: (c[0] not in ("model.pth", "model.json"),)
        ):
            if fname.endswith(".pth"):
                found.setdefault("model.pth", path)
            elif fname.endswith(".json"):
                found.setdefault("model.json", path)
        if "model.pth" not in found or "model.json" not in found:
            raise RuntimeError(
                f"{name}: expected model.pth and model.json in download, found {found}"
            )
        for key, src in found.items():
            shutil.copy(src, os.path.join(base, key))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--langs", default="en,es", help="comma list: en,es")
    args = parser.parse_args()
    langs = {l.strip() for l in args.langs.split(",")}

    targets = []
    if "en" in langs:
        targets += [("en", fetch_en), ("en_lm", fetch_en)]
    if "es" in langs:
        targets += [("es", fetch_es), ("es_lm", fetch_es)]

    for name, fetch in targets:
        if done(name):
            print(f"{name}: already present")
            continue
        print(f"{name}: downloading")
        fetch(name)
        print(f"{name}: done")

    missing = [n for n, _f in targets if not done(n)]
    if missing:
        print(f"MISSING: {missing}", file=sys.stderr)
        sys.exit(1)
    print("all requested models present")


if __name__ == "__main__":
    main()
