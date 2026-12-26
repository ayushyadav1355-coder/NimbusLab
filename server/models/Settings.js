import mongoose from "mongoose";

const settingsSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: "global" },
    placementPolicy: {
      type: String,
      enum: ["Best-Fit", "First-Fit"],
      default: "Best-Fit",
    },
  },
  { timestamps: true }
);

export default mongoose.models.Settings || mongoose.model("Settings", settingsSchema);
