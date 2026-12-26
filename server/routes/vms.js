import { Router } from "express";
import mongoose from "mongoose";
import Host from "../models/Host.js";
import VM from "../models/VM.js";
import Tenant from "../models/Tenant.js";
import EventLog from "../models/EventLog.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { CLOUD_CONFIG, getHourlyRate } from "../config/cloudConfig.js";
import {
  computeClusterState,
  getActivePlacementPolicy,
  selectHostForVm,
  buildRejectionReason,
  recordClusterSnapshot,
} from "../services/scheduler.js";

const router = Router();

function generateVmId(name) {
  const clean = String(name || "vm")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 12);
  const rand = Math.random().toString(36).slice(2, 6);
  return `vm-${clean || "node"}-${rand}`;
}

async function findVmByIdOrVmId(idParam) {
  const byVmId = await VM.findOne({ vmId: String(idParam) });
  if (byVmId) return byVmId;
  if (mongoose.Types.ObjectId.isValid(idParam)) {
    return VM.findById(idParam);
  }
  return null;
}

function assertVmAccess(vm, user) {
  if (user.role === "admin") return true;
  return String(vm.tenantId) === user.tenantId;
}

// List VMs (strictly tenant-isolated)
router.get("/", requireAuth, async (req, res, next) => {
  try {
    const filter = req.user.role === "admin" ? {} : { tenantId: req.user.tenantId };
    const vms = await VM.find(filter).sort({ createdAt: -1 }).lean();
    const enriched = vms.map((vm) => ({
      ...vm,
      hourlyRate: getHourlyRate(vm.vcpu, vm.ramGb),
    }));
    res.json({ vms: enriched });
  } catch (err) {
    next(err);
  }
});

// Get single VM (strictly tenant-isolated)
router.get("/:id", requireAuth, async (req, res, next) => {
  try {
    const vm = await findVmByIdOrVmId(req.params.id);
    if (!vm) return res.status(404).json({ error: "Virtual machine not found." });
    if (!assertVmAccess(vm, req.user)) {
      return res.status(403).json({ error: "Forbidden: you cannot access another tenant's VM." });
    }
    res.json({ vm: { ...vm.toObject(), hourlyRate: getHourlyRate(vm.vcpu, vm.ramGb) } });
  } catch (err) {
    next(err);
  }
});

