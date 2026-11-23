import express from 'express';
import fs from 'fs';
import path from 'path';
import { createApiApp } from './src/backend/app.ts';
import { env } from './src/backend/config/env.ts';

async function startServer() {
  const app = createApiApp();

  // Fix /api/conversations paths cleanly so GET /api/conversations/:id works
  // Note: chatRouter handles / (POST /api/chat), /conversations, /conversations/:id
  // Mounting chatRouter at /api/conversations in app.ts means /:id resolves cleanly too.

  if (env.nodeEnv === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(env.port, '0.0.0.0', () => {
    console.log(`DocuMind server running on http://0.0.0.0:${env.port} (${env.nodeEnv})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start DocuMind server:', err);
  process.exit(1);
});
