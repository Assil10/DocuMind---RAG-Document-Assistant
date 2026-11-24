import { ArrowRight, BookOpen, Eye, EyeOff, Moon, ShieldCheck, Sun } from 'lucide-react';
import React, { useState } from 'react';
import { useAuth } from '../hooks/useAuth.tsx';

interface AuthPageProps {
  darkMode?: boolean;
  onToggleTheme?: () => void;
}

export function AuthPage({ darkMode, onToggleTheme }: AuthPageProps) {
  const { login, signup } = useAuth();
  const [mode, setMode] = useState<'login' | 'signup'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'signup') {
        await signup(email, password, fullName);
      } else {
        await login(email, password);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-[#0B0D12] dark:text-slate-100">
      {onToggleTheme && (
        <button
          type="button"
          onClick={onToggleTheme}
          className="fixed right-5 top-5 z-20 rounded-lg border border-slate-200 bg-white p-2 text-slate-600 shadow-xs transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-white/[0.1] dark:bg-[#161922] dark:text-slate-300 dark:hover:bg-white/[0.08]"
          aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
          title={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      )}

      <div className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-6 py-12">
        <div className="grid w-full grid-cols-1 items-stretch overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-200/50 lg:grid-cols-12 dark:border-white/[0.08] dark:bg-[#161922] dark:shadow-black/40">
          {/* Left architectural summary */}
          <div className="flex flex-col justify-between border-b border-slate-200 bg-[#111318] p-8 text-white lg:col-span-6 lg:border-b-0 lg:border-r lg:p-10 dark:border-white/[0.07]">
            <div>
              <div className="flex items-center gap-2.5 text-sm font-semibold tracking-tight text-blue-400">
                <BookOpen className="h-4 w-4" />
                <span>DocuMind</span>
              </div>
              <h1 className="mt-6 text-3xl font-semibold tracking-tight text-balance text-white sm:text-4xl">
                Your knowledge, intelligently connected.
              </h1>
              <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-300">
                Ingest PDFs, Word documents, and technical markdown into isolated vector knowledge
                bases. Ask complex questions and verify every answer against exact source passages.
              </p>
            </div>

            <div className="mt-10 space-y-4 border-t border-white/[0.08] pt-6 text-sm text-slate-300">
              <div className="flex items-start gap-3">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
                <div>
                  <p className="font-medium text-white">Grounded Generation & Citation Checks</p>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Every answer validates cited chunk IDs against retrieved passages and abstains
                    when evidence is missing.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-400">
                <span>Hybrid Vector + BM25 RRF</span>
                <span aria-hidden="true">·</span>
                <span>Page-Level PDF Extraction</span>
                <span aria-hidden="true">·</span>
                <span>Recall@K & MRR Evaluation</span>
              </div>
            </div>
          </div>

          {/* Right auth form */}
          <div className="flex flex-col justify-center p-8 lg:col-span-6 lg:p-10">
            <div className="mb-6 flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-[#0E1016]">
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                }}
                className={`flex-1 rounded-md px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                  mode === 'signup'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-[#1E2230] dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Create Account
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`flex-1 rounded-md px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-[#1E2230] dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Sign In
              </button>
            </div>

            <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              {mode === 'signup' ? 'Create your workspace' : 'Welcome back'}
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {mode === 'signup'
                ? 'Set up a private account to isolate your documents and knowledge bases.'
                : 'Sign in with your workspace credentials to access your indexed documents.'}
            </p>

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {mode === 'signup' && (
                <div>
                  <label
                    htmlFor="auth-fullname"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Full name
                  </label>
                  <input
                    id="auth-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-white/[0.1] dark:bg-[#0E1016] dark:text-slate-100"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Email address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-white/[0.1] dark:bg-[#0E1016] dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Password
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 pr-10 text-sm text-slate-900 outline-none transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-white/[0.1] dark:bg-[#0E1016] dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span>
                  {loading
                    ? 'Authenticating...'
                    : mode === 'signup'
                      ? 'Create Account'
                      : 'Sign In'}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