// Create & place VM using active policy (Best-Fit / First-Fit)
router.post("/", requireAuth, async (req, res, next) => {
  try {
    const name = String(req.body.name || "").trim();
    const vcpu = Number(req.body.vcpu);
    const ramGb = Number(req.body.ramGb);
    const osImageId = String(req.body.osImageId || "").trim();

    if (!name) {
      return res.status(400).json({ error: "VM name is required." });
    }
    if (!Number.isInteger(vcpu) || vcpu < CLOUD_CONFIG.minVcpu || vcpu > CLOUD_CONFIG.maxVcpuPerVm) {
      return res.status(400).json({
        error: `vCPU must be an integer between ${CLOUD_CONFIG.minVcpu} and ${CLOUD_CONFIG.maxVcpuPerVm}.`,
      });
    }
    if (Number.isNaN(ramGb) || ramGb < CLOUD_CONFIG.minRamGb || ramGb > CLOUD_CONFIG.maxRamGbPerVm) {
      return res.status(400).json({
        error: `RAM must be between ${CLOUD_CONFIG.minRamGb} GB and ${CLOUD_CONFIG.maxRamGbPerVm} GB.`,
      });
    }

    const osImage = CLOUD_CONFIG.osImages.find((img) => img.id === osImageId);
    if (!osImage) {
      return res.status(400).json({
        error: "Invalid OS image selected. Pick an image from the NimbusLab catalogue.",
      });
    }

    // Tenant isolation: tenants can ONLY provision under their own tenantId
    let targetTenant = null;
    if (req.user.role === "admin" && req.body.tenantId) {
      if (!mongoose.Types.ObjectId.isValid(req.body.tenantId)) {
        return res.status(400).json({ error: "Invalid tenant ID." });
      }
      targetTenant = await Tenant.findById(req.body.tenantId).lean();
    } else if (req.user.tenantId) {
      targetTenant = await Tenant.findById(req.user.tenantId).lean();
    } else {
      // Admin without specifying tenantId defaults to first tenant
      targetTenant = await Tenant.findOne().sort({ createdAt: 1 }).lean();
    }

    if (!targetTenant) {
      return res.status(400).json({ error: "Target tenant not found." });
    }

    const [clusterHosts, policy] = await Promise.all([
      computeClusterState(),
      getActivePlacementPolicy(),
    ]);

    const placement = selectHostForVm(vcpu, ramGb, clusterHosts, policy);
    if (!placement.host) {
      await EventLog.create({
        type: "VM_REJECTED",
        vmName: name,
        tenantId: targetTenant._id,
        tenantName: targetTenant.name,
        vcpu,
        ramGb,
        actorEmail: req.user.email,
        message: `Rejected ${name} (${vcpu} vCPU, ${ramGb} GB): ${placement.reason}`,
      });
      return res.status(409).json({
        error: placement.reason,
        policy,
        requested: { vcpu, ramGb },
      });
    }

    if (placement.wokeHost) {
      await Host.updateOne({ hostId: placement.host.hostId }, { $set: { status: "online" } });
      await EventLog.create({
        type: "HOST_POWER_ON",
        toHostId: placement.host.hostId,
        actorEmail: req.user.email,
        message: `Powered on ${placement.host.name} automatically to serve new VM ${name}.`,
      });
    }

    const vm = await VM.create({
      vmId: generateVmId(name),
      name,
      tenantId: targetTenant._id,
      tenantName: targetTenant.name,
      hostId: placement.host.hostId,
      vcpu,
      ramGb,
      osImageId: osImage.id,
      osImageName: osImage.name,
      status: "Running",
      simulatedCpuPct: Math.min(85, Math.max(20, Math.round(30 + Math.random() * 40))),
      createdByEmail: req.user.email,
    });

    await EventLog.create({
      type: "VM_CREATED",
      vmId: vm.vmId,
      vmName: vm.name,
      tenantId: targetTenant._id,
      tenantName: targetTenant.name,
      vcpu: vm.vcpu,
      ramGb: vm.ramGb,
      toHostId: placement.host.hostId,
      actorEmail: req.user.email,
      message: `Created ${vm.name} (${vm.vcpu} vCPU, ${vm.ramGb} GB, ${osImage.name}) on ${placement.host.name} via ${policy}.`,
    });

    await recordClusterSnapshot();

    res.status(201).json({
      vm: { ...vm.toObject(), hourlyRate: getHourlyRate(vm.vcpu, vm.ramGb) },
      placedOn: placement.host.hostId,
      policyUsed: policy,
      wokeHost: placement.wokeHost,
    });
  } catch (err) {
    next(err);
  }
});

// Stop VM (frees CPU & RAM, stays assigned to its host)
router.post("/:id/stop", requireAuth, async (req, res, next) => {
  try {
    const vm = await findVmByIdOrVmId(req.params.id);
    if (!vm) return res.status(404).json({ error: "Virtual machine not found." });
    if (!assertVmAccess(vm, req.user)) {
      return res.status(403).json({ error: "Forbidden: you cannot stop another tenant's VM." });
    }
    if (vm.status !== "Running") {
      return res.status(400).json({ error: `Cannot stop VM while in "${vm.status}" state.` });
    }

    vm.status = "Stopped";
    vm.simulatedCpuPct = 0;
    await vm.save();

    await EventLog.create({
      type: "VM_STOPPED",
      vmId: vm.vmId,
      vmName: vm.name,
      tenantId: vm.tenantId,
      tenantName: vm.tenantName,
      vcpu: vm.vcpu,
      ramGb: vm.ramGb,
      fromHostId: vm.hostId,
      actorEmail: req.user.email,
      message: `Stopped ${vm.name} on ${vm.hostId}. Freed ${vm.vcpu} vCPU and ${vm.ramGb} GB RAM (VM stays assigned to ${vm.hostId}; billing paused).`,
    });

    await recordClusterSnapshot();
    res.json({ vm });
  } catch (err) {
    next(err);
  }
});

