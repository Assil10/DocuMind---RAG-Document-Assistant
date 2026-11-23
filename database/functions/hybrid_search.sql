-- PostgreSQL / pgvector Vector + Hybrid RRF Search Functions

CREATE OR REPLACE FUNCTION public.match_document_chunks(
  p_user_id UUID,
  p_knowledge_base_id UUID,
  p_query_embedding VECTOR(3072),
  p_similarity_threshold DOUBLE PRECISION DEFAULT 0.35,
  p_top_k INTEGER DEFAULT 5
)
RETURNS TABLE (
  chunk_id UUID,
  document_id UUID,
  chunk_index INTEGER,
  content TEXT,
  page_number INTEGER,
  metadata JSONB,
  similarity DOUBLE PRECISION
)
LANGUAGE SQL
STABLE
AS $$
  SELECT
    dc.id AS chunk_id,
    dc.document_id,
    dc.chunk_index,
    dc.content,
    dc.page_number,
    dc.metadata,
    1 - (dc.embedding <=> p_query_embedding) AS similarity
  FROM public.document_chunks dc
  WHERE dc.user_id = p_user_id
    AND dc.knowledge_base_id = p_knowledge_base_id
    AND (1 - (dc.embedding <=> p_query_embedding)) >= p_similarity_threshold
  ORDER BY dc.embedding <=> p_query_embedding ASC
  LIMIT p_top_k;
$$;

CREATE OR REPLACE FUNCTION public.hybrid_search_chunks(
  p_user_id UUID,
  p_knowledge_base_id UUID,
  p_query_text TEXT,
  p_query_embedding VECTOR(3072),
  p_top_k INTEGER DEFAULT 5,
  p_rrf_k INTEGER DEFAULT 60
)
RETURNS TABLE (
  chunk_id UUID,
  document_id UUID,
  content TEXT,
  page_number INTEGER,
  vector_score DOUBLE PRECISION,
  rrf_score DOUBLE PRECISION
)
LANGUAGE SQL
STABLE
AS $$
  WITH vector_ranked AS (
    SELECT
      dc.id,
      dc.document_id,
      dc.content,
      dc.page_number,
      1 - (dc.embedding <=> p_query_embedding) AS vector_score,
      ROW_NUMBER() OVER (ORDER BY dc.embedding <=> p_query_embedding ASC) AS vec_rank
    FROM public.document_chunks dc
    WHERE dc.user_id = p_user_id
      AND dc.knowledge_base_id = p_knowledge_base_id
    LIMIT p_top_k * 4
  ),
  fts_ranked AS (
    SELECT
      dc.id,
      ROW_NUMBER() OVER (
        ORDER BY ts_rank_cd(dc.fts, plainto_tsquery('english', p_query_text)) DESC
      ) AS fts_rank
    FROM public.document_chunks dc
    WHERE dc.user_id = p_user_id
      AND dc.knowledge_base_id = p_knowledge_base_id
      AND dc.fts @@ plainto_tsquery('english', p_query_text)
    LIMIT p_top_k * 4
  )
  SELECT
    v.id AS chunk_id,
    v.document_id,
    v.content,
    v.page_number,
    v.vector_score,
    (1.0 / (p_rrf_k + v.vec_rank)) + COALESCE(1.0 / (p_rrf_k + f.fts_rank), 0.0) AS rrf_score
  FROM vector_ranked v
  LEFT JOIN fts_ranked f ON v.id = f.id
  ORDER BY rrf_score DESC
  LIMIT p_top_k;
$$;
