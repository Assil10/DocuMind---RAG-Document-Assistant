import crypto from 'crypto';
import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth } from '../middleware/auth.ts';
import { store } from '../repositories/store.ts';
import {
  compareRetrievalConfigurations,
  runEvaluationSuite,
  summarizeEvaluationResults,
} from '../services/evaluation/evaluator.ts';
import { createEvalQuestionSchema, runEvalSchema } from '../validators/schemas.ts';

export const evaluationRouter = Router();
evaluationRouter.use(requireAuth);

evaluationRouter.get('/questions', async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const kbId = typeof req.query.knowledgeBaseId === 'string' ? req.query.knowledgeBaseId : undefined;
  const questions = await store.read((db) =>
    db.evaluationQuestions.filter(
      (q) => q.userId === userId && (!kbId || q.knowledgeBaseId === kbId)
    )
  );
  res.json({ questions });
});

evaluationRouter.post('/questions', async (req: AuthenticatedRequest, res) => {
  const parsed = createEvalQuestionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid evaluation question.' });
    return;
  }

  const userId = req.user!.id;
  const { knowledgeBaseId, question, expectedAnswer, category, relevantChunkIds } = parsed.data;

  const kb = await store.read((db) =>
    db.knowledgeBases.find((k) => k.id === knowledgeBaseId && k.userId === userId)
  );
  if (!kb) {
    res.status(404).json({ error: 'Knowledge base not found.' });
    return;
  }

  const created = await store.mutate((db) => {
    const validChunkSet = new Set(
      db.chunks
        .filter((c) => c.userId === userId && c.knowledgeBaseId === knowledgeBaseId)
        .map((c) => c.id)
    );
    const filteredRelevant = relevantChunkIds.filter((id) => validChunkSet.has(id));

    const item = {
      id: crypto.randomUUID(),
      userId,
      knowledgeBaseId,
      question,
      expectedAnswer,
      category,
      relevantChunkIds: filteredRelevant,
      createdAt: new Date().toISOString(),
    };
    db.evaluationQuestions.push(item);
    return item;
  });

  res.status(201).json({ question: created });
});

evaluationRouter.delete('/questions/:id', async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const id = String(req.params.id);

  const deleted = await store.mutate((db) => {
    const idx = db.evaluationQuestions.findIndex((q) => q.id === id && q.userId === userId);
    if (idx === -1) return false;
    db.evaluationQuestions.splice(idx, 1);
    db.evaluationResults = db.evaluationResults.filter((r) => r.evaluationQuestionId !== id);
    return true;
  });

  if (!deleted) {
    res.status(404).json({ error: 'Evaluation question not found.' });
    return;
  }
  res.json({ ok: true });
});

evaluationRouter.post('/run', async (req: AuthenticatedRequest, res) => {
  const parsed = runEvalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid evaluation run payload.' });
    return;
  }

  const userId = req.user!.id;
  const { knowledgeBaseId, limit } = parsed.data;

  const data = await store.read((db) => {
    const kb = db.knowledgeBases.find((k) => k.id === knowledgeBaseId && k.userId === userId);
    if (!kb) return null;
    const questions = db.evaluationQuestions.filter(
      (q) => q.userId === userId && q.knowledgeBaseId === knowledgeBaseId
    );
    const chunks = db.chunks.filter(
      (c) => c.userId === userId && c.knowledgeBaseId === knowledgeBaseId
    );
    return { kb, questions, chunks };
  });

  if (!data) {
    res.status(404).json({ error: 'Knowledge base not found.' });
    return;
  }
  if (data.questions.length === 0) {
    res.status(400).json({
      error:
        'No evaluation questions found for this knowledge base. Add questions or load the sample corpus first.',
    });
    return;
  }
  if (data.chunks.length === 0) {
    res.status(400).json({
      error: 'Knowledge base has no indexed chunks. Upload and index documents before evaluating.',
    });
    return;
  }

  const config = await store.getUserRagConfig(userId);

  try {
    const newResults = await runEvaluationSuite({
      userId,
      knowledgeBaseId,
      questions: data.questions,
      chunks: data.chunks,
      config,
      limit,
    });

    await store.mutate((db) => {
      const evaluatedQuestionIds = new Set(newResults.map((r) => r.evaluationQuestionId));
      db.evaluationResults = db.evaluationResults.filter(
        (r) =>
          !(
            r.userId === userId &&
            r.knowledgeBaseId === knowledgeBaseId &&
            evaluatedQuestionIds.has(r.evaluationQuestionId)
          )
      );
      db.evaluationResults.push(...newResults);
    });

    const summary = summarizeEvaluationResults(data.questions, newResults);
    res.json({ results: newResults, summary });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Evaluation run failed.';
    const status = (err as { statusCode?: number })?.statusCode || 500;
    res.status(status).json({ error: message });
  }
});

evaluationRouter.post('/compare', async (req: AuthenticatedRequest, res) => {
  const parsed = runEvalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid comparison payload.' });
    return;
  }

  const userId = req.user!.id;
  const { knowledgeBaseId } = parsed.data;

  const data = await store.read((db) => {
    const kb = db.knowledgeBases.find((k) => k.id === knowledgeBaseId && k.userId === userId);
    if (!kb) return null;
    const questions = db.evaluationQuestions.filter(
      (q) => q.userId === userId && q.knowledgeBaseId === knowledgeBaseId
    );
    const chunks = db.chunks.filter(
      (c) => c.userId === userId && c.knowledgeBaseId === knowledgeBaseId
    );
    return { questions, chunks };
  });

  if (!data) {
    res.status(404).json({ error: 'Knowledge base not found.' });
    return;
  }

  const config = await store.getUserRagConfig(userId);
  try {
    const comparisons = await compareRetrievalConfigurations({
      userId,
      knowledgeBaseId,
      questions: data.questions,
      chunks: data.chunks,
      baseConfig: config,
    });
    res.json({ comparisons });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Configuration comparison failed.';
    res.status(500).json({ error: message });
  }
});

evaluationRouter.get('/results', async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const kbId = typeof req.query.knowledgeBaseId === 'string' ? req.query.knowledgeBaseId : undefined;
  const results = await store.read((db) =>
    db.evaluationResults
      .filter((r) => r.userId === userId && (!kbId || r.knowledgeBaseId === kbId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  );
  res.json({ results });
});

evaluationRouter.get('/metrics', async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const kbId = typeof req.query.knowledgeBaseId === 'string' ? req.query.knowledgeBaseId : undefined;

  const { questions, results } = await store.read((db) => ({
    questions: db.evaluationQuestions.filter(
      (q) => q.userId === userId && (!kbId || q.knowledgeBaseId === kbId)
    ),
    results: db.evaluationResults.filter(
      (r) => r.userId === userId && (!kbId || r.knowledgeBaseId === kbId)
    ),
  }));

  const summary = summarizeEvaluationResults(questions, results);
  res.json({ summary, results });
});
