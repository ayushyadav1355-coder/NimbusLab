# NimbusLab Architecture Diagram

Open `docs/architecture.svg` in any web browser and press **Print -> Save as PDF** or take a clean screenshot to upload as PNG/PDF to the submission form.

```mermaid
flowchart LR
    U[Admin & Tenant Browsers] -->|HTTPS| CDN[Vercel Edge CDN
React + Vite Frontend
PaaS]
    U -->|REST JSON /api/* & /health| API[Vercel Serverless Functions
Node.js Express API
FaaS / PaaS]
    CDN -.->|vercel.json rewrite| API
    API -->|Mongoose TLS| DB[(MongoDB Atlas M0 Free
DBaaS / PaaS
512 MB)]
    API -.->|Optional HF_API_TOKEN| AI[Hugging Face Inference API
SaaS]
    GH[GitHub Public Repo
SaaS CI/CD] -->|Auto Build & Deploy| CDN
    GH -->|VERCEL_GIT_COMMIT_SHA| API
```
