import {
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  History,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type {
  ChatMessage,
  Citation,
  Conversation,
  DocumentRecord,
  KnowledgeBase,
} from '../../shared/types.ts';
import { ConfidenceLabel } from './StatusLabel.tsx';
import { api } from '../services/api.ts';

interface AssistantPanelProps {
  knowledgeBases: KnowledgeBase[];
  activeKbId: string;
  onSelectKb: (kbId: string) => void;
  documents: Array<Omit<DocumentRecord, 'extractedPages'>>;
  initialConversationId?: string | null;
  userFullName: string;
  onInspectCitation: (citation: Citation) => void;
  onInspectDocument: (documentId: string) => void;
  onCloseMobile?: () => void;
}

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AssistantPanel({
  knowledgeBases,
  activeKbId,
  onSelectKb,
  documents,
  initialConversationId,
  userFullName,
  onInspectCitation,
  onInspectDocument,
  onCloseMobile,
}: AssistantPanelProps) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(initialConversationId || null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [stageText, setStageText] = useState('');
  const [regenerating, setRegenerating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedCitations, setExpandedCitations] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const loadingConvRef = useRef(false);
  const prevKbIdRef = useRef(activeKbId);

  const loadConversations = async () => {
    try {
      const res = await api.chat.listConversations();
      setConversations(res.conversations);
    } catch {
      // Ignore silent list error
    }
  };

  useEffect(() => {
    void loadConversations();
  }, []);

  const loadConversation = async (convId: string) => {
    setError(null);
    setHistoryOpen(false);
    loadingConvRef.current = true;
    try {
      const res = await api.chat.getConversation(convId);
      setActiveConvId(convId);
      prevKbIdRef.current = res.conversation.knowledgeBaseId;
      onSelectKb(res.conversation.knowledgeBaseId);
      setMessages(res.messages);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load conversation.');
    } finally {
      loadingConvRef.current = false;
    }
  };

  useEffect(() => {
    if (initialConversationId) {
      void loadConversation(initialConversationId);
    }
  }, [initialConversationId]);

  useEffect(() => {
    const prev = prevKbIdRef.current;
    prevKbIdRef.current = activeKbId;
    if (prev && activeKbId && prev !== activeKbId && !loadingConvRef.current) {
      setActiveConvId(null);
      setMessages([]);
      setError(null);
    }
  }, [activeKbId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const activeKb = useMemo(
    () => knowledgeBases.find((k) => k.id === activeKbId) || null,
    [knowledgeBases, activeKbId]
  );

  const indexedDocsInKb = useMemo(
    () =>
      documents.filter(
        (d) =>
          (!activeKbId || d.knowledgeBaseId === activeKbId) &&
          d.processingStatus === 'indexed'
      ),
    [documents, activeKbId]
  );

  const kbConversations = useMemo(() => {
    if (!activeKbId) return conversations;
    const matching = conversations.filter((c) => c.knowledgeBaseId === activeKbId);
    return matching.length > 0 ? matching : conversations;
  }, [conversations, activeKbId]);

  const handleNewConversation = () => {
    setActiveConvId(null);
    setMessages([]);
    setError(null);
    setHistoryOpen(false);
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

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || sending) return;
    if (!activeKbId) {
      setError('Create or select a Knowledge Base first.');
      return;
    }

    setError(null);
    setSending(true);
    setStageText('Searching knowledge base...');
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
          knowledgeBaseId: activeKbId,
          conversationId: activeConvId || undefined,
          message: text,
        },
        (stage) => {
          if (stage === 'reformulating') setStageText('Resolving conversation context...');
          else if (stage === 'retrieving') setStageText('Retrieving relevant passages...');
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
      // Ignore clipboard failure
    }
  };

  const toggleCitationExpand = (key: string) => {
    setExpandedCitations((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const userInitials = useMemo(() => getInitials(userFullName), [userFullName]);

  return (
    <div className="flex h-full flex-col bg-white dark:bg-[#111318]">
      {/* Assistant Header */}
      <div className="relative flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-white/[0.08]">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
            <Bot className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
              AI Assistant
            </h2>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {activeKb
                ? `${activeKb.name} · ${activeKb.chunkCount} chunks`
                : 'Select a knowledge base'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            className={`rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-slate-100 ${
              historyOpen ? 'bg-slate-100 text-slate-900 dark:bg-white/[0.08] dark:text-white' : ''
            }`}
            title="Conversation history"
            aria-label="Toggle conversation history"
          >
            <History className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleNewConversation}
            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-slate-100"
            title="New conversation"
            aria-label="New conversation"
          >
            <Plus className="h-4 w-4" />
          </button>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 xl:hidden dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-slate-100"
              aria-label="Close AI Assistant"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* History Popover */}
        {historyOpen && (
          <div className="absolute right-4 top-14 z-30 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-white/[0.1] dark:bg-[#161922]">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5 dark:border-white/[0.07]">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Recent Conversations
              </span>
              <button
                type="button"
                onClick={handleNewConversation}
                className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                New Chat
              </button>
            </div>
            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-white/[0.05]">
              {kbConversations.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No saved conversations yet.
                </p>
              ) : (
                kbConversations.map((conv) => (
                  <div
                    key={conv.id}
                    onClick={() => loadConversation(conv.id)}
                    className={`group flex cursor-pointer items-center justify-between gap-2 px-4 py-2.5 transition-colors ${
                      conv.id === activeConvId
                        ? 'bg-blue-50/70 dark:bg-blue-500/10'
                        : 'hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                        {conv.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {conv.messageCount} msgs · {new Date(conv.updatedAt).toLocaleDateString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteConversation(conv.id, e)}
                      className="rounded p-1 text-slate-400 opacity-0 transition-opacity hover:text-red-500 group-hover:opacity-100"
                      aria-label="Delete conversation"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* Knowledge Base Switcher Bar when multiple KBs exist */}
      {knowledgeBases.length > 1 && (
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-5 py-2 dark:border-white/[0.06] dark:bg-[#0E1016]">
          <label
            htmlFor="assistant-kb-select"
            className="text-xs text-slate-500 whitespace-nowrap dark:text-slate-400"
          >
            Context
          </label>
          <select
            id="assistant-kb-select"
            value={activeKbId}
            onChange={(e) => onSelectKb(e.target.value)}
            className="max-w-[230px] truncate rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 outline-none focus:border-blue-500 dark:border-white/[0.1] dark:bg-[#161922] dark:text-slate-200"
          >
            {knowledgeBases.map((kb) => (
              <option key={kb.id} value={kb.id}>
                {kb.name} ({kb.chunkCount} chunks)
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Messages Viewport */}
      <div className="flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-5">
        {/* Default Welcome Card */}
        {messages.length === 0 && !sending && (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-blue-600 dark:bg-[#1B1F2A] dark:text-blue-400">
                <Bot className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="rounded-2xl rounded-tl-sm border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-relaxed text-slate-800 dark:border-white/[0.07] dark:bg-[#161922] dark:text-slate-200">
                  {indexedDocsInKb.length > 0 ? (
                    <>
                      <p>
                        Hello! I&apos;m ready to answer questions about{' '}
                        <span className="font-medium text-slate-900 dark:text-white">
                          {activeKb?.name || 'your knowledge base'}
                        </span>
                        . I have indexed{' '}
                        {indexedDocsInKb.slice(0, 2).map((doc, idx) => (
                          <React.Fragment key={doc.id}>
                            {idx > 0 && (indexedDocsInKb.length === 2 ? ' and ' : ', ')}
                            <button
                              type="button"
                              onClick={() => onInspectDocument(doc.id)}
                              className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                            >
                              {doc.filename}
                            </button>
                          </React.Fragment>
                        ))}
                        {indexedDocsInKb.length > 2
                          ? ` and ${indexedDocsInKb.length - 2} more document(s).`
                          : '.'}
                      </p>
                    </>
                  ) : (
                    <p>
                      Hello! Upload a PDF, DOCX, TXT, or Markdown file in the workspace to build your
                      searchable knowledge base, then ask any question here.
                    </p>
                  )}
                </div>
                <span className="mt-1.5 block px-1 text-[11px] text-slate-400 dark:text-slate-500">
                  Just now
                </span>
              </div>
            </div>

            {indexedDocsInKb.length > 0 && (
              <div className="space-y-2 pl-9">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Suggested questions
                </p>
                <div className="flex flex-col gap-2">
                  {[
                    'Summarize the main topics and key takeaways in this knowledge base.',
                    'What are the key definitions, methods, or findings described in my documents?',
                  ].map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendMessage(q)}
                      className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left text-xs leading-relaxed text-slate-700 transition-colors hover:border-blue-400 hover:bg-blue-50/40 dark:border-white/[0.08] dark:bg-[#161922]/70 dark:text-slate-300 dark:hover:border-blue-500/50 dark:hover:bg-[#1B1F2A]"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Message List */}
        {messages.map((msg, idx) => {
          const isLastAssistant = msg.role === 'assistant' && idx === messages.length - 1;
          if (msg.role === 'user') {
            return (
              <div key={msg.id} className="flex flex-col items-end">
                <div className="flex max-w-[90%] items-start gap-2.5">
                  <div className="rounded-2xl rounded-tr-sm bg-blue-600 px-4 py-2.5 text-sm leading-relaxed text-white shadow-xs">
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  </div>
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700 dark:bg-[#232838] dark:text-slate-200">
                    {userInitials}
                  </div>
                </div>
                <span className="mt-1 mr-9 text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
                  {formatRelativeTime(msg.createdAt)}
                </span>
              </div>
            );
          }

          return (
            <div key={msg.id} className="flex items-start gap-2.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-blue-600 dark:bg-[#1B1F2A] dark:text-blue-400">
                <Bot className="h-3.5 w-3.5" />
              </div>

              <div className="min-w-0 flex-1">
                <div className="rounded-2xl rounded-tl-sm border border-slate-200 bg-slate-50 px-4 py-3.5 text-slate-900 dark:border-white/[0.07] dark:bg-[#161922] dark:text-slate-100">
                  {msg.reformulatedQuery && (
                    <p className="mb-2 text-[11px] text-slate-500 dark:text-slate-400">
                      Search query: <span className="italic">{msg.reformulatedQuery}</span>
                    </p>
                  )}

                  <div className="prose-documind text-sm text-slate-800 dark:text-slate-200">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                  </div>

                  {/* Verified Citations */}
                  {msg.citations && msg.citations.length > 0 && (
                    <div className="mt-3.5 border-t border-slate-200/80 pt-3 dark:border-white/[0.07]">
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Verified Sources ({msg.citations.length})
                      </p>
                      <div className="mt-2 space-y-1.5">
                        {msg.citations.map((cit, cIdx) => {
                          const citKey = `${msg.id}-${cit.chunkId}`;
                          const isExpanded = Boolean(expandedCitations[citKey]);
                          return (
                            <div
                              key={citKey}
                              className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-white/[0.06] dark:bg-[#111318]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => onInspectCitation(cit)}
                                  className="inline-flex min-w-0 items-center gap-1.5 text-left text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                                >
                                  <span className="font-mono shrink-0 tabular-nums">
                                    [{cIdx + 1}]
                                  </span>
                                  <span className="truncate">{cit.documentName}</span>
                                  {cit.pageNumber ? (
                                    <span className="shrink-0 text-slate-500 dark:text-slate-400">
                                      · p.{cit.pageNumber}
                                    </span>
                                  ) : null}
                                  <ExternalLink className="h-3 w-3 shrink-0" />
                                </button>

                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                                    {(cit.similarityScore * 100).toFixed(0)}%
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => toggleCitationExpand(citKey)}
                                    className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                                    aria-label={isExpanded ? 'Hide excerpt' : 'Show excerpt'}
                                  >
                                    {isExpanded ? (
                                      <ChevronUp className="h-3.5 w-3.5" />
                                    ) : (
                                      <ChevronDown className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                </div>
                              </div>

                              {isExpanded && (
                                <p className="mt-2 border-t border-slate-100 pt-2 text-xs leading-relaxed text-slate-600 dark:border-white/[0.06] dark:text-slate-400">
                                  {cit.excerpt}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Footer Metadata & Actions */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5 text-[11px] dark:border-white/[0.07]">
                    <div className="flex flex-wrap items-center gap-2 text-slate-500 dark:text-slate-400">
                      <ConfidenceLabel
                        confidence={msg.confidence}
                        insufficient={msg.insufficientEvidence}
                      />
                      {typeof msg.retrievalLatencyMs === 'number' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {msg.retrievalLatencyMs}ms
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.id, msg.content)}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-slate-500 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-slate-200"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-500" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                      {isLastAssistant && (
                        <button
                          type="button"
                          disabled={regenerating}
                          onClick={handleRegenerate}
                          className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-slate-500 hover:bg-slate-200/60 hover:text-slate-900 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-slate-200"
                        >
                          <RefreshCw
                            className={`h-3 w-3 ${regenerating ? 'animate-spin' : ''}`}
                          />
                          <span>Retry</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Follow-up Chips */}
                  {isLastAssistant &&
                    msg.followUpQuestions &&
                    msg.followUpQuestions.length > 0 && (
                      <div className="mt-2.5 flex flex-col gap-1.5 border-t border-slate-200/80 pt-2.5 dark:border-white/[0.07]">
                        {msg.followUpQuestions.map((fq) => (
                          <button
                            key={fq}
                            type="button"
                            onClick={() => sendMessage(fq)}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left text-xs text-slate-700 transition-colors hover:border-blue-400 hover:text-blue-600 dark:border-white/[0.08] dark:bg-[#111318] dark:text-slate-300 dark:hover:border-blue-500/50 dark:hover:text-blue-400"
                          >
                            {fq}
                          </button>
                        ))}
                      </div>
                    )}
                </div>

                <span className="mt-1.5 block px-1 text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
                  {formatRelativeTime(msg.createdAt)}
                </span>
              </div>
            </div>
          );
        })}

        {sending && (
          <div className="flex items-start gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-blue-600 dark:bg-[#1B1F2A] dark:text-blue-400">
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            </div>
            <div className="rounded-2xl rounded-tl-sm border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 dark:border-white/[0.07] dark:bg-[#161922] dark:text-slate-300">
              {stageText || 'Generating grounded answer...'}
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs leading-relaxed text-red-700 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300"
          >
            {error}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Bottom Input Composer */}
      <div className="border-t border-slate-200 p-4 dark:border-white/[0.08]">
        <div className="flex items-end gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/15 dark:border-white/[0.09] dark:bg-[#161922] dark:focus-within:border-blue-500">
          <textarea
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
              }
            }}
            placeholder={
              !activeKbId
                ? 'Create a knowledge base first...'
                : 'Ask a question about your documents...'
            }
            disabled={!activeKbId || sending}
            className="max-h-28 min-h-[36px] flex-1 resize-none bg-transparent px-2 py-1.5 text-sm text-slate-900 placeholder-slate-400 outline-none disabled:opacity-50 dark:text-slate-100 dark:placeholder-slate-500"
          />
          <button
            type="button"
            disabled={!input.trim() || sending || !activeKbId}
            onClick={() => sendMessage()}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="Send message"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-2 text-center text-[11px] text-slate-400 dark:text-slate-500">
          AI can make mistakes. Verify important information against cited passages.
        </p>
      </div>
    </div>
  );
}
