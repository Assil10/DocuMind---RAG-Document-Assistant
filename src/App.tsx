import {
  Activity,
  BookOpen,
  Database,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Sliders,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Citation } from './shared/types.ts';
import { DocumentViewerDrawer } from './frontend/components/DocumentViewerDrawer.tsx';
import { AuthProvider, useAuth } from './frontend/hooks/useAuth.tsx';
import { AuthPage } from './frontend/pages/AuthPage.tsx';
import { ChatPage } from './frontend/pages/ChatPage.tsx';
import { DashboardPage, type NavTab } from './frontend/pages/DashboardPage.tsx';
import { DocumentsPage } from './frontend/pages/DocumentsPage.tsx';
import { EvaluationPage } from './frontend/pages/EvaluationPage.tsx';
import { KnowledgeBasesPage } from './frontend/pages/KnowledgeBasesPage.tsx';
import { SettingsPage } from './frontend/pages/SettingsPage.tsx';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'knowledge-bases', label: 'Knowledge Bases', icon: Database },
  { id: 'chat', label: 'AI Chat', icon: MessageSquare },
  { id: 'evaluation', label: 'Evaluation', icon: Activity },
  { id: 'settings', label: 'RAG Settings', icon: Sliders },
];

function WorkspaceShell() {
  const { user, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [darkMode, setDarkMode] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [targetKbId, setTargetKbId] = useState<string | undefined>(undefined);
  const [targetConvId, setTargetConvId] = useState<string | undefined>(undefined);
  const [inspectDocId, setInspectDocId] = useState<string | null>(null);
  const [inspectCitation, setInspectCitation] = useState<Citation | null>(null);

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [darkMode]);

  if (!user) {
    return <AuthPage />;
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab)!;

  const navigate = (tab: NavTab) => {
    setActiveTab(tab);
    setMobileNavOpen(false);
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex dark:border-slate-800 dark:bg-slate-900">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-6 dark:border-slate-800">
          <BookOpen className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
          <span className="font-display text-base font-bold tracking-tight whitespace-nowrap">
            DocuMind
          </span>
        </div>

        <nav className="flex-1 space-y-1 p-4" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4 dark:border-slate-800">
          <div className="mb-3 px-2">
            <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
              {user.fullName}
            </p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
                <span className="font-display text-base font-bold">DocuMind</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 space-y-1 p-4">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium ${
                      active
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="border-t border-slate-200 p-4 dark:border-slate-800">
              <button
                type="button"
                onClick={logout}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="flex h-16 shrink-0 items-center justify-between gap-8 border-b border-slate-200 bg-white px-4 sm:px-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400">DocuMind</span>
              <span className="text-slate-300 dark:text-slate-700">/</span>
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {activeNav.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setDarkMode((v) => !v)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              title={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => navigate('documents')}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-indigo-700"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Documents
            </button>
          </div>
        </header>

        {/* Active Viewport */}
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          {activeTab === 'dashboard' && (
            <DashboardPage
              onNavigate={navigate}
              onInspectDocument={(docId) => {
                setInspectCitation(null);
                setInspectDocId(docId);
              }}
              onOpenConversation={(convId, kbId) => {
                setTargetConvId(convId);
                setTargetKbId(kbId);
                navigate('chat');
              }}
            />
          )}

          {activeTab === 'documents' && (
            <DocumentsPage
              initialKnowledgeBaseId={targetKbId}
              onInspectDocument={(docId) => {
                setInspectCitation(null);
                setInspectDocId(docId);
              }}
              onGoToKnowledgeBases={() => navigate('knowledge-bases')}
            />
          )}

          {activeTab === 'knowledge-bases' && (
            <KnowledgeBasesPage
              onSelectForChat={(kbId) => {
                setTargetKbId(kbId);
                setTargetConvId(undefined);
                navigate('chat');
              }}
              onSelectForUpload={(kbId) => {
                setTargetKbId(kbId);
                navigate('documents');
              }}
            />
          )}

          {activeTab === 'chat' && (
            <ChatPage
              initialKnowledgeBaseId={targetKbId}
              initialConversationId={targetConvId}
              onInspectCitation={(cit) => {
                setInspectCitation(cit);
                setInspectDocId(cit.documentId);
              }}
            />
          )}

          {activeTab === 'evaluation' && <EvaluationPage />}

          {activeTab === 'settings' && <SettingsPage />}
        </main>
      </div>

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
