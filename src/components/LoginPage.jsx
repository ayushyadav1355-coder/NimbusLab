import { useState } from "react";
import { Cloud, ShieldCheck, Server, Zap, ArrowRight, UserPlus, LogIn } from "lucide-react";
import { apiRequest, setToken } from "../lib/api.js";

const DEMO_ACCOUNTS = [
  {
    label: "Cluster Admin",
    role: "Sees all hosts, VMs, bills, policy, live migration & consolidation",
    email: "admin@nimbuslab.local",
    password: "Admin@123",
    badge: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
  },
  {
    label: "ABES AI Club",
    role: "Isolated tenant — sees only ABES AI Club VMs & bill",
    email: "ai-club@abes.local",
    password: "Tenant@123",
    badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  },
  {
    label: "CSE Python Lab",
    role: "Isolated tenant — includes 1 Running & 1 Stopped VM",
    email: "python-lab@abes.local",
    password: "Tenant@123",
    badge: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  },
];

export default function LoginPage({ onLogin, meta }) {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("admin@nimbuslab.local");
  const [password, setPassword] = useState("Admin@123");
  const [name, setName] = useState("");
  const [tenantName, setTenantName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const body =
        mode === "login"
          ? { email, password }
          : { name, tenantName, email, password };
      const data = await apiRequest(endpoint, { method: "POST", body });
      setToken(data.token);
      onLogin(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function fillDemo(acc) {
    setMode("login");
    setEmail(acc.email);
    setPassword(acc.password);
    setError("");
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 lg:p-8">
      <div className="w-full max-w-5xl grid lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Brand Showcase */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-800 bg-slate-900/70 p-7 lg:p-9 flex flex-col justify-between backdrop-blur">
          <div>
            <div className="flex items-center gap-3 mb-6">
              <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center shadow-lg shadow-cyan-950/60">
                <Cloud className="h-6 w-6 text-slate-950" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-white">NimbusLab</h1>
                <p className="text-xs text-cyan-300 font-medium tracking-wide uppercase">
                  Mini IaaS Console • 25VA302 Cloud Hackathon
                </p>
              </div>
            </div>

            <h2 className="text-3xl font-semibold text-white leading-tight mb-3">
              Virtualize, isolate, migrate, and meter cloud labs on zero cost.
            </h2>
            <p className="text-slate-400 text-sm leading-relaxed mb-7">
              Simulated multi-tenant IaaS hypervisor console deployed on serverless PaaS with persistent MongoDB Atlas state. Supports live migration, Best-Fit / First-Fit scheduling, event-log billing, server consolidation, and auto-scaling.
            </p>

            <div className="grid grid-cols-2 gap-3 text-xs mb-7">
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <Server className="h-4 w-4 text-cyan-400 mb-1.5" />
                <div className="text-slate-200 font-semibold">
                  {meta?.hostCount || 4} Physical Hosts
                </div>
                <div className="text-slate-400">
                  {meta?.physicalCoresPerHost || 16} cores • {meta?.cpuOvercommitRatio || 1.5}x overcommit ({meta?.maxVcpuPerHost || 24} vCPU)
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <Zap className="h-4 w-4 text-amber-400 mb-1.5" />
                <div className="text-slate-200 font-semibold">Measured Service</div>
                <div className="text-slate-400">
                  ₹{meta?.vcpuRatePerHour ?? 3}/vCPU-hr • ₹{Number(meta?.ramGbRatePerHour ?? 0.5).toFixed(2)}/GB-hr
                </div>
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-slate-300 mb-2.5">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <span>Quick-fill evaluator demo accounts (click to load)</span>
            </div>
            <div className="space-y-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => fillDemo(acc)}
                  className="w-full text-left rounded-xl border border-slate-800 hover:border-cyan-500/40 bg-slate-950/50 hover:bg-slate-900 px-3.5 py-2.5 transition flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white">{acc.label}</span>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full border ${acc.badge}`}>
                        {acc.email}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 truncate mt-0.5">{acc.role}</p>
                  </div>
                  <ArrowRight className="h-4 w-4 text-slate-500 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Auth Form */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-800 bg-slate-900/90 p-7 lg:p-9 flex flex-col justify-center">
          <div className="flex rounded-xl bg-slate-950 p-1 border border-slate-800 mb-6">
            <button
              type="button"
              onClick={() => { setMode("login"); setError(""); }}
              className={`flex-1 py-2 text-sm font-medium rounded-lg flex items-center justify-center gap-2 transition ${
                mode === "login"
                  ? "bg-cyan-500 text-slate-950 shadow"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <LogIn className="h-4 w-4" /> Sign In
            </button>
            <button
              type="button"
              onClick={() => { setMode("register"); setError(""); setEmail(""); setPassword(""); }}
              className={`flex-1 py-2 text-sm font-medium rounded-lg flex items-center justify-center gap-2 transition ${
                mode === "register"
                  ? "bg-cyan-500 text-slate-950 shadow"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <UserPlus className="h-4 w-4" /> New Tenant Signup
            </button>
          </div>

          <h3 className="text-xl font-semibold text-white mb-1">
            {mode === "login" ? "Sign in to NimbusLab Console" : "Create an Isolated Tenant Workspace"}
          </h3>
          <p className="text-xs text-slate-400 mb-5">
            {mode === "login"
              ? "Access your tenant VMs and event-log billing, or sign in as Admin for cluster control."
              : "Every new tenant gets complete data isolation across VMs, event logs, and billing."}
          </p>

          {error && (
            <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Your Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Ayush Yadav"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Club / Department / Tenant Name
                  </label>
                  <input
                    type="text"
                    required
                    value={tenantName}
                    onChange={(e) => setTenantName(e.target.value)}
                    placeholder="e.g. CyberSec Club"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@abes.local"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-semibold py-2.5 text-sm transition shadow-lg shadow-cyan-950/50 disabled:opacity-60"
            >
              {loading
                ? "Connecting to NimbusLab API..."
                : mode === "login"
                ? "Open Console"
                : "Create Tenant & Enter Console"}
            </button>
          </form>

          <p className="text-[11px] text-slate-500 mt-5 text-center">
            Stateless Express API on Vercel Serverless Functions • Persistent data on MongoDB Atlas
          </p>
        </div>
      </div>
    </div>
  );
}
