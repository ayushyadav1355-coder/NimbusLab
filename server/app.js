import express from "express";
import cors from "cors";
import { connectDB, getDbStatus } from "./config/db.js";
import { ensureSeeded } from "./services/seed.js";
import { CLOUD_CONFIG } from "./config/cloudConfig.js";
import metaRoutes from "./routes/meta.js";
import authRoutes from "./routes/auth.js";
import hostRoutes from "./routes/hosts.js";
import vmRoutes from "./routes/vms.js";
import billingRoutes from "./routes/billing.js";
import adminRoutes from "./routes/admin.js";
import aiRoutes from "./routes/ai.js";

const app = express();

app.use(cors());
app.use(express.json({ limit: "1mb" }));

// Mandatory hackathon health endpoint (works fast without blocking on DB cold starts)
app.get(["/health", "/api/health"], (req, res) => {
  const rawCommit =
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.RENDER_GIT_COMMIT ||
    process.env.GIT_COMMIT_SHA ||
    "local-dev";

  res.status(200).json({
    roll_no: process.env.ROLL_NO || "SET_ROLL_NO_IN_ENV",
    problem: CLOUD_CONFIG.problemNumber,
    commit: String(rawCommit).slice(0, 7),
    status: "ok",
    db_status: getDbStatus(),
  });
});

// Connect & ensure idempotent initial seed before any API route needing MongoDB
async function ensureDatabaseReady(req, res, next) {
  try {
    await connectDB();
    await ensureSeeded();
    next();
  } catch (err) {
    next(err);
  }
}

app.use("/api/meta", metaRoutes);
app.use("/api/auth", ensureDatabaseReady, authRoutes);
app.use("/api/hosts", ensureDatabaseReady, hostRoutes);
app.use("/api/vms", ensureDatabaseReady, vmRoutes);
app.use("/api/billing", ensureDatabaseReady, billingRoutes);
app.use("/api/admin", ensureDatabaseReady, adminRoutes);
app.use("/api/ai", ensureDatabaseReady, aiRoutes);

// Friendly API root check
app.get("/api", (req, res) => {
  res.json({
    name: CLOUD_CONFIG.projectName,
    problem: CLOUD_CONFIG.problemNumber,
    course: CLOUD_CONFIG.courseCode,
    endpoints: [
      "GET /health",
      "GET /api/meta",
      "POST /api/auth/register",
      "POST /api/auth/login",
      "GET /api/auth/me",
      "GET /api/hosts",
      "GET /api/hosts/heatmap",
      "POST /api/hosts/snapshot",
      "POST /api/hosts/consolidate",
      "GET /api/vms",
      "POST /api/vms",
      "POST /api/vms/:id/stop",
      "POST /api/vms/:id/start",
      "POST /api/vms/:id/terminate",
      "POST /api/vms/:id/migrate",
      "GET /api/billing/me",
      "GET /api/billing/summary",
      "GET /api/admin/settings",
      "PATCH /api/admin/settings",
      "GET /api/admin/events",
      "GET /api/admin/asg",
      "POST /api/admin/asg/:id/evaluate",
      "POST /api/ai/recommend-vm",
    ],
  });
});

// 404 handler for unknown API routes
app.use("/api", (req, res) => {
  res.status(404).json({ error: `API route not found: ${req.method} ${req.originalUrl}` });
});

// Centralized error handler
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.statusCode || 500;
  console.error("API Error:", err.message);
  res.status(status).json({
    error: err.message || "Internal server error.",
  });
});

export default app;
