import { useState } from "react";
import {
  Plus,
  Play,
  Square,
  Trash2,
  ArrowRightLeft,
  Sparkles,
  AlertCircle,
  X,
  Server,
} from "lucide-react";
import { apiRequest } from "../lib/api.js";

function statusBadge(status) {
  if (status === "Running") return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
  if (status === "Stopped") return "bg-amber-500/15 text-amber-300 border-amber-500/30";
  return "bg-rose-500/15 text-rose-300 border-rose-500/30";
}

export default function VMPanel({
  user,
  vms,
  hosts,
  tenants,
  meta,
  onRefresh,
  notify,
  showCreateModal,
  setShowCreateModal,
}) {
  const isAdmin = user.role === "admin";
  const osImages = meta?.osImages || [];

  const [name, setName] = useState("");
  const [tenantId, setTenantId] = useState(tenants?.[0]?._id || "");
  const [vcpu, setVcpu] = useState(2);
  const [ramGb, setRamGb] = useState(4);
  const [osImageId, setOsImageId] = useState(osImages[0]?.id || "ubuntu-24-04");
  const [createError, setCreateError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // AI VM Sizer bonus
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiInfo, setAiInfo] = useState(null);

  // Live migration modal
  const [migrateVm, setMigrateVm] = useState(null);
  const [targetHostId, setTargetHostId] = useState("");
  const [migrateError, setMigrateError] = useState("");

  // Action busy state
  const [busyId, setBusyId] = useState(null);
  const [filterStatus, setFilterStatus] = useState("ALL");

  async function handleAiSize() {
    if (!aiPrompt.trim()) return;
    setAiLoading(true);
    setAiInfo(null);
    setCreateError("");
    try {
      const rec = await apiRequest("/api/ai/recommend-vm", {
        method: "POST",
        body: { prompt: aiPrompt },
      });
      setName(rec.name || name);
      setVcpu(rec.vcpu);
      setRamGb(rec.ramGb);
      setOsImageId(rec.osImageId);
      setAiInfo(rec);
    } catch (err) {
      setCreateError(err.message);
    } finally {
      setAiLoading(false);
    }
  }

  async function handleCreateVm(e) {
    e.preventDefault();
    setCreateError("");
    setSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        vcpu: Number(vcpu),
        ramGb: Number(ramGb),
        osImageId,
      };
      if (isAdmin && tenantId) payload.tenantId = tenantId;
      const res = await apiRequest("/api/vms", { method: "POST", body: payload });
      notify(
        `Created ${res.vm.name} on ${res.placedOn} using ${res.policyUsed}${res.wokeHost ? " (woke powered-off host)" : ""}.`,
        "success"
      );
      setShowCreateModal(false);
      setName("");
      setAiPrompt("");
      setAiInfo(null);
      await onRefresh();
    } catch (err) {
      setCreateError(err.message);
      notify(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLifecycle(vm, action) {
    setBusyId(vm.vmId);
    try {
      const res = await apiRequest(`/api/vms/${vm.vmId}/${action}`, { method: "POST" });
      if (action === "start" && res.autoMigratedFrom) {
        notify(
          `${vm.name} auto-migrated from full ${res.autoMigratedFrom} -> ${res.targetHostId} and started!`,
          "success"
        );
      } else {
        notify(`VM ${vm.name}: ${action} completed.`, "success");
      }
      await onRefresh();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusyId(null);
    }
  }

  async function handleMigrateSubmit(e) {
    e.preventDefault();
    if (!migrateVm || !targetHostId) return;
    setMigrateError("");
    setBusyId(migrateVm.vmId);
    try {
      await apiRequest(`/api/vms/${migrateVm.vmId}/migrate`, {
        method: "POST",
        body: { targetHostId },
      });
      notify(`Live-migrated ${migrateVm.name} -> ${targetHostId}.`, "success");
      setMigrateVm(null);
      setTargetHostId("");
      await onRefresh();
    } catch (err) {
      setMigrateError(err.message);
      notify(err.message, "error");
    } finally {
      setBusyId(null);
    }
  }

  const visibleVms =
    filterStatus === "ALL" ? vms : vms.filter((v) => v.status === filterStatus);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white">
            Virtual Machines {isAdmin ? "(All Tenants)" : `(${user.tenantName || "My Workspace"})`}
          </h2>
          <p className="text-sm text-slate-400">
            Stopped VMs release CPU & RAM while remaining on their assigned host. Terminated VMs cannot restart.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 focus:outline-none"
          >
            <option value="ALL">All States ({vms.length})</option>
            <option value="Running">Running ({vms.filter((v) => v.status === "Running").length})</option>
            <option value="Stopped">Stopped ({vms.filter((v) => v.status === "Stopped").length})</option>
            <option value="Terminated">Terminated ({vms.filter((v) => v.status === "Terminated").length})</option>
          </select>

          <button
            onClick={() => {
              setCreateError("");
              if (isAdmin && !tenantId && tenants?.length) setTenantId(tenants[0]._id);
              setShowCreateModal(true);
            }}
            className="rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold px-4 py-2 text-xs flex items-center gap-1.5 transition"
          >
            <Plus className="h-4 w-4" /> Create VM
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-950/70 text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
              <tr>
                <th className="px-4 py-3">VM / ID</th>
                <th className="px-4 py-3">Tenant</th>
                <th className="px-4 py-3">Host</th>
                <th className="px-4 py-3">Spec & OS</th>
                <th className="px-4 py-3">Rate/hr</th>
                <th className="px-4 py-3">State</th>
                <th className="px-4 py-3 text-right">Lifecycle Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {visibleVms.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500 text-sm">
                    No virtual machines match this filter. Click <strong>Create VM</strong> to launch one.
                  </td>
                </tr>
              ) : (
                visibleVms.map((vm) => (
                  <tr key={vm.vmId} className="hover:bg-slate-800/40 transition">
                    <td className="px-4 py-3">
                      <div className="font-medium text-white">{vm.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">{vm.vmId}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-300">{vm.tenantName}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 rounded-lg bg-slate-950 border border-slate-700 px-2 py-1 text-xs font-mono text-cyan-300">
                        <Server className="h-3 w-3" /> {vm.hostId}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-xs font-mono text-slate-200">
                        {vm.vcpu} vCPU • {vm.ramGb} GB RAM
                      </div>
                      <div className="text-[11px] text-slate-400">{vm.osImageName}</div>
                    </td>
                    <td className="px-4 py-3 text-xs font-mono text-amber-300">
                      ₹{Number(vm.hourlyRate || 0).toFixed(2)}/hr
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${statusBadge(vm.status)}`}>
                        {vm.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        {vm.status === "Running" && (
                          <>
                            <button
                              disabled={busyId === vm.vmId}
                              onClick={() => handleLifecycle(vm, "stop")}
                              className="rounded-lg border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 px-2.5 py-1 text-xs font-medium flex items-center gap-1"
                              title="Stop VM (frees CPU & RAM, stays on host)"
                            >
                              <Square className="h-3 w-3" /> Stop
                            </button>
                            {isAdmin && (
                              <button
                                disabled={busyId === vm.vmId}
                                onClick={() => {
                                  setMigrateVm(vm);
                                  const other = hosts.find((h) => h.hostId !== vm.hostId);
                                  setTargetHostId(other?.hostId || "");
                                  setMigrateError("");
                                }}
                                className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200 px-2.5 py-1 text-xs font-medium flex items-center gap-1"
                                title="Live migrate to another host"
                              >
                                <ArrowRightLeft className="h-3 w-3" /> Migrate
                              </button>
                            )}
                          </>
                        )}

                        {vm.status === "Stopped" && (
                          <button
                            disabled={busyId === vm.vmId}
                            onClick={() => handleLifecycle(vm, "start")}
                            className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-200 px-2.5 py-1 text-xs font-medium flex items-center gap-1"
                            title="Restart VM (auto-migrates if assigned host is full)"
                          >
                            <Play className="h-3 w-3" /> Start
                          </button>
                        )}

                        {vm.status !== "Terminated" && (
                          <button
                            disabled={busyId === vm.vmId}
                            onClick={() => handleLifecycle(vm, "terminate")}
                            className="rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-200 px-2.5 py-1 text-xs font-medium flex items-center gap-1"
                            title="Terminate VM permanently"
                          >
                            <Trash2 className="h-3 w-3" /> Terminate
                          </button>
                        )}

                        {vm.status === "Terminated" && (
                          <span className="text-xs text-slate-600 italic pr-1">Archived</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create VM Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-lg font-semibold text-white">Launch Virtual Machine</h3>
                <p className="text-xs text-slate-400">
                  Placed automatically using active cluster policy ({hosts.length ? meta?.activePlacementPolicy || "Best-Fit" : "Best-Fit"}).
                </p>
              </div>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Optional AI Plain-English VM Sizer */}
            <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/20 p-3.5 mb-5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-cyan-300 mb-2">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Plain-English VM Sizer (Optional AI Bonus)</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder='e.g. "a Linux machine for a Python lab of 40 students"'
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={handleAiSize}
                  className="rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                >
                  {aiLoading ? "Sizing..." : "Suggest"}
                </button>
              </div>
              {aiInfo && (
                <p className="text-[11px] text-slate-300 mt-2">
                  <span className="text-cyan-300 font-medium">[{aiInfo.source}]</span> {aiInfo.reasoning}
                </p>
              )}
            </div>

            {createError && (
              <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{createError}</span>
              </div>
            )}

            <form onSubmit={handleCreateVm} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">VM Name</label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. python-lab-node"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>

                {isAdmin && (
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Tenant</label>
                    <select
                      value={tenantId}
                      onChange={(e) => setTenantId(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                    >
                      {tenants.map((t) => (
                        <option key={t._id} value={t._id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  OS Image Catalogue ({osImages.length} images)
                </label>
                <select
                  value={osImageId}
                  onChange={(e) => setOsImageId(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                >
                  {osImages.map((img) => (
                    <option key={img.id} value={img.id}>
                      {img.name} ({img.family}) — {img.description}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    vCPU (1 – {meta?.maxVcpuPerVm || 24})
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={meta?.maxVcpuPerVm || 24}
                    required
                    value={vcpu}
                    onChange={(e) => setVcpu(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white font-mono focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    RAM GB (1 – {meta?.maxRamGbPerVm || 32})
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={meta?.maxRamGbPerVm || 32}
                    required
                    value={ramGb}
                    onChange={(e) => setRamGb(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white font-mono focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 text-xs flex items-center justify-between">
                <span className="text-slate-400">Estimated metered rate:</span>
                <span className="font-mono font-semibold text-amber-300">
                  ₹{(vcpu * (meta?.vcpuRatePerHour ?? 3) + ramGb * (meta?.ramGbRatePerHour ?? 0.5)).toFixed(2)} / Running hour
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-xl border border-slate-700 px-4 py-2 text-xs text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold px-4 py-2 text-xs disabled:opacity-50"
                >
                  {submitting ? "Placing VM..." : "Provision & Place VM"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Live Migration Modal */}
      {migrateVm && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold text-white">Live Migrate VM</h3>
              <button onClick={() => setMigrateVm(null)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-slate-400 mb-4">
              Moving <strong className="text-white">{migrateVm.name}</strong> ({migrateVm.vcpu} vCPU, {migrateVm.ramGb} GB RAM) from{" "}
              <span className="font-mono text-cyan-300">{migrateVm.hostId}</span>. Target must have enough free capacity.
            </p>

            {migrateError && (
              <div className="mb-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                {migrateError}
              </div>
            )}

            <form onSubmit={handleMigrateSubmit} className="space-y-4">
              <select
                value={targetHostId}
                onChange={(e) => setTargetHostId(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                {hosts
                  .filter((h) => h.hostId !== migrateVm.hostId)
                  .map((h) => {
                    const fits = h.freeVcpu >= migrateVm.vcpu && h.freeRamGb >= migrateVm.ramGb;
                    return (
                      <option key={h.hostId} value={h.hostId}>
                        {h.name} ({h.status}) — {h.freeVcpu} vCPU / {h.freeRamGb} GB free {fits ? "✓ fits" : "✗ insufficient"}
                      </option>
                    );
                  })}
              </select>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMigrateVm(null)}
                  className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold px-4 py-1.5 text-xs"
                >
                  Execute Live Migration
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
