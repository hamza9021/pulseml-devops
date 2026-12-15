import mongoose from "mongoose";

const modelRunSchema = new mongoose.Schema(
  {
    version: { type: String, required: true },
    accuracy: { type: Number, required: true },
    f1Score: { type: Number, required: true },
    sampleCount: { type: Number, required: true },
    feedbackCount: { type: Number, required: true },
    promoted: { type: Boolean, required: true },
    triggeredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    trainedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export const ModelRun = mongoose.model("ModelRun", modelRunSchema);
