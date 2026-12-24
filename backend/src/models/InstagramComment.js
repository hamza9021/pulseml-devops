import mongoose from "mongoose";

const instagramCommentSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    postId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "InstagramPost",
      required: true,
      index: true,
    },
    igPostId: {
      type: String,
      required: true,
    },
    igCommentId: {
      type: String,
      required: true,
    },
    text: {
      type: String,
      required: true,
      trim: true,
    },
    authorUsername: {
      type: String,
      default: null,
    },
    commentedAt: {
      type: Date,
      default: null,
    },
    prediction: {
      type: String,
      enum: ["positive", "negative", null],
      default: null,
    },
    confidence: {
      type: Number,
      default: null,
    },
    analysisStatus: {
      type: String,
      enum: ["pending", "analyzed", "failed"],
      default: "pending",
    },
    analyzedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

instagramCommentSchema.index({ userId: 1, igCommentId: 1 }, { unique: true });

export const InstagramComment = mongoose.model("InstagramComment", instagramCommentSchema);
