// ============================================================================
// SINGLE CONFIGURATION FILE — NimbusLab System Parameters (Problem 1, Page 1)
// Change any value here (or live during Viva) and redeploy.
// All placement, capacity, billing, consolidation and UI displays read this.
// ============================================================================

export const CLOUD_CONFIG = {
  problemNumber: 1,
  projectName: "NimbusLab",
  courseCode: "25VA302",

  // Physical cluster parameters (Page 1)
  hostCount: 4,
  physicalCoresPerHost: 16,
  ramGbPerHost: 32,
  cpuOvercommitRatio: 1.5, // 16 * 1.5 = 24 vCPU per host; RAM is NEVER overcommitted

  // Default placement policy (Admin can toggle between Best-Fit and First-Fit)
  defaultPlacementPolicy: "Best-Fit",
  allowedPlacementPolicies: ["Best-Fit", "First-Fit"],

  // Measured-service billing rates (INR per hour)
  vcpuRatePerHour: 3.0,      // Rs. 3.00 per vCPU-hour
  ramGbRatePerHour: 0.5,     // Rs. 0.50 per GB-hour of RAM
  currencySymbol: "₹",

  // VM size validation guardrails
  minVcpu: 1,
  maxVcpuPerVm: 24,
  minRamGb: 1,
  maxRamGbPerVm: 32,

  // Consolidation power-savings model (documented engineering assumptions)
  idleHostPowerWatts: 150,   // Estimated idle draw per physical server (Watts)
  electricityRatePerKwh: 8,  // Estimated Rs. per kWh
  co2KgPerKwh: 0.82,         // Approximate grid emissions factor (kg CO2 / kWh)

  // OS Image Catalogue (minimum 4 required; 6 provided)
  osImages: [
    {
      id: "ubuntu-24-04",
      name: "Ubuntu 24.04 LTS Server",
      family: "Linux",
      defaultVcpu: 2,
      defaultRamGb: 4,
      description: "General-purpose Linux VM for web apps, APIs, and lab assignments.",
    },
    {
      id: "ubuntu-python-lab",
      name: "Ubuntu 24.04 + Python 3.12 Lab",
      family: "Linux",
      defaultVcpu: 4,
      defaultRamGb: 8,
      description: "Pre-configured Python, NumPy, Jupyter, and Git lab environment.",
    },
    {
      id: "debian-12",
      name: "Debian 12 Bookworm",
      family: "Linux",
      defaultVcpu: 2,
      defaultRamGb: 4,
      description: "Lightweight, stable Linux image ideal for database and backend services.",
    },
    {
      id: "alpine-3-20",
      name: "Alpine Linux 3.20 Minimal",
      family: "Linux",
      defaultVcpu: 1,
      defaultRamGb: 2,
      description: "Ultra-slim container-ready OS for microservices and networking tests.",
    },
    {
      id: "rocky-9",
      name: "Rocky Linux 9 Enterprise",
      family: "Linux",
      defaultVcpu: 4,
      defaultRamGb: 8,
      description: "RHEL-compatible OS suited for systems administration and security labs.",
    },
    {
      id: "windows-server-2022",
      name: "Windows Server 2022 Core",
      family: "Windows",
      defaultVcpu: 4,
      defaultRamGb: 8,
      description: "Enterprise Windows server image for .NET and Active Directory labs.",
    },
  ],
};

export function getMaxVcpuPerHost() {
  return Math.floor(CLOUD_CONFIG.physicalCoresPerHost * CLOUD_CONFIG.cpuOvercommitRatio);
}

export function getHourlyRate(vcpu, ramGb) {
  return Number(
    (vcpu * CLOUD_CONFIG.vcpuRatePerHour + ramGb * CLOUD_CONFIG.ramGbRatePerHour).toFixed(4)
  );
}
