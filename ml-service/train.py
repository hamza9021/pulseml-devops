import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import joblib
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline

BASE_DIR = Path(__file__).resolve().parent
DATA_PATH = BASE_DIR / "data" / "seed_sentiment.csv"
MODEL_DIR = Path(os.getenv("ML_MODEL_DIR", str(BASE_DIR / "models")))
MIN_ACCURACY = float(os.getenv("ML_MIN_ACCURACY", "0.70"))


def _next_version(current_version: Optional[str]) -> str:
    if not current_version:
        return "1.0.0"
    parts = current_version.lstrip("v").split(".")
    if len(parts) != 3 or not all(p.isdigit() for p in parts):
        return "1.0.1"
    major, minor, patch = int(parts[0]), int(parts[1]), int(parts[2])
    return f"{major}.{minor}.{patch + 1}"


def load_metadata() -> Optional[Dict]:
    meta_path = MODEL_DIR / "metadata.json"
    if not meta_path.exists():
        return None
    with meta_path.open("r", encoding="utf-8") as f:
        return json.load(f)


def fetch_mongo_feedback(mongo_uri: Optional[str]) -> List[Tuple[str, str]]:
    """Fetch labeled feedback samples from MongoDB predictions collection."""
    if not mongo_uri:
        return []
    try:
        from pymongo import MongoClient

        client = MongoClient(mongo_uri, serverSelectionTimeoutMS=2500)
        db = client.get_default_database()
        if db is None:
            db = client["merndevops"]
        cursor = db["predictions"].find(
            {"actualLabel": {"$in": ["positive", "negative"]}},
            {"text": 1, "actualLabel": 1, "_id": 0},
        )
        rows = [(doc["text"], doc["actualLabel"]) for doc in cursor if doc.get("text")]
        client.close()
        return rows
    except Exception:
        return []


def train_and_evaluate(
    extra_samples: Optional[List[Dict[str, str]]] = None,
    mongo_uri: Optional[str] = None,
) -> Dict:
    MODEL_DIR.mkdir(parents=True, exist_ok=True)

    df_seed = pd.read_csv(DATA_PATH)
    rows = list(zip(df_seed["text"].astype(str), df_seed["label"].astype(str)))

    mongo_rows = fetch_mongo_feedback(mongo_uri or os.getenv("MONGO_URI"))
    extra_rows = []
    if extra_samples:
        for item in extra_samples:
            text = str(item.get("text", "")).strip()
            label = str(item.get("label", "")).strip().lower()
            if text and label in {"positive", "negative"}:
                extra_rows.append((text, label))

    feedback_rows = mongo_rows + extra_rows
    all_rows = rows + feedback_rows

    df = pd.DataFrame(all_rows, columns=["text", "label"]).drop_duplicates(
        subset=["text"], keep="last"
    )

    X = df["text"].tolist()
    y = df["label"].tolist()

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )

    pipeline = Pipeline(
        [
            ("tfidf", TfidfVectorizer(ngram_range=(1, 2), max_features=5000)),
            ("clf", LogisticRegression(max_iter=1000, C=1.5, random_state=42)),
        ]
    )
    pipeline.fit(X_train, y_train)

    preds = pipeline.predict(X_test)
    accuracy = round(float(accuracy_score(y_test, preds)), 4)
    f1 = round(float(f1_score(y_test, preds, average="weighted")), 4)

    prev_meta = load_metadata()
    prev_version = prev_meta.get("version") if prev_meta else None
    new_version = _next_version(prev_version)

    promoted = accuracy >= MIN_ACCURACY or prev_meta is None

    report = {
        "version": new_version,
        "accuracy": accuracy,
        "f1_score": f1,
        "sample_count": len(df),
        "seed_count": len(rows),
        "feedback_count": len(feedback_rows),
        "min_accuracy_gate": MIN_ACCURACY,
        "promoted": promoted,
        "trained_at": datetime.now(timezone.utc).isoformat(),
    }

    if promoted:
        versioned_path = MODEL_DIR / f"model_v{new_version}.joblib"
        latest_path = MODEL_DIR / "latest.joblib"
        joblib.dump(pipeline, versioned_path)
        joblib.dump(pipeline, latest_path)
        with (MODEL_DIR / "metadata.json").open("w", encoding="utf-8") as f:
            json.dump(report, f, indent=2)

    return report


if __name__ == "__main__":
    result = train_and_evaluate()
    print(json.dumps(result, indent=2))
    if not result["promoted"]:
        raise SystemExit(
            f"Model failed quality gate: accuracy={result['accuracy']} < {MIN_ACCURACY}"
        )
