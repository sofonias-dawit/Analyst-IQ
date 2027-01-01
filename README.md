# AnalystIQ – AI-Powered ERP Business Analyst

Open-core, local-first business analysis platform that converts operational documents (SOPs, manuals, policies, BRS/SRS) into traceable, human-reviewed requirements, business rules, gap/conflict findings, diagrams, test cases, and exportable BRS/SRS specifications.

> **Status:** Phase 2 — Core Platform foundation (Auth, RBAC, Projects, Live Dashboard, Settings, Docker & CI).  
> **License:** [Apache-2.0](./LICENSE)

## Architecture Overview

```text
apps/
  api/        NestJS modular monolith REST API (/api/v1 + OpenAPI /api/docs)
  web/        Next.js App Router enterprise workspace (Light & Dark modes)
packages/
  shared/     Shared enums, Zod schemas, DTO types, error envelopes
  core/       Open-core ExtensionRegistry & read-only ErpIntegrationAdapter contract
prisma/       PostgreSQL 16 + pgvector schema & synthetic seed
infrastructure/docker/   Docker Compose (pgvector, Valkey 8, optional Ollama profile)
docs/         Complete Phase 1 planning, PRD, BRS, SRS, architecture, AI, security, testing
```

## Quick Start (Local Development)

1. Copy environment variables:
   ```bash
   cp .env.example .env
   ```
2. Start PostgreSQL (`pgvector`) and Valkey (`redis`-compatible queue broker):
   ```bash
   docker compose -f infrastructure/docker/docker-compose.yml up -d postgres valkey
   ```
3. Install dependencies, generate Prisma client, migrate, and seed:
   ```bash
   npm install
   npm run db:generate
   npm run db:migrate:dev
   npm run db:seed
   ```
4. Build shared packages and start API + Web:
   ```bash
   npm run build --workspace=@analystiq/shared
   npm run build --workspace=@analystiq/core
   npm run dev:api   # http://localhost:4000/api/v1 (Swagger: /api/docs)
   npm run dev:web   # http://localhost:3000
   ```

## AI Privacy Strategy

- **Default:** Local-first **Ollama** (`AI_PROVIDER=ollama`, `AI_ALLOW_EXTERNAL_EGRESS=false`). Confidential documents never leave your infrastructure.
- **Optional Free Cloud APIs:** For development/testing with **synthetic non-confidential documents**, you can enable Groq (`openai_compatible`) or Google Gemini Flash (`gemini`) by setting `AI_ALLOW_EXTERNAL_EGRESS=true` in `.env`. A warning banner is surfaced in the UI whenever external AI egress is enabled.

## Local Setup Note

Internal planning and prompt documents (`docs/`, `Project_Master_Prompt.md`) are excluded from version control via `.gitignore`. Keep them locally when working in this repository.
