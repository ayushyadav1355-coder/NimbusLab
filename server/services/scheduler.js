import Host from "../models/Host.js";
import VM from "../models/VM.js";
import Settings from "../models/Settings.js";
import MetricSnapshot from "../models/MetricSnapshot.js";
import { CLOUD_CONFIG, getMaxVcpuPerHost } from "../config/cloudConfig.js";

export async function getActivePlacementPolicy() {
  const settings = await Settings.findOne({ key: "global" }).lean();
  return settings?.placementPolicy || CLOUD_CONFIG.defaultPlacementPolicy;
}

// Compute live usage for every host.
// IMPORTANT: Only Running VMs consume live vCPU & RAM. Stopped VMs stay assigned to their host
// but free their compute/memory. Terminated VMs consume nothing.
export async function computeClusterState() {
  const [hosts, vms] = await Promise.all([
    Host.find().sort({ order: 1, hostId: 1 }).lean(),
    VM.find({ status: { $ne: "Terminated" } }).sort({ createdAt: 1 }).lean(),
  ]);

  const maxVcpu = getMaxVcpuPerHost();
  const hostMap = new Map();

  for (const h of hosts) {
    const effectiveMaxVcpu = maxVcpu;
    hostMap.set(h.hostId, {
      hostId: h.hostId,
      name: h.name,
      zone: h.zone,
      status: h.status,
      physicalCores: CLOUD_CONFIG.physicalCoresPerHost,
      cpuOvercommitRatio: CLOUD_CONFIG.cpuOvercommitRatio,
      maxVcpu: effectiveMaxVcpu,
      totalRamGb: CLOUD_CONFIG.ramGbPerHost,
      usedVcpu: 0,
      usedRamGb: 0,
      freeVcpu: effectiveMaxVcpu,
      freeRamGb: CLOUD_CONFIG.ramGbPerHost,
      cpuUtilPct: 0,
      ramUtilPct: 0,
      runningVmCount: 0,
      stoppedVmCount: 0,
      vms: [],
    });
  }

  for (const vm of vms) {
    const slot = hostMap.get(vm.hostId);
    if (!slot) continue;
    if (vm.status === "Running") {
      slot.usedVcpu += vm.vcpu;
      slot.usedRamGb += vm.ramGb;
      slot.runningVmCount += 1;
    } else if (vm.status === "Stopped") {
      slot.stoppedVmCount += 1;
    }
    slot.vms.push(vm);
  }

  const enriched = [];
  for (const slot of hostMap.values()) {
    slot.freeVcpu = Math.max(0, Number((slot.maxVcpu - slot.usedVcpu).toFixed(2)));
    slot.freeRamGb = Math.max(0, Number((slot.totalRamGb - slot.usedRamGb).toFixed(2)));
    slot.cpuUtilPct = slot.maxVcpu > 0 ? Number(((slot.usedVcpu / slot.maxVcpu) * 100).toFixed(1)) : 0;
    slot.ramUtilPct = slot.totalRamGb > 0 ? Number(((slot.usedRamGb / slot.totalRamGb) * 100).toFixed(1)) : 0;
    enriched.push(slot);
  }

  return enriched;
}

