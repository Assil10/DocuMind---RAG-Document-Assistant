import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { env } from './config/env.ts';
import { authRouter } from './routes/authRoutes.ts';
import { chatRouter, conversationsRouter } from './routes/chatRoutes.ts';
import { dashboardRouter } from './routes/dashboardRoutes.ts';
import { documentRouter } from './routes/documentRoutes.ts';
import { evaluationRouter } from './routes/evaluationRoutes.ts';
import { knowledgeBaseRouter } from './routes/knowledgeBaseRoutes.ts';
import { ragRouter } from './routes/ragRoutes.ts';

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Please try again shortly.' },
  });

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Rate limit exceeded. Please wait a moment before retrying.' },
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      maxFileSizeMb: env.maxFileSizeMb,
    });
  });

  app.use('/api/auth', authLimiter, authRouter);
  app.use('/api/dashboard', apiLimiter, dashboardRouter);
  app.use('/api/knowledge-bases', apiLimiter, knowledgeBaseRouter);
  app.use('/api/documents', apiLimiter, documentRouter);
  app.use('/api/chat', apiLimiter, chatRouter);
  app.use('/api/conversations', apiLimiter, conversationsRouter);
  app.use('/api/rag', apiLimiter, ragRouter);
  app.use('/api/evaluation', apiLimiter, evaluationRouter);

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({
          error: `File exceeds the maximum allowed size of ${env.maxFileSizeMb} MB.`,
        });
        return;
      }
      res.status(400).json({ error: `Upload error: ${err.message}` });
      return;
    }

    console.error('Unhandled API error:', err);
    res.status(500).json({ error: 'An unexpected internal error occurred.' });
  });

  return app;
}
