# DocuMind — AI Document Intelligence Platform

## 1. Project Introduction
DocuMind is a full-stack Retrieval-Augmented Generation (RAG) web application for ingesting multi-format documents, organizing isolated knowledge bases, querying content with grounded Gemini responses and clickable source citations, and measuring retrieval performance with Recall@K and Mean Reciprocal Rank (MRR).

## 2. Problem Statement
General-purpose LLM interfaces suffer from context limits, lack verifiable provenance, and fabricate facts when answering questions about private or domain-specific corpora. DocuMind solves this by indexing documents into dense semantic vectors and lexical full-text structures, retrieving only user-authorized passages, and programmatically verifying every citation against retrieved evidence.

## 3. Features
- **Workspace Dashboard**: Live metrics (documents, chunks, questions, knowledge bases, processing pipeline status).
- **Document Library**: Multi-file drag-and-drop upload (PDF, DOCX, TXT, MD), SHA-256 deduplication, page/chunk counters, status tracking (`uploaded` -> `extracting` -> `chunking` -> `embedding` -> `indexed` / `failed`), search, filtering, retry, and deletion.
- **Knowledge Base Management**: Isolated user-scoped collections with one-click sample ML/RAG corpus ingestion.
- **AI Chat Interface**: Streaming status stages, multi-turn conversational query reformulation, Markdown & code block rendering, answer copy/regeneration, and clickable verified citations.
- **Document Viewer**: Page-by-page extracted text highlighting, chunk inspection, and inline original PDF page preview.
- **RAG Configuration & Retrieval Sandbox**: Separate controls for ingestion parameters (chunk size, overlap, embedding model) and runtime query parameters (top-K, similarity threshold, generation model, hybrid RRF, reranking).
- **Evaluation Dashboard**: 20-question multi-category benchmark, Recall@K, Precision@K, MRR, retrieval/generation latency, abstention accuracy, and configuration comparison charts.

## 4. Technology Stack
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons, React Markdown
- **Backend**: Node.js, Express, TypeScript, Zod, Multer, Express Rate Limit
- **AI & Embeddings**: `@google/genai` (`gemini-4-hydrogen`, `gemini-3.1-flash-lite`, `gemini-embedding-2`)
- **Document Parsing**: `pdfjs-dist` (page-by-page PDF), `mammoth` (DOCX), UTF-8 normalization (TXT/MD)
- **Database & Migrations**: Atomic server-side persistent store + PostgreSQL/`pgvector` SQL migrations (`database/`)
- **Testing**: Vitest

## 5. Architecture Diagram
```
[ React SPA Client ]
        │  HTTPS + In-Memory Bearer Auth + SSE
        ▼
[ Express REST API (server.ts) ]
   ├── Auth Middleware (scrypt + HMAC-SHA256)
   ├── Document Ingestion Pipeline (PDF/DOCX/TXT/MD -> Chunker -> Gemini Embeddings)
   ├── Hybrid Retrieval Engine (Cosine Similarity + BM25 + RRF + Reranker)
   ├── Grounded RAG Pipeline (Query Rewrite -> Prompt Isolation -> Citation Validator)
   └── Evaluation Runner (Recall@K, Precision@K, MRR, Latency, Config Comparison)
```

## 6. RAG Pipeline Explanation
- **Why embeddings are needed**: Dense embeddings map semantic meaning into continuous vector space so queries match relevant passages even when exact keywords differ.
- **Why a vector database is used**: Storing embeddings alongside metadata and `pgvector` HNSW indexes enables sub-linear similarity search filtered strictly by `user_id` and `knowledge_base_id`.
- **Why chunking is necessary**: Splitting documents into ~800-token chunks with ~150-token overlap respects embedding token limits, keeps retrieval granular, and prevents severing sentences across boundaries.
- **How similarity search works**: Query vectors are compared against chunk vectors using cosine similarity, optionally fused with BM25 keyword rankings via Reciprocal Rank Fusion (`1 / (60 + rank)`).
- **How RAG reduces unsupported answers**: Gemini is instructed to answer strictly from untrusted `<retrieved_passage>` blocks, every cited chunk ID is checked against the retrieved set, and low-evidence queries trigger explicit abstention.

## 7. Database Schema
See `database/migrations/001_initial_schema.sql` and `docs/database-schema.md` for full DDL, foreign keys, `pgvector` HNSW indexes, GIN full-text search indexes, and Row Level Security (RLS) policies.

## 8. Installation Instructions
```bash
npm install
```

## 9. Environment Configuration
Copy `.env.example` to `.env` and configure:
- `GEMINI_API_KEY`: Server-side Gemini API key (configured via AI Studio Secrets or `.env`).
- `GEMINI_GENERATION_MODEL`: Default `gemini-4-hydrogen`.
- `GEMINI_EMBEDDING_MODEL`: Default `gemini-embedding-2`.
- `MAX_FILE_SIZE_MB`: Default `15`.

## 10. Supabase / PostgreSQL Setup
Apply `database/migrations/001_initial_schema.sql` and `database/functions/hybrid_search.sql` to a PostgreSQL 15+ / Supabase database with `pgvector` enabled when deploying with external Supabase credentials (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`).

## 11. Gemini API Setup
All Gemini SDK calls (`embedContent` and `generateContent`) execute exclusively on the Express backend using `@google/genai`. Never expose `GEMINI_API_KEY` to browser code.

## 12. Running Locally
```bash
npm run dev
```
The full-stack Express + Vite server listens on `http://localhost:3000`.

## 13. Running Tests
```bash
npm test
npm run lint
```

## 14. Evaluation Methodology
See `docs/evaluation.md`. Metrics (`Recall@K`, `Precision@K`, `MRR`, latency, citation validity, abstention accuracy) are computed dynamically from real queries against indexed chunks—never fabricated.

## 15. Screenshots
Run the application locally (`npm run dev`) to explore Dashboard, Document Library, Knowledge Bases, AI Chat with Citation Drawer, RAG Settings, and Evaluation Dashboard.

## 16. Deployment Instructions
Build and run via Docker / Google Cloud Run:
```bash
npm run build
npm start
# Or via Docker:
docker build -t documind .
docker run -p 3000:3000 -e GEMINI_API_KEY=... documind
```

## 17. Known Limitations
- Scanned image-only PDFs without an embedded text layer require external OCR before ingestion.
- Changing chunk size or overlap requires clicking "Re-index Existing Documents" for previously indexed files to adopt the new boundaries.

## 18. Future Improvements
- Dedicated cross-encoder neural reranker model integration.
- Asynchronous background job queue (Redis/Cloud Tasks) for large multi-hundred-page PDF batches.
- OCR pipeline fallback for scanned PDFs.