// Start (Restart) VM:
// Stays on current host if room exists; wakes host if powered off;
// otherwise auto-migrates via active placement policy, or rejects with exact reason.
router.post("/:id/start", requireAuth, async (req, res, next) => {
  try {
    const vm = await findVmByIdOrVmId(req.params.id);
    if (!vm) return res.status(404).json({ error: "Virtual machine not found." });
    if (!assertVmAccess(vm, req.user)) {
      return res.status(403).json({ error: "Forbidden: you cannot start another tenant's VM." });
    }
    if (vm.status === "Terminated") {
      return res.status(400).json({ error: "Terminated VMs cannot be restarted." });
    }
    if (vm.status === "Running") {
      return res.status(400).json({ error: "VM is already Running." });
    }

    const [clusterHosts, policy] = await Promise.all([
      computeClusterState(),
      getActivePlacementPolicy(),
    ]);

    const currentHost = clusterHosts.find((h) => h.hostId === vm.hostId);
    let targetHostId = vm.hostId;
    let autoMigratedFrom = null;
    let wokeHost = false;

    const currentHostFits =
      currentHost && currentHost.freeVcpu >= vm.vcpu && currentHost.freeRamGb >= vm.ramGb;

    if (currentHostFits) {
      if (currentHost.status === "powered_off") {
        await Host.updateOne({ hostId: currentHost.hostId }, { $set: { status: "online" } });
        wokeHost = true;
        await EventLog.create({
          type: "HOST_POWER_ON",
          toHostId: currentHost.hostId,
          actorEmail: req.user.email,
          message: `Powered on ${currentHost.name} to restart ${vm.name}.`,
        });
      }
    } else {
      // Current host is full! Attempt automatic migration to another host with room.
      const alt = selectHostForVm(vm.vcpu, vm.ramGb, clusterHosts, policy, vm.hostId);
      if (!alt.host) {
        const reason = buildRejectionReason(
          vm.vcpu,
          vm.ramGb,
          clusterHosts,
          null,
          "Restart"
        );
        await EventLog.create({
          type: "VM_REJECTED",
          vmId: vm.vmId,
          vmName: vm.name,
          tenantId: vm.tenantId,
          tenantName: vm.tenantName,
          vcpu: vm.vcpu,
          ramGb: vm.ramGb,
          fromHostId: vm.hostId,
          actorEmail: req.user.email,
          message: `Restart failed for ${vm.name}: ${reason}`,
        });
        return res.status(409).json({ error: reason });
      }
      autoMigratedFrom = vm.hostId;
      targetHostId = alt.host.hostId;
      if (alt.wokeHost) {
        await Host.updateOne({ hostId: targetHostId }, { $set: { status: "online" } });
        wokeHost = true;
        await EventLog.create({
          type: "HOST_POWER_ON",
          toHostId: targetHostId,
          actorEmail: req.user.email,
          message: `Powered on ${alt.host.name} for auto-migration restart of ${vm.name}.`,
        });
      }
      await EventLog.create({
        type: "VM_AUTO_MIGRATE_ON_START",
        vmId: vm.vmId,
        vmName: vm.name,
        tenantId: vm.tenantId,
        tenantName: vm.tenantName,
        vcpu: vm.vcpu,
        ramGb: vm.ramGb,
        fromHostId: autoMigratedFrom,
        toHostId: targetHostId,
        actorEmail: req.user.email,
        message: `${autoMigratedFrom} was full; auto-migrated ${vm.name} to ${targetHostId} via ${policy} on restart.`,
      });
    }

    vm.hostId = targetHostId;
    vm.status = "Running";
    vm.simulatedCpuPct = 40;
    await vm.save();

    await EventLog.create({
      type: "VM_STARTED",
      vmId: vm.vmId,
      vmName: vm.name,
      tenantId: vm.tenantId,
      tenantName: vm.tenantName,
      vcpu: vm.vcpu,
      ramGb: vm.ramGb,
      fromHostId: autoMigratedFrom,
      toHostId: targetHostId,
      actorEmail: req.user.email,
      message: autoMigratedFrom
        ? `Started ${vm.name} on ${targetHostId} (migrated from full ${autoMigratedFrom}). Billing resumed.`
        : `Restarted ${vm.name} on ${targetHostId}. Billing resumed.`,
    });

    await recordClusterSnapshot();
    res.json({ vm, autoMigratedFrom, targetHostId, wokeHost });
  } catch (err) {
    next(err);
  }
});

