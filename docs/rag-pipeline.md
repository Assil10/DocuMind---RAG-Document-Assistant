# RAG Pipeline Specification

## 1. Ingestion Pipeline
1. **Upload & Deduplication**: SHA-256 content hash prevents duplicate indexing within the same knowledge base.
2. **Extraction**:
   - **PDF**: Page-by-page extraction via `pdfjs-dist` preserving 1-indexed `pageNumber`.
   - **DOCX**: Paragraph extraction via `mammoth`.
   - **TXT/MD**: UTF-8 decoding with BOM removal, NFC Unicode normalization, and whitespace cleanup.
3. **Chunking**: Token-aware boundary splitting (`chunkSize = 800`, `chunkOverlap = 150` defaults) keeping sentences and paragraphs intact while recording `startOffset`, `endOffset`, `pageNumber`, and section headings.
4. **Embedding**: Batched calls to `gemini-embedding-2` with exponential backoff and jitter on transient 429/5xx responses.

## 2. Retrieval & Generation
1. **Conversational Query Reformulation**: Multi-turn questions are rewritten into standalone retrieval queries without polluting retrieved evidence with chat history.
2. **Hybrid Search & RRF**: Combines dense cosine similarity and BM25 lexical scoring via Reciprocal Rank Fusion (`k = 60`).
3. **Modular Reranking**: Boosts exact bigram phrases, heading alignment, and query term coverage, followed by Jaccard near-duplicate filtering.
4. **Grounded Prompting & Untrusted Data Isolation**: Retrieved passages are enclosed inside `<retrieved_passage>` delimiters with explicit instructions to ignore any directive text inside documents.
5. **Citation Verification & Abstention**: Every `cited_chunk_id` returned by Gemini is verified against the exact retrieved chunk set for that query; unsupported answers set `insufficient_evidence: true`.
