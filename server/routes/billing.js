import { Router } from "express";
import mongoose from "mongoose";
import Tenant from "../models/Tenant.js";
import VM from "../models/VM.js";
import EventLog from "../models/EventLog.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { aggregateTenantBill } from "../services/billing.js";
import { CLOUD_CONFIG } from "../config/cloudConfig.js";

const router = Router();

// Current user's billing view (tenant sees only own bill; admin receives full summary)
router.get("/me", requireAuth, async (req, res, next) => {
  try {
    const now = new Date();
    if (req.user.role === "admin") {
      const [tenants, vms, events] = await Promise.all([
        Tenant.find().sort({ createdAt: 1 }).lean(),
        VM.find().lean(),
        EventLog.find({
          type: { $in: ["VM_CREATED", "VM_STARTED", "VM_STOPPED", "VM_TERMINATED", "AUTOSCALE_UP", "AUTOSCALE_DOWN"] },
        }).lean(),
      ]);

      const bills = tenants.map((t) => {
        const tenantVms = vms.filter((v) => String(v.tenantId) === String(t._id));
        return aggregateTenantBill(t._id, t.name, tenantVms, events, now);
      });

      const grandTotal = Number(bills.reduce((s, b) => s + b.totalCost, 0).toFixed(2));
      return res.json({
        scope: "cluster",
        computedAt: now.toISOString(),
        rates: {
          vcpuPerHour: CLOUD_CONFIG.vcpuRatePerHour,
          ramGbPerHour: CLOUD_CONFIG.ramGbRatePerHour,
          currency: CLOUD_CONFIG.currencySymbol,
        },
        grandTotal,
        tenants: bills,
      });
    }

    const tenant = await Tenant.findById(req.user.tenantId).lean();
    if (!tenant) {
      return res.status(404).json({ error: "Tenant workspace not found." });
    }
    const [vms, events] = await Promise.all([
      VM.find({ tenantId: tenant._id }).lean(),
      EventLog.find({
        tenantId: tenant._id,
        type: { $in: ["VM_CREATED", "VM_STARTED", "VM_STOPPED", "VM_TERMINATED", "AUTOSCALE_UP", "AUTOSCALE_DOWN"] },
      }).lean(),
    ]);

    const bill = aggregateTenantBill(tenant._id, tenant.name, vms, events, now);
    res.json({
      scope: "tenant",
      computedAt: now.toISOString(),
      rates: bill.rates,
      grandTotal: bill.totalCost,
      tenants: [bill],
    });
  } catch (err) {
    next(err);
  }
});

// Admin summary of all tenants
router.get("/summary", requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const now = new Date();
    const [tenants, vms, events] = await Promise.all([
      Tenant.find().sort({ createdAt: 1 }).lean(),
      VM.find().lean(),
      EventLog.find({
        type: { $in: ["VM_CREATED", "VM_STARTED", "VM_STOPPED", "VM_TERMINATED", "AUTOSCALE_UP", "AUTOSCALE_DOWN"] },
      }).lean(),
    ]);

    const bills = tenants.map((t) => {
      const tenantVms = vms.filter((v) => String(v.tenantId) === String(t._id));
      return aggregateTenantBill(t._id, t.name, tenantVms, events, now);
    });

    res.json({
      computedAt: now.toISOString(),
      rates: {
        vcpuPerHour: CLOUD_CONFIG.vcpuRatePerHour,
        ramGbPerHour: CLOUD_CONFIG.ramGbRatePerHour,
        currency: CLOUD_CONFIG.currencySymbol,
      },
      grandTotal: Number(bills.reduce((s, b) => s + b.totalCost, 0).toFixed(2)),
      tenants: bills,
    });
  } catch (err) {
    next(err);
  }
});

// Single tenant bill (isolated!)
router.get("/tenant/:tenantId", requireAuth, async (req, res, next) => {
  try {
    const { tenantId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(tenantId)) {
      return res.status(400).json({ error: "Invalid tenantId." });
    }
    if (req.user.role !== "admin" && req.user.tenantId !== tenantId) {
      return res.status(403).json({ error: "Forbidden: you can only view your own tenant bill." });
    }
    const tenant = await Tenant.findById(tenantId).lean();
    if (!tenant) return res.status(404).json({ error: "Tenant not found." });

    const [vms, events] = await Promise.all([
      VM.find({ tenantId: tenant._id }).lean(),
      EventLog.find({
        tenantId: tenant._id,
        type: { $in: ["VM_CREATED", "VM_STARTED", "VM_STOPPED", "VM_TERMINATED", "AUTOSCALE_UP", "AUTOSCALE_DOWN"] },
      }).lean(),
    ]);

    res.json({ bill: aggregateTenantBill(tenant._id, tenant.name, vms, events, new Date()) });
  } catch (err) {
    next(err);
  }
});

export default router;
