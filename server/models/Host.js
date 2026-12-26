import mongoose from "mongoose";

const hostSchema = new mongoose.Schema(
  {
    hostId: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    zone: { type: String, default: "ABES-Rack-A" },
    physicalCores: { type: Number, required: true },
    cpuOvercommitRatio: { type: Number, required: true },
    maxVcpu: { type: Number, required: true },
    totalRamGb: { type: Number, required: true },
    status: { type: String, enum: ["online", "powered_off"], default: "online" },
    order: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export default mongoose.models.Host || mongoose.model("Host", hostSchema);