// Terminate VM (permanent stop & release resources; preserves billing history in EventLog)
router.post("/:id/terminate", requireAuth, async (req, res, next) => {
  try {
    const vm = await findVmByIdOrVmId(req.params.id);
    if (!vm) return res.status(404).json({ error: "Virtual machine not found." });
    if (!assertVmAccess(vm, req.user)) {
      return res.status(403).json({ error: "Forbidden: you cannot terminate another tenant's VM." });
    }
    if (vm.status === "Terminated") {
      return res.status(400).json({ error: "VM is already Terminated." });
    }

    const prevHost = vm.hostId;
    vm.status = "Terminated";
    vm.simulatedCpuPct = 0;
    vm.terminatedAt = new Date();
    await vm.save();

    await EventLog.create({
      type: "VM_TERMINATED",
      vmId: vm.vmId,
      vmName: vm.name,
      tenantId: vm.tenantId,
      tenantName: vm.tenantName,
      vcpu: vm.vcpu,
      ramGb: vm.ramGb,
      fromHostId: prevHost,
      actorEmail: req.user.email,
      message: `Terminated ${vm.name} on ${prevHost}. Resources permanently released; prior Running periods remain billed.`,
    });

    await recordClusterSnapshot();
    res.json({ vm });
  } catch (err) {
    next(err);
  }
});

// Live Migration (Admin only, Running VM -> target host with sufficient room)
router.post("/:id/migrate", requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const targetHostId = String(req.body.targetHostId || "").trim();
    if (!targetHostId) {
      return res.status(400).json({ error: "Target hostId is required." });
    }

    const vm = await findVmByIdOrVmId(req.params.id);
    if (!vm) return res.status(404).json({ error: "Virtual machine not found." });
    if (vm.status !== "Running") {
      return res.status(400).json({ error: "Live migration is only allowed for Running VMs." });
    }
    if (vm.hostId === targetHostId) {
      return res.status(400).json({ error: `VM is already running on ${targetHostId}.` });
    }

    const clusterHosts = await computeClusterState();
    const targetHost = clusterHosts.find((h) => h.hostId === targetHostId);
    if (!targetHost) {
      return res.status(404).json({ error: `Target host "${targetHostId}" does not exist.` });
    }

    if (targetHost.freeVcpu < vm.vcpu || targetHost.freeRamGb < vm.ramGb) {
      return res.status(409).json({
        error: `Migration rejected: ${targetHost.name} only has ${targetHost.freeVcpu} free vCPU and ${targetHost.freeRamGb} GB free RAM, but ${vm.name} requires ${vm.vcpu} vCPU and ${vm.ramGb} GB RAM.`,
      });
    }

    if (targetHost.status === "powered_off") {
      await Host.updateOne({ hostId: targetHostId }, { $set: { status: "online" } });
      await EventLog.create({
        type: "HOST_POWER_ON",
        toHostId: targetHostId,
        actorEmail: req.user.email,
        message: `Powered on ${targetHost.name} to accept live migration of ${vm.name}.`,
      });
    }

    const fromHostId = vm.hostId;
    vm.hostId = targetHostId;
    await vm.save();

    await EventLog.create({
      type: "VM_MIGRATED",
      vmId: vm.vmId,
      vmName: vm.name,
      tenantId: vm.tenantId,
      tenantName: vm.tenantName,
      vcpu: vm.vcpu,
      ramGb: vm.ramGb,
      fromHostId,
      toHostId: targetHostId,
      actorEmail: req.user.email,
      message: `Live-migrated ${vm.name} (${vm.vcpu} vCPU, ${vm.ramGb} GB) from ${fromHostId} -> ${targetHostId} with zero downtime.`,
    });

    await recordClusterSnapshot();
    res.json({ vm, fromHostId, toHostId: targetHostId });
  } catch (err) {
    next(err);
  }
});

// Adjust simulated CPU percentage on a VM
router.patch("/:id/cpu", requireAuth, async (req, res, next) => {
  try {
    const vm = await findVmByIdOrVmId(req.params.id);
    if (!vm) return res.status(404).json({ error: "Virtual machine not found." });
    if (!assertVmAccess(vm, req.user)) {
      return res.status(403).json({ error: "Forbidden." });
    }
    const pct = Math.max(0, Math.min(100, Number(req.body.cpuPct)));
    if (Number.isNaN(pct)) {
      return res.status(400).json({ error: "cpuPct must be a number between 0 and 100." });
    }
    vm.simulatedCpuPct = Math.round(pct);
    await vm.save();
    res.json({ vm });
  } catch (err) {
    next(err);
  }
});

export default router;
