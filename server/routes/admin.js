import { Router } from "express";
import mongoose from "mongoose";
import Settings from "../models/Settings.js";
import Tenant from "../models/Tenant.js";
import Host from "../models/Host.js";
import VM from "../models/VM.js";
import EventLog from "../models/EventLog.js";
import AutoScaleGroup from "../models/AutoScaleGroup.js";
import MetricSnapshot from "../models/MetricSnapshot.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { CLOUD_CONFIG } from "../config/cloudConfig.js";
import {
  computeClusterState,
  getActivePlacementPolicy,
  selectHostForVm,
  recordClusterSnapshot,
} from "../services/scheduler.js";
import { ensureSeeded, resetSeedGuard } from "../services/seed.js";

const router = Router();

// Settings (placement policy)
router.get("/settings", requireAuth, async (req, res, next) => {
  try {
    const policy = await getActivePlacementPolicy();
    res.json({
      placementPolicy: policy,
      allowedPlacementPolicies: CLOUD_CONFIG.allowedPlacementPolicies,
    });
  } catch (err) {
    next(err);
  }
});

router.patch("/settings", requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const policy = String(req.body.placementPolicy || "").trim();
    if (!CLOUD_CONFIG.allowedPlacementPolicies.includes(policy)) {
      return res.status(400).json({
        error: `placementPolicy must be one of: ${CLOUD_CONFIG.allowedPlacementPolicies.join(", ")}.`,
      });
    }

    const prev = await getActivePlacementPolicy();
    await Settings.updateOne(
      { key: "global" },
      { $set: { placementPolicy: policy } },
      { upsert: true }
    );

    if (prev !== policy) {
      await EventLog.create({
        type: "POLICY_CHANGED",
        actorEmail: req.user.email,
        message: `Placement policy changed from ${prev} -> ${policy}.`,
      });
    }

    res.json({ placementPolicy: policy, previousPolicy: prev });
  } catch (err) {
    next(err);
  }
});

// Tenants list (admin only)
router.get("/tenants", requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const [tenants, vms] = await Promise.all([
      Tenant.find().sort({ createdAt: 1 }).lean(),
      VM.find({ status: { $ne: "Terminated" } }).lean(),
    ]);
    const list = tenants.map((t) => {
      const own = vms.filter((v) => String(v.tenantId) === String(t._id));
      return {
        ...t,
        runningVms: own.filter((v) => v.status === "Running").length,
        stoppedVms: own.filter((v) => v.status === "Stopped").length,
      };
    });
    res.json({ tenants: list });
  } catch (err) {
    next(err);
  }
});

// Event logs (admin sees all; tenant sees only own tenant events)
router.get("/events", requireAuth, async (req, res, next) => {
  try {
    const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 100));
    const typeFilter = req.query.type ? String(req.query.type) : null;

    const query = {};
    if (req.user.role !== "admin") {
      query.tenantId = req.user.tenantId;
    }
    if (typeFilter && typeFilter !== "ALL") {
      query.type = typeFilter;
    }

    const events = await EventLog.find(query)
      .sort({ timestamp: -1 })
      .limit(limit)
      .lean();
    res.json({ events });
  } catch (err) {
    next(err);
  }
});

// Auto-Scaling Groups
router.get("/asg", requireAuth, async (req, res, next) => {
  try {
    const filter = req.user.role === "admin" ? {} : { tenantId: req.user.tenantId };
    const [groups, vms] = await Promise.all([
      AutoScaleGroup.find(filter).sort({ createdAt: 1 }).lean(),
      VM.find({ status: "Running", asgId: { $ne: null } }).lean(),
    ]);

    const enriched = groups.map((g) => {
      const runningMembers = vms.filter((v) => String(v.asgId) === String(g._id));
      return {
        ...g,
        currentInstances: runningMembers.length,
        members: runningMembers.map((v) => ({
          vmId: v.vmId,
          name: v.name,
          hostId: v.hostId,
          vcpu: v.vcpu,
          ramGb: v.ramGb,
        })),
      };
    });
    res.json({ groups: enriched });
  } catch (err) {
    next(err);
  }
});