// Detailed human-readable rejection reason explaining EXACTLY why no host fits.
export function buildRejectionReason(vcpu, ramGb, hosts, excludeHostId = null, action = "Placement") {
  const candidates = hosts.filter((h) => h.hostId !== excludeHostId);
  if (candidates.length === 0) {
    return `${action} rejected: no target physical hosts are available.`;
  }

  const withEnoughCpu = candidates.filter((h) => h.freeVcpu >= vcpu);
  const withEnoughRam = candidates.filter((h) => h.freeRamGb >= ramGb);
  const maxFreeCpu = Math.max(...candidates.map((h) => h.freeVcpu));
  const maxFreeRam = Math.max(...candidates.map((h) => h.freeRamGb));

  if (withEnoughCpu.length > 0 && withEnoughRam.length === 0) {
    return `${action} rejected: no host has ${ramGb} GB free RAM (highest free RAM is ${maxFreeRam} GB).`;
  }
  if (withEnoughRam.length > 0 && withEnoughCpu.length === 0) {
    return `${action} rejected: no host has ${vcpu} free vCPU (highest free vCPU is ${maxFreeCpu}).`;
  }
  if (withEnoughCpu.length === 0 && withEnoughRam.length === 0) {
    return `${action} rejected: no host has ${vcpu} free vCPU and ${ramGb} GB free RAM (max free: ${maxFreeCpu} vCPU, ${maxFreeRam} GB RAM).`;
  }
  // Some hosts have enough CPU, others have enough RAM, none has both simultaneously
  const summary = candidates
    .map((h) => `${h.name}: ${h.freeVcpu} vCPU / ${h.freeRamGb} GB free`)
    .join("; ");
  return `${action} rejected: no single host has both ${vcpu} free vCPU and ${ramGb} GB free RAM (${summary}).`;
}

// Select host using Best-Fit (tightest remaining RAM, tie-broken by remaining vCPU)
// or First-Fit (first eligible host in cluster order).
// Prefers online hosts first; wakes up a powered_off host automatically if online hosts are full.
export function selectHostForVm(vcpu, ramGb, clusterHosts, policy, excludeHostId = null) {
  const eligibleOnline = clusterHosts.filter(
    (h) =>
      h.hostId !== excludeHostId &&
      h.status === "online" &&
      h.freeVcpu >= vcpu &&
      h.freeRamGb >= ramGb
  );

  let pool = eligibleOnline;
  let wokeHost = false;

  if (pool.length === 0) {
    const eligiblePoweredOff = clusterHosts.filter(
      (h) =>
        h.hostId !== excludeHostId &&
        h.status === "powered_off" &&
        h.freeVcpu >= vcpu &&
        h.freeRamGb >= ramGb
    );
    if (eligiblePoweredOff.length > 0) {
      pool = eligiblePoweredOff;
      wokeHost = true;
    }
  }

  if (pool.length === 0) {
    return {
      host: null,
      wokeHost: false,
      reason: buildRejectionReason(vcpu, ramGb, clusterHosts, excludeHostId),
    };
  }

  if (policy === "First-Fit") {
    return { host: pool[0], wokeHost, reason: null };
  }

  // Best-Fit: pick host that leaves the smallest combined normalized leftover capacity
  // (prioritizes tight RAM fit since RAM cannot be overcommitted, then tight vCPU fit)
  const sorted = [...pool].sort((a, b) => {
    const scoreA = (a.freeRamGb - ramGb) / a.totalRamGb + (a.freeVcpu - vcpu) / a.maxVcpu;
    const scoreB = (b.freeRamGb - ramGb) / b.totalRamGb + (b.freeVcpu - vcpu) / b.maxVcpu;
    if (Math.abs(scoreA - scoreB) > 0.0001) return scoreA - scoreB;
    return a.freeRamGb - b.freeRamGb;
  });

  return { host: sorted[0], wokeHost, reason: null };
}

export async function recordClusterSnapshot(labelOverride = null) {
  const cluster = await computeClusterState();
  const now = new Date();
  const batchId = `snap-${now.getTime()}`;
  const label =
    labelOverride ||
    now.toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "Asia/Kolkata",
    });

  const docs = cluster.map((h) => ({
    batchId,
    label,
    hostId: h.hostId,
    hostName: h.name,
    cpuUsed: h.usedVcpu,
    maxVcpu: h.maxVcpu,
    cpuPct: h.status === "powered_off" ? 0 : h.cpuUtilPct,
    ramUsedGb: h.usedRamGb,
    totalRamGb: h.totalRamGb,
    ramPct: h.status === "powered_off" ? 0 : h.ramUtilPct,
    hostStatus: h.status,
    recordedAt: now,
  }));

  await MetricSnapshot.insertMany(docs);
  return { batchId, label, recordedAt: now, hosts: docs };
}
