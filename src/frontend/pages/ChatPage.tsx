import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eraser,
  ExternalLink,
  MessageSquarePlus,
  RefreshCw,
  Send,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type {
  ChatMessage,
  Citation,
  Conversation,
  KnowledgeBase,
} from '../../shared/types.ts';
import { ConfidenceLabel } from '../components/StatusLabel.tsx';
import { api } from '../services/api.ts';

interface ChatPageProps {
  initialKnowledgeBaseId?: string;
  initialConversationId?: string;
  onInspectCitation: (citation: Citation) => void;
}

export function ChatPage({
  initialKnowledgeBaseId,
  initialConversationId,
  onInspectCitation,
}: ChatPageProps) {
  const [kbs, setKbs] = useState<KnowledgeBase[]>([]);
  const [selectedKbId, setSelectedKbId] = useState(initialKnowledgeBaseId || '');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(initialConversationId || null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [stageText, setStageText] = useState('');
  const [regenerating, setRegenerating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedCitations, setExpandedCitations] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadBootstrap = async () => {
    try {
      const [kbRes, convRes] = await Promise.all([
        api.knowledgeBases.list(),
        api.chat.listConversations(),
      ]);
      setKbs(kbRes.knowledgeBases);
      setConversations(convRes.conversations);
      if (!selectedKbId && kbRes.knowledgeBases.length > 0) {
        setSelectedKbId(kbRes.knowledgeBases[0].id);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load chat workspace.');
    }
  };

  useEffect(() => {
    loadBootstrap();
  }, []);

  useEffect(() => {
    if (initialKnowledgeBaseId) setSelectedKbId(initialKnowledgeBaseId);
  }, [initialKnowledgeBaseId]);

  useEffect(() => {
    if (initialConversationId) {
      loadConversation(initialConversationId);
    }
  }, [initialConversationId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const loadConversation = async (convId: string) => {
    setError(null);
    try {
      const res = await api.chat.getConversation(convId);
      setActiveConvId(convId);
      setSelectedKbId(res.conversation.knowledgeBaseId);
      setMessages(res.messages);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load conversation.');
    }
  };

  const handleNewConversation = () => {
    setActiveConvId(null);
    setMessages([]);
    setError(null);
  };

  const handleDeleteConversation = async (convId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await api.chat.deleteConversation(convId);
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (activeConvId === convId) {
        setActiveConvId(null);
        setMessages([]);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete conversation.');
    }
  };

  const handleClearConversation = async () => {
    if (!activeConvId) {
      setMessages([]);
      return;
    }
    try {
      await api.chat.clearConversation(activeConvId);
      setMessages([]);
      setConversations((prev) =>
        prev.map((c) => (c.id === activeConvId ? { ...c, messageCount: 0 } : c))
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to clear conversation.');
    }
  };

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || sending) return;
    if (!selectedKbId) {
      setError('Select a Knowledge Base before asking a question.');
      return;
    }

    setError(null);
    setSending(true);
    setStageText('Preparing retrieval query...');
    if (!textOverride) setInput('');

    const optimisticUser: ChatMessage = {
      id: `temp-${Date.now()}`,
      conversationId: activeConvId || 'pending',
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const result = await api.chat.sendStream(
        {
          knowledgeBaseId: selectedKbId,
          conversationId: activeConvId || undefined,
          message: text,
        },
        (stage) => {
          if (stage === 'reformulating') setStageText('Resolving conversational context...');
          else if (stage === 'retrieving') setStageText('Searching vector & lexical index...');
          else if (stage === 'generating') setStageText('Synthesizing grounded answer...');
        }
      );

      setActiveConvId(result.conversation.id);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticUser.id),
        result.userMessage,
        result.assistantMessage,
      ]);

      setConversations((prev) => {
        const filtered = prev.filter((c) => c.id !== result.conversation.id);
        return [result.conversation, ...filtered];
      });
    } catch (err: unknown) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
      setStageText('');
    }
  };

  const handleRegenerate = async () => {
    if (!activeConvId || regenerating || sending) return;
    setRegenerating(true);
    setError(null);
    try {
      const res = await api.chat.regenerate(activeConvId);
      setMessages(res.messages);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to regenerate answer.');
    } finally {
      setRegenerating(false);
    }
  };

  const handleCopy = async (id: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const toggleCitationExpand = (key: string) => {
    setExpandedCitations((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const selectedKb = kbs.find((k) => k.id === selectedKbId);

  return (
    <div className="grid h-[calc(100vh-8.5rem)] min-h-[580px] grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Conversation History Sidebar */}
      <aside className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 p-3.5 dark:border-slate-800">
          <button
            type="button"
            onClick={handleNewConversation}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap transition-colors hover:bg-indigo-700"
          >
            <MessageSquarePlus className="h-4 w-4" />
            New Conversation
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
          {conversations.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No saved conversations yet. Start asking questions to create history.
            </div>
          ) : (
            conversations.map((conv) => {
              const isActive = conv.id === activeConvId;
              return (
                <div
                  key={conv.id}
                  onClick={() => loadConversation(conv.id)}
                  className={`group flex cursor-pointer items-start justify-between gap-2 px-3.5 py-3 transition-colors ${
                    isActive
                      ? 'bg-indigo-50/70 dark:bg-indigo-950/30'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="min-w-0">
                    <p
                      className={`truncate text-xs font-medium ${
                        isActive
                          ? 'text-indigo-700 dark:text-indigo-300'
                          : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {conv.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {conv.messageCount} msgs · {new Date(conv.updatedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteConversation(conv.id, e)}
                    className="rounded p-1 text-slate-400 opacity-0 transition-opacity hover:bg-red-50 hover:text-red-600 group-hover:opacity-100 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                    aria-label="Delete conversation"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Chat Viewport */}
      <section className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-9 dark:border-slate-800 dark:bg-slate-900">
        {/* Top Selector & Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Active Knowledge Base
            </span>
            <span className="font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
              {selectedKb
                ? `${selectedKb.name} (${selectedKb.chunkCount} chunks)`
                : 'None selected'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleClearConversation}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Eraser className="h-3.5 w-3.5" />
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Messages Scroll Area */}
        <div className="flex-1 overflow-y-auto px-5 py-6 space-y-6">
          {messages.length === 0 && !sending && (
            <div className="mx-auto flex max-w-xl flex-col items-center justify-center py-12 text-center">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Evidence-Based Document Assistant
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                Ask questions grounded in your uploaded documents. DocuMind retrieves relevant
                chunks via vector + lexical search and validates every citation against retrieved
                passages.
              </p>
              {selectedKb && selectedKb.chunkCount === 0 && (
                <div className="mt-4 w-full rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
                  Knowledge Base <span className="font-semibold">{selectedKb.name}</span> currently
                  has 0 indexed chunks. Upload a document or wait for background embedding to finish
                  in <span className="font-semibold">Documents</span> before querying.
                </div>
              )}
              <div className="mt-6 grid w-full grid-cols-1 gap-2 sm:grid-cols-2">
                {[
                  'What are the main differences between supervised and unsupervised learning according to my documents?',
                  'How does hybrid search with RRF improve retrieval over dense vectors alone?',
                ].map((sampleQ) => (
                  <button
                    key={sampleQ}
                    type="button"
                    onClick={() => sendMessage(sampleQ)}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-left text-xs leading-relaxed text-slate-700 transition-colors hover:border-indigo-300 hover:bg-indigo-50/50 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:border-indigo-700"
                  >
                    {sampleQ}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg, idx) => {
            const isLastAssistant =
              msg.role === 'assistant' && idx === messages.length - 1;
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-3xl rounded-xl px-4 py-3.5 ${
                    msg.role === 'user'
                      ? 'bg-indigo-600 text-white'
                      : 'w-full border border-slate-200 bg-slate-50/60 text-slate-900 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-100'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.content}</p>
                  ) : (
                    <div>
                      {msg.reformulatedQuery && (
                        <p className="mb-2.5 text-xs text-slate-500 dark:text-slate-400">
                          Search query: <span className="italic">{msg.reformulatedQuery}</span>
                        </p>
                      )}

                      <div className="prose-documind text-sm text-slate-800 dark:text-slate-200">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                      </div>

                      {/* Metadata & Actions */}
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 pt-3 text-xs dark:border-slate-800">
                        <div className="flex flex-wrap items-center gap-2.5 text-slate-500 dark:text-slate-400">
                          <ConfidenceLabel
                            confidence={msg.confidence}
                            insufficient={msg.insufficientEvidence}
                          />
                          {typeof msg.retrievalLatencyMs === 'number' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                Retrieval {msg.retrievalLatencyMs}ms
                              </span>
                            </>
                          )}
                          {typeof msg.generationLatencyMs === 'number' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                Generation {msg.generationLatencyMs}ms
                              </span>
                            </>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleCopy(msg.id, msg.content)}
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-slate-800"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                Copy
                              </>
                            )}
                          </button>

                          {isLastAssistant && (
                            <button
                              type="button"
                              disabled={regenerating}
                              onClick={handleRegenerate}
                              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-200/60 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800"
                            >
                              <RefreshCw
                                className={`h-3.5 w-3.5 ${regenerating ? 'animate-spin' : ''}`}
                              />
                              Regenerate
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Verified Citations */}
                      {msg.citations && msg.citations.length > 0 && (
                        <div className="mt-3 border-t border-slate-200/80 pt-3 dark:border-slate-800">
                          <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                            Verified Sources ({msg.citations.length})
                          </p>
                          <div className="mt-2 space-y-2">
                            {msg.citations.map((cit, cIdx) => {
                              const citKey = `${msg.id}-${cit.chunkId}`;
                              const isExpanded = Boolean(expandedCitations[citKey]);
                              return (
                                <div
                                  key={citKey}
                                  className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <button
                                      type="button"
                                      onClick={() => onInspectCitation(cit)}
                                      className="inline-flex items-center gap-1.5 text-left text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                                    >
                                      <span className="font-mono tabular-nums">[{cIdx + 1}]</span>
                                      <span>{cit.documentName}</span>
                                      {cit.pageNumber ? (
                                        <span className="text-slate-500 dark:text-slate-400">
                                          · Page {cit.pageNumber}
                                        </span>
                                      ) : null}
                                      <ExternalLink className="h-3 w-3" />
                                    </button>

                                    <div className="flex items-center gap-3">
                                      <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                                        Score {(cit.similarityScore * 100).toFixed(1)}%
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => toggleCitationExpand(citKey)}
                                        className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                                      >
                                        {isExpanded ? (
                                          <>
                                            Hide <ChevronUp className="h-3.5 w-3.5" />
                                          </>
                                        ) : (
                                          <>
                                            Excerpt <ChevronDown className="h-3.5 w-3.5" />
                                          </>
                                        )}
                                      </button>
                                    </div>
                                  </div>

                                  {isExpanded && (
                                    <p className="mt-2 border-t border-slate-100 pt-2 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-400">
                                      {cit.excerpt}
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Grounded Follow-up Suggestions */}
                      {isLastAssistant &&
                        msg.followUpQuestions &&
                        msg.followUpQuestions.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-200/80 pt-3 dark:border-slate-800">
                            {msg.followUpQuestions.map((fq) => (
                              <button
                                key={fq}
                                type="button"
                                onClick={() => sendMessage(fq)}
                                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-left text-xs text-slate-700 transition-colors hover:border-indigo-300 hover:text-indigo-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-indigo-700"
                              >
                                {fq}
                              </button>
                            ))}
                          </div>
                        )}
                    </div>
                  )}
                </div>
                <span className="mt-1 px-1 text-[11px] text-slate-400 tabular-nums">
                  {new Date(msg.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            );
          })}

          {sending && (
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-indigo-600" />
              <span>{stageText || 'Generating grounded answer...'}</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Input Composer */}
        <div className="border-t border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <label
                htmlFor="chat-kb-selector"
                className="text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Knowledge Base:
              </label>
              <select
                id="chat-kb-selector"
                value={selectedKbId}
                onChange={(e) => setSelectedKbId(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                {kbs.length === 0 && <option value="">No knowledge bases available</option>}
                {kbs.map((kb) => (
                  <option key={kb.id} value={kb.id}>
                    {kb.name} ({kb.documentCount} docs)
                  </option>
                ))}
              </select>
            </div>
            <span className="text-[11px] text-slate-400">
              Enter to send · Shift + Enter for new line
            </span>
          </div>

          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              placeholder={
                kbs.length === 0
                  ? 'Create a knowledge base and index documents first...'
                  : 'Ask a question grounded in your selected knowledge base...'
              }
              disabled={kbs.length === 0 || sending}
              className="flex-1 resize-none rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            {input.trim() && (
              <button
                type="button"
                onClick={() => setInput('')}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              disabled={!input.trim() || sending || !selectedKbId}
              onClick={() => sendMessage()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white whitespace-nowrap transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              Send
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