router.post("/asg", requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const name = String(req.body.name || "").trim();
    const tenantId = String(req.body.tenantId || "").trim();
    const templateVcpu = Number(req.body.templateVcpu) || 2;
    const templateRamGb = Number(req.body.templateRamGb) || 4;
    const templateOsImageId = String(req.body.templateOsImageId || "ubuntu-24-04");
    const minInstances = Math.max(1, Number(req.body.minInstances) || 1);
    const maxInstances = Math.max(minInstances, Number(req.body.maxInstances) || 4);
    const cpuThreshold = Math.min(100, Math.max(20, Number(req.body.cpuThreshold) || 75));
    const scaleDownThreshold = Math.min(cpuThreshold - 10, Math.max(0, Number(req.body.scaleDownThreshold) || 30));

    if (!name) return res.status(400).json({ error: "ASG name is required." });
    if (!mongoose.Types.ObjectId.isValid(tenantId)) {
      return res.status(400).json({ error: "Valid tenantId is required." });
    }
    const tenant = await Tenant.findById(tenantId).lean();
    if (!tenant) return res.status(404).json({ error: "Tenant not found." });

    const osImage = CLOUD_CONFIG.osImages.find((img) => img.id === templateOsImageId) || CLOUD_CONFIG.osImages[0];

    const group = await AutoScaleGroup.create({
      name,
      tenantId: tenant._id,
      tenantName: tenant.name,
      templateVcpu,
      templateRamGb,
      templateOsImageId: osImage.id,
      templateOsImageName: osImage.name,
      minInstances,
      maxInstances,
      cpuThreshold,
      scaleDownThreshold,
      simulatedAvgCpu: 50,
      lastAction: "Created — click Evaluate to check scaling policy.",
    });

    res.status(201).json({ group });
  } catch (err) {
    next(err);
  }
});

router.patch("/asg/:id/cpu", requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const cpu = Math.max(0, Math.min(100, Number(req.body.simulatedAvgCpu)));
    if (Number.isNaN(cpu)) {
      return res.status(400).json({ error: "simulatedAvgCpu must be between 0 and 100." });
    }
    const group = await AutoScaleGroup.findByIdAndUpdate(
      req.params.id,
      { $set: { simulatedAvgCpu: Math.round(cpu) } },
      { new: true }
    );
    if (!group) return res.status(404).json({ error: "Auto-scaling group not found." });
    res.json({ group });
  } catch (err) {
    next(err);
  }
});

