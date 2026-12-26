import { useState } from "react";
import { Gauge, PlayCircle, Plus, Trash2, Server } from "lucide-react";
import { apiRequest } from "../lib/api.js";

export default function AutoScalePanel({ user, groups, tenants, meta, onRefresh, notify }) {
  const isAdmin = user.role === "admin";
  const [cpuDrafts, setCpuDrafts] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [showAdd, setShowAdd] = useState(false);

  const [form, setForm] = useState({
    name: "web-lab-asg",
    tenantId: tenants?.[0]?._id || "",
    templateVcpu: 2,
    templateRamGb: 4,
    templateOsImageId: meta?.osImages?.[0]?.id || "ubuntu-24-04",
    minInstances: 1,
    maxInstances: 4,
    cpuThreshold: 75,
    scaleDownThreshold: 30,
  });

  async function evaluateGroup(g) {
    setBusyId(g._id);
    const simulatedAvgCpu = cpuDrafts[g._id] !== undefined ? Number(cpuDrafts[g._id]) : g.simulatedAvgCpu;
    try {
      const res = await apiRequest(`/api/admin/asg/${g._id}/evaluate`, {
        method: "POST",
        body: { simulatedAvgCpu },
      });
      notify(res.message, res.action === "SCALED_UP" || res.action === "SCALED_DOWN" ? "success" : "info");
      await onRefresh();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreate(e) {
    e.preventDefault();
    try {
      await apiRequest("/api/admin/asg", {
        method: "POST",
        body: {
          ...form,
          tenantId: form.tenantId || tenants?.[0]?._id,
        },
      });
      notify(`Created Auto-Scaling Group "${form.name}".`, "success");
      setShowAdd(false);
      await onRefresh();
    } catch (err) {
      notify(err.message, "error");
    }
  }

  async function handleDelete(id) {
    try {
      await apiRequest(`/api/admin/asg/${id}`, { method: "DELETE" });
      notify("Auto-scaling group removed.", "info");
      await onRefresh();
    } catch (err) {
      notify(err.message, "error");
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white">Auto-Scaling Groups (Elasticity Bonus)</h2>
          <p className="text-sm text-slate-400">
            Adjust simulated average CPU load and evaluate — automatically provisions or terminates VMs from a launch template.
          </p>
        </div>
        {isAdmin && (
          <button
            onClick={() => setShowAdd(!showAdd)}
            className="rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold px-3.5 py-2 text-xs flex items-center gap-1.5"
          >
            <Plus className="h-4 w-4" /> New ASG
          </button>
        )}
      </div>

      {showAdd && isAdmin && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-slate-700 bg-slate-900 p-5 grid sm:grid-cols-3 gap-3 text-xs"
        >
          <input
            required
            placeholder="Group name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
          />
          <select
            value={form.tenantId || tenants?.[0]?._id || ""}
            onChange={(e) => setForm({ ...form, tenantId: e.target.value })}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
          >
            {tenants.map((t) => (
              <option key={t._id} value={t._id}>{t.name}</option>
            ))}
          </select>
          <select
            value={form.templateOsImageId}
            onChange={(e) => setForm({ ...form, templateOsImageId: e.target.value })}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
          >
            {(meta?.osImages || []).map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            max={24}
            value={form.templateVcpu}
            onChange={(e) => setForm({ ...form, templateVcpu: Number(e.target.value) })}
            placeholder="vCPU"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
          />
          <input
            type="number"
            min={1}
            max={32}
            value={form.templateRamGb}
            onChange={(e) => setForm({ ...form, templateRamGb: Number(e.target.value) })}
            placeholder="RAM GB"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
          />
          <div className="flex gap-2">
            <input
              type="number"
              min={1}
              max={10}
              value={form.maxInstances}
              onChange={(e) => setForm({ ...form, maxInstances: Number(e.target.value) })}
              placeholder="Max"
              className="w-1/2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            />
            <input
              type="number"
              min={20}
              max={100}
              value={form.cpuThreshold}
              onChange={(e) => setForm({ ...form, cpuThreshold: Number(e.target.value) })}
              placeholder="CPU %"
              className="w-1/2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            />
          </div>
          <div className="sm:col-span-3 flex justify-end gap-2">
            <button type="button" onClick={() => setShowAdd(false)} className="px-3 py-1.5 text-slate-400">
              Cancel
            </button>
            <button type="submit" className="rounded-lg bg-cyan-500 text-slate-950 font-semibold px-4 py-1.5">
              Create Group
            </button>
          </div>
        </form>
      )}

      <div className="grid md:grid-cols-2 gap-4">
        {groups.length === 0 ? (
          <div className="md:col-span-2 rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-slate-500 text-sm">
            No auto-scaling groups configured for this view.
          </div>
        ) : (
          groups.map((g) => {
            const draftCpu = cpuDrafts[g._id] !== undefined ? cpuDrafts[g._id] : g.simulatedAvgCpu;
            const hot = draftCpu >= g.cpuThreshold;
            const cold = draftCpu <= g.scaleDownThreshold;
            return (
              <div key={g._id} className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Gauge className="h-5 w-5 text-cyan-400" />
                      <h3 className="text-base font-semibold text-white">{g.name}</h3>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Tenant: {g.tenantName} • Template: {g.templateVcpu} vCPU / {g.templateRamGb} GB ({g.templateOsImageName})
                    </p>
                  </div>
                  {isAdmin && (
                    <button
                      onClick={() => handleDelete(g._id)}
                      className="text-slate-500 hover:text-rose-400 p-1"
                      title="Delete ASG"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs text-center">
                  <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5">
                    <div className="text-slate-400">Instances</div>
                    <div className="text-lg font-bold text-white font-mono">
                      {g.currentInstances} / {g.maxInstances}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5">
                    <div className="text-slate-400">Scale UP ≥</div>
                    <div className="text-lg font-bold text-rose-300 font-mono">{g.cpuThreshold}%</div>
                  </div>
                  <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5">
                    <div className="text-slate-400">Scale DN ≤</div>
                    <div className="text-lg font-bold text-cyan-300 font-mono">{g.scaleDownThreshold}%</div>
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-slate-300 font-medium">Simulated Average Group CPU</span>
                    <span
                      className={`font-mono font-bold ${
                        hot ? "text-rose-400" : cold ? "text-cyan-400" : "text-emerald-300"
                      }`}
                    >
                      {draftCpu}% {hot ? "(Scale UP!)" : cold ? "(Scale DOWN!)" : "(Healthy)"}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={draftCpu}
                    disabled={!isAdmin}
                    onChange={(e) => setCpuDrafts({ ...cpuDrafts, [g._id]: Number(e.target.value) })}
                    className="w-full accent-cyan-400"
                  />
                </div>

                <div className="rounded-xl bg-slate-950/70 border border-slate-800 px-3 py-2 text-xs text-slate-300">
                  <span className="text-slate-500">Last decision:</span> {g.lastAction}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {g.members?.map((m) => (
                    <span
                      key={m.vmId}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-200 font-mono"
                    >
                      <Server className="h-3 w-3" /> {m.name} ({m.hostId})
                    </span>
                  ))}
                </div>

                {isAdmin && (
                  <button
                    disabled={busyId === g._id}
                    onClick={() => evaluateGroup(g)}
                    className="w-full rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold py-2 text-xs flex items-center justify-center gap-1.5 transition disabled:opacity-50"
                  >
                    <PlayCircle className="h-4 w-4" />
                    {busyId === g._id ? "Evaluating..." : "Evaluate Auto-Scaling Policy"}
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
