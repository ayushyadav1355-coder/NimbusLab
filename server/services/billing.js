import { CLOUD_CONFIG, getHourlyRate } from "../config/cloudConfig.js";

// Event-log billing engine.
// Calculates every tenant's bill strictly from [START -> STOP/TERMINATE] Running periods
// recorded in EventLog — NEVER from (now - createdAt).
export function computeVmBillingFromEvents(vm, events, now = new Date()) {
  const sorted = [...events]
    .filter(
      (e) =>
        e.vmId === vm.vmId &&
        ["VM_CREATED", "VM_STARTED", "VM_STOPPED", "VM_TERMINATED", "AUTOSCALE_UP", "AUTOSCALE_DOWN"].includes(
          e.type
        )
    )
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  const intervals = [];
  let runningSince = null;

  for (const ev of sorted) {
    const evTime = new Date(ev.timestamp);
    if (ev.type === "VM_CREATED" || ev.type === "VM_STARTED" || ev.type === "AUTOSCALE_UP") {
      if (!runningSince) {
        runningSince = evTime;
      }
    } else if (ev.type === "VM_STOPPED" || ev.type === "VM_TERMINATED" || ev.type === "AUTOSCALE_DOWN") {
      if (runningSince) {
        const durationSec = Math.max(0, (evTime.getTime() - runningSince.getTime()) / 1000);
        const durationHours = durationSec / 3600;
        const cpuCost = durationHours * vm.vcpu * CLOUD_CONFIG.vcpuRatePerHour;
        const ramCost = durationHours * vm.ramGb * CLOUD_CONFIG.ramGbRatePerHour;
        intervals.push({
          start: runningSince.toISOString(),
          end: evTime.toISOString(),
          durationSec: Math.round(durationSec),
          durationHours: Number(durationHours.toFixed(4)),
          ongoing: false,
          cpuCost: Number(cpuCost.toFixed(4)),
          ramCost: Number(ramCost.toFixed(4)),
          totalCost: Number((cpuCost + ramCost).toFixed(4)),
        });
        runningSince = null;
      }
    }
  }

  // Close an active interval at "now" only if VM is still Running
  if (runningSince && vm.status === "Running") {
    const durationSec = Math.max(0, (now.getTime() - runningSince.getTime()) / 1000);
    const durationHours = durationSec / 3600;
    const cpuCost = durationHours * vm.vcpu * CLOUD_CONFIG.vcpuRatePerHour;
    const ramCost = durationHours * vm.ramGb * CLOUD_CONFIG.ramGbRatePerHour;
    intervals.push({
      start: runningSince.toISOString(),
      end: now.toISOString(),
      durationSec: Math.round(durationSec),
      durationHours: Number(durationHours.toFixed(4)),
      ongoing: true,
      cpuCost: Number(cpuCost.toFixed(4)),
      ramCost: Number(ramCost.toFixed(4)),
      totalCost: Number((cpuCost + ramCost).toFixed(4)),
    });
  }

  const totalRunningSec = intervals.reduce((acc, i) => acc + i.durationSec, 0);
  const totalRunningHours = totalRunningSec / 3600;
  const cpuCost = intervals.reduce((acc, i) => acc + i.cpuCost, 0);
  const ramCost = intervals.reduce((acc, i) => acc + i.ramCost, 0);
  const totalCost = cpuCost + ramCost;

  // Compute total age since creation for comparison proof (shows Stopped time is NOT billed!)
  const ageSec = Math.max(0, Math.round((now.getTime() - new Date(vm.createdAt).getTime()) / 1000));

  return {
    vmId: vm.vmId,
    vmName: vm.name,
    tenantId: String(vm.tenantId),
    tenantName: vm.tenantName,
    hostId: vm.hostId,
    vcpu: vm.vcpu,
    ramGb: vm.ramGb,
    status: vm.status,
    hourlyRate: getHourlyRate(vm.vcpu, vm.ramGb),
    ageSinceCreationHours: Number((ageSec / 3600).toFixed(4)),
    totalRunningSec,
    totalRunningHours: Number(totalRunningHours.toFixed(4)),
    cpuCost: Number(cpuCost.toFixed(2)),
    ramCost: Number(ramCost.toFixed(2)),
    totalCost: Number(totalCost.toFixed(2)),
    vcpuHours: Number((totalRunningHours * vm.vcpu).toFixed(4)),
    ramGbHours: Number((totalRunningHours * vm.ramGb).toFixed(4)),
    intervals,
  };
}

export function aggregateTenantBill(tenantId, tenantName, vms, events, now = new Date()) {
  const vmBills = vms.map((vm) => computeVmBillingFromEvents(vm, events, now));
  const totalRunningHours = vmBills.reduce((acc, b) => acc + b.totalRunningHours, 0);
  const totalVcpuHours = vmBills.reduce((acc, b) => acc + b.vcpuHours, 0);
  const totalRamGbHours = vmBills.reduce((acc, b) => acc + b.ramGbHours, 0);
  const totalCpuCost = vmBills.reduce((acc, b) => acc + b.cpuCost, 0);
  const totalRamCost = vmBills.reduce((acc, b) => acc + b.ramCost, 0);
  const totalCost = totalCpuCost + totalRamCost;

  return {
    tenantId: String(tenantId),
    tenantName,
    vmCount: vmBills.length,
    runningVmCount: vmBills.filter((b) => b.status === "Running").length,
    stoppedVmCount: vmBills.filter((b) => b.status === "Stopped").length,
    terminatedVmCount: vmBills.filter((b) => b.status === "Terminated").length,
    totalRunningHours: Number(totalRunningHours.toFixed(4)),
    totalVcpuHours: Number(totalVcpuHours.toFixed(4)),
    totalRamGbHours: Number(totalRamGbHours.toFixed(4)),
    cpuCost: Number(totalCpuCost.toFixed(2)),
    ramCost: Number(totalRamCost.toFixed(2)),
    totalCost: Number(totalCost.toFixed(2)),
    rates: {
      vcpuPerHour: CLOUD_CONFIG.vcpuRatePerHour,
      ramGbPerHour: CLOUD_CONFIG.ramGbRatePerHour,
      currency: CLOUD_CONFIG.currencySymbol,
    },
    vms: vmBills,
  };
}
