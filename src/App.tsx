import {
  Activity,
  BookOpen,
  Bot,
  Database,
  Folder,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { Citation, DocumentRecord, KnowledgeBase } from './shared/types.ts';
import { AssistantPanel } from './frontend/components/AssistantPanel.tsx';
import { DocumentViewerDrawer } from './frontend/components/DocumentViewerDrawer.tsx';
import { WorkspaceView } from './frontend/components/WorkspaceView.tsx';
import { AuthProvider, useAuth } from './frontend/hooks/useAuth.tsx';
import { AuthPage } from './frontend/pages/AuthPage.tsx';
import { DashboardPage, type NavTab } from './frontend/pages/DashboardPage.tsx';
import { EvaluationPage } from './frontend/pages/EvaluationPage.tsx';
import { KnowledgeBasesPage } from './frontend/pages/KnowledgeBasesPage.tsx';
import { SettingsPage } from './frontend/pages/SettingsPage.tsx';
import { api } from './frontend/services/api.ts';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof Home }> = [
  { id: 'workspace', label: 'Home', icon: Home },
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { id: 'knowledge-bases', label: 'Knowledge Bases', icon: Database },
  { id: 'evaluation', label: 'Evaluation', icon: Activity },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function WorkspaceShell() {
  const { user, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<NavTab>('workspace');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('documind_theme') !== 'light';
    } catch {
      return true;
    }
  });
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileAssistantOpen, setMobileAssistantOpen] = useState(false);

  const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBase[]>([]);
  const [documents, setDocuments] = useState<Array<Omit<DocumentRecord, 'extractedPages'>>>([]);
  const [workspaceLoading, setWorkspaceLoading] = useState(true);

  const [activeKbId, setActiveKbId] = useState<string>('');
  const [targetConvId, setTargetConvId] = useState<string | undefined>(undefined);
  const [inspectDocId, setInspectDocId] = useState<string | null>(null);
  const [inspectCitation, setInspectCitation] = useState<Citation | null>(null);

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    try {
      localStorage.setItem('documind_theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [darkMode]);

  const refreshWorkspace = useCallback(
    async (silent = false) => {
      if (!user) return;
      if (!silent) setWorkspaceLoading(true);
      try {
        const [kbRes, docRes] = await Promise.all([
          api.knowledgeBases.list(),
          api.documents.list(),
        ]);
        setKnowledgeBases(kbRes.knowledgeBases);
        setDocuments(docRes.documents);
        setActiveKbId((prev) => {
          if (prev && kbRes.knowledgeBases.some((k) => k.id === prev)) return prev;
          return kbRes.knowledgeBases[0]?.id || '';
        });
      } catch {
        // Handled cleanly inside child views
      } finally {
        if (!silent) setWorkspaceLoading(false);
      }
    },
    [user]
  );

  useEffect(() => {
    if (user) {
      void refreshWorkspace(false);
    }
  }, [user, refreshWorkspace]);

  if (!user) {
    return (
      <AuthPage
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((v) => !v)}
      />
    );
  }

  const navigate = (tab: NavTab) => {
    setActiveTab(tab);
    setMobileNavOpen(false);
    if (tab !== 'workspace' && tab !== 'documents') {
      void refreshWorkspace(true);
    }
  };

  const handleSelectKb = (kbId: string) => {
    setActiveKbId(kbId);
    setTargetConvId(undefined);
    setActiveTab('workspace');
    setMobileNavOpen(false);
  };

  const activeNavLabel =
    activeTab === 'settings'
      ? 'Settings'
      : activeTab === 'documents'
        ? 'Documents'
        : NAV_ITEMS.find((n) => n.id === activeTab)?.label || 'Home';

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white dark:bg-[#111318]">
      {/* User & Workspace Header */}
      <div className="border-b border-slate-200 px-4 py-4 dark:border-white/[0.07]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-xs font-semibold text-white">
              {getInitials(user.fullName)}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                {user.fullName}
              </p>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                DocuMind
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDarkMode((v) => !v)}
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.07] dark:hover:text-slate-100"
            aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            title={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Primary Workspace Navigation & Knowledge Bases Tree */}
      <div className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
        <div>
          <p className="px-3 text-[11px] font-medium text-slate-400 dark:text-slate-500">
            Workspace
          </p>
          <nav className="mt-2 space-y-1" aria-label="Primary Navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active =
                activeTab === item.id ||
                (item.id === 'workspace' && activeTab === 'documents');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.05] dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Knowledge Bases Tree */}
        <div>
          <div className="flex items-center justify-between px-3">
            <p className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
              Collections
            </p>
            <button
              type="button"
              onClick={() => navigate('knowledge-bases')}
              className="rounded p-0.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/[0.06] dark:hover:text-slate-200"
              title="Manage knowledge bases"
              aria-label="Manage knowledge bases"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-2 space-y-0.5">
            {knowledgeBases.length === 0 ? (
              <p className="px-3 py-2 text-xs text-slate-400 dark:text-slate-500">
                No knowledge bases yet
              </p>
            ) : (
              knowledgeBases.map((kb) => {
                const isSelected =
                  kb.id === activeKbId &&
                  (activeTab === 'workspace' || activeTab === 'documents');
                return (
                  <button
                    key={kb.id}
                    type="button"
                    onClick={() => handleSelectKb(kb.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs transition-colors ${
                      isSelected
                        ? 'bg-slate-100 font-medium text-slate-900 dark:bg-white/[0.08] dark:text-white'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.04] dark:hover:text-slate-200'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Folder
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isSelected ? 'text-blue-500' : 'text-slate-400 dark:text-slate-500'
                        }`}
                      />
                      <span className="truncate">{kb.name}</span>
                    </span>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
                      {kb.documentCount}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Bottom Settings & Sign Out */}
      <div className="space-y-1 border-t border-slate-200 p-3 dark:border-white/[0.07]">
        <button
          type="button"
          onClick={() => navigate('settings')}
          className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors ${
            activeTab === 'settings'
              ? 'bg-blue-600 text-white'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.05] dark:hover:text-slate-100'
          }`}
        >
          <Settings className="h-4 w-4 shrink-0" />
          <span>Settings</span>
        </button>

        <button
          type="button"
          onClick={logout}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium text-slate-500 whitespace-nowrap transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.05] dark:hover:text-slate-100"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  const showSplitAssistant = activeTab === 'workspace' || activeTab === 'documents' || activeTab === 'chat';

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#0B0D12] dark:text-slate-100">
      {/* Desktop Left Sidebar */}
      <aside className="hidden w-60 shrink-0 border-r border-slate-200 lg:block xl:w-64 dark:border-white/[0.07]">
        {sidebarContent}
      </aside>

      {/* Mobile Left Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-64 border-r border-slate-200 dark:border-white/[0.08]">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Center Content Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Compact Responsive Top Bar for Mobile/Tablet (or section title on non-workspace views) */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 lg:hidden dark:border-white/[0.07] dark:bg-[#111318]">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.06]"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 truncate">
              <BookOpen className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                {activeNavLabel}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMobileAssistantOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap shrink-0 hover:bg-blue-700"
          >
            <Bot className="h-3.5 w-3.5" />
            AI Assistant
          </button>
        </header>

        {/* Scrollable Center Canvas */}
        <main className="flex-1 overflow-y-auto p-5 sm:p-6 lg:p-7">
          {activeTab === 'chat' ? (
            <div className="mx-auto h-full max-w-4xl overflow-hidden rounded-2xl border border-slate-200 dark:border-white/[0.08]">
              <AssistantPanel
                knowledgeBases={knowledgeBases}
                activeKbId={activeKbId}
                onSelectKb={(kbId) => setActiveKbId(kbId)}
                documents={documents}
                initialConversationId={targetConvId}
                userFullName={user.fullName}
                onInspectCitation={(cit) => {
                  setInspectCitation(cit);
                  setInspectDocId(cit.documentId);
                }}
                onInspectDocument={(docId) => {
                  setInspectCitation(null);
                  setInspectDocId(docId);
                }}
              />
            </div>
          ) : (
            <div className={showSplitAssistant ? 'mx-auto max-w-4xl' : 'mx-auto max-w-6xl'}>
              {(activeTab === 'workspace' || activeTab === 'documents') && (
                <WorkspaceView
                  knowledgeBases={knowledgeBases}
                  activeKbId={activeKbId}
                  onSelectKb={(kbId) => setActiveKbId(kbId)}
                  documents={documents}
                  loading={workspaceLoading}
                  onRefreshWorkspace={refreshWorkspace}
                  onInspectDocument={(docId) => {
                    setInspectCitation(null);
                    setInspectDocId(docId);
                  }}
                />
              )}

              {activeTab === 'dashboard' && (
                <DashboardPage
                  onNavigate={navigate}
                  onInspectDocument={(docId) => {
                    setInspectCitation(null);
                    setInspectDocId(docId);
                  }}
                  onOpenConversation={(convId, kbId) => {
                    setTargetConvId(convId);
                    setActiveKbId(kbId);
                    setActiveTab('workspace');
                    setMobileAssistantOpen(true);
                  }}
                />
              )}

              {activeTab === 'knowledge-bases' && (
                <KnowledgeBasesPage
                  onSelectForChat={(kbId) => {
                    setActiveKbId(kbId);
                    setTargetConvId(undefined);
                    setActiveTab('workspace');
                    setMobileAssistantOpen(true);
                  }}
                  onSelectForUpload={(kbId) => {
                    setActiveKbId(kbId);
                    setActiveTab('workspace');
                  }}
                  onWorkspaceChanged={() => refreshWorkspace(true)}
                />
              )}

              {activeTab === 'evaluation' && <EvaluationPage />}

              {activeTab === 'settings' && <SettingsPage />}
            </div>
          )}
        </main>
      </div>

      {/* Desktop Right AI Assistant Rail (Persistent in Workspace mode) */}
      {(activeTab === 'workspace' || activeTab === 'documents') && (
        <aside className="hidden w-[390px] shrink-0 border-l border-slate-200 xl:block 2xl:w-[440px] dark:border-white/[0.07]">
          <AssistantPanel
            knowledgeBases={knowledgeBases}
            activeKbId={activeKbId}
            onSelectKb={(kbId) => setActiveKbId(kbId)}
            documents={documents}
            initialConversationId={targetConvId}
            userFullName={user.fullName}
            onInspectCitation={(cit) => {
              setInspectCitation(cit);
              setInspectDocId(cit.documentId);
            }}
            onInspectDocument={(docId) => {
              setInspectCitation(null);
              setInspectDocId(docId);
            }}
          />
        </aside>
      )}

      {/* Tablet/Mobile Floating Assistant Trigger on lg-only screens where header is hidden */}
      {!showSplitAssistant && (
        <button
          type="button"
          onClick={() => setMobileAssistantOpen(true)}
          className="fixed bottom-5 right-5 z-30 hidden items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-medium text-white shadow-lg transition-transform hover:scale-[1.02] hover:bg-blue-700 lg:inline-flex"
        >
          <Bot className="h-4 w-4" />
          AI Assistant
        </button>
      )}
      {showSplitAssistant && activeTab !== 'chat' && (
        <button
          type="button"
          onClick={() => setMobileAssistantOpen(true)}
          className="fixed bottom-5 right-5 z-30 hidden items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-medium text-white shadow-lg transition-transform hover:scale-[1.02] hover:bg-blue-700 lg:inline-flex xl:hidden"
        >
          <Bot className="h-4 w-4" />
          AI Assistant
        </button>
      )}

      {/* Mobile / Tablet Slide-Over AI Assistant Drawer */}
      {mobileAssistantOpen && (
        <div className="fixed inset-0 z-50 flex justify-end xl:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
            onClick={() => setMobileAssistantOpen(false)}
          />
          <aside className="relative z-10 h-full w-full max-w-md border-l border-slate-200 dark:border-white/[0.08]">
            <AssistantPanel
              knowledgeBases={knowledgeBases}
              activeKbId={activeKbId}
              onSelectKb={(kbId) => setActiveKbId(kbId)}
              documents={documents}
              initialConversationId={targetConvId}
              userFullName={user.fullName}
              onInspectCitation={(cit) => {
                setInspectCitation(cit);
                setInspectDocId(cit.documentId);
              }}
              onInspectDocument={(docId) => {
                setInspectCitation(null);
                setInspectDocId(docId);
              }}
              onCloseMobile={() => setMobileAssistantOpen(false)}
            />
          </aside>
        </div>
      )}

      {/* Document & Citation Inspector Drawer */}
      <DocumentViewerDrawer
        documentId={inspectDocId}
        highlightCitation={inspectCitation}
        onClose={() => {
          setInspectDocId(null);
          setInspectCitation(null);
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <WorkspaceShell />
    </AuthProvider>
  );
}
