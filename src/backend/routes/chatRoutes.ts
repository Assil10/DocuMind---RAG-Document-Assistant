import crypto from 'crypto';
import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth } from '../middleware/auth.ts';
import { store } from '../repositories/store.ts';
import { executeRagQuery } from '../services/rag/ragPipeline.ts';
import { chatRequestSchema } from '../validators/schemas.ts';
import type { ChatMessage, Conversation } from '../../shared/types.ts';

export const chatRouter = Router();
export const conversationsRouter = Router();
chatRouter.use(requireAuth);
conversationsRouter.use(requireAuth);

chatRouter.post('/', async (req: AuthenticatedRequest, res) => {
  const parsed = chatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid chat request.' });
    return;
  }

  const userId = req.user!.id;
  const { knowledgeBaseId, conversationId, message } = parsed.data;
  const useStream = req.query.stream === 'true';

  const context = await store.read((db) => {
    const kb = db.knowledgeBases.find((k) => k.id === knowledgeBaseId && k.userId === userId);
    if (!kb) return null;

    let conversation: Conversation | undefined;
    if (conversationId) {
      conversation = db.conversations.find(
        (c) => c.id === conversationId && c.userId === userId
      );
      if (!conversation) return 'CONV_NOT_FOUND' as const;
    }

    const history = conversation
      ? db.messages
          .filter((m) => m.conversationId === conversation!.id)
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      : [];

    const chunks = db.chunks.filter(
      (c) => c.userId === userId && c.knowledgeBaseId === knowledgeBaseId
    );

    return { kb, conversation, history, chunks };
  });

  if (!context) {
    res.status(404).json({ error: 'Knowledge base not found.' });
    return;
  }
  if (context === 'CONV_NOT_FOUND') {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }

  const config = await store.getUserRagConfig(userId);
  const activeConvId = context.conversation?.id ?? crypto.randomUUID();
  const now = new Date().toISOString();

  // Persist user message immediately and create conversation if needed
  const userMessage: ChatMessage = {
    id: crypto.randomUUID(),
    conversationId: activeConvId,
    role: 'user',
    content: message,
    createdAt: now,
  };

  await store.mutate((db) => {
    if (!context.conversation) {
      const title = message.length > 56 ? `${message.slice(0, 56).trim()}...` : message;
      db.conversations.push({
        id: activeConvId,
        userId,
        knowledgeBaseId,
        title,
        messageCount: 1,
        createdAt: now,
        updatedAt: now,
      });
    } else {
      const target = db.conversations.find((c) => c.id === activeConvId);
      if (target) {
        target.messageCount += 1;
        target.updatedAt = now;
      }
    }
    db.messages.push(userMessage);
  });

  if (useStream) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
  }

  const sendEvent = (event: string, data: unknown) => {
    if (useStream) {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
  };

  try {
    const ragResult = await executeRagQuery({
      userId,
      knowledgeBaseId,
      question: message,
      history: context.history,
      chunks: context.chunks,
      config,
      onStatus: (stage) => sendEvent('status', { stage }),
    });

    const assistantTime = new Date().toISOString();
    const assistantMessage: ChatMessage = {
      id: crypto.randomUUID(),
      conversationId: activeConvId,
      role: 'assistant',
      content: ragResult.answer,
      citations: ragResult.citations,
      confidence: ragResult.confidence,
      insufficientEvidence: ragResult.insufficientEvidence,
      followUpQuestions: ragResult.followUpQuestions,
      retrievalLatencyMs: ragResult.retrievalLatencyMs,
      generationLatencyMs: ragResult.generationLatencyMs,
      reformulatedQuery: ragResult.reformulatedQuery,
      retrievedChunksCount: ragResult.retrievedChunks.length,
      createdAt: assistantTime,
    };

    const updatedConversation = await store.mutate((db) => {
      db.messages.push(assistantMessage);
      const conv = db.conversations.find((c) => c.id === activeConvId);
      if (conv) {
        conv.messageCount += 1;
        conv.updatedAt = assistantTime;
      }
      return conv!;
    });

    const payload = {
      conversation: updatedConversation,
      userMessage,
      assistantMessage,
      retrievedChunks: ragResult.retrievedChunks,
    };

    if (useStream) {
      sendEvent('result', payload);
      res.end();
    } else {
      res.json(payload);
    }
  } catch (err: unknown) {
    console.error('RAG chat error:', err);
    await store.mutate((db) => {
      db.messages = db.messages.filter((m) => m.id !== userMessage.id);
      const conv = db.conversations.find((c) => c.id === activeConvId);
      if (conv) {
        const remaining = db.messages.filter((m) => m.conversationId === activeConvId).length;
        if (remaining === 0 && !context.conversation) {
          db.conversations = db.conversations.filter((c) => c.id !== activeConvId);
        } else {
          conv.messageCount = remaining;
        }
      }
    });
    const errMsg = err instanceof Error ? err.message : 'Failed to generate response.';
    const status = (err as { statusCode?: number })?.statusCode || 500;
    if (useStream) {
      sendEvent('error', { error: errMsg });
      res.end();
    } else {
      res.status(status).json({ error: errMsg });
    }
  }
});

