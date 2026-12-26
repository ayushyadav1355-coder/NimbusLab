import Host from "../models/Host.js";
import VM from "../models/VM.js";
import EventLog from "../models/EventLog.js";
import { CLOUD_CONFIG, getMaxVcpuPerHost } from "../config/cloudConfig.js";
import { recordClusterSnapshot } from "./scheduler.js";

// First-Fit Decreasing bin-packing consolidation:
// Packs all Running VMs onto the minimum number of physical hosts,
// marks empty hosts as powered_off, logs every migration, and reports energy saved.
export async function consolidateCluster(actorEmail = "admin@nimbuslab.local") {
  const [hosts, runningVms] = await Promise.all([
    Host.find().sort({ order: 1, hostId: 1 }).lean(),
    VM.find({ status: "Running" }).lean(),
  ]);

  const maxVcpu = getMaxVcpuPerHost();
  const ramCap = CLOUD_CONFIG.ramGbPerHost;

  // Sort running VMs largest RAM first, then largest vCPU (FFD heuristic)
  const sortedVms = [...runningVms].sort((a, b) => {
    if (b.ramGb !== a.ramGb) return b.ramGb - a.ramGb;
    return b.vcpu - a.vcpu;
  });

  // Track simulated target bins in cluster order
  const bins = hosts.map((h) => ({
    hostId: h.hostId,
    name: h.name,
    prevStatus: h.status,
    usedVcpu: 0,
    usedRamGb: 0,
    assigned: [],
  }));

  const unplaced = [];
  for (const vm of sortedVms) {
    const target = bins.find(
      (b) => b.usedVcpu + vm.vcpu <= maxVcpu && b.usedRamGb + vm.ramGb <= ramCap
    );
    if (!target) {
      unplaced.push(vm.vmId);
      continue;
    }
    target.usedVcpu += vm.vcpu;
    target.usedRamGb += vm.ramGb;
    target.assigned.push(vm);
  }

  if (unplaced.length > 0) {
    return {
      ok: false,
      error: `Consolidation aborted: could not pack VMs (${unplaced.join(", ")}) safely.`,
    };
  }

  const migrations = [];
  const poweredOffHosts = [];
  const poweredOnHosts = [];
  const eventsToWrite = [];

  for (const bin of bins) {
    // Move VMs that changed host
    for (const vm of bin.assigned) {
      if (vm.hostId !== bin.hostId) {
        const fromHostId = vm.hostId;
        await VM.updateOne({ _id: vm._id }, { $set: { hostId: bin.hostId } });
        migrations.push({
          vmId: vm.vmId,
          vmName: vm.name,
          fromHostId,
          toHostId: bin.hostId,
        });
        eventsToWrite.push({
          timestamp: new Date(),
          type: "CONSOLIDATE_MIGRATE",
          vmId: vm.vmId,
          vmName: vm.name,
          tenantId: vm.tenantId,
          tenantName: vm.tenantName,
          vcpu: vm.vcpu,
          ramGb: vm.ramGb,
          fromHostId,
          toHostId: bin.hostId,
          actorEmail,
          message: `Consolidation packed ${vm.name} (${vm.vcpu} vCPU, ${vm.ramGb} GB) from ${fromHostId} -> ${bin.hostId}`,
        });
      }
    }

    // Power off hosts with 0 running VMs; power on hosts that received VMs
    const newStatus = bin.assigned.length === 0 ? "powered_off" : "online";
    await Host.updateOne({ hostId: bin.hostId }, { $set: { status: newStatus } });

    if (newStatus === "powered_off") {
      poweredOffHosts.push(bin.hostId);
      if (bin.prevStatus !== "powered_off") {
        eventsToWrite.push({
          timestamp: new Date(),
          type: "HOST_POWER_OFF",
          toHostId: bin.hostId,
          actorEmail,
          message: `${bin.name} (${bin.hostId}) powered off after consolidation (0 running VMs). Saving ${CLOUD_CONFIG.idleHostPowerWatts} W idle power.`,
        });
      }
    } else if (bin.prevStatus === "powered_off" && newStatus === "online") {
      poweredOnHosts.push(bin.hostId);
      eventsToWrite.push({
        timestamp: new Date(),
        type: "HOST_POWER_ON",
        toHostId: bin.hostId,
        actorEmail,
        message: `${bin.name} (${bin.hostId}) powered on during consolidation to receive running VMs.`,
      });
    }
  }

  if (eventsToWrite.length > 0) {
    await EventLog.insertMany(eventsToWrite);
  }

  await recordClusterSnapshot("Post-Consol.");

  const hostsOffCount = poweredOffHosts.length;
  const wattsSaved = hostsOffCount * CLOUD_CONFIG.idleHostPowerWatts;
  const kwhPerDaySaved = Number(((wattsSaved * 24) / 1000).toFixed(2));
  const kwhPerMonthSaved = Number((kwhPerDaySaved * 30).toFixed(2));
  const costPerMonthSaved = Number((kwhPerMonthSaved * CLOUD_CONFIG.electricityRatePerKwh).toFixed(2));
  const co2PerMonthSaved = Number((kwhPerMonthSaved * CLOUD_CONFIG.co2KgPerKwh).toFixed(2));

  return {
    ok: true,
    migrationsCount: migrations.length,
    migrations,
    activeHosts: hosts.length - hostsOffCount,
    poweredOffHosts,
    poweredOnHosts,
    energySavings: {
      idleWattsPerHost: CLOUD_CONFIG.idleHostPowerWatts,
      electricityRatePerKwh: CLOUD_CONFIG.electricityRatePerKwh,
      wattsSaved,
      kwhPerDaySaved,
      kwhPerMonthSaved,
      inrPerMonthSaved: costPerMonthSaved,
      co2KgPerMonthSaved: co2PerMonthSaved,
    },
  };
}
