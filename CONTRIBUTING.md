# Contributing to AnalystIQ

Thank you for your interest in contributing to **AnalystIQ**! Every contribution—bug fixes, documentation improvements, tests, and feature enhancements—helps build a stronger open-core business analysis platform.

## Getting Started

1. Fork and clone the repository.
2. Copy `.env.example` to `.env` (never commit `.env` or real secrets).
3. Start PostgreSQL (`pgvector`) and Valkey:
   ```bash
   docker compose -f infrastructure/docker/docker-compose.yml up -d postgres valkey
   ```
4. Install dependencies and prepare the database:
   ```bash
   npm install
   npm run db:generate
   npm run db:migrate:dev
   npm run db:seed
   ```
5. Run API and Web apps:
   ```bash
   npm run dev:api
   npm run dev:web
   ```

## Engineering Standards

- **TypeScript strict mode** across all workspaces.
- **No paid API lock-in:** Default features must work with local open-weight models (`Ollama`).
- **Human-in-the-loop invariant:** AI-extracted requirements must never be auto-approved.
- **Source traceability:** Preserve document/page/section anchors and honest grounding tags (`EXPLICIT`, `INFERRED`, `SUGGESTED`, `MISSING_UNCLEAR`).
- **Synthetic data only:** Never submit confidential company documents or real credentials in PRs, fixtures, or issues.
- **Open-core boundary:** Do not add proprietary Enterprise code, keys, or licensing logic to this public repository.

## Before Opening a Pull Request

Run the verification suite locally:

```bash
npm run build --workspace=@analystiq/shared
npm run build --workspace=@analystiq/core
npm run build --workspace=@analystiq/document-engine
npm run build --workspace=@analystiq/ai-engine
npm run typecheck
npm run test
```

## License

By contributing, you agree that your contributions will be licensed under the [Apache License 2.0](./LICENSE).
