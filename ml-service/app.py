import time
from contextlib import asynccontextmanager
from typing import Dict, List, Optional

import joblib
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from train import MODEL_DIR, load_metadata, train_and_evaluate

_state: Dict = {
    "model": None,
    "metadata": None,
}


def load_latest_model() -> None:
    latest_path = MODEL_DIR / "latest.joblib"
    if not latest_path.exists():
        train_and_evaluate()
    _state["model"] = joblib.load(latest_path)
    _state["metadata"] = load_metadata()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    load_latest_model()
    yield


app = FastAPI(
    title="MERN-DevOps ML Inference Service",
    version="1.0.0",
    lifespan=lifespan,
)


class PredictRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)


class PredictResponse(BaseModel):
    prediction: str
    confidence: float
    probabilities: Dict[str, float]
    model_version: str
    latency_ms: float


class FeedbackSample(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)
    label: str = Field(..., pattern="^(positive|negative)$")


class RetrainRequest(BaseModel):
    samples: Optional[List[FeedbackSample]] = None


@app.get("/health")
def health():
    meta = _state.get("metadata") or {}
    return {
        "status": "ok",
        "model_loaded": _state.get("model") is not None,
        "version": meta.get("version", "unknown"),
    }


@app.get("/model-info")
def model_info():
    if not _state.get("metadata"):
        load_latest_model()
    return _state["metadata"]


@app.post("/predict", response_model=PredictResponse)
def predict(payload: PredictRequest):
    if _state.get("model") is None:
        load_latest_model()

    start = time.perf_counter()
    model = _state["model"]
    classes = list(model.classes_)
    probs = model.predict_proba([payload.text])[0]
    prob_map = {str(cls): round(float(p), 4) for cls, p in zip(classes, probs)}
    best_idx = int(probs.argmax())
    prediction = str(classes[best_idx])
    confidence = round(float(probs[best_idx]), 4)
    latency_ms = round((time.perf_counter() - start) * 1000, 2)

    meta = _state.get("metadata") or {}
    return PredictResponse(
        prediction=prediction,
        confidence=confidence,
        probabilities=prob_map,
        model_version=meta.get("version", "1.0.0"),
        latency_ms=latency_ms,
    )


@app.post("/retrain")
def retrain(payload: Optional[RetrainRequest] = None):
    extra = [s.model_dump() for s in payload.samples] if payload and payload.samples else None
    try:
        report = train_and_evaluate(extra_samples=extra)
        if report["promoted"]:
            load_latest_model()
        return report
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
