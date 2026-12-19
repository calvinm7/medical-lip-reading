"""Modal deployment: free-credit GPU inference with scale-to-zero.

One-time setup:
  modal secret create sotto-inference INFERENCE_TOKEN=<random string>
  modal run modal_app.py::download
  modal deploy modal_app.py
"""

import modal

app = modal.App("sotto-vsr")

weights = modal.Volume.from_name("sotto-models", create_if_missing=True)

image = (
    modal.Image.debian_slim(python_version="3.11")
    .pip_install("torch==2.4.1", "numpy", "six", "fastapi[standard]", "gdown")
    .add_local_dir(
        ".",
        remote_path="/root/server",
        ignore=["models", ".venv", "__pycache__", "validation"],
    )
)


@app.function(image=image, volumes={"/models": weights}, timeout=3600)
def download():
    """Fetches all checkpoints into the persistent volume once.
    Commits per language so a failed later download never throws
    away earlier progress."""
    import os
    import subprocess
    import sys

    env = dict(os.environ, MODELS_DIR="/models")
    for langs in ("en", "es"):
        subprocess.run(
            [
                sys.executable,
                "/root/server/download_models.py",
                "--langs",
                langs,
            ],
            check=True,
            env=env,
        )
        weights.commit()


@app.function(
    image=image,
    gpu="T4",
    volumes={"/models": weights},
    scaledown_window=300,
    timeout=180,
    secrets=[modal.Secret.from_name("sotto-inference")],
)
@modal.asgi_app()
def serve():
    import os
    import sys

    sys.path.insert(0, "/root/server")
    os.environ.setdefault("MODELS_DIR", "/models")
    os.environ.setdefault("PRELOAD", "en,es")
    from app import app as fastapi_app

    return fastapi_app
