import { Router } from "express";
import { CLOUD_CONFIG, getMaxVcpuPerHost } from "../config/cloudConfig.js";
import { getActivePlacementPolicy } from "../services/scheduler.js";

const router = Router();

router.get("/", async (req, res, next) => {
  try {
    let placementPolicy = CLOUD_CONFIG.defaultPlacementPolicy;
    try {
      placementPolicy = await getActivePlacementPolicy();
    } catch {
      // Fall back to config default if DB is unavailable
    }

    res.json({
      ...CLOUD_CONFIG,
      maxVcpuPerHost: getMaxVcpuPerHost(),
      activePlacementPolicy: placementPolicy,
      totalClusterPhysicalCores: CLOUD_CONFIG.hostCount * CLOUD_CONFIG.physicalCoresPerHost,
      totalClusterVcpu: CLOUD_CONFIG.hostCount * getMaxVcpuPerHost(),
      totalClusterRamGb: CLOUD_CONFIG.hostCount * CLOUD_CONFIG.ramGbPerHost,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
