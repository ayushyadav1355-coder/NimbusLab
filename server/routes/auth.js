import { Router } from "express";
import bcrypt from "bcryptjs";
import User from "../models/User.js";
import Tenant from "../models/Tenant.js";
import { requireAuth, signToken } from "../middleware/auth.js";

const router = Router();

function makeSlug(name) {
  const base = String(name || "tenant")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return `${base || "tenant"}-${Math.random().toString(36).slice(2, 6)}`;
}

// Public tenant registration (creates an isolated tenant workspace + owner login)
router.post("/register", async (req, res, next) => {
  try {
    const name = String(req.body.name || "").trim();
    const tenantName = String(req.body.tenantName || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");

    if (!name || !tenantName || !email || !password) {
      return res.status(400).json({ error: "Name, organization/tenant name, email, and password are required." });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: "Password must be at least 6 characters." });
    }

    const exists = await User.findOne({ email }).lean();
    if (exists) {
      return res.status(409).json({ error: "An account with this email already exists." });
    }

    const tenant = await Tenant.create({
      name: tenantName,
      slug: makeSlug(tenantName),
      contactEmail: email,
    });

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({
      name,
      email,
      passwordHash,
      role: "tenant",
      tenantId: tenant._id,
    });

    const token = signToken(user);
    res.status(201).json({
      token,
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
        tenantId: String(tenant._id),
        tenantName: tenant.name,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post("/login", async (req, res, next) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");

    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }

    const user = await User.findOne({ email }).lean();
    if (!user) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const match = await bcrypt.compare(password, user.passwordHash);
    if (!match) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    let tenantName = null;
    if (user.tenantId) {
      const tenant = await Tenant.findById(user.tenantId).lean();
      tenantName = tenant?.name || null;
    }

    const token = signToken(user);
    res.json({
      token,
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
        tenantId: user.tenantId ? String(user.tenantId) : null,
        tenantName,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get("/me", requireAuth, async (req, res, next) => {
  try {
    let tenantName = null;
    if (req.user.tenantId) {
      const tenant = await Tenant.findById(req.user.tenantId).lean();
      tenantName = tenant?.name || null;
    }
    res.json({
      user: {
        ...req.user,
        tenantName,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
