import mongoose from "mongoose";

const metricSnapshotSchema = new mongoose.Schema(
  {
    batchId: { type: String, required: true, index: true },
    label: { type: String, required: true },
    hostId: { type: String, required: true, index: true },
    hostName: { type: String, required: true },
    cpuUsed: { type: Number, required: true },
    maxVcpu: { type: Number, required: true },
    cpuPct: { type: Number, required: true },
    ramUsedGb: { type: Number, required: true },
    totalRamGb: { type: Number, required: true },
    ramPct: { type: Number, required: true },
    hostStatus: { type: String, enum: ["online", "powered_off"], default: "online" },
    recordedAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: false }
);

export default mongoose.models.MetricSnapshot || mongoose.model("MetricSnapshot", metricSnapshotSchema);
