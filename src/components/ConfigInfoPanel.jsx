import { Settings2, RotateCcw, Code2, ShieldCheck, ExternalLink } from "lucide-react";
import { apiRequest } from "../lib/api.js";
import { useState } from "react";

export default function ConfigInfoPanel({ user, meta, onRefresh, notify }) {
  const isAdmin = user.role === "admin";
  const [resetting, setResetting] = useState(false);

  async function handleResetDemo() {
    if (!confirm("Reset cluster VMs, events, snapshots and ASG back to the default demo state?")) return;
    setResetting(true);
    try {
      await apiRequest("/api/admin/reset-demo", { method: "POST" });
      notify("Cluster reset to default Page 1 demo state.", "success");
      await onRefresh();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setResetting(false);
    }
  }

  const params = [
    ["Physical Hosts", meta?.hostCount ?? 4],
    ["Cores per Host", meta?.physicalCoresPerHost ?? 16],
    ["CPU Overcommit Ratio", `${meta?.cpuOvercommitRatio ?? 1.5}x (${meta?.maxVcpuPerHost ?? 24} vCPU/host)`],
    ["RAM per Host", `${meta?.ramGbPerHost ?? 32} GB (never overcommitted)`],
    ["Default Placement", meta?.defaultPlacementPolicy ?? "Best-Fit"],
    ["vCPU Billing Rate", `₹${meta?.vcpuRatePerHour ?? 3} / vCPU-hour`],
    ["RAM Billing Rate", `₹${Number(meta?.ramGbRatePerHour ?? 0.5).toFixed(2)} / GB-hour`],
    ["Idle Host Power (Bonus)", `${meta?.idleHostPowerWatts ?? 150} W per powered-off host`],
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white">System Parameters, Architecture & API</h2>
          <p className="text-sm text-slate-400">
            All parameters below are loaded dynamically from one single file: <code className="text-cyan-300">server/config/cloudConfig.js</code>.
          </p>
        </div>

        <div className="flex gap-2">
          <a
            href="/health"
            target="_blank"
            rel="noreferrer"
            className="rounded-xl border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200 px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5"
          >
            <ExternalLink className="h-3.5 w-3.5" /> Open /health JSON
          </a>
          {isAdmin && (
            <button
              disabled={resetting}
              onClick={handleResetDemo}
              className="rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-200 px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5"
            >
              <RotateCcw className="h-3.5 w-3.5" /> {resetting ? "Resetting..." : "Reset Demo State"}
            </button>
          )}
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-white mb-3">
            <Settings2 className="h-4 w-4 text-cyan-400" />
            <span>Single-File Cluster Parameters</span>
          </div>
          <div className="divide-y divide-slate-800/80 text-xs">
            {params.map(([k, v]) => (
              <div key={k} className="py-2 flex justify-between gap-2">
                <span className="text-slate-400">{k}</span>
                <span className="font-mono text-white text-right">{v}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-white mb-3">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>Zero-Cost Cloud Stack & Service Models</span>
          </div>
          <div className="space-y-2.5 text-xs">
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
              <div className="font-semibold text-cyan-300">Frontend UI — Vercel Hobby (PaaS / Static CDN)</div>
              <p className="text-slate-400 mt-0.5">React + Vite SPA served globally over HTTPS. No credit card, never sleeps.</p>
            </div>
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
              <div className="font-semibold text-indigo-300">Backend API — Vercel Functions (FaaS / PaaS)</div>
              <p className="text-slate-400 mt-0.5">Stateless Node.js Express router at /api/* and /health. Instant warm scaling.</p>
            </div>
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
              <div className="font-semibold text-emerald-300">Database — MongoDB Atlas Free M0 (DBaaS / PaaS)</div>
              <p className="text-slate-400 mt-0.5">512 MB free forever cluster storing hosts, VMs, tenants, events, ASGs & heatmaps.</p>
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-white mb-3">
          <Code2 className="h-4 w-4 text-amber-400" />
          <span>Core REST API Endpoints</span>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs font-mono">
          {[
            "GET /health",
            "GET /api/meta",
            "POST /api/auth/login",
            "POST /api/auth/register",
            "GET /api/hosts",
            "POST /api/hosts/consolidate",
            "GET /api/hosts/heatmap",
            "GET /api/vms",
            "POST /api/vms",
            "POST /api/vms/:id/stop",
            "POST /api/vms/:id/start",
            "POST /api/vms/:id/terminate",
            "POST /api/vms/:id/migrate",
            "GET /api/billing/me",
            "PATCH /api/admin/settings",
            "GET /api/admin/events",
            "POST /api/admin/asg/:id/evaluate",
            "POST /api/ai/recommend-vm",
          ].map((ep) => (
            <div key={ep} className="rounded-lg bg-slate-950/70 border border-slate-800 px-3 py-1.5 text-slate-300">
              {ep}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
