import { Camera } from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";
import { apiRequest } from "../lib/api.js";
import { useState } from "react";

function cellClass(pct, status) {
  if (status === "powered_off") return "bg-slate-900 border-slate-800 text-slate-500";
  if (pct >= 85) return "bg-rose-500/80 border-rose-400/50 text-white";
  if (pct >= 65) return "bg-amber-500/75 border-amber-400/50 text-slate-950";
  if (pct >= 35) return "bg-cyan-500/65 border-cyan-400/40 text-slate-950";
  if (pct > 0) return "bg-emerald-500/40 border-emerald-400/30 text-emerald-100";
  return "bg-slate-800/70 border-slate-700/60 text-slate-400";
}

const HOST_COLORS = {
  "host-1": "#22d3ee",
  "host-2": "#818cf8",
  "host-3": "#34d399",
  "host-4": "#fbbf24",
};

export default function HeatmapPanel({ heatmap, onRefresh, notify }) {
  const [metric, setMetric] = useState("ramPct");
  const [saving, setSaving] = useState(false);

  const buckets = heatmap?.buckets || [];
  const hostIds = heatmap?.hostIds || ["host-1", "host-2", "host-3", "host-4"];

  async function captureNow() {
    setSaving(true);
    try {
      await apiRequest("/api/hosts/snapshot", { method: "POST", body: {} });
      notify("Captured live utilization snapshot to MongoDB.", "success");
      await onRefresh();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setSaving(false);
    }
  }

  const lineData = buckets.map((b) => {
    const row = { label: b.label };
    for (const hid of hostIds) {
      row[hid] = b.hosts[hid]?.[metric] ?? 0;
    }
    return row;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white">Host Utilisation Heatmap Over Time</h2>
          <p className="text-sm text-slate-400">
            Persisted snapshots recorded in MongoDB on every VM create, stop, start, migration, consolidation, and manual capture.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-slate-700 bg-slate-900 p-1 text-xs">
            <button
              onClick={() => setMetric("ramPct")}
              className={`px-3 py-1 rounded-lg font-medium ${
                metric === "ramPct" ? "bg-indigo-500 text-white" : "text-slate-400"
              }`}
            >
              RAM %
            </button>
            <button
              onClick={() => setMetric("cpuPct")}
              className={`px-3 py-1 rounded-lg font-medium ${
                metric === "cpuPct" ? "bg-cyan-500 text-slate-950" : "text-slate-400"
              }`}
            >
              vCPU %
            </button>
          </div>
          <button
            disabled={saving}
            onClick={captureNow}
            className="rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold px-3.5 py-2 text-xs flex items-center gap-1.5"
          >
            <Camera className="h-4 w-4" /> Capture Snapshot
          </button>
        </div>
      </div>

      {/* Heatmap Grid */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 overflow-x-auto">
        <div className="flex items-center justify-between mb-3 text-xs text-slate-400">
          <span>Matrix ({metric === "ramPct" ? "RAM Utilization %" : "vCPU Utilization %"})</span>
          <div className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded bg-slate-800 border border-slate-700" /> 0%
            <span className="inline-block h-3 w-3 rounded bg-emerald-500/40" /> 1–34%
            <span className="inline-block h-3 w-3 rounded bg-cyan-500/65" /> 35–64%
            <span className="inline-block h-3 w-3 rounded bg-amber-500/75" /> 65–84%
            <span className="inline-block h-3 w-3 rounded bg-rose-500/80" /> 85%+
          </div>
        </div>

        <table className="w-full border-separate border-spacing-1.5 text-xs">
          <thead>
            <tr>
              <th className="text-left text-slate-400 font-medium px-2 py-1 w-28">Host</th>
              {buckets.map((b) => (
                <th key={b.batchId} className="text-center text-slate-400 font-mono font-normal px-1">
                  {b.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {hostIds.map((hid) => (
              <tr key={hid}>
                <td className="font-mono font-semibold text-slate-200 px-2 py-2 whitespace-nowrap">
                  {hid.toUpperCase()}
                </td>
                {buckets.map((b) => {
                  const cell = b.hosts[hid];
                  const val = cell ? Math.round(cell[metric]) : 0;
                  const status = cell?.hostStatus || "online";
                  return (
                    <td
                      key={b.batchId + hid}
                      title={`${hid} @ ${b.label}: ${val}% (${status})`}
                      className={`rounded-lg border text-center font-mono font-semibold py-3 min-w-[54px] transition ${cellClass(
                        val,
                        status
                      )}`}
                    >
                      {status === "powered_off" ? "OFF" : `${val}%`}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Trend Line Chart */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
        <div className="text-sm font-semibold text-white mb-3">
          {metric === "ramPct" ? "RAM Utilization Trend (%)" : "vCPU Utilization Trend (%)"}
        </div>
        <div className="h-60">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={lineData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="label" stroke="#94a3b8" fontSize={12} />
              <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={12} />
              <Tooltip
                contentStyle={{ backgroundColor: "#0f172a", border: "1px solid #334155", borderRadius: 10, fontSize: 12 }}
                formatter={(v) => `${v}%`}
              />
              <Legend />
              {hostIds.map((hid) => (
                <Line
                  key={hid}
                  type="monotone"
                  dataKey={hid}
                  stroke={HOST_COLORS[hid] || "#94a3b8"}
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
