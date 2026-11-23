import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth } from '../middleware/auth.ts';
import { store } from '../repositories/store.ts';
import type { DashboardStats, ProcessingStatus } from '../../shared/types.ts';

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);

dashboardRouter.get('/stats', async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;

  const stats: DashboardStats = await store.read((db) => {
    const kbs = db.knowledgeBases.filter((k) => k.userId === userId);
    const kbMap = new Map(kbs.map((k) => [k.id, k.name]));
    const docs = db.documents.filter((d) => d.userId === userId);
    const chunks = db.chunks.filter((c) => c.userId === userId);
    const convs = db.conversations.filter((c) => c.userId === userId);
    const convIds = new Set(convs.map((c) => c.id));
    const userQuestionsCount = db.messages.filter(
      (m) => convIds.has(m.conversationId) && m.role === 'user'
    ).length;

    const statusBreakdown: Record<ProcessingStatus, number> = {
      uploaded: 0,
      extracting: 0,
      chunking: 0,
      embedding: 0,
      indexed: 0,
      failed: 0,
    };
    for (const doc of docs) {
      statusBreakdown[doc.processingStatus] = (statusBreakdown[doc.processingStatus] ?? 0) + 1;
    }

    const recentDocuments = [...docs]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 6)
      .map((d) => ({
        id: d.id,
        filename: d.filename,
        mimeType: d.mimeType,
        pageCount: d.pageCount,
        chunkCount: d.chunkCount,
        processingStatus: d.processingStatus,
        knowledgeBaseId: d.knowledgeBaseId,
        knowledgeBaseName: kbMap.get(d.knowledgeBaseId) || 'Unknown',
        createdAt: d.createdAt,
      }));

    const recentConversations = [...convs]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 5)
      .map((c) => ({
        id: c.id,
        title: c.title,
        knowledgeBaseId: c.knowledgeBaseId,
        knowledgeBaseName: kbMap.get(c.knowledgeBaseId) || 'Unknown',
        messageCount: c.messageCount,
        updatedAt: c.updatedAt,
      }));

    return {
      totalDocuments: docs.length,
      indexedDocuments: statusBreakdown.indexed,
      failedDocuments: statusBreakdown.failed,
      processingDocuments:
        statusBreakdown.uploaded +
        statusBreakdown.extracting +
        statusBreakdown.chunking +
        statusBreakdown.embedding,
      totalChunks: chunks.length,
      totalQuestionsAsked: userQuestionsCount,
      totalKnowledgeBases: kbs.length,
      totalConversations: convs.length,
      recentDocuments,
      recentConversations,
      statusBreakdown,
    };
  });

  res.json(stats);
});
