import mongoose from "mongoose";
//test for ci cd 
const instagramAccountSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
      index: true,
    },
    igUserId: {
      type: String,
      required: true,
    },
    username: {
      type: String,
      required: true,
      trim: true,
    },
    connected: {
      type: Boolean,
      default: true,
    },
    isDemo: {
      type: Boolean,
      default: false,
    },
    authProvider: {
      type: String,
      enum: ["instagram", "facebook_unified", "demo"],
      default: "instagram",
    },
    accessToken: {
      type: String,
      default: null,
    },
    tokenExpiresAt: {
      type: Date,
      default: null,
    },
    permissions: {
      type: [String],
      default: [],
    },
    lastSyncedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

export const InstagramAccount = mongoose.model("InstagramAccount", instagramAccountSchema);
