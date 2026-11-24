export type ProcessingStatus =
  | 'uploaded'
  | 'extracting'
  | 'chunking'
  | 'embedding'
  | 'indexed'
  | 'failed';

export type RagConfidence = 'high' | 'medium' | 'low' | 'insufficient';

export type EvaluationCategory =
  | 'factual'
  | 'multi_passage'
  | 'multi_document'
  | 'unanswerable'
  | 'followup';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  createdAt: string;
}

export interface KnowledgeBase {
  id: string;
  userId: string;
  name: string;
  description: string;
  documentCount: number;
  chunkCount: number;
  createdAt: string;
}

export interface ExtractedPage {
  pageNumber: number;
  text: string;
}

export interface DocumentRecord {
  id: string;
  userId: string;
  knowledgeBaseId: string;
  filename: string;
  storagePath: string;
  mimeType: string;
  fileSize: number;
  fileHash: string;
  pageCount: number;
  chunkCount: number;
  embeddedChunkCount?: number;
  totalChunksToEmbed?: number;
  processingStatus: ProcessingStatus;
  processingError: string | null;
  embeddingModel: string | null;
  embeddingDimensions: number | null;
  extractedPages: ExtractedPage[];
  createdAt: string;
  updatedAt: string;
}

export interface DocumentChunk {
  id: string;
  userId: string;
  documentId: string;
  knowledgeBaseId: string;
  chunkIndex: number;
  content: string;
  embedding: number[];
  pageNumber: number | null;
  startOffset: number;
  endOffset: number;
  tokenCount: number;
  metadata: {
    heading?: string;
    documentName: string;
    mimeType: string;
  };
  createdAt: string;
}

export interface RetrievedChunk {
  chunkId: string;
  documentId: string;
  documentName: string;
  knowledgeBaseId: string;
  chunkIndex: number;
  content: string;
  pageNumber: number | null;
  startOffset: number;
  endOffset: number;
  vectorScore: number;
  lexicalScore: number;
  rrfScore: number;
  rerankScore?: number;
  finalScore: number;
  heading?: string;
}

export interface Citation {
  documentId: string;
  documentName: string;
  chunkId: string;
  chunkIndex: number;
  pageNumber: number | null;
  excerpt: string;
  similarityScore: number;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: Citation[];
  confidence?: RagConfidence;
  insufficientEvidence?: boolean;
  followUpQuestions?: string[];
  retrievalLatencyMs?: number;
  generationLatencyMs?: number;
  reformulatedQuery?: string;
  retrievedChunksCount?: number;
  createdAt: string;
}

export interface Conversation {
  id: string;
  userId: string;
  knowledgeBaseId: string;
  title: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface RagConfig {
  userId: string;
  // Ingestion settings
  chunkSize: number;
  chunkOverlap: number;
  embeddingModel: string;
  // Querying settings
  topK: number;
  similarityThreshold: number;
  generationModel: string;
  maxOutputTokens: number;
  temperature: number;
  hybridSearch: boolean;
  rerankingEnabled: boolean;
  updatedAt: string;
}

export interface EvaluationQuestion {
  id: string;
  userId: string;
  knowledgeBaseId: string;
  question: string;
  expectedAnswer: string;
  category: EvaluationCategory;
  relevantChunkIds: string[];
  createdAt: string;
}

export interface EvaluationResult {
  id: string;
  userId: string;
  knowledgeBaseId: string;
  evaluationQuestionId: string;
  question: string;
  category: EvaluationCategory;
  recallAtK: number;
  precisionAtK: number;
  reciprocalRank: number;
  retrievalLatencyMs: number;
  generationLatencyMs: number;
  retrievedChunkCount: number;
  retrievedChunkIds: string[];
  answer: string;
  citationCount: number;
  citationValid: boolean;
  insufficientEvidence: boolean;
  configuration: {
    topK: number;
    similarityThreshold: number;
    chunkSize: number;
    chunkOverlap: number;
    hybridSearch: boolean;
    rerankingEnabled: boolean;
    generationModel: string;
    embeddingModel: string;
  };
  createdAt: string;
}

export interface EvaluationMetricsSummary {
  totalQuestions: number;
  evaluatedCount: number;
  meanRecallAtK: number;
  meanPrecisionAtK: number;
  mrr: number;
  avgRetrievalLatencyMs: number;
  avgGenerationLatencyMs: number;
  avgRetrievedChunks: number;
  retrievalFailureRate: number;
  citationValidityRate: number;
  abstentionAccuracy: number;
  byCategory: Record<
    EvaluationCategory,
    {
      count: number;
      meanRecallAtK: number;
      mrr: number;
      avgLatencyMs: number;
    }
  >;
}

export interface ComparisonRunResult {
  label: string;
  topK: number;
  hybridSearch: boolean;
  rerankingEnabled: boolean;
  meanRecallAtK: number;
  meanPrecisionAtK: number;
  mrr: number;
  avgRetrievalLatencyMs: number;
  retrievalFailureRate: number;
  avgRetrievedChunks: number;
}

export interface DashboardStats {
  totalDocuments: number;
  indexedDocuments: number;
  failedDocuments: number;
  processingDocuments: number;
  totalChunks: number;
  totalQuestionsAsked: number;
  totalKnowledgeBases: number;
  totalConversations: number;
  recentDocuments: Array<{
    id: string;
    filename: string;
    mimeType: string;
    pageCount: number;
    chunkCount: number;
    processingStatus: ProcessingStatus;
    knowledgeBaseId: string;
    knowledgeBaseName: string;
    createdAt: string;
  }>;
  recentConversations: Array<{
    id: string;
    title: string;
    knowledgeBaseId: string;
    knowledgeBaseName: string;
    messageCount: number;
    updatedAt: string;
  }>;
  statusBreakdown: Record<ProcessingStatus, number>;
}