conversationsRouter.get('/', async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const conversations = await store.read((db) =>
    db.conversations
      .filter((c) => c.userId === userId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  );
  res.json({ conversations });
});

conversationsRouter.get('/:id', async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const id = String(req.params.id);

  const payload = await store.read((db) => {
    const conversation = db.conversations.find((c) => c.id === id && c.userId === userId);
    if (!conversation) return null;
    const messages = db.messages
      .filter((m) => m.conversationId === id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return { conversation, messages };
  });

  if (!payload) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  res.json(payload);
});

conversationsRouter.post('/:id/regenerate', async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const id = String(req.params.id);

  const data = await store.read((db) => {
    const conv = db.conversations.find((c) => c.id === id && c.userId === userId);
    if (!conv) return null;
    const messages = db.messages
      .filter((m) => m.conversationId === id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const chunks = db.chunks.filter(
      (c) => c.userId === userId && c.knowledgeBaseId === conv.knowledgeBaseId
    );
    return { conv, messages, chunks };
  });

  if (!data) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }

  const lastUserMsg = [...data.messages].reverse().find((m) => m.role === 'user');
  if (!lastUserMsg) {
    res.status(400).json({ error: 'No user prompt found to regenerate.' });
    return;
  }

  const lastUserIdx = data.messages.findIndex((m) => m.id === lastUserMsg.id);
  const priorHistory = data.messages.slice(0, lastUserIdx);
  const config = await store.getUserRagConfig(userId);

  try {
    const ragResult = await executeRagQuery({
      userId,
      knowledgeBaseId: data.conv.knowledgeBaseId,
      question: lastUserMsg.content,
      history: priorHistory,
      chunks: data.chunks,
      config,
    });

    const assistantTime = new Date().toISOString();
    const newAssistantMsg: ChatMessage = {
      id: crypto.randomUUID(),
      conversationId: id,
      role: 'assistant',
      content: ragResult.answer,
      citations: ragResult.citations,
      confidence: ragResult.confidence,
      insufficientEvidence: ragResult.insufficientEvidence,
      followUpQuestions: ragResult.followUpQuestions,
      retrievalLatencyMs: ragResult.retrievalLatencyMs,
      generationLatencyMs: ragResult.generationLatencyMs,
      reformulatedQuery: ragResult.reformulatedQuery,
      retrievedChunksCount: ragResult.retrievedChunks.length,
      createdAt: assistantTime,
    };

    const messages = await store.mutate((db) => {
      // Remove any trailing assistant messages after the last user message
      const keepIds = new Set(data.messages.slice(0, lastUserIdx + 1).map((m) => m.id));
      db.messages = db.messages.filter(
        (m) => m.conversationId !== id || keepIds.has(m.id)
      );
      db.messages.push(newAssistantMsg);

      const conv = db.conversations.find((c) => c.id === id);
      if (conv) {
        const updatedMsgs = db.messages.filter((m) => m.conversationId === id);
        conv.messageCount = updatedMsgs.length;
        conv.updatedAt = assistantTime;
      }

      return db.messages
        .filter((m) => m.conversationId === id)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    });

    res.json({ assistantMessage: newAssistantMsg, messages });
  } catch (err: unknown) {
    console.error('Regenerate error:', err);
    const errMsg = err instanceof Error ? err.message : 'Failed to regenerate answer.';
    res.status(500).json({ error: errMsg });
  }
});

conversationsRouter.delete('/:id/messages', async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const id = String(req.params.id);

  const ok = await store.mutate((db) => {
    const conv = db.conversations.find((c) => c.id === id && c.userId === userId);
    if (!conv) return false;
    db.messages = db.messages.filter((m) => m.conversationId !== id);
    conv.messageCount = 0;
    conv.updatedAt = new Date().toISOString();
    return true;
  });

  if (!ok) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  res.json({ ok: true });
});

conversationsRouter.delete('/:id', async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const id = String(req.params.id);

  const ok = await store.mutate((db) => {
    const idx = db.conversations.findIndex((c) => c.id === id && c.userId === userId);
    if (idx === -1) return false;
    db.conversations.splice(idx, 1);
    db.messages = db.messages.filter((m) => m.conversationId !== id);
    return true;
  });

  if (!ok) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  res.json({ ok: true });
});
