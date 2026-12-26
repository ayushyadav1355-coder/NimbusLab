import bcrypt from "bcryptjs";
import Host from "../models/Host.js";
import Tenant from "../models/Tenant.js";
import User from "../models/User.js";
import VM from "../models/VM.js";
import EventLog from "../models/EventLog.js";
import Settings from "../models/Settings.js";
import AutoScaleGroup from "../models/AutoScaleGroup.js";
import MetricSnapshot from "../models/MetricSnapshot.js";
import { CLOUD_CONFIG, getMaxVcpuPerHost } from "../config/cloudConfig.js";

let seedPromise = null;

async function runSeed() {
  const maxVcpu = getMaxVcpuPerHost();

  // 1. Ensure singleton Settings exists
  await Settings.updateOne(
    { key: "global" },
    { $setOnInsert: { key: "global", placementPolicy: CLOUD_CONFIG.defaultPlacementPolicy } },
    { upsert: true }
  );

  // 2. Ensure all 4 physical hosts exist (Page 1 parameters)
  const existingHostCount = await Host.countDocuments();
  if (existingHostCount === 0) {
    const hostDocs = [];
    for (let i = 1; i <= CLOUD_CONFIG.hostCount; i++) {
      hostDocs.push({
        hostId: `host-${i}`,
        name: `Host ${i}`,
        zone: i <= 2 ? "ABES-Rack-A" : "ABES-Rack-B",
        physicalCores: CLOUD_CONFIG.physicalCoresPerHost,
        cpuOvercommitRatio: CLOUD_CONFIG.cpuOvercommitRatio,
        maxVcpu,
        totalRamGb: CLOUD_CONFIG.ramGbPerHost,
        status: "online",
        order: i,
      });
    }
    try {
      await Host.insertMany(hostDocs, { ordered: false });
    } catch (e) {
      if (e.code !== 11000) throw e;
    }
  }

  // 3. Ensure default tenants & demo evaluator accounts exist
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || "Admin@123";
  const tenantPassword = process.env.SEED_TENANT_PASSWORD || "Tenant@123";

  let tenant1 = await Tenant.findOne({ slug: "abes-ai-club" });
  if (!tenant1) {
    tenant1 = await Tenant.create({
      name: "ABES AI Club",
      slug: "abes-ai-club",
      contactEmail: "ai-club@abes.local",
    });
  }

  let tenant2 = await Tenant.findOne({ slug: "cse-python-lab" });
  if (!tenant2) {
    tenant2 = await Tenant.create({
      name: "CSE Python Lab",
      slug: "cse-python-lab",
      contactEmail: "python-lab@abes.local",
    });
  }

  const existingUsers = await User.countDocuments();
  if (existingUsers === 0) {
    const [adminHash, tenantHash] = await Promise.all([
      bcrypt.hash(adminPassword, 10),
      bcrypt.hash(tenantPassword, 10),
    ]);
    try {
      await User.insertMany(
        [
          {
            name: "Cluster Admin",
            email: "admin@nimbuslab.local",
            passwordHash: adminHash,
            role: "admin",
            tenantId: null,
          },
          {
            name: "AI Club Lead",
            email: "ai-club@abes.local",
            passwordHash: tenantHash,
            role: "tenant",
            tenantId: tenant1._id,
          },
          {
            name: "Python Lab Faculty",
            email: "python-lab@abes.local",
            passwordHash: tenantHash,
            role: "tenant",
            tenantId: tenant2._id,
          },
        ],
        { ordered: false }
      );
    } catch (e) {
      if (e.code !== 11000) throw e;
    }
  }

  // 4. Seed realistic demo VMs + event logs ONLY if no VMs exist yet
  const existingVms = await VM.countDocuments();
  if (existingVms === 0) {
    const now = Date.now();
    const hoursAgo = (h) => new Date(now - h * 3600 * 1000);

    // Notice how initial placement spreads across host-1 and host-2, leaving host-3 & host-4 empty.
    // All 3 Running VMs total 16 vCPU & 32 GB RAM, so clicking "Consolidate Hosts" packs them onto Host 1!
    // Meanwhile vm-db-02 is Stopped (created 8h ago, ran 3h, stopped 5h ago) — proves billing counts ONLY Running periods.
    const demoVms = [
      {
        vmId: "vm-nlp-01",
        name: "nlp-inference-01",
        tenantId: tenant1._id,
        tenantName: tenant1.name,
        hostId: "host-1",
        vcpu: 8,
        ramGb: 16,
        osImageId: "ubuntu-24-04",
        osImageName: "Ubuntu 24.04 LTS Server",
        status: "Running",
        simulatedCpuPct: 68,
        createdByEmail: "ai-club@abes.local",
        createdAt: hoursAgo(6),
        updatedAt: hoursAgo(6),
      },
      {
        vmId: "vm-web-02",
        name: "club-portal-02",
        tenantId: tenant1._id,
        tenantName: tenant1.name,
        hostId: "host-1",
        vcpu: 4,
        ramGb: 8,
        osImageId: "alpine-3-20",
        osImageName: "Alpine Linux 3.20 Minimal",
        status: "Running",
        simulatedCpuPct: 39,
        createdByEmail: "ai-club@abes.local",
        createdAt: hoursAgo(4),
        updatedAt: hoursAgo(4),
      },
      {
        vmId: "vm-py-01",
        name: "python-batch-01",
        tenantId: tenant2._id,
        tenantName: tenant2.name,
        hostId: "host-2",
        vcpu: 4,
        ramGb: 8,
        osImageId: "ubuntu-python-lab",
        osImageName: "Ubuntu 24.04 + Python 3.12 Lab",
        status: "Running",
        simulatedCpuPct: 54,
        createdByEmail: "python-lab@abes.local",
        createdAt: hoursAgo(5),
        updatedAt: hoursAgo(5),
      },
      {
        vmId: "vm-db-02",
        name: "lab-postgres-stopped",
        tenantId: tenant2._id,
        tenantName: tenant2.name,
        hostId: "host-2",
        vcpu: 2,
        ramGb: 4,
        osImageId: "debian-12",
        osImageName: "Debian 12 Bookworm",
        status: "Stopped",
        simulatedCpuPct: 0,
        createdByEmail: "python-lab@abes.local",
        createdAt: hoursAgo(8),
        updatedAt: hoursAgo(5),
      },
    ];

    try {
      await VM.insertMany(demoVms, { ordered: false });
    } catch (e) {
      if (e.code !== 11000) throw e;
    }

    // Create an Auto-Scaling Group linked to CSE Python Lab
    let existingAsg = await AutoScaleGroup.findOne({ name: "python-lab-asg" });
    if (!existingAsg) {
      existingAsg = await AutoScaleGroup.create({
        name: "python-lab-asg",
        tenantId: tenant2._id,
        tenantName: tenant2.name,
        templateVcpu: 2,
        templateRamGb: 4,
        templateOsImageId: "ubuntu-python-lab",
        templateOsImageName: "Ubuntu 24.04 + Python 3.12 Lab",
        minInstances: 1,
        maxInstances: 4,
        cpuThreshold: 75,
        scaleDownThreshold: 30,
        simulatedAvgCpu: 54,
        lastAction: "Healthy — 1 running instance at 54% avg CPU (threshold: 75%)",
      });
      await VM.updateOne({ vmId: "vm-py-01" }, { $set: { asgId: existingAsg._id } });
    }

    const demoEvents = [
      {
        timestamp: hoursAgo(8),
        type: "SYSTEM_SEED",
        actorEmail: "system",
        message: "NimbusLab initialized with 4 hosts (16 cores / 24 vCPU @ 1.5x overcommit, 32 GB RAM each).",
      },
      {
        timestamp: hoursAgo(8),
        type: "VM_CREATED",
        vmId: "vm-db-02",
        vmName: "lab-postgres-stopped",
        tenantId: tenant2._id,
        tenantName: tenant2.name,
        vcpu: 2,
        ramGb: 4,
        toHostId: "host-2",
        actorEmail: "python-lab@abes.local",
        message: "Created lab-postgres-stopped (2 vCPU, 4 GB, Debian 12) on Host 2 via Best-Fit.",
      },
      {
        timestamp: hoursAgo(6),
        type: "VM_CREATED",
        vmId: "vm-nlp-01",
        vmName: "nlp-inference-01",
        tenantId: tenant1._id,
        tenantName: tenant1.name,
        vcpu: 8,
        ramGb: 16,
        toHostId: "host-1",
        actorEmail: "ai-club@abes.local",
        message: "Created nlp-inference-01 (8 vCPU, 16 GB, Ubuntu 24.04) on Host 1 via Best-Fit.",
      },
      {
        timestamp: hoursAgo(5),
        type: "VM_STOPPED",
        vmId: "vm-db-02",
        vmName: "lab-postgres-stopped",
        tenantId: tenant2._id,
        tenantName: tenant2.name,
        vcpu: 2,
        ramGb: 4,
        fromHostId: "host-2",
        actorEmail: "python-lab@abes.local",
        message: "Stopped lab-postgres-stopped on Host 2. Compute & RAM freed after 3.0 hrs running.",
      },
      {
        timestamp: hoursAgo(5),
        type: "VM_CREATED",
        vmId: "vm-py-01",
        vmName: "python-batch-01",
        tenantId: tenant2._id,
        tenantName: tenant2.name,
        vcpu: 4,
        ramGb: 8,
        toHostId: "host-2",
        actorEmail: "python-lab@abes.local",
        message: "Created python-batch-01 (4 vCPU, 8 GB, Ubuntu Python Lab) on Host 2 via Best-Fit.",
      },
      {
        timestamp: hoursAgo(4),
        type: "VM_CREATED",
        vmId: "vm-web-02",
        vmName: "club-portal-02",
        tenantId: tenant1._id,
        tenantName: tenant1.name,
        vcpu: 4,
        ramGb: 8,
        toHostId: "host-1",
        actorEmail: "ai-club@abes.local",
        message: "Created club-portal-02 (4 vCPU, 8 GB, Alpine 3.20) on Host 1 via Best-Fit.",
      },
    ];
    await EventLog.insertMany(demoEvents);

    // Seed 8 hourly heatmap snapshots so the utilization heatmap looks alive immediately
    const existingSnaps = await MetricSnapshot.countDocuments();
    if (existingSnaps === 0) {
      const hist = [
        { hAgo: 7, label: "T-7h", cpu: [12, 8, 4, 0], ram: [16, 12, 4, 0] },
        { hAgo: 6, label: "T-6h", cpu: [16, 8, 4, 0], ram: [24, 12, 4, 0] },
        { hAgo: 5, label: "T-5h", cpu: [12, 12, 8, 0], ram: [16, 20, 12, 0] },
        { hAgo: 4, label: "T-4h", cpu: [16, 12, 4, 0], ram: [24, 16, 8, 0] },
        { hAgo: 3, label: "T-3h", cpu: [18, 10, 4, 0], ram: [28, 16, 8, 0] },
        { hAgo: 2, label: "T-2h", cpu: [12, 8, 2, 0], ram: [24, 12, 4, 0] },
        { hAgo: 1, label: "T-1h", cpu: [14, 6, 0, 0], ram: [24, 10, 0, 0] },
        { hAgo: 0, label: "Now", cpu: [12, 4, 0, 0], ram: [24, 8, 0, 0] },
      ];
      const snapDocs = [];
      for (const row of hist) {
        const ts = hoursAgo(row.hAgo);
        const batchId = `seed-snap-${row.hAgo}`;
        for (let idx = 0; idx < 4; idx++) {
          const cpuUsed = row.cpu[idx];
          const ramUsed = row.ram[idx];
          snapDocs.push({
            batchId,
            label: row.label,
            hostId: `host-${idx + 1}`,
            hostName: `Host ${idx + 1}`,
            cpuUsed,
            maxVcpu,
            cpuPct: Number(((cpuUsed / maxVcpu) * 100).toFixed(1)),
            ramUsedGb: ramUsed,
            totalRamGb: CLOUD_CONFIG.ramGbPerHost,
            ramPct: Number(((ramUsed / CLOUD_CONFIG.ramGbPerHost) * 100).toFixed(1)),
            hostStatus: "online",
            recordedAt: ts,
          });
        }
      }
      await MetricSnapshot.insertMany(snapDocs);
    }
  }
}

export async function ensureSeeded() {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  await seedPromise;
}

export function resetSeedGuard() {
  seedPromise = null;
}
