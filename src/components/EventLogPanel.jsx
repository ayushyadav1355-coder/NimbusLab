import { useState } from "react";
import { ScrollText } from "lucide-react";
import { formatTime } from "../lib/api.js";

function typeStyle(type) {
  if (type === "VM_REJECTED") return "bg-rose-500/15 text-rose-300 border-rose-500/30";
  if (type.includes("MIGRATE")) return "bg-cyan-500/15 text-cyan-300 border-cyan-500/30";
  if (type.includes("POWER")) return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
  if (type.includes("AUTOSCALE")) return "bg-violet-500/15 text-violet-300 border-violet-500/30";
  if (type === "VM_TERMINATED") return "bg-rose-500/10 text-rose-200 border-rose-500/20";
  if (type === "VM_STOPPED") return "bg-amber-500/15 text-amber-200 border-amber-500/30";
  return "bg-slate-800 text-slate-200 border-slate-700";
}

export default function EventLogPanel({ events }) {
  const [filterType, setFilterType] = useState("ALL");
  const types = ["ALL", ...new Set(events.map((e) => e.type))];
  const shown = filterType === "ALL" ? events : events.filter((e) => e.type === filterType);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white">Immutable Cloud Event Log</h2>
          <p className="text-sm text-slate-400">
            Auditable record of VM lifecycles, live migrations, rejections, consolidation actions, and policy switches.
          </p>
        </div>

        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"
        >
          {types.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 overflow-hidden">
        <div className="divide-y divide-slate-800/80 max-h-[600px] overflow-y-auto">
          {shown.length === 0 ? (
            <div className="p-8 text-center text-slate-500 text-sm flex flex-col items-center gap-2">
              <ScrollText className="h-6 w-6 opacity-50" />
              No events recorded yet.
            </div>
          ) : (
            shown.map((ev) => (
              <div key={ev._id} className="px-4 py-3 flex flex-wrap items-start justify-between gap-2 hover:bg-slate-800/30">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full border ${typeStyle(ev.type)}`}>
                      {ev.type}
                    </span>
                    {ev.vmName && <span className="text-xs font-medium text-white">{ev.vmName}</span>}
                    {ev.tenantName && <span className="text-[11px] text-slate-400">• {ev.tenantName}</span>}
                  </div>
                  <p className="text-xs text-slate-300">{ev.message}</p>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono text-[11px] text-slate-400">{formatTime(ev.timestamp)}</div>
                  <div className="text-[10px] text-slate-500">{ev.actorEmail}</div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
