import mongoose from "mongoose";

const eventLogSchema = new mongoose.Schema(
  {
    timestamp: { type: Date, default: Date.now, index: true },
    type: {
      type: String,
      required: true,
      enum: [
        "VM_CREATED",
        "VM_STARTED",
        "VM_STOPPED",
        "VM_TERMINATED",
        "VM_MIGRATED",
        "VM_AUTO_MIGRATE_ON_START",
        "VM_REJECTED",
        "CONSOLIDATE_MIGRATE",
        "HOST_POWER_OFF",
        "HOST_POWER_ON",
        "POLICY_CHANGED",
        "AUTOSCALE_UP",
        "AUTOSCALE_DOWN",
        "SYSTEM_SEED",
      ],
      index: true,
    },
    vmId: { type: String, default: null, index: true },
    vmName: { type: String, default: null },
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", default: null, index: true },
    tenantName: { type: String, default: null },
    vcpu: { type: Number, default: 0 },
    ramGb: { type: Number, default: 0 },
    fromHostId: { type: String, default: null },
    toHostId: { type: String, default: null },
    actorEmail: { type: String, default: "system" },
    message: { type: String, required: true },
  },
  { timestamps: false }
);

export default mongoose.models.EventLog || mongoose.model("EventLog", eventLogSchema);
