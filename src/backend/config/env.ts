import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

const maxFileSizeMb = Number(process.env.MAX_FILE_SIZE_MB || '15');

export const env = {
  port: Number(process.env.PORT || '3000'),
  nodeEnv: process.env.NODE_ENV || 'development',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiGenerationModel: process.env.GEMINI_GENERATION_MODEL || 'gemini-4-hydrogen',
  geminiEmbeddingModel: process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-2',
  maxFileSizeMb: Number.isFinite(maxFileSizeMb) && maxFileSizeMb > 0 ? maxFileSizeMb : 15,
  maxFileSizeBytes:
    (Number.isFinite(maxFileSizeMb) && maxFileSizeMb > 0 ? maxFileSizeMb : 15) * 1024 * 1024,
  appUrl: process.env.APP_URL || 'http://localhost:3000',
  dataDir: path.resolve(process.cwd(), process.env.DOCUMIND_DATA_DIR || 'data'),
};
