import { useEffect, useState, useCallback } from "react";
import {
  Cloud,
  Server,
  MonitorSmartphone,
  Receipt,
  Gauge,
  Flame,
  ScrollText,
  Settings2,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Info,
} from "lucide-react";
import { apiRequest, getToken, setToken } from "./lib/api.js";
import LoginPage from "./components/LoginPage.jsx";
import HostDashboard from "./components/HostDashboard.jsx";
import VMPanel from "./components/VMPanel.jsx";
import BillingPanel from "./components/BillingPanel.jsx";
import AutoScalePanel from "./components/AutoScalePanel.jsx";
import HeatmapPanel from "./components/HeatmapPanel.jsx";
import EventLogPanel from "./components/EventLogPanel.jsx";
import ConfigInfoPanel from "./components/ConfigInfoPanel.jsx";

const TABS = [
  { id: "hosts", label: "Hosts", icon: Server },
  { id: "vms", label: "Virtual Machines", icon: MonitorSmartphone },
  { id: "billing", label: "Billing", icon: Receipt },
  { id: "asg", label: "Auto-Scaling", icon: Gauge },
  { id: "heatmap", label: "Heatmap", icon: Flame },
  { id: "events", label: "Event Log", icon: ScrollText },
  { id: "config", label: "Config & API", icon: Settings2 },
];

export default function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [activeTab, setActiveTab] = useState("hosts");
  const [showCreateModal, setShowCreateModal] = useState(false);

  const [meta, setMeta] = useState(null);
  const [hosts, setHosts] = useState([]);
  const [summary, setSummary] = useState(null);
  const [vms, setVms] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [billing, setBilling] = useState(null);
  const [asgGroups, setAsgGroups] = useState([]);
  const [heatmap, setHeatmap] = useState(null);
  const [events, setEvents] = useState([]);
  const [toast, setToast] = useState(null);

  const notify = useCallback((message, type = "info") => {
    setToast({ message, type, id: Date.now() });
    setTimeout(() => {
      setToast((prev) => (prev && Date.now() - prev.id >= 4800 ? null : prev));
    }, 5000);
  }, []);

  const refreshAll = useCallback(async (currentUser) => {
    const u = currentUser || user;
    if (!u) return;
    try {
      const reqs = [
        apiRequest("/api/meta"),
        apiRequest("/api/hosts"),
        apiRequest("/api/vms"),
        apiRequest("/api/billing/me"),
        apiRequest("/api/admin/asg"),
        apiRequest("/api/hosts/heatmap"),
        apiRequest("/api/admin/events?limit=120"),
      ];
      if (u.role === "admin") {
        reqs.push(apiRequest("/api/admin/tenants"));
      }
      const results = await Promise.all(reqs);
      setMeta(results[0]);
      setHosts(results[1].hosts || []);
      setSummary(results[1].summary || null);
      setVms(results[2].vms || []);
      setBilling(results[3]);
      setAsgGroups(results[4].groups || []);
      setHeatmap(results[5]);
      setEvents(results[6].events || []);
      if (u.role === "admin" && results[7]) {
        setTenants(results[7].tenants || []);
      } else {
        setTenants([]);
      }
    } catch (err) {
      if (err.status === 401) {
        setToken(null);
        setUser(null);
      } else {
        notify(err.message, "error");
      }
    }
  }, [user, notify]);

  useEffect(() => {
    async function bootstrap() {
      try {
        const m = await apiRequest("/api/meta").catch(() => null);
        if (m) setMeta(m);
        if (getToken()) {
          const data = await apiRequest("/api/auth/me");
          setUser(data.user);
          await refreshAll(data.user);
        }
      } catch {
        setToken(null);
        setUser(null);
      } finally {
        setBooting(false);
      }
    }
    bootstrap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleLogin(loggedInUser) {
    setUser(loggedInUser);
    setActiveTab("hosts");
    await refreshAll(loggedInUser);
    notify(`Welcome, ${loggedInUser.name}!`, "success");
  }

  function handleLogout() {
    setToken(null);
    setUser(null);
    setHosts([]);
    setVms([]);
    setBilling(null);
  }

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-400 text-sm">
        Initializing NimbusLab Console...
      </div>
    );
  }

  if (!user) {
    return <LoginPage onLogin={handleLogin} meta={meta} />;
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 lg:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center">
              <Cloud className="h-5 w-5 text-slate-950" />
            </div>
            <div>
              <div className="font-bold text-white leading-none">NimbusLab</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                IaaS Console • {summary?.placementPolicy || "Best-Fit"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:block text-right">
              <div className="text-xs font-semibold text-white">{user.name}</div>
              <div className="text-[11px] text-cyan-300">
                {user.role === "admin" ? "ADMIN • All Tenants" : `TENANT • ${user.tenantName || "Isolated"}`}
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-300 px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 transition"
            >
              <LogOut className="h-3.5 w-3.5" /> Logout
            </button>
          </div>
        </div>

        {/* Tab Strip */}
        <nav className="max-w-7xl mx-auto px-4 lg:px-6 flex gap-1 overflow-x-auto pb-0">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`px-3.5 py-2.5 text-xs font-medium flex items-center gap-1.5 border-b-2 whitespace-nowrap transition ${
                  active
                    ? "border-cyan-400 text-cyan-300"
                    : "border-transparent text-slate-400 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 lg:px-6 py-6">
        {activeTab === "hosts" && (
          <HostDashboard
            user={user}
            hosts={hosts}
            summary={summary}
            onRefresh={() => refreshAll()}
            notify={notify}
            onOpenCreateVm={() => {
              setActiveTab("vms");
              setShowCreateModal(true);
            }}
          />
        )}

        {activeTab === "vms" && (
          <VMPanel
            user={user}
            vms={vms}
            hosts={hosts}
            tenants={tenants}
            meta={meta}
            onRefresh={() => refreshAll()}
            notify={notify}
            showCreateModal={showCreateModal}
            setShowCreateModal={setShowCreateModal}
          />
        )}

        {activeTab === "billing" && <BillingPanel billing={billing} />}

        {activeTab === "asg" && (
          <AutoScalePanel
            user={user}
            groups={asgGroups}
            tenants={tenants}
            meta={meta}
            onRefresh={() => refreshAll()}
            notify={notify}
          />
        )}

        {activeTab === "heatmap" && (
          <HeatmapPanel heatmap={heatmap} onRefresh={() => refreshAll()} notify={notify} />
        )}

        {activeTab === "events" && <EventLogPanel events={events} />}

        {activeTab === "config" && (
          <ConfigInfoPanel user={user} meta={meta} onRefresh={() => refreshAll()} notify={notify} />
        )}
      </main>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 max-w-md rounded-xl border px-4 py-3 text-xs shadow-2xl flex items-start gap-2.5 backdrop-blur ${
            toast.type === "error"
              ? "border-rose-500/50 bg-rose-950/90 text-rose-100"
              : toast.type === "success"
              ? "border-emerald-500/50 bg-emerald-950/90 text-emerald-100"
              : "border-cyan-500/50 bg-slate-900/95 text-slate-100"
          }`}
        >
          {toast.type === "error" ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
          ) : toast.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
          ) : (
            <Info className="h-4 w-4 shrink-0 text-cyan-400 mt-0.5" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
