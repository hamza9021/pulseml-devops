import mongoose from "mongoose";

const predictionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    text: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    prediction: {
      type: String,
      enum: ["positive", "negative"],
      required: true,
    },
    confidence: {
      type: Number,
      required: true,
    },
    priority: {
      type: String,
      enum: ["normal", "high"],
      default: "normal",
    },
    modelVersion: {
      type: String,
      required: true,
    },
    latencyMs: {
      type: Number,
      default: 0,
    },
    actualLabel: {
      type: String,
      enum: ["positive", "negative", null],
      default: null,
    },
    feedbackAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

export const Prediction = mongoose.model("Prediction", predictionSchema);
