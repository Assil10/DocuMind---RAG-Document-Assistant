import { z } from 'zod';

export const signupSchema = z.object({
  email: z.string().trim().email('Valid email address is required.').max(160),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(100),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email address is required.'),
  password: z.string().min(1, 'Password is required.'),
});

export const createKnowledgeBaseSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80),
  description: z.string().trim().max(400).optional().default(''),
});

export const chatRequestSchema = z.object({
  knowledgeBaseId: z.string().min(1, 'Knowledge base ID is required.'),
  conversationId: z.string().optional(),
  message: z.string().trim().min(1, 'Message cannot be empty.').max(4000),
});

export const ragQuerySchema = z.object({
  knowledgeBaseId: z.string().min(1, 'Knowledge base ID is required.'),
  question: z.string().trim().min(1, 'Question cannot be empty.').max(4000),
});

export const ragRetrieveSchema = z.object({
  knowledgeBaseId: z.string().min(1, 'Knowledge base ID is required.'),
  query: z.string().trim().min(1, 'Query cannot be empty.').max(2000),
  topK: z.number().int().min(1).max(20).optional(),
  similarityThreshold: z.number().min(0).max(1).optional(),
  hybridSearch: z.boolean().optional(),
  rerankingEnabled: z.boolean().optional(),
});

export const ragConfigUpdateSchema = z.object({
  chunkSize: z.number().int().min(150).max(3000).optional(),
  chunkOverlap: z.number().int().min(0).max(1000).optional(),
  embeddingModel: z.enum(['gemini-embedding-2']).optional(),
  topK: z.number().int().min(1).max(20).optional(),
  similarityThreshold: z.number().min(0).max(0.95).optional(),
  generationModel: z.enum(['gemini-4-hydrogen', 'gemini-3.1-flash-lite']).optional(),
  maxOutputTokens: z.number().int().min(256).max(8192).optional(),
  temperature: z.number().min(0).max(1).optional(),
  hybridSearch: z.boolean().optional(),
  rerankingEnabled: z.boolean().optional(),
});

export const createEvalQuestionSchema = z.object({
  knowledgeBaseId: z.string().min(1, 'Knowledge base ID is required.'),
  question: z.string().trim().min(4, 'Question is too short.').max(1000),
  expectedAnswer: z.string().trim().min(2, 'Expected answer is required.').max(2000),
  category: z.enum(['factual', 'multi_passage', 'multi_document', 'unanswerable', 'followup']),
  relevantChunkIds: z.array(z.string()).optional().default([]),
});

export const runEvalSchema = z.object({
  knowledgeBaseId: z.string().min(1, 'Knowledge base ID is required.'),
  limit: z.number().int().min(1).max(50).optional(),
});
