# NimbusLab — Mini IaaS Console

## 1. Project Overview

- **Project Name:** NimbusLab
- **Student Name:** Ayush Yadav
- **University Roll Number:** 2500320100384
- **Section:** CSE 16
- **College:** ABES Engineering College, Ghaziabad
- **Course:** Fundamental Cloud Computing (25VA302) — Cloud Hackathon 2026
- **Problem Chosen:** Problem 1 — NimbusLab (Mini IaaS Console)
- **Summary (≤ 15 words):** Multi-tenant simulated IaaS console with placement policies, live migration, event-log billing, and consolidation.

---

### Evaluator Demo Credentials (seeded automatically on first run)
- **Admin:** `admin@nimbuslab.local` / `Admin@123` (or `SEED_ADMIN_PASSWORD` env var)
- **Tenant 1 (ABES AI Club):** `ai-club@abes.local` / `Tenant@123`
- **Tenant 2 (CSE Python Lab):** `python-lab@abes.local` / `Tenant@123`

*(Note: Tenant isolation is enforced on the backend — a tenant receives HTTP `403` when trying to view, stop, start, terminate, or bill another tenant's resources.)*

---

## 3. Technical Architecture

Architecture diagram file: `docs/architecture.svg` (export to PNG or PDF for form upload).

| Layer | Technology & Platform | Service Model | Deployment Model | Why This Choice |
| :--- | :--- | :--- | :--- | :--- |
| Frontend (UI) | React 18 + Vite + Tailwind CSS + Recharts on **Vercel Hobby** | **PaaS** (Managed Edge Static Hosting) | Public Cloud | Global CDN delivery, zero cold sleep, auto-HTTPS, Git push CI/CD. |
| Backend (API) | Node.js + Express (`api/index.js` → `server/app.js`) on **Vercel Functions** | **PaaS / FaaS** (Serverless Compute) | Public Cloud | Stateless execution with Fluid compute; responds fast anytime without Render's 15-min sleep screen. |
| Database | **MongoDB Atlas Free (M0)** via Mongoose TLS | **DBaaS / PaaS** | Public Cloud | Persistent cloud storage across redeploys; no 7-day auto-pause; 512 MB free forever. |
| Object Storage | Not needed for Problem 1 | — | — | All cluster/VM/event/snapshot records are structured JSON documents. |
| Source & CI/CD | **GitHub** Public Repository | **SaaS** | Public Cloud | Version control, steady commit history, and automatic commit SHA injection (`VERCEL_GIT_COMMIT_SHA`). |
| Optional AI Bonus | Hugging Face Inference Router (`HF_API_TOKEN`) | **SaaS / AI API** | Public Cloud | Optional plain-English VM sizing; cleanly falls back to deterministic rules if token is omitted. |

**Statelessness & Security:**
- Zero application state is stored in server RAM or local disk. Only a cached Mongoose connection promise is reused across warm serverless invocations.
- Passwords are hashed with `bcryptjs` (salt rounds: `10`), sessions use signed JWTs, and secrets exist exclusively in Vercel Environment Variables.

---

## 4. Proof of Zero Cost

| Service | Plan Used | Credit/Debit Card Entered? | Paid Plan Activated? | Free-Tier Limits |
| :--- | :--- | :--- | :--- | :--- |
| Vercel | Hobby (Free) | **No** | **No** | Personal/student projects; pauses if limits hit, never billed. |
| MongoDB Atlas | M0 Free Forever | **No** | **No** | 512 MB storage, 10 GB in/out per 7 days. |
| GitHub | Free Public Repo | **No** | **No** | Unlimited public repos & commits. |
| Hugging Face (Optional) | Free API Token (optional) | **No** | **No** | Optional; app works completely without it. |

I confirm that **no credit or debit card was entered** and **no paid or pay-as-you-go plan was started** on any platform used for this project.

---

## 5. Scaling to 800 Users

If all **800 students** open NimbusLab simultaneously:

1. **What stays fast:** Static React assets served from **Vercel's Edge CDN** absorb concurrent reads effortlessly with near-zero origin load.
2. **What fails first:** **MongoDB Atlas M0** connection limit (`500` concurrent connections max) and shared single-cluster CPU/IOPS, especially under concurrent `POST /api/vms` placement writes (where race conditions could also double-allocate a host slot without atomic locking).
3. **How elasticity & cloud engineering fix it:**
   - **Frontend/API layer:** Vercel Serverless Functions auto-scale horizontally across instances on demand (Fluid compute multiplexes concurrent requests per warm instance).
   - **Database layer:** Upgrade to a connection-pooled / auto-scaled Atlas tier (or Atlas Data API / read replicas) with indexed queries (`tenantId`, `hostId`, `vmId`, `timestamp`) and set `maxPoolSize: 5` per serverless container (already configured in `server/config/db.js`).
   - **Race-condition safety:** Wrap VM placement checks inside MongoDB transactions or optimistic version locks on the `Host` document so two simultaneous students cannot over-allocate the same free RAM.
   - **Caching & metering:** Cache `/api/meta` at the CDN edge (`Cache-Control`) and throttle `/api/hosts/snapshot` writes via a short interval or queue.

---

## 6. Setup and API

### Local Setup (VS Code)
```bash
# 1. Install all dependencies (frontend + backend in one root package.json)
npm install

# 2. Copy environment template and fill in your values
cp .env.example .env

# 3. Start both Express API (port 5000) and Vite React UI (port 5173)
npm run dev:full
```
Open `http://localhost:5173` (UI) and `http://localhost:5000/health` (health endpoint).

### Environment Variables (names only — see `.env.example`)
- `MONGODB_URI` — MongoDB Atlas connection string
- `JWT_SECRET` — Random secret string for signing JWT tokens
- `ROLL_NO` — Your official university roll number (returned by `GET /health`)
- `SEED_ADMIN_PASSWORD` *(optional)* — Custom admin seed password (defaults to `Admin@123`)
- `SEED_TENANT_PASSWORD` *(optional)* — Custom tenant seed password (defaults to `Tenant@123`)
- `HF_API_TOKEN` *(optional)* — Free Hugging Face token for AI VM sizing bonus
- `HF_MODEL` *(optional)* — Defaults to `Qwen/Qwen2.5-7B-Instruct`
- `PORT` *(optional, local only)* — Defaults to `5000`
- `GIT_COMMIT_SHA` *(optional, local only)* — Vercel sets `VERCEL_GIT_COMMIT_SHA` automatically

### REST API Endpoints
| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | Mandatory check returning `{ roll_no, problem: 1, commit, status, db_status }` |
| `GET` | `/api/meta` | Public | Returns `cloudConfig.js` parameters & OS image catalogue |
| `POST` | `/api/auth/register` | Public | Create isolated tenant workspace + owner user |
| `POST` | `/api/auth/login` | Public | Authenticate & receive JWT |
| `GET` | `/api/auth/me` | Auth | Current user profile |
| `GET` | `/api/hosts` | Auth | Cluster host capacity & live used/free resources |
| `GET` | `/api/hosts/heatmap` | Auth | Historical host utilization matrix from MongoDB |
| `POST` | `/api/hosts/snapshot` | Auth | Capture live utilization snapshot |
| `POST` | `/api/hosts/consolidate` | Admin | First-Fit Decreasing consolidation + power-off + energy saved |
| `GET` | `/api/vms` | Auth | List VMs (strictly tenant-isolated) |
| `GET` | `/api/vms/:id` | Auth | Single VM details (403 for wrong tenant) |
| `POST` | `/api/vms` | Auth | Create & place VM using active policy (409 + exact reason if full) |
| `POST` | `/api/vms/:id/stop` | Auth | Stop VM (frees CPU/RAM, keeps host, pauses billing) |
| `POST` | `/api/vms/:id/start` | Auth | Restart VM (auto-migrates if host full, else 409 + reason) |
| `POST` | `/api/vms/:id/terminate` | Auth | Permanently terminate VM (billing history preserved) |
| `POST` | `/api/vms/:id/migrate` | Admin | Live-migrate Running VM to target host with capacity |
| `PATCH` | `/api/vms/:id/cpu` | Auth | Update simulated CPU % for VM |
| `GET` | `/api/billing/me` | Auth | Event-log metered bill (own tenant or full cluster for Admin) |
| `GET` | `/api/billing/summary` | Admin | All tenants' metered bills |
| `GET` | `/api/billing/tenant/:tenantId` | Auth | Specific tenant bill (403 if wrong tenant) |
| `GET` | `/api/admin/settings` | Auth | Get active placement policy |
| `PATCH` | `/api/admin/settings` | Admin | Switch placement policy (`Best-Fit` ↔ `First-Fit`) |
| `GET` | `/api/admin/tenants` | Admin | List tenants & VM counts |
| `GET` | `/api/admin/events` | Auth | Audit log (tenant-scoped for tenants, global for Admin) |
| `GET` | `/api/admin/asg` | Auth | List auto-scaling groups |
| `POST` | `/api/admin/asg` | Admin | Create auto-scaling group |
| `PATCH` | `/api/admin/asg/:id/cpu` | Admin | Update simulated average CPU % |
| `POST` | `/api/admin/asg/:id/evaluate` | Admin | Trigger scale-up / scale-down decision |
| `POST` | `/api/admin/reset-demo` | Admin | Reset cluster back to default demo state |
| `POST` | `/api/ai/recommend-vm` | Auth | Plain-English VM sizing (HF API or rule-based fallback) |

---

## 7. Important Links

- **Live Deployed App:** https://nimbuslab-git-main-aywebserver.vercel.app
- **Health Endpoint:** https://nimbuslab-git-main-aywebserver.vercel.app/health
- **GitHub Repository:** https://github.com/ayushyadav1355-coder/NimbusLab
- **Architecture Diagram:** https://github.com/ayushyadav1355-coder/NimbusLab/blob/main/docs/architecture.png
- **Demo Video (2–3 min):** 

---

## 8. Declaration

I declare that this submission represents my individual effort for the Fundamental Cloud Computing (25VA302) Cloud Hackathon 2026. I understand the architecture, code, configuration, and cloud deployment and can explain any file or make live changes during the viva.

**AI Tools Used (mandatory disclosure):**
- Used Google Gemini to scaffold the initial NimbusLab project structure, architecture diagram SVG, README template, and Vercel + MongoDB Atlas deployment configuration; reviewed, tested, customized environment variables, deployed, and verified every feature personally. 
