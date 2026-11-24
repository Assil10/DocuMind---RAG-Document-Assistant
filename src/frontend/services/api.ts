import type {
  ChatMessage,
  ComparisonRunResult,
  Conversation,
  DashboardStats,
  DocumentChunk,
  DocumentRecord,
  EvaluationCategory,
  EvaluationMetricsSummary,
  EvaluationQuestion,
  EvaluationResult,
  KnowledgeBase,
  RagConfig,
  RetrievedChunk,
  UserProfile,
} from '../../shared/types.ts';

let memoryToken: string | null = null;

export function setApiToken(token: string | null): void {
  memoryToken = token;
}

export function getApiToken(): string | null {
  return memoryToken;
}

export class ApiError extends Error {
  public readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  if (!(init.body instanceof FormData) && !headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...init, headers });
  const text = await res.text();
  let data: unknown = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    const errObj = data as { error?: string };
    throw new ApiError(errObj.error || `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

export const api = {
  health: () =>
    request<{ status: string; geminiConfigured: boolean; maxFileSizeMb: number }>('/api/health'),

  auth: {
    signup: (payload: { email: string; password: string; fullName: string }) =>
      request<{ user: UserProfile; token: string }>('/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    login: (payload: { email: string; password: string }) =>
      request<{ user: UserProfile; token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
    me: () => request<{ user: UserProfile }>('/api/auth/me'),
  },

  dashboard: {
    stats: () => request<DashboardStats>('/api/dashboard/stats'),
  },

  knowledgeBases: {
    list: () => request<{ knowledgeBases: KnowledgeBase[] }>('/api/knowledge-bases'),
    create: (payload: { name: string; description: string }) =>
      request<{ knowledgeBase: KnowledgeBase }>('/api/knowledge-bases', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    get: (id: string) =>
      request<{
        knowledgeBase: KnowledgeBase;
        documents: Array<Omit<DocumentRecord, 'extractedPages'>>;
      }>(`/api/knowledge-bases/${encodeURIComponent(id)}`),
    delete: (id: string) =>
      request<{ ok: boolean }>(`/api/knowledge-bases/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
    seedSample: (id: string) =>
      request<{
        documents: Array<Omit<DocumentRecord, 'extractedPages'>>;
        questionsAdded: number;
      }>(`/api/knowledge-bases/${encodeURIComponent(id)}/seed-sample`, {
        method: 'POST',
      }),
  },

  documents: {
    list: (knowledgeBaseId?: string) => {
      const qs = knowledgeBaseId
        ? `?knowledgeBaseId=${encodeURIComponent(knowledgeBaseId)}`
        : '';
      return request<{ documents: Array<Omit<DocumentRecord, 'extractedPages'>> }>(
        `/api/documents${qs}`
      );
    },
    get: (id: string) =>
      request<{
        document: DocumentRecord;
        chunks: Array<Omit<DocumentChunk, 'embedding'>>;
      }>(`/api/documents/${encodeURIComponent(id)}`),
    getFileUrl: (id: string, page?: number | null) => {
      const tokenParam = memoryToken ? `?token=${encodeURIComponent(memoryToken)}` : '';
      const pageHash = page ? `#page=${page}` : '';
      return `/api/documents/${encodeURIComponent(id)}/file${tokenParam}${pageHash}`;
    },
    upload: (
      knowledgeBaseId: string,
      files: File[],
      onProgress?: (pct: number) => void
    ): Promise<{
      results: Array<{
        filename: string;
        status: 'indexed' | 'processing' | 'duplicate' | 'failed';
        document?: Omit<DocumentRecord, 'extractedPages'>;
        error?: string;
      }>;
    }> => {
      return new Promise((resolve, reject) => {
        const formData = new FormData();
        formData.append('knowledgeBaseId', knowledgeBaseId);
        for (const file of files) {
          formData.append('files', file);
        }

        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/documents/upload');
        if (memoryToken) {
          xhr.setRequestHeader('Authorization', `Bearer ${memoryToken}`);
        }
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable && onProgress) {
            onProgress(Math.round((ev.loaded / ev.total) * 100));
          }
        };
        xhr.onload = () => {
          try {
            const parsed = JSON.parse(xhr.responseText || '{}');
            if (xhr.status >= 200 && xhr.status < 300) {
              resolve(parsed);
            } else {
              reject(new ApiError(parsed.error || 'Upload failed', xhr.status));
            }
          } catch {
            reject(new ApiError('Invalid server response during upload', xhr.status));
          }
        };
        xhr.onerror = () => reject(new ApiError('Network error during file upload', 0));
        xhr.send(formData);
      });
    },
    reprocess: (id: string) =>
      request<{ document: Omit<DocumentRecord, 'extractedPages'> }>(
        `/api/documents/${encodeURIComponent(id)}/reprocess`,
        { method: 'POST' }
      ),
    delete: (id: string) =>
      request<{ ok: boolean }>(`/api/documents/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
  },

  chat: {
    listConversations: () => request<{ conversations: Conversation[] }>('/api/conversations'),
    getConversation: (id: string) =>
      request<{ conversation: Conversation; messages: ChatMessage[] }>(
        `/api/conversations/${encodeURIComponent(id)}`
      ),
    deleteConversation: (id: string) =>
      request<{ ok: boolean }>(`/api/conversations/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
    clearConversation: (id: string) =>
      request<{ ok: boolean }>(`/api/conversations/${encodeURIComponent(id)}/messages`, {
        method: 'DELETE',
      }),
    regenerate: (id: string) =>
      request<{ assistantMessage: ChatMessage; messages: ChatMessage[] }>(
        `/api/conversations/${encodeURIComponent(id)}/regenerate`,
        { method: 'POST' }
      ),
    sendStream: async (
      payload: { knowledgeBaseId: string; conversationId?: string; message: string },
      onStatus: (stage: string) => void
    ): Promise<{
      conversation: Conversation;
      userMessage: ChatMessage;
      assistantMessage: ChatMessage;
      retrievedChunks: RetrievedChunk[];
    }> => {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      };
      if (memoryToken) {
        headers.Authorization = `Bearer ${memoryToken}`;
      }

      const res = await fetch('/api/chat?stream=true', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errText = await res.text();
        let errMsg = `Chat request failed (${res.status})`;
        try {
          errMsg = JSON.parse(errText).error || errMsg;
        } catch {
          // ignore
        }
        throw new ApiError(errMsg, res.status);
      }

      const reader = res.body?.getReader();
      if (!reader) {
        throw new Error('Streaming response body unavailable.');
      }

      const decoder = new TextDecoder();
      let buffer = '';
      let finalPayload: {
        conversation: Conversation;
        userMessage: ChatMessage;
        assistantMessage: ChatMessage;
        retrievedChunks: RetrievedChunk[];
      } | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() || '';

        for (const frame of frames) {
          const lines = frame.split('\n');
          let eventType = 'message';
          let dataLine = '';
          for (const line of lines) {
            if (line.startsWith('event:')) {
              eventType = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLine += line.slice(5).trim();
            }
          }
          if (!dataLine) continue;
          const parsed = JSON.parse(dataLine);
          if (eventType === 'status' && parsed.stage) {
            onStatus(parsed.stage);
          } else if (eventType === 'error') {
            throw new ApiError(parsed.error || 'Chat stream error', 500);
          } else if (eventType === 'result') {
            finalPayload = parsed;
          }
        }
      }

      if (!finalPayload) {
        throw new Error('Stream ended without a final response payload.');
      }
      return finalPayload;
    },
  },

  rag: {
    getConfig: () => request<{ config: RagConfig }>('/api/rag/config'),
    updateConfig: (patch: Partial<RagConfig>) =>
      request<{ config: RagConfig; requiresReindex: boolean }>('/api/rag/config', {
        method: 'PUT',
        body: JSON.stringify(patch),
      }),
    retrieve: (payload: { knowledgeBaseId: string; query: string }) =>
      request<{ chunks: RetrievedChunk[]; retrievalLatencyMs: number }>('/api/rag/retrieve', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
  },

  evaluation: {
    listQuestions: (knowledgeBaseId?: string) => {
      const qs = knowledgeBaseId
        ? `?knowledgeBaseId=${encodeURIComponent(knowledgeBaseId)}`
        : '';
      return request<{ questions: EvaluationQuestion[] }>(`/api/evaluation/questions${qs}`);
    },
    createQuestion: (payload: {
      knowledgeBaseId: string;
      question: string;
      expectedAnswer: string;
      category: EvaluationCategory;
      relevantChunkIds?: string[];
    }) =>
      request<{ question: EvaluationQuestion }>('/api/evaluation/questions', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    deleteQuestion: (id: string) =>
      request<{ ok: boolean }>(`/api/evaluation/questions/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
    run: (knowledgeBaseId: string, limit?: number) =>
      request<{ results: EvaluationResult[]; summary: EvaluationMetricsSummary }>(
        '/api/evaluation/run',
        {
          method: 'POST',
          body: JSON.stringify({ knowledgeBaseId, limit }),
        }
      ),
    compare: (knowledgeBaseId: string) =>
      request<{ comparisons: ComparisonRunResult[] }>('/api/evaluation/compare', {
        method: 'POST',
        body: JSON.stringify({ knowledgeBaseId }),
      }),
    metrics: (knowledgeBaseId?: string) => {
      const qs = knowledgeBaseId
        ? `?knowledgeBaseId=${encodeURIComponent(knowledgeBaseId)}`
        : '';
      return request<{ summary: EvaluationMetricsSummary; results: EvaluationResult[] }>(
        `/api/evaluation/metrics${qs}`
      );
    },
  },
};
