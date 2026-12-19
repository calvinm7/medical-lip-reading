"""Server tests that need no model weights: the numeric
transform, the capped gunzip, and endpoint validation."""

import gzip
import importlib
import os
import sys

import numpy as np
import pytest
import torch
from fastapi import HTTPException

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


@pytest.fixture()
def app_module(tmp_path, monkeypatch):
    monkeypatch.setenv("MODELS_DIR", str(tmp_path))
    monkeypatch.delenv("INFERENCE_TOKEN", raising=False)
    monkeypatch.delenv("PRELOAD", raising=False)
    import app

    importlib.reload(app)
    return app


@pytest.fixture()
def client(app_module):
    from fastapi.testclient import TestClient

    return TestClient(app_module.app)


class TestTransform:
    def test_shape_and_normalization(self, app_module):
        x = app_module.transform(torch.zeros(75, 96, 96, dtype=torch.uint8))
        assert tuple(x.shape) == (1, 75, 88, 88)
        assert float(x.mean()) == pytest.approx(-0.421 / 0.165, abs=1e-4)

    def test_center_crop_matches_torchvision_offset(self, app_module):
        video = torch.zeros(1, 96, 96, dtype=torch.uint8)
        video[0, 4, 4] = 255
        x = app_module.transform(video)
        assert float(x[0, 0, 0, 0]) == pytest.approx(
            (1.0 - 0.421) / 0.165, abs=1e-4
        )

    def test_resample_upsamples_slow_capture(self, app_module):
        x = app_module.transform(
            torch.zeros(30, 96, 96, dtype=torch.uint8), speed_rate=0.5
        )
        assert x.shape[1] == 60


class TestGunzipCapped:
    def test_roundtrip(self, app_module):
        payload = np.random.default_rng(0).integers(
            0, 255, 9216, dtype=np.uint8
        ).tobytes()
        assert app_module.gunzip_capped(gzip.compress(payload), 9216) == payload

    def test_truncated_stream_is_400(self, app_module):
        data = gzip.compress(b"x" * 9216)[:-10]
        with pytest.raises(HTTPException) as e:
            app_module.gunzip_capped(data, 9216)
        assert e.value.status_code == 400

    def test_garbage_is_400(self, app_module):
        with pytest.raises(HTTPException) as e:
            app_module.gunzip_capped(b"not gzip at all", 9216)
        assert e.value.status_code == 400

    def test_bomb_is_400(self, app_module):
        bomb = gzip.compress(b"\x00" * (50 * 1024 * 1024))
        with pytest.raises(HTTPException) as e:
            app_module.gunzip_capped(bomb, 9216)
        assert e.value.status_code == 400


class TestEndpoints:
    def test_health(self, client):
        r = client.get("/health")
        assert r.status_code == 200
        assert r.json()["loaded"] == []

    def test_bad_lang(self, client):
        r = client.post("/decode?lang=fr&frames=75", content=b"x")
        assert r.status_code == 400

    def test_bad_frame_count(self, client):
        r = client.post("/decode?lang=en&frames=9999", content=b"x")
        assert r.status_code == 400

    def test_bad_fps(self, client):
        r = client.post("/decode?lang=en&frames=75&fps=200", content=b"x")
        assert r.status_code == 400

    def test_size_mismatch(self, client):
        r = client.post("/decode?lang=en&frames=75", content=b"short")
        assert r.status_code == 400

    def test_missing_weights_is_503(self, client):
        body = bytes(75 * 9216)
        r = client.post("/decode?lang=en&frames=75", content=body)
        assert r.status_code == 503

    def test_auth_required_when_token_set(self, app_module, monkeypatch):
        from fastapi.testclient import TestClient

        monkeypatch.setenv("INFERENCE_TOKEN", "secret")
        c = TestClient(app_module.app)
        assert c.get("/health").status_code == 401
        assert (
            c.get("/health", headers={"authorization": "Bearer secret"}).status_code
            == 200
        )
