# Database Schema & Security

SQL migrations live in `database/migrations/001_initial_schema.sql` and retrieval functions in `database/functions/hybrid_search.sql`.

## Core Tables
- `profiles`: User accounts (`id`, `email`, `full_name`, `created_at`).
- `knowledge_bases`: User-scoped document collections (`id`, `user_id`, `name`, `description`).
- `documents`: Uploaded file metadata, SHA-256 hash, page/chunk counts, and strict state machine (`uploaded`, `extracting`, `chunking`, `embedding`, `indexed`, `failed`).
- `document_chunks`: Text passages, `VECTOR(3072)` embeddings, `TSVECTOR` generated column for English full-text search, `page_number`, and JSONB metadata.
- `conversations` & `messages`: Multi-turn chat persistence with verified JSONB `citations`.
- `evaluation_questions` & `evaluation_results`: Ground-truth relevant chunk IDs and measured retrieval/generation benchmarks.

## Isolation & Indexing
- All tables enforce `user_id` ownership and Row Level Security (`auth.uid() = user_id`).
- `document_chunks` uses an HNSW index (`vector_cosine_ops`) for dense search and a GIN index on `fts` for lexical search.
