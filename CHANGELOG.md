# Changelog

All notable changes to AnalystIQ Community Edition are documented in this file.
Versioning follows [Semantic Versioning](https://semver.org/).

## [0.1.0] - 2027-01-02

### Added
- Monorepo architecture (`apps/api`, `apps/web`, `packages/shared`, `packages/core`, `packages/document-engine`, `packages/ai-engine`).
- Authentication & RBAC (`ADMIN`, `BUSINESS_ANALYST`, `REVIEWER`) with HTTP-only cookies, rotating refresh tokens, CSRF protection, and password reset flow.
- Project management (CRUD, archive/restore, member roles, activity log) and live PostgreSQL dashboard metrics.
- Document ingestion (PDF, DOCX, TXT) with magic-byte validation, DOCX ZIP-bomb guard, version tracking, per-page PDF & DOCX heading/paragraph chunking, and local UUID storage adapter.
- Provider-agnostic AI engine defaulting to local **Ollama** (`qwen3:8b`), with opt-in **Groq** and **Google Gemini Flash** free-tier adapters gated behind `AI_ALLOW_EXTERNAL_EGRESS=true`.
- Prompt-injection-delimited structured extraction with Zod validation, repair retries, and programmatic quote verification downgrading unverified `EXPLICIT` items to `INFERRED`.
- Requirements management workspace with optimistic locking, revision history, comments, and **Split-Screen Document Analysis Workspace** (`J`/`K`/`A`/`R` shortcuts).
- Gap & conflict analysis engine (duplicates, numeric threshold contradictions, missing actors, unsupported requirements).
- Automated generation and DOCX/PDF export for **BRS (14 sections)**, **SRS (12 sections)**, **User Stories & Acceptance Criteria**, and **Functional Test Cases (positive, negative, boundary)**.
- Live **Requirements Traceability Matrix (RTM)** showing downstream coverage percentages and gaps.
- Editable **Business Process Diagrams** (React Flow) and project-scoped **AI Business Assistant** with citations and strict insufficient-evidence refusal.
- Docker Compose (`pgvector/pgvector:pg16`, `valkey/valkey:8-alpine`, optional Ollama profile), GitHub Actions CI, Apache-2.0 license, community governance docs, and synthetic AI evaluation harness.
