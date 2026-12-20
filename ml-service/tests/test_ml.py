import os
import sys
from pathlib import Path

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

os.environ["ML_MODEL_DIR"] = str(Path(__file__).resolve().parent / "tmp_models")

from app import app  # noqa: E402


def test_health_and_model_info():
    with TestClient(app) as client:
        res = client.get("/health")
        assert res.status_code == 200
        data = res.json()
        assert data["status"] == "ok"
        assert data["model_loaded"] is True

        info = client.get("/model-info")
        assert info.status_code == 200
        assert info.json()["accuracy"] >= 0.70


def test_predict_and_retrain():
    with TestClient(app) as client:
        pred = client.post(
            "/predict",
            json={"text": "Great performance and clean minimalist interface"},
        )
        assert pred.status_code == 200
        body = pred.json()
        assert body["prediction"] in {"positive", "negative"}
        assert 0.0 <= body["confidence"] <= 1.0

        retrain = client.post(
            "/retrain",
            json={
                "samples": [
                    {"text": "Awesome cloud deployment experience", "label": "positive"},
                    {"text": "Broken container build failed", "label": "negative"},
                ]
            },
        )
        assert retrain.status_code == 200
        report = retrain.json()
        assert report["promoted"] is True
        assert report["feedback_count"] >= 2


def test_predict_batch():
    with TestClient(app) as client:
        res = client.post(
            "/predict-batch",
            json={
                "texts": [
                    "Fast and reliable deployment with zero downtime",
                    "Broken container build and constant timeout errors",
                ]
            },
        )
        assert res.status_code == 200
        data = res.json()
        assert len(data["results"]) == 2
        assert data["results"][0]["priority"] in {"normal", "high"}
