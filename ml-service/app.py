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


class BatchPredictRequest(BaseModel):
    texts: List[str] = Field(..., min_length=1, max_length=200)


class BatchPredictItem(BaseModel):
    text: str
    prediction: str
    confidence: float
    priority: str


class BatchPredictResponse(BaseModel):
    results: List[BatchPredictItem]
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


def _score_texts(texts: List[str]):
    if _state.get("model") is None:
        load_latest_model()
    start = time.perf_counter()
    model = _state["model"]
    classes = list(model.classes_)
    probs_matrix = model.predict_proba(texts)
    latency_ms = round((time.perf_counter() - start) * 1000, 2)
    meta = _state.get("metadata") or {}
    version = meta.get("version", "1.0.0")
    return classes, probs_matrix, version, latency_ms


@app.post("/predict", response_model=PredictResponse)
def predict(payload: PredictRequest):
    classes, probs_matrix, version, latency_ms = _score_texts([payload.text])
    probs = probs_matrix[0]
    prob_map = {str(cls): round(float(p), 4) for cls, p in zip(classes, probs)}
    best_idx = int(probs.argmax())
    prediction = str(classes[best_idx])
    confidence = round(float(probs[best_idx]), 4)

    return PredictResponse(
        prediction=prediction,
        confidence=confidence,
        probabilities=prob_map,
        model_version=version,
        latency_ms=latency_ms,
    )


@app.post("/predict-batch", response_model=BatchPredictResponse)
def predict_batch(payload: BatchPredictRequest):
    cleaned = [t.strip() for t in payload.texts if t and t.strip()]
    if not cleaned:
        raise HTTPException(status_code=400, detail="At least one non-empty text is required")

    classes, probs_matrix, version, latency_ms = _score_texts(cleaned)
    results: List[BatchPredictItem] = []
    for text, probs in zip(cleaned, probs_matrix):
        best_idx = int(probs.argmax())
        prediction = str(classes[best_idx])
        confidence = round(float(probs[best_idx]), 4)
        priority = "high" if prediction == "negative" and confidence >= 0.75 else "normal"
        results.append(
            BatchPredictItem(
                text=text,
                prediction=prediction,
                confidence=confidence,
                priority=priority,
            )
        )

    return BatchPredictResponse(
        results=results,
        model_version=version,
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
