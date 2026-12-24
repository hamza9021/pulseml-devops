import mongoose from "mongoose";

const instagramPostSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    accountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "InstagramAccount",
      required: true,
      index: true,
    },
    igPostId: {
      type: String,
      required: true,
    },
    caption: {
      type: String,
      default: "",
      trim: true,
    },
    mediaUrl: {
      type: String,
      default: null,
    },
    permalink: {
      type: String,
      default: null,
    },
    publishedAt: {
      type: Date,
      default: null,
    },
    analyzedCount: {
      type: Number,
      default: 0,
    },
    positiveCount: {
      type: Number,
      default: 0,
    },
    negativeCount: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

instagramPostSchema.index({ userId: 1, igPostId: 1 }, { unique: true });

export const InstagramPost = mongoose.model("InstagramPost", instagramPostSchema);
