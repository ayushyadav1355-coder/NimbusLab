import { Receipt, Clock, CheckCircle2, PauseCircle } from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { formatCurrency, formatDuration, formatTime } from "../lib/api.js";

export default function BillingPanel({ billing }) {
  if (!billing) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-slate-400 text-sm">
        Loading event-log metering report...
      </div>
    );
  }

  const tenants = billing.tenants || [];
  const chartData = tenants.map((t) => ({
    name: t.tenantName,
    CPU: t.cpuCost,
    RAM: t.ramCost,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-white">Event-Log Metering & Billing</h2>
          <p className="text-sm text-slate-400">
            Strictly calculated from every <span className="text-cyan-300 font-mono">START → STOP/TERMINATE</span> Running interval in MongoDB EventLog — never time since creation.
          </p>
        </div>
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-right">
          <div className="text-[11px] uppercase tracking-wide text-amber-300">Total Accrued Bill</div>
          <div className="text-2xl font-bold text-white font-mono">
            {formatCurrency(billing.grandTotal)}
          </div>
        </div>
      </div>

      {/* Rate Card + Chart */}
      <div className="grid lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-white mb-3">
              <Receipt className="h-4 w-4 text-cyan-400" />
              <span>Active Rate Card (Page 1 Parameters)</span>
            </div>
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5">
                <span className="text-slate-400">vCPU Usage</span>
                <span className="font-mono font-semibold text-cyan-300">
                  ₹{Number(billing.rates?.vcpuPerHour ?? 3).toFixed(2)} / vCPU-hour
                </span>
              </div>
              <div className="flex justify-between rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5">
                <span className="text-slate-400">RAM Usage</span>
                <span className="font-mono font-semibold text-indigo-300">
                  ₹{Number(billing.rates?.ramGbPerHour ?? 0.5).toFixed(2)} / GB-hour
                </span>
              </div>
            </div>
          </div>
          <p className="text-xs text-slate-500 mt-4">
            Formula per Running window: <span className="font-mono text-slate-300">(durationHrs × vCPU × ₹3) + (durationHrs × RAM_GB × ₹0.50)</span>. Stopped intervals incur ₹0.
          </p>
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
          <div className="text-sm font-semibold text-white mb-3">Cost Split by Tenant (CPU vs RAM)</div>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} />
                <YAxis stroke="#94a3b8" fontSize={12} />
                <Tooltip
                  contentStyle={{ backgroundColor: "#0f172a", border: "1px solid #334155", borderRadius: 10, fontSize: 12 }}
                  formatter={(value) => `₹${Number(value).toFixed(2)}`}
                />
                <Bar dataKey="CPU" stackId="a" fill="#22d3ee" radius={[0, 0, 4, 4]} />
                <Bar dataKey="RAM" stackId="a" fill="#818cf8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Per-Tenant Detailed Breakdown */}
      <div className="space-y-4">
        {tenants.map((t) => (
          <div key={t.tenantId} className="rounded-2xl border border-slate-800 bg-slate-900/75 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-950/50">
              <div>
                <h3 className="text-base font-semibold text-white">{t.tenantName}</h3>
                <p className="text-xs text-slate-400">
                  {t.vmCount} VM(s) • {t.totalVcpuHours} vCPU-hrs • {t.totalRamGbHours} GB-hrs
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs font-mono">
                <span className="text-cyan-300">CPU: {formatCurrency(t.cpuCost)}</span>
                <span className="text-indigo-300">RAM: {formatCurrency(t.ramCost)}</span>
                <span className="text-base font-bold text-white">{formatCurrency(t.totalCost)}</span>
              </div>
            </div>

            <div className="divide-y divide-slate-800/70">
              {t.vms.length === 0 ? (
                <div className="px-5 py-4 text-xs text-slate-500">No VMs launched by this tenant yet.</div>
              ) : (
                t.vms.map((vm) => (
                  <div key={vm.vmId} className="p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-medium text-white text-sm">{vm.vmName}</span>{" "}
                        <span className="font-mono text-[11px] text-slate-500">({vm.vmId})</span>
                        <div className="text-xs text-slate-400 mt-0.5">
                          {vm.vcpu} vCPU • {vm.ramGb} GB • Status:{" "}
                          <span className="text-slate-200">{vm.status}</span> • Billed:{" "}
                          <span className="font-mono text-cyan-300">{formatDuration(vm.totalRunningSec)}</span>{" "}
                          <span className="text-slate-500">
                            (Age since creation: {vm.ageSinceCreationHours.toFixed(2)}h)
                          </span>
                        </div>
                      </div>
                      <div className="font-mono text-sm font-semibold text-amber-300">
                        {formatCurrency(vm.totalCost)}
                      </div>
                    </div>

                    {/* Event-log intervals */}
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
                      {vm.intervals.map((iv, idx) => (
                        <div
                          key={idx}
                          className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-[11px]"
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="flex items-center gap-1 font-medium text-slate-300">
                              {iv.ongoing ? (
                                <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                              ) : (
                                <PauseCircle className="h-3 w-3 text-amber-400" />
                              )}
                              Window #{idx + 1} {iv.ongoing ? "(Active)" : "(Closed)"}
                            </span>
                            <span className="font-mono text-cyan-300">{formatCurrency(iv.totalCost)}</span>
                          </div>
                          <div className="font-mono text-slate-400 flex items-center gap-1">
                            <Clock className="h-3 w-3 shrink-0" />
                            <span>{formatTime(iv.start)} → {iv.ongoing ? "Now" : formatTime(iv.end)}</span>
                          </div>
                          <div className="text-slate-500 mt-0.5 font-mono">
                            {formatDuration(iv.durationSec)} ({iv.durationHours.toFixed(3)} hrs)
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
