import { useState } from "react";
import {
  Server,
  Cpu,
  HardDrive,
  Power,
  Zap,
  RefreshCw,
  ArrowLeftRight,
  Leaf,
  Activity,
} from "lucide-react";
import { apiRequest } from "../lib/api.js";

function barColor(pct) {
  if (pct >= 85) return "bg-rose-500";
  if (pct >= 65) return "bg-amber-400";
  return "bg-cyan-400";
}

export default function HostDashboard({
  user,
  hosts,
  summary,
  onRefresh,
  notify,
  onOpenCreateVm,
}) {
  const isAdmin = user.role === "admin";
  const [busy, setBusy] = useState(false);
  const [consolResult, setConsolResult] = useState(null);

  async function togglePolicy(nextPolicy) {
    setBusy(true);
    try {
      await apiRequest("/api/admin/settings", {
        method: "PATCH",
        body: { placementPolicy: nextPolicy },
      });
      notify(`Placement policy switched to ${nextPolicy}`, "success");
      await onRefresh();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleConsolidate() {
    setBusy(true);
    setConsolResult(null);
    try {
      const res = await apiRequest("/api/hosts/consolidate", { method: "POST" });
      setConsolResult(res);
      notify(
        `Consolidated! ${res.migrationsCount} VM migration(s); ${res.poweredOffHosts.length} host(s) powered off saving ${res.energySavings.wattsSaved} W.`,
        "success"
      );
      await onRefresh();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  const cpuPctTotal = summary?.totalMaxVcpu
    ? Math.round((summary.totalUsedVcpu / summary.totalMaxVcpu) * 100)
    : 0;
  const ramPctTotal = summary?.totalRamGb
    ? Math.round((summary.totalUsedRamGb / summary.totalRamGb) * 100)
    : 0;

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-white">Physical Host Pool & Hypervisor Capacity</h2>
          <p className="text-sm text-slate-400">
            Live resource pooling across {summary?.totalHosts || 4} physical hosts. RAM is never overcommitted; CPU overcommit is {summary?.cpuOvercommitRatio || 1.5}×.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isAdmin && (
            <div className="flex items-center rounded-xl border border-slate-700 bg-slate-900 p-1 text-xs">
              <span className="px-2 text-slate-400 flex items-center gap-1">
                <ArrowLeftRight className="h-3.5 w-3.5" /> Policy:
              </span>
              {["Best-Fit", "First-Fit"].map((pol) => (
                <button
                  key={pol}
                  disabled={busy}
                  onClick={() => togglePolicy(pol)}
                  className={`px-3 py-1.5 rounded-lg font-medium transition ${
                    summary?.placementPolicy === pol
                      ? "bg-cyan-500 text-slate-950"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  {pol}
                </button>
              ))}
            </div>
          )}

          {isAdmin && (
            <button
              disabled={busy}
              onClick={handleConsolidate}
              className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-50"
            >
              <Leaf className="h-4 w-4" /> Consolidate Hosts
            </button>
          )}

          <button
            onClick={onOpenCreateVm}
            className="rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <Zap className="h-4 w-4" /> Launch VM
          </button>

          <button
            onClick={onRefresh}
            className="rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-300 p-2 transition"
            title="Refresh cluster state"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Consolidation Result Banner */}
      {consolResult && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/30 p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-lg bg-emerald-500/20 flex items-center justify-center shrink-0">
              <Leaf className="h-5 w-5 text-emerald-300" />
            </div>
            <div>
              <div className="text-sm font-semibold text-emerald-200">
                Consolidation Complete — {consolResult.activeHosts} Active / {consolResult.poweredOffHosts.length} Powered Off
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                Moved {consolResult.migrationsCount} running VM(s) using First-Fit Decreasing bin packing. Powered off:{" "}
                <span className="font-mono text-emerald-300">
                  {consolResult.poweredOffHosts.length ? consolResult.poweredOffHosts.join(", ") : "None"}
                </span>
                .
              </p>
            </div>
          </div>
          <div className="flex gap-4 text-xs">
            <div className="text-right">
              <div className="text-slate-400">Power Saved</div>
              <div className="text-base font-bold text-emerald-300">{consolResult.energySavings.wattsSaved} W</div>
            </div>
            <div className="text-right">
              <div className="text-slate-400">Monthly Energy</div>
              <div className="text-base font-bold text-white">{consolResult.energySavings.kwhPerMonthSaved} kWh</div>
            </div>
            <div className="text-right">
              <div className="text-slate-400">Est. Savings</div>
              <div className="text-base font-bold text-amber-300">₹{consolResult.energySavings.inrPerMonthSaved}/mo</div>
            </div>
            <div className="text-right">
              <div className="text-slate-400">CO₂ Avoided</div>
              <div className="text-base font-bold text-cyan-300">{consolResult.energySavings.co2KgPerMonthSaved} kg/mo</div>
            </div>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>Cluster Hosts Online</span>
            <Power className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-white mt-2">
            {summary?.onlineHosts ?? 0} <span className="text-sm font-normal text-slate-400">/ {summary?.totalHosts ?? 4}</span>
          </div>
          <div className="text-xs text-slate-400 mt-1">
            {summary?.poweredOffHosts ?? 0} powered off • Saving {summary?.idleWattsSavedNow ?? 0} W
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>Virtual CPU Pool</span>
            <Cpu className="h-4 w-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-bold text-white mt-2">
            {summary?.totalUsedVcpu ?? 0} <span className="text-sm font-normal text-slate-400">/ {summary?.totalMaxVcpu ?? 96} vCPU</span>
          </div>
          <div className="text-xs text-slate-400 mt-1">
            {summary?.totalPhysicalCores ?? 64} physical cores × {summary?.cpuOvercommitRatio ?? 1.5} ({cpuPctTotal}% used)
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>RAM Pool (No Overcommit)</span>
            <HardDrive className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="text-2xl font-bold text-white mt-2">
            {summary?.totalUsedRamGb ?? 0} <span className="text-sm font-normal text-slate-400">/ {summary?.totalRamGb ?? 128} GB</span>
          </div>
          <div className="text-xs text-slate-400 mt-1">
            {summary?.totalFreeRamGb ?? 0} GB free ({ramPctTotal}% used)
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>Active Policy & VMs</span>
            <Activity className="h-4 w-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-cyan-300 mt-2">
            {summary?.placementPolicy || "Best-Fit"}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            {summary?.totalRunningVms ?? 0} Running • {summary?.totalStoppedVms ?? 0} Stopped
          </div>
        </div>
      </div>

      {/* Host Cards Grid */}
      <div className="grid md:grid-cols-2 gap-4">
        {hosts.map((h) => {
          const isOff = h.status === "powered_off";
          return (
            <div
              key={h.hostId}
              className={`rounded-2xl border p-5 transition ${
                isOff
                  ? "border-slate-800/80 bg-slate-950/70 opacity-75"
                  : "border-slate-800 bg-slate-900/75 hover:border-slate-700"
              }`}
            >
              <div className="flex items-start justify-between gap-2 mb-4">
                <div className="flex items-center gap-3">
                  <div
                    className={`h-10 w-10 rounded-xl flex items-center justify-center ${
                      isOff ? "bg-slate-800 text-slate-500" : "bg-cyan-500/15 text-cyan-300"
                    }`}
                  >
                    <Server className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-semibold text-white">{h.name}</h3>
                      <span className="font-mono text-[11px] text-slate-400">{h.hostId}</span>
                    </div>
                    <p className="text-xs text-slate-400">
                      {h.zone} • Physical: {h.physicalCores} cores / {h.totalRamGb} GB RAM
                    </p>
                  </div>
                </div>
                <span
                  className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
                    isOff
                      ? "bg-slate-800 border-slate-700 text-slate-400"
                      : "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                  }`}
                >
                  {isOff ? "POWERED OFF" : "ONLINE"}
                </span>
              </div>

              {/* vCPU bar */}
              <div className="mb-3">
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-300 font-medium">
                    Virtual CPU ({h.physicalCores}p × {h.cpuOvercommitRatio} = {h.maxVcpu} vCPU)
                  </span>
                  <span className="font-mono text-slate-300">
                    {h.usedVcpu} used / <span className="text-cyan-300">{h.freeVcpu} free</span> ({h.cpuUtilPct}%)
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barColor(h.cpuUtilPct)}`}
                    style={{ width: `${Math.min(100, h.cpuUtilPct)}%` }}
                  />
                </div>
              </div>

              {/* RAM bar */}
              <div className="mb-4">
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-300 font-medium">
                    Memory (1:1 Strict — {h.totalRamGb} GB RAM)
                  </span>
                  <span className="font-mono text-slate-300">
                    {h.usedRamGb} used / <span className="text-indigo-300">{h.freeRamGb} free</span> ({h.ramUtilPct}%)
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      h.ramUtilPct >= 85 ? "bg-rose-500" : h.ramUtilPct >= 65 ? "bg-amber-400" : "bg-indigo-400"
                    }`}
                    style={{ width: `${Math.min(100, h.ramUtilPct)}%` }}
                  />
                </div>
              </div>

              {/* Assigned VMs */}
              <div className="border-t border-slate-800/80 pt-3">
                <div className="flex items-center justify-between text-[11px] text-slate-400 mb-2">
                  <span>Hosted VMs ({h.runningVmCount} running, {h.stoppedVmCount} stopped)</span>
                  {!isAdmin && h.otherTenantsRunningVmCount > 0 && (
                    <span className="text-slate-500">
                      +{h.otherTenantsRunningVmCount} isolated tenant VM(s) hidden
                    </span>
                  )}
                </div>

                {h.vms.length === 0 ? (
                  <p className="text-xs text-slate-500 italic">
                    {isOff
                      ? "Idle host powered off to save electricity. Wakes automatically on demand."
                      : "No visible VMs placed on this host."}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {h.vms.map((vm) => (
                      <div
                        key={vm.vmId}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs flex items-center gap-2 ${
                          vm.status === "Running"
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-100"
                            : "border-amber-500/30 bg-amber-500/10 text-amber-200"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            vm.status === "Running" ? "bg-emerald-400" : "bg-amber-400"
                          }`}
                        />
                        <span className="font-medium">{vm.name}</span>
                        <span className="font-mono text-[10px] opacity-80">
                          {vm.vcpu}vCPU/{vm.ramGb}G
                        </span>
                        {vm.status === "Stopped" && (
                          <span className="text-[10px] uppercase tracking-wider opacity-75">Stopped</span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
