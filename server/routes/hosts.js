import { Router } from "express";
import MetricSnapshot from "../models/MetricSnapshot.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import {
  computeClusterState,
  getActivePlacementPolicy,
  recordClusterSnapshot,
} from "../services/scheduler.js";
import { consolidateCluster } from "../services/consolidation.js";
import { CLOUD_CONFIG } from "../config/cloudConfig.js";

const router = Router();

router.get("/", requireAuth, async (req, res, next) => {
  try {
    const [hosts, placementPolicy] = await Promise.all([
      computeClusterState(),
      getActivePlacementPolicy(),
    ]);

    const isAdmin = req.user.role === "admin";
    const sanitizedHosts = hosts.map((h) => {
      if (isAdmin) return h;
      // Tenant isolation: hide other tenants' VM identities while still exposing aggregate room
      const ownVms = h.vms.filter((vm) => String(vm.tenantId) === req.user.tenantId);
      const otherRunning = h.vms.filter(
        (vm) => String(vm.tenantId) !== req.user.tenantId && vm.status === "Running"
      ).length;
      return {
        ...h,
        vms: ownVms,
        otherTenantsRunningVmCount: otherRunning,
      };
    });

    const onlineHosts = sanitizedHosts.filter((h) => h.status === "online");
    const summary = {
      totalHosts: sanitizedHosts.length,
      onlineHosts: onlineHosts.length,
      poweredOffHosts: sanitizedHosts.length - onlineHosts.length,
      totalPhysicalCores: sanitizedHosts.reduce((s, h) => s + h.physicalCores, 0),
      totalMaxVcpu: sanitizedHosts.reduce((s, h) => s + h.maxVcpu, 0),
      totalUsedVcpu: sanitizedHosts.reduce((s, h) => s + h.usedVcpu, 0),
      totalFreeVcpu: sanitizedHosts.reduce((s, h) => s + h.freeVcpu, 0),
      totalRamGb: sanitizedHosts.reduce((s, h) => s + h.totalRamGb, 0),
      totalUsedRamGb: sanitizedHosts.reduce((s, h) => s + h.usedRamGb, 0),
      totalFreeRamGb: sanitizedHosts.reduce((s, h) => s + h.freeRamGb, 0),
      totalRunningVms: sanitizedHosts.reduce((s, h) => s + h.runningVmCount, 0),
      totalStoppedVms: sanitizedHosts.reduce((s, h) => s + h.stoppedVmCount, 0),
      placementPolicy,
      cpuOvercommitRatio: CLOUD_CONFIG.cpuOvercommitRatio,
      idleWattsSavedNow:
        (sanitizedHosts.length - onlineHosts.length) * CLOUD_CONFIG.idleHostPowerWatts,
    };

    res.json({ hosts: sanitizedHosts, summary });
  } catch (err) {
    next(err);
  }
});

router.get("/heatmap", requireAuth, async (req, res, next) => {
  try {
    const snapshots = await MetricSnapshot.find()
      .sort({ recordedAt: -1 })
      .limit(64)
      .lean();

    const ordered = [...snapshots].reverse();
    const bucketMap = new Map();

    for (const snap of ordered) {
      if (!bucketMap.has(snap.batchId)) {
        bucketMap.set(snap.batchId, {
          batchId: snap.batchId,
          label: snap.label,
          recordedAt: snap.recordedAt,
          hosts: {},
        });
      }
      bucketMap.get(snap.batchId).hosts[snap.hostId] = {
        hostId: snap.hostId,
        hostName: snap.hostName,
        cpuUsed: snap.cpuUsed,
        maxVcpu: snap.maxVcpu,
        cpuPct: snap.cpuPct,
        ramUsedGb: snap.ramUsedGb,
        totalRamGb: snap.totalRamGb,
        ramPct: snap.ramPct,
        hostStatus: snap.hostStatus,
      };
    }

    const buckets = [...bucketMap.values()].slice(-12);
    const hostIds = Array.from({ length: CLOUD_CONFIG.hostCount }, (_, i) => `host-${i + 1}`);
    res.json({ hostIds, buckets });
  } catch (err) {
    next(err);
  }
});

router.post("/snapshot", requireAuth, async (req, res, next) => {
  try {
    const label = req.body?.label ? String(req.body.label).slice(0, 16) : null;
    const snap = await recordClusterSnapshot(label);
    res.status(201).json({ snapshot: snap });
  } catch (err) {
    next(err);
  }
});

router.post("/consolidate", requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const result = await consolidateCluster(req.user.email);
    if (!result.ok) {
      return res.status(409).json(result);
    }
    res.json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
