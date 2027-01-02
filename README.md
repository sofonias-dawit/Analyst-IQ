# AnalystIQ – AI-Powered ERP Business Analyst

Open-core, local-first business analysis platform that transforms operational manuals, SOPs, policies, and legacy specs into **traceable, human-reviewed** business requirements, system requirements, gap/conflict findings, editable workflows, user stories, test cases, and exportable Word/PDF documentation.

> **License:** [Apache-2.0](./LICENSE) · **Version:** `0.1.0` (Community Edition) · **Primary ERP Target:** Odoo (extensible adapter architecture)

## Key Capabilities

- **Auth, RBAC & Project Isolation:** Native `scrypt` password hashing, HTTP-only cookies, rotating refresh tokens with reuse detection, CSRF protection, `ADMIN` / `BUSINESS_ANALYST` / `REVIEWER` roles, and project-level access guards.
- **Document Ingestion & Source Anchors:** Secure PDF, Word (`.docx`), and `.txt` upload with magic-byte verification, DOCX ZIP-bomb checks, versioning, per-page PDF extraction, DOCX heading/paragraph anchors, and UUID local storage.
- **Local-First AI Engine (`@analystiq/ai-engine`):** Defaults to **Ollama** (`qwen3:8b`, `AI_ALLOW_EXTERNAL_EGRESS=false`) so confidential manuals never leave your infrastructure. Optional free cloud APIs (**Groq**, **Google Gemini Flash**) are available strictly when `AI_ALLOW_EXTERNAL_EGRESS=true` (recommended for synthetic/demo testing).
- **Anti-Hallucination & Human Authority:** Prompt-injection delimiters, JSON schema enforcement, Zod repair retries, programmatic quote verification (downgrading unverified `EXPLICIT` items to `INFERRED`), and **zero auto-approval** of AI outputs.
- **Split-Screen Analysis & Requirements Review:** Side-by-side source chunk viewer with bidirectional citation jumps, inline approve/reject (`J`/`K`/`A`/`R` shortcuts), manual entry, optimistic locking, comments, and revision history.
- **Gap & Conflict Analysis:** Flags duplicate requirements, conflicting numeric thresholds (e.g., `25,000` vs `50,000`), missing actors, and unsupported manual requirements for human review.
- **Multi-Artifact Generation & Export (PDF + Word):**
  - **BRS** (14 sections — strictly approved requirements + open clarifications separated)
  - **SRS** (12 sections linked to parent BR codes)
  - **User Stories & Acceptance Criteria**
  - **Functional Test Cases** (Positive, Negative, and numeric threshold Boundary tests)
- **Requirements Traceability Matrix (RTM):** Live coverage percentages across `Documents → Approved BRs → SRS → User Stories → Test Cases`.
- **Editable Process Diagrams:** React Flow workflow editor generated from project rules & approvals (export JSON).
- **Project-Aware AI Assistant:** Strictly project-scoped cited Q&A with deterministic insufficient-evidence refusal.

## Repository Structure

```text
apps/
  api/        NestJS modular monolith REST API (/api/v1 + OpenAPI /api/docs)
  web/        Next.js 15 App Router workspace (Light & Dark modes)
packages/
  shared/     Shared enums, Zod schemas, DTO types, error envelopes
  core/       Open-core ExtensionRegistry & read-only ErpIntegrationAdapter contract
  document-engine/  PDF/DOCX/TXT validator, parsers, chunker, DOCX/PDF/HTML exporters
  ai-engine/  Ollama, Groq/OpenAI-compatible, Gemini & Mock providers + quote verifier
prisma/       PostgreSQL 16 + pgvector schema & synthetic seed
evals/        Synthetic Procurement Manual & prompt-injection eval harness
infrastructure/docker/   Docker Compose (pgvector, Valkey 8, optional Ollama profile)
```

## Quick Start

1. Copy environment config (never commit `.env`):
   ```bash
   cp .env.example .env
   ```
2. Start PostgreSQL (`pgvector`) and Valkey (`redis`-compatible):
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
4. Build packages and run API + Web:
   ```bash
   npm run build --workspace=@analystiq/shared
   npm run build --workspace=@analystiq/core
   npm run build --workspace=@analystiq/document-engine
   npm run build --workspace=@analystiq/ai-engine
   npm run dev:api   # http://localhost:4000/api/v1 (Swagger: /api/docs)
   npm run dev:web   # http://localhost:3000
   ```

## Verification & AI Evaluation

```bash
npm run typecheck
npm run test
npm run eval                        # deterministic mock evaluation
npm run eval -- --provider=ollama   # live local Ollama evaluation
```

## Contributing & Security

- [CONTRIBUTING.md](./CONTRIBUTING.md)
- [SECURITY.md](./SECURITY.md)
- [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md)
- [CHANGELOG.md](./CHANGELOG.md)
- Internal planning documents (`docs/`, `Project_Master_Prompt.md`) are excluded from version control via `.gitignore`.
