import fs from 'fs/promises';
import path from 'path';
import type {
  ChatMessage,
  Conversation,
  DocumentChunk,
  DocumentRecord,
  EvaluationQuestion,
  EvaluationResult,
  KnowledgeBase,
  RagConfig,
  UserProfile,
} from '../../shared/types.ts';
import { createDefaultRagConfig } from '../../shared/constants.ts';
import { env } from '../config/env.ts';

export interface StoredUser extends UserProfile {
  passwordHash: string;
  passwordSalt: string;
}

export interface StoreSchema {
  users: StoredUser[];
  knowledgeBases: KnowledgeBase[];
  documents: DocumentRecord[];
  chunks: DocumentChunk[];
  conversations: Conversation[];
  messages: ChatMessage[];
  ragConfigs: RagConfig[];
  evaluationQuestions: EvaluationQuestion[];
  evaluationResults: EvaluationResult[];
}

const EMPTY_STORE: StoreSchema = {
  users: [],
  knowledgeBases: [],
  documents: [],
  chunks: [],
  conversations: [],
  messages: [],
  ragConfigs: [],
  evaluationQuestions: [],
  evaluationResults: [],
};

class DocuMindStore {
  private data: StoreSchema | null = null;
  private writeQueue: Promise<void> = Promise.resolve();
  private dataDir: string;
  private storeFile: string;
  private uploadsDir: string;

  constructor(baseDir: string = env.dataDir) {
    this.dataDir = path.resolve(baseDir);
    this.storeFile = path.join(this.dataDir, 'documind-store.json');
    this.uploadsDir = path.join(this.dataDir, 'uploads');
  }

  public setBaseDir(baseDir: string): void {
    this.dataDir = path.resolve(baseDir);
    this.storeFile = path.join(this.dataDir, 'documind-store.json');
    this.uploadsDir = path.join(this.dataDir, 'uploads');
    this.data = null;
  }

  public getUploadsDir(): string {
    return this.uploadsDir;
  }

  private async ensureLoaded(): Promise<StoreSchema> {
    if (this.data) {
      return this.data;
    }
    await fs.mkdir(this.dataDir, { recursive: true });
    await fs.mkdir(this.uploadsDir, { recursive: true });
    try {
      const raw = await fs.readFile(this.storeFile, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<StoreSchema>;
      this.data = {
        users: parsed.users ?? [],
        knowledgeBases: parsed.knowledgeBases ?? [],
        documents: parsed.documents ?? [],
        chunks: parsed.chunks ?? [],
        conversations: parsed.conversations ?? [],
        messages: parsed.messages ?? [],
        ragConfigs: parsed.ragConfigs ?? [],
        evaluationQuestions: parsed.evaluationQuestions ?? [],
        evaluationResults: parsed.evaluationResults ?? [],
      };
    } catch (err: unknown) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'ENOENT') {
        this.data = structuredClone(EMPTY_STORE);
        await this.persist();
      } else {
        throw err;
      }
    }
    return this.data;
  }

  private persist(): Promise<void> {
    this.writeQueue = this.writeQueue.then(async () => {
      if (!this.data) return;
      await fs.mkdir(this.dataDir, { recursive: true });
      const tmpPath = `${this.storeFile}.${process.pid}.${Date.now()}.tmp`;
      await fs.writeFile(tmpPath, JSON.stringify(this.data), 'utf-8');
      await fs.rename(tmpPath, this.storeFile);
    });
    return this.writeQueue;
  }

  public async mutate<T>(fn: (db: StoreSchema) => T | Promise<T>): Promise<T> {
    const db = await this.ensureLoaded();
    const result = await fn(db);
    await this.persist();
    return result;
  }

  public async read<T>(fn: (db: StoreSchema) => T | Promise<T>): Promise<T> {
    const db = await this.ensureLoaded();
    return fn(db);
  }

  public async saveUploadedFile(
    userId: string,
    documentId: string,
    ext: string,
    buffer: Buffer
  ): Promise<string> {
    const safeUserDir = path.resolve(this.uploadsDir, userId.replace(/[^a-zA-Z0-9_-]/g, '_'));
    if (!safeUserDir.startsWith(this.uploadsDir + path.sep)) {
      throw new Error('Invalid storage path');
    }
    await fs.mkdir(safeUserDir, { recursive: true });
    const safeExt = ext.toLowerCase().replace(/[^a-z0-9.]/g, '');
    const safeFile = `${documentId.replace(/[^a-zA-Z0-9_-]/g, '_')}${safeExt}`;
    const resolvedPath = path.resolve(safeUserDir, safeFile);
    if (!resolvedPath.startsWith(safeUserDir + path.sep)) {
      throw new Error('Invalid file path');
    }
    await fs.writeFile(resolvedPath, buffer);
    return path.relative(this.uploadsDir, resolvedPath);
  }

  public async readUploadedFile(storagePath: string): Promise<Buffer> {
    const resolved = path.resolve(this.uploadsDir, storagePath);
    if (!resolved.startsWith(this.uploadsDir + path.sep)) {
      throw new Error('Access denied: invalid storage path');
    }
    return fs.readFile(resolved);
  }

  public async deleteUploadedFile(storagePath: string): Promise<void> {
    if (!storagePath) return;
    const resolved = path.resolve(this.uploadsDir, storagePath);
    if (!resolved.startsWith(this.uploadsDir + path.sep)) {
      return;
    }
    try {
      await fs.unlink(resolved);
    } catch {
      // Ignore if file already removed
    }
  }

  public async getUserRagConfig(userId: string): Promise<RagConfig> {
    return this.mutate((db) => {
      const existing = db.ragConfigs.find((c) => c.userId === userId);
      if (existing) return existing;
      const created = createDefaultRagConfig(userId);
      db.ragConfigs.push(created);
      return created;
    });
  }

  public async recomputeKnowledgeBaseCounts(
    db: StoreSchema,
    knowledgeBaseId: string
  ): Promise<void> {
    const kb = db.knowledgeBases.find((k) => k.id === knowledgeBaseId);
    if (!kb) return;
    const kbDocs = db.documents.filter((d) => d.knowledgeBaseId === knowledgeBaseId);
    const kbChunks = db.chunks.filter((c) => c.knowledgeBaseId === knowledgeBaseId);
    kb.documentCount = kbDocs.length;
    kb.chunkCount = kbChunks.length;
  }
}

export const store = new DocuMindStore();
