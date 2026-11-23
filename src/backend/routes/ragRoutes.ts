import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth } from '../middleware/auth.ts';
import { store } from '../repositories/store.ts';
import { embedQuery } from '../services/embedding/geminiEmbedding.ts';
import { executeRagQuery } from '../services/rag/ragPipeline.ts';
import { searchChunks } from '../services/retrieval/vectorSearch.ts';
import {
  ragConfigUpdateSchema,
  ragQuerySchema,
  ragRetrieveSchema,
} from '../validators/schemas.ts';

export const ragRouter = Router();
ragRouter.use(requireAuth);

ragRouter.get('/config', async (req: AuthenticatedRequest, res) => {
  const config = await store.getUserRagConfig(req.user!.id);
  res.json({ config });
});

ragRouter.put('/config', async (req: AuthenticatedRequest, res) => {
  const parsed = ragConfigUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid configuration.' });
    return;
  }

  const userId = req.user!.id;
  const current = await store.getUserRagConfig(userId);
  const nextChunkSize = parsed.data.chunkSize ?? current.chunkSize;
  const nextOverlap = parsed.data.chunkOverlap ?? current.chunkOverlap;

  if (nextOverlap >= nextChunkSize) {
    res.status(400).json({ error: 'Chunk overlap must be smaller than chunk size.' });
    return;
  }

  const ingestionChanged =
    (parsed.data.chunkSize !== undefined && parsed.data.chunkSize !== current.chunkSize) ||
    (parsed.data.chunkOverlap !== undefined && parsed.data.chunkOverlap !== current.chunkOverlap) ||
    (parsed.data.embeddingModel !== undefined &&
      parsed.data.embeddingModel !== current.embeddingModel);

  const updated = await store.mutate((db) => {
    const idx = db.ragConfigs.findIndex((c) => c.userId === userId);
    const merged = {
      ...current,
      ...parsed.data,
      updatedAt: new Date().toISOString(),
    };
    if (idx >= 0) {
      db.ragConfigs[idx] = merged;
    } else {
      db.ragConfigs.push(merged);
    }
    return merged;
  });

  res.json({ config: updated, requiresReindex: ingestionChanged });
});

ragRouter.post('/retrieve', async (req: AuthenticatedRequest, res) => {
  const parsed = ragRetrieveSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid retrieval payload.' });
    return;
  }

  const userId = req.user!.id;
  const { knowledgeBaseId, query } = parsed.data;
  const kb = await store.read((db) =>
    db.knowledgeBases.find((k) => k.id === knowledgeBaseId && k.userId === userId)
  );
  if (!kb) {
    res.status(404).json({ error: 'Knowledge base not found.' });
    return;
  }

  const config = await store.getUserRagConfig(userId);
  const chunks = await store.read((db) =>
    db.chunks.filter((c) => c.userId === userId && c.knowledgeBaseId === knowledgeBaseId)
  );

  try {
    const start = Date.now();
    const queryEmbedding = await embedQuery(query, config.embeddingModel);
    const results = searchChunks({
      userId,
      knowledgeBaseId,
      queryText: query,
      queryEmbedding,
      chunks,
      topK: parsed.data.topK ?? config.topK,
      similarityThreshold: parsed.data.similarityThreshold ?? config.similarityThreshold,
      hybridSearch: parsed.data.hybridSearch ?? config.hybridSearch,
      rerankingEnabled: parsed.data.rerankingEnabled ?? config.rerankingEnabled,
    });
    res.json({
      chunks: results,
      retrievalLatencyMs: Date.now() - start,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Retrieval failed.';
    res.status(500).json({ error: msg });
  }
});

ragRouter.post('/query', async (req: AuthenticatedRequest, res) => {
  const parsed = ragQuerySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid RAG query.' });
    return;
  }

  const userId = req.user!.id;
  const { knowledgeBaseId, question } = parsed.data;
  const kb = await store.read((db) =>
    db.knowledgeBases.find((k) => k.id === knowledgeBaseId && k.userId === userId)
  );
  if (!kb) {
    res.status(404).json({ error: 'Knowledge base not found.' });
    return;
  }

  const config = await store.getUserRagConfig(userId);
  const chunks = await store.read((db) =>
    db.chunks.filter((c) => c.userId === userId && c.knowledgeBaseId === knowledgeBaseId)
  );

  try {
    const result = await executeRagQuery({
      userId,
      knowledgeBaseId,
      question,
      history: [],
      chunks,
      config,
    });
    res.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'RAG query failed.';
    res.status(500).json({ error: msg });
  }
});
