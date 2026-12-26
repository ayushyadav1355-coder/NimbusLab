import mongoose from "mongoose";

const vmSchema = new mongoose.Schema(
  {
    vmId: { type: String, required: true, unique: true },
    name: { type: String, required: true, trim: true },
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    tenantName: { type: String, required: true },
    hostId: { type: String, required: true, index: true },
    vcpu: { type: Number, required: true, min: 1 },
    ramGb: { type: Number, required: true, min: 1 },
    osImageId: { type: String, required: true },
    osImageName: { type: String, required: true },
    status: {
      type: String,
      enum: ["Running", "Stopped", "Terminated"],
      default: "Running",
      index: true,
    },
    simulatedCpuPct: { type: Number, default: 42, min: 0, max: 100 },
    asgId: { type: mongoose.Schema.Types.ObjectId, ref: "AutoScaleGroup", default: null },
    createdByEmail: { type: String, default: "" },
    terminatedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export default mongoose.models.VM || mongoose.model("VM", vmSchema);
