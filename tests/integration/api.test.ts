import fs from 'fs/promises';
import type http from 'http';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiApp } from '../../src/backend/app.ts';
import { store } from '../../src/backend/repositories/store.ts';

describe('API Integration & Auth Isolation', () => {
  let server: http.Server;
  let baseUrl = '';
  let tempDir = '';

  beforeAll(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'documind-test-'));
    store.setBaseDir(tempDir);
    const app = createApiApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr !== 'string') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('rejects unauthenticated access to protected routes', async () => {
    const res = await fetch(`${baseUrl}/api/knowledge-bases`);
    expect(res.status).toBe(401);
  });

  it('enforces signup, login, knowledge base isolation, and RAG config validation', async () => {
    // 1. User A signs up
    const signupA = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'alice@example.com',
        password: 'strongpassword1',
        fullName: 'Alice Researcher',
      }),
    });
    expect(signupA.status).toBe(201);
    const dataA = await signupA.json();
    expect(dataA.token).toBeTruthy();

    // 2. User B signs up
    const signupB = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'bob@example.com',
        password: 'strongpassword2',
        fullName: 'Bob Engineer',
      }),
    });
    expect(signupB.status).toBe(201);
    const dataB = await signupB.json();

    // 3. User A creates a Knowledge Base
    const kbRes = await fetch(`${baseUrl}/api/knowledge-bases`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${dataA.token}`,
      },
      body: JSON.stringify({
        name: 'Alice ML Corpus',
        description: 'Private research docs',
      }),
    });
    expect(kbRes.status).toBe(201);
    const kbData = await kbRes.json();
    const kbId = kbData.knowledgeBase.id;

    // 4. User B cannot access User A's Knowledge Base
    const crossAccess = await fetch(`${baseUrl}/api/knowledge-bases/${kbId}`, {
      headers: { Authorization: `Bearer ${dataB.token}` },
    });
    expect(crossAccess.status).toBe(404);

    // 5. User A updates RAG config and rejects invalid overlap >= chunkSize
    const badCfg = await fetch(`${baseUrl}/api/rag/config`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${dataA.token}`,
      },
      body: JSON.stringify({ chunkSize: 300, chunkOverlap: 400 }),
    });
    expect(badCfg.status).toBe(400);

    const goodCfg = await fetch(`${baseUrl}/api/rag/config`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${dataA.token}`,
      },
      body: JSON.stringify({ chunkSize: 600, chunkOverlap: 100, topK: 4 }),
    });
    expect(goodCfg.status).toBe(200);
    const cfgJson = await goodCfg.json();
    expect(cfgJson.requiresReindex).toBe(true);
    expect(cfgJson.config.topK).toBe(4);
  });
});
