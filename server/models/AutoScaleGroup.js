import mongoose from "mongoose";

const asgSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true },
    tenantName: { type: String, required: true },
    templateVcpu: { type: Number, required: true, min: 1 },
    templateRamGb: { type: Number, required: true, min: 1 },
    templateOsImageId: { type: String, required: true },
    templateOsImageName: { type: String, required: true },
    minInstances: { type: Number, required: true, min: 1, default: 1 },
    maxInstances: { type: Number, required: true, min: 1, default: 4 },
    cpuThreshold: { type: Number, required: true, min: 10, max: 100, default: 75 },
    scaleDownThreshold: { type: Number, required: true, min: 0, max: 90, default: 30 },
    simulatedAvgCpu: { type: Number, default: 52, min: 0, max: 100 },
    lastEvaluatedAt: { type: Date, default: null },
    lastAction: { type: String, default: "Idle — waiting for evaluation" },
  },
  { timestamps: true }
);

export default mongoose.models.AutoScaleGroup || mongoose.model("AutoScaleGroup", asgSchema);