router.post("/asg/:id/evaluate", requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const group = await AutoScaleGroup.findById(req.params.id);
    if (!group) return res.status(404).json({ error: "Auto-scaling group not found." });

    const avgCpu = req.body?.simulatedAvgCpu !== undefined
      ? Math.max(0, Math.min(100, Math.round(Number(req.body.simulatedAvgCpu))))
      : group.simulatedAvgCpu;
    group.simulatedAvgCpu = avgCpu;

    const runningMembers = await VM.find({ asgId: group._id, status: "Running" }).sort({ createdAt: -1 });
    const count = runningMembers.length;

    // Scale UP
    if (avgCpu >= group.cpuThreshold) {
      if (count >= group.maxInstances) {
        group.lastEvaluatedAt = new Date();
        group.lastAction = `No action: avg CPU ${avgCpu}% >= ${group.cpuThreshold}%, already at maxInstances (${group.maxInstances}).`;
        await group.save();
        return res.json({ action: "AT_MAX", message: group.lastAction, group });
      }

      const [clusterHosts, policy] = await Promise.all([
        computeClusterState(),
        getActivePlacementPolicy(),
      ]);
      const placement = selectHostForVm(
        group.templateVcpu,
        group.templateRamGb,
        clusterHosts,
        policy
      );
      if (!placement.host) {
        group.lastEvaluatedAt = new Date();
        group.lastAction = `Scale-up blocked: ${placement.reason}`;
        await group.save();
        return res.status(409).json({ action: "BLOCKED", error: placement.reason, group });
      }

      if (placement.wokeHost) {
        await Host.updateOne({ hostId: placement.host.hostId }, { $set: { status: "online" } });
      }

      const vmId = `vm-asg-${Math.random().toString(36).slice(2, 6)}`;
      const vmName = `${group.name}-${count + 1}`;
      const newVm = await VM.create({
        vmId,
        name: vmName,
        tenantId: group.tenantId,
        tenantName: group.tenantName,
        hostId: placement.host.hostId,
        vcpu: group.templateVcpu,
        ramGb: group.templateRamGb,
        osImageId: group.templateOsImageId,
        osImageName: group.templateOsImageName,
        status: "Running",
        simulatedCpuPct: Math.max(35, Math.round(avgCpu * 0.65)),
        asgId: group._id,
        createdByEmail: req.user.email,
      });

      await EventLog.create({
        type: "AUTOSCALE_UP",
        vmId: newVm.vmId,
        vmName: newVm.name,
        tenantId: group.tenantId,
        tenantName: group.tenantName,
        vcpu: newVm.vcpu,
        ramGb: newVm.ramGb,
        toHostId: placement.host.hostId,
        actorEmail: req.user.email,
        message: `Auto-scaled UP ${group.name}: avg CPU ${avgCpu}% >= ${group.cpuThreshold}%. Launched ${vmName} on ${placement.host.name} (${policy}).`,
      });

      group.lastEvaluatedAt = new Date();
      group.lastAction = `Scaled UP: launched ${vmName} on ${placement.host.name} (CPU ${avgCpu}% >= ${group.cpuThreshold}%).`;
      await group.save();
      await recordClusterSnapshot("ASG Scale+");

      return res.json({ action: "SCALED_UP", vm: newVm, message: group.lastAction, group });
    }

    // Scale DOWN
    if (avgCpu <= group.scaleDownThreshold) {
      if (count <= group.minInstances) {
        group.lastEvaluatedAt = new Date();
        group.lastAction = `No action: avg CPU ${avgCpu}% <= ${group.scaleDownThreshold}%, already at minInstances (${group.minInstances}).`;
        await group.save();
        return res.json({ action: "AT_MIN", message: group.lastAction, group });
      }

      const victim = runningMembers[0];
      victim.status = "Terminated";
      victim.simulatedCpuPct = 0;
      victim.terminatedAt = new Date();
      await victim.save();

      await EventLog.create({
        type: "AUTOSCALE_DOWN",
        vmId: victim.vmId,
        vmName: victim.name,
        tenantId: victim.tenantId,
        tenantName: victim.tenantName,
        vcpu: victim.vcpu,
        ramGb: victim.ramGb,
        fromHostId: victim.hostId,
        actorEmail: req.user.email,
        message: `Auto-scaled DOWN ${group.name}: avg CPU ${avgCpu}% <= ${group.scaleDownThreshold}%. Terminated ${victim.name} on ${victim.hostId}.`,
      });

      group.lastEvaluatedAt = new Date();
      group.lastAction = `Scaled DOWN: terminated ${victim.name} (CPU ${avgCpu}% <= ${group.scaleDownThreshold}%).`;
      await group.save();
      await recordClusterSnapshot("ASG Scale-");

      return res.json({ action: "SCALED_DOWN", vm: victim, message: group.lastAction, group });
    }

    group.lastEvaluatedAt = new Date();
    group.lastAction = `Stable: avg CPU ${avgCpu}% is within (${group.scaleDownThreshold}% - ${group.cpuThreshold}%).`;
    await group.save();
    res.json({ action: "NO_ACTION", message: group.lastAction, group });
  } catch (err) {
    next(err);
  }
});

router.delete("/asg/:id", requireAuth, requireAdmin, async (req, res, next) => {
  try {
    await AutoScaleGroup.findByIdAndDelete(req.params.id);
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

// Reset demo cluster back to clean seeded state (keeps user accounts!)
router.post("/reset-demo", requireAuth, requireAdmin, async (req, res, next) => {
  try {
    await Promise.all([
      VM.deleteMany({}),
      EventLog.deleteMany({}),
      AutoScaleGroup.deleteMany({}),
      MetricSnapshot.deleteMany({}),
      Host.deleteMany({}),
      Settings.deleteMany({}),
    ]);
    resetSeedGuard();
    await ensureSeeded();
    res.json({ ok: true, message: "Cluster reset to default Page 1 demo state." });
  } catch (err) {
    next(err);
  }
});

export default router;
