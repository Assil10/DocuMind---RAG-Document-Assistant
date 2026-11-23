# DocuMind System Architecture

## Overview
DocuMind separates the React SPA client from a TypeScript Express API server (`server.ts`) so that API keys, user authentication, document parsing, vector embeddings, and RAG grounding remain strictly server-side.

## Layers
1. **Frontend (`src/frontend/`)**
   - React 19 + TypeScript + Tailwind CSS v4.
   - Auth session tokens held in React memory (`api.ts`), never `localStorage`.
   - Six domain views: Dashboard, Documents, Knowledge Bases, AI Chat (SSE streaming), Evaluation Dashboard, and RAG Settings, plus a global `DocumentViewerDrawer`.
2. **Backend API (`src/backend/`)**
   - Express REST API with `zod` request validation, `multer` memory-buffered uploads, `express-rate-limit`, and `scrypt` + HMAC-SHA256 authentication.
   - Document Ingestion Pipeline: extraction (`pdfjs-dist`, `mammoth`, UTF-8) -> normalization -> token-aware chunking -> batched `gemini-embedding-2` embeddings with exponential backoff -> atomic persistence.
   - RAG Pipeline: conversational follow-up reformulation -> hybrid dense cosine + BM25 RRF retrieval + modular reranking -> Gemini structured JSON generation -> programmatic citation verification.
3. **Storage & Database (`database/` + `src/backend/repositories/`)**
   - Local atomic JSON + binary file store (`data/`) for zero-config runtime persistence, paired with full PostgreSQL + `pgvector` SQL migrations (`database/migrations/001_initial_schema.sql`) and hybrid RRF SQL functions (`database/functions/hybrid_search.sql`) for Supabase/Postgres deployments.
