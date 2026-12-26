import jwt from "jsonwebtoken";
import User from "../models/User.js";

export function getJwtSecret() {
  if (!process.env.JWT_SECRET) {
    // Only used when JWT_SECRET is not configured yet (local dev). Always set JWT_SECRET on Vercel.
    console.warn("WARNING: JWT_SECRET not set in environment. Using temporary local fallback.");
    return "local-dev-nimbuslab-set-jwt-secret-in-env";
  }
  return process.env.JWT_SECRET;
}

export function signToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      email: user.email,
      role: user.role,
      tenantId: user.tenantId ? String(user.tenantId) : null,
      name: user.name,
    },
    getJwtSecret(),
    { expiresIn: "24h" }
  );
}

export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
    if (!token) {
      return res.status(401).json({ error: "Authentication required. Please log in." });
    }

    const payload = jwt.verify(token, getJwtSecret());
    const user = await User.findById(payload.sub).select("-passwordHash").lean();
    if (!user) {
      return res.status(401).json({ error: "Account not found. Please log in again." });
    }

    req.user = {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      tenantId: user.tenantId ? String(user.tenantId) : null,
    };
    next();
  } catch (err) {
    return res.status(401).json({ error: "Invalid or expired session token. Please log in again." });
  }
}

export function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({
      error: "Admin access required. Tenant accounts cannot perform cluster-wide operations.",
    });
  }
  next();
}
