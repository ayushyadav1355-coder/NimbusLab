import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { CLOUD_CONFIG } from "../config/cloudConfig.js";

const router = Router();

function ruleBasedEstimate(promptText) {
  const p = promptText.toLowerCase();
  let vcpu = 2;
  let ramGb = 4;
  let osImageId = "ubuntu-24-04";
  let suggestedName = "app-server-01";
  const reasons = [];

  // Detect student/user counts like "40 students" or "100 users"
  const numMatch = p.match(/(\d+)\s*(students?|users?|concurrent|people|devs?)/);
  const count = numMatch ? Number(numMatch[1]) : 0;

  if (p.includes("python") || p.includes("jupyter") || p.includes("data") || p.includes("ml") || p.includes("ai")) {
    osImageId = "ubuntu-python-lab";
    suggestedName = "python-lab-vm";
    reasons.push("Selected Ubuntu Python 3.12 Lab image for Python/data workloads");
  } else if (p.includes("windows") || p.includes(".net") || p.includes("active directory")) {
    osImageId = "windows-server-2022";
    suggestedName = "win-lab-vm";
    reasons.push("Selected Windows Server 2022 Core for Windows workload");
  } else if (p.includes("database") || p.includes("postgres") || p.includes("mysql") || p.includes("db")) {
    osImageId = "debian-12";
    suggestedName = "db-node-01";
    reasons.push("Selected Debian 12 for stable database hosting");
  } else if (p.includes("minimal") || p.includes("tiny") || p.includes("microservice") || p.includes("alpine") || p.includes("test")) {
    osImageId = "alpine-3-20";
    suggestedName = "alpine-micro-01";
    reasons.push("Selected Alpine Linux 3.20 Minimal for lightweight footprint");
  } else if (p.includes("security") || p.includes("cyber") || p.includes("rocky") || p.includes("rhel") || p.includes("linux admin")) {
    osImageId = "rocky-9";
    suggestedName = "sec-rocky-vm";
    reasons.push("Selected Rocky Linux 9 for enterprise/security labs");
  } else {
    reasons.push("Selected Ubuntu 24.04 LTS as default general-purpose Linux OS");
  }

  if (count >= 60 || p.includes("heavy") || p.includes("production") || p.includes("large") || p.includes("gpu") || p.includes("training")) {
    vcpu = 8;
    ramGb = 16;
    reasons.push(`Sized at 8 vCPU / 16 GB RAM for heavy/large load${count ? ` (~${count} users)` : ""}`);
  } else if (count >= 25 || p.includes("class") || p.includes("lab") || p.includes("medium") || p.includes("database") || p.includes("docker")) {
    vcpu = 4;
    ramGb = 8;
    reasons.push(`Sized at 4 vCPU / 8 GB RAM for classroom/medium concurrency${count ? ` (~${count} users)` : ""}`);
  } else if (count > 0 && count <= 5 || p.includes("small") || p.includes("light") || p.includes("minimal") || p.includes("static")) {
    vcpu = 1;
    ramGb = 2;
    reasons.push("Sized at 1 vCPU / 2 GB RAM for lightweight/minimal usage");
  } else {
    vcpu = 2;
    ramGb = 4;
    reasons.push("Sized at standard 2 vCPU / 4 GB RAM baseline");
  }

  // Fit inside max host limits
  vcpu = Math.min(CLOUD_CONFIG.maxVcpuPerVm, Math.max(1, vcpu));
  ramGb = Math.min(CLOUD_CONFIG.maxRamGbPerVm, Math.max(1, ramGb));

  return {
    name: suggestedName,
    vcpu,
    ramGb,
    osImageId,
    reasoning: reasons.join(". ") + ".",
    source: "rule-based-fallback",
  };
}

router.post("/recommend-vm", requireAuth, async (req, res) => {
  const prompt = String(req.body?.prompt || "").trim();
  if (!prompt || prompt.length < 4) {
    return res.status(400).json({ error: "Enter a short plain-English workload description first." });
  }

  const hfToken = process.env.HF_API_TOKEN;
  const hfModel = process.env.HF_MODEL || "Qwen/Qwen2.5-7B-Instruct";

  if (!hfToken) {
    return res.json(ruleBasedEstimate(prompt));
  }

  try {
    const allowedIds = CLOUD_CONFIG.osImages.map((o) => o.id).join(", ");
    const response = await fetch("https://router.huggingface.co/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${hfToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: hfModel,
        messages: [
          {
            role: "system",
            content:
              `You size virtual machines for NimbusLab (max 24 vCPU, max 32 GB RAM). Allowed osImageId values: ${allowedIds}. Respond ONLY with valid JSON: {"name":"short-vm-name","vcpu":4,"ramGb":8,"osImageId":"ubuntu-python-lab","reasoning":"one concise sentence"}.`,
          },
          { role: "user", content: prompt },
        ],
        temperature: 0.2,
        max_tokens: 180,
      }),
    });

    if (!response.ok) {
      throw new Error(`HF status ${response.status}`);
    }
    const data = await response.json();
    const raw = data?.choices?.[0]?.message?.content || "";
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("No JSON in model reply");
    const parsed = JSON.parse(jsonMatch[0]);

    const validOs = CLOUD_CONFIG.osImages.some((o) => o.id === parsed.osImageId)
      ? parsed.osImageId
      : "ubuntu-24-04";
    const vcpu = Math.min(CLOUD_CONFIG.maxVcpuPerVm, Math.max(1, Math.round(Number(parsed.vcpu) || 2)));
    const ramGb = Math.min(CLOUD_CONFIG.maxRamGbPerVm, Math.max(1, Math.round(Number(parsed.ramGb) || 4)));

    return res.json({
      name: String(parsed.name || "ai-sized-vm").toLowerCase().replace(/[^a-z0-9-]+/g, "-").slice(0, 20),
      vcpu,
      ramGb,
      osImageId: validOs,
      reasoning: String(parsed.reasoning || "Recommended by Hugging Face model."),
      source: `huggingface (${hfModel})`,
    });
  } catch {
    return res.json(ruleBasedEstimate(prompt));
  }
});

export default router;
