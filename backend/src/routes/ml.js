import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { ModelRun } from "../models/ModelRun.js";
import { Prediction } from "../models/Prediction.js";

const router = Router();
const ML_SERVICE_URL = process.env.ML_SERVICE_URL || "http://localhost:8000";

async function callMlService(path, options = {}) {
  const response = await fetch(`${ML_SERVICE_URL}${path}`, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`ML service error (${response.status}): ${detail}`);
  }
  return response.json();
}

router.get("/status", async (_req, res, next) => {
  try {
    const [mlInfo, recentRuns, labeledCount, totalPredictions] = await Promise.all([
      callMlService("/model-info").catch(() => null),
      ModelRun.find().sort({ createdAt: -1 }).limit(5).lean(),
      Prediction.countDocuments({ actualLabel: { $in: ["positive", "negative"] } }),
      Prediction.countDocuments(),
    ]);

    return res.json({
      mlServiceConnected: Boolean(mlInfo),
      activeModel: mlInfo,
      labeledFeedbackCount: labeledCount,
      totalPredictions,
      recentRuns,
    });
  } catch (err) {
    return next(err);
  }
});

router.post("/predict", requireAuth, async (req, res, next) => {
  try {
    const text = String(req.body?.text || "").trim();
    if (!text) {
      return res.status(400).json({ error: "Text input is required" });
    }

    const result = await callMlService("/predict", {
      method: "POST",
      body: JSON.stringify({ text }),
    });

    const priority =
      result.prediction === "negative" && result.confidence >= 0.75 ? "high" : "normal";

    const record = await Prediction.create({
      userId: req.user.id,
      text,
      prediction: result.prediction,
      confidence: result.confidence,
      priority,
      modelVersion: result.model_version,
      latencyMs: result.latency_ms,
    });

    return res.status(201).json({
      prediction: record,
      probabilities: result.probabilities,
    });
  } catch (err) {
    return next(err);
  }
});

router.post("/predict-batch", requireAuth, async (req, res, next) => {
  try {
    const rawTexts = Array.isArray(req.body?.texts) ? req.body.texts : [];
    const texts = rawTexts
      .map((t) => String(t || "").trim())
      .filter(Boolean)
      .slice(0, 100);

    if (texts.length === 0) {
      return res.status(400).json({ error: "Provide at least one non-empty text line" });
    }

    const result = await callMlService("/predict-batch", {
      method: "POST",
      body: JSON.stringify({ texts }),
    });

    const docs = result.results.map((item) => ({
      userId: req.user.id,
      text: item.text,
      prediction: item.prediction,
      confidence: item.confidence,
      priority: item.priority || "normal",
      modelVersion: result.model_version,
      latencyMs: result.latency_ms,
    }));

    const inserted = await Prediction.insertMany(docs);
    const positiveCount = inserted.filter((d) => d.prediction === "positive").length;
    const negativeCount = inserted.length - positiveCount;
    const urgentCount = inserted.filter((d) => d.priority === "high").length;

    return res.status(201).json({
      items: inserted,
      summary: {
        total: inserted.length,
        positiveCount,
        negativeCount,
        urgentCount,
        modelVersion: result.model_version,
        latencyMs: result.latency_ms,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get("/analytics", requireAuth, async (req, res, next) => {
  try {
    const all = await Prediction.find({ userId: req.user.id })
      .select("prediction priority actualLabel")
      .lean();

    const total = all.length;
    const positiveCount = all.filter((p) => p.prediction === "positive").length;
    const negativeCount = total - positiveCount;
    const urgentCount = all.filter(
      (p) => p.priority === "high" || (p.prediction === "negative" && !p.actualLabel)
    ).length;
    const withFeedback = all.filter((p) => p.actualLabel === "positive" || p.actualLabel === "negative");
    const correctCount = withFeedback.filter((p) => p.prediction === p.actualLabel).length;
    const liveAccuracy =
      withFeedback.length > 0 ? Number((correctCount / withFeedback.length).toFixed(4)) : null;

    return res.json({
      total,
      positiveCount,
      negativeCount,
      urgentCount,
      feedbackCount: withFeedback.length,
      liveAccuracy,
    });
  } catch (err) {
    return next(err);
  }
});

router.get("/predictions", requireAuth, async (req, res, next) => {
  try {
    const items = await Prediction.find({ userId: req.user.id })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();
    return res.json({ predictions: items });
  } catch (err) {
    return next(err);
  }
});

router.patch("/predictions/:id/feedback", requireAuth, async (req, res, next) => {
  try {
    const actualLabel = String(req.body?.actualLabel || "").toLowerCase();
    if (!["positive", "negative"].includes(actualLabel)) {
      return res.status(400).json({ error: "actualLabel must be 'positive' or 'negative'" });
    }

    const updated = await Prediction.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.id },
      { actualLabel, feedbackAt: new Date() },
      { new: true }
    );

    if (!updated) {
      return res.status(404).json({ error: "Prediction not found" });
    }

    return res.json({ prediction: updated });
  } catch (err) {
    return next(err);
  }
});

router.post("/retrain", requireAuth, async (req, res, next) => {
  try {
    const labeled = await Prediction.find({
      actualLabel: { $in: ["positive", "negative"] },
    })
      .select("text actualLabel -_id")
      .lean();

    const samples = labeled.map((item) => ({
      text: item.text,
      label: item.actualLabel,
    }));

    const report = await callMlService("/retrain", {
      method: "POST",
      body: JSON.stringify({ samples }),
    });

    const run = await ModelRun.create({
      version: report.version,
      accuracy: report.accuracy,
      f1Score: report.f1_score,
      sampleCount: report.sample_count,
      feedbackCount: report.feedback_count,
      promoted: report.promoted,
      triggeredBy: req.user.id,
      trainedAt: report.trained_at ? new Date(report.trained_at) : new Date(),
    });

    return res.json({ report, run });
  } catch (err) {
    return next(err);
  }
});

export default router;
