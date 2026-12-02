import React, { useMemo, useState } from 'react';
import { Download, FileCode, KeyRound, Loader2, Search, X } from 'lucide-react';
import { formatBytes } from '../lib/files';
import { saveProjectFiles } from '../lib/storage';
import type { ProjectFile } from '../types';

interface GitHubTreeItem {
  path: string;
  size: number;
  sha: string;
}

interface RepoMetadata {
  owner: string;
  repo: string;
  fullName: string;
  branch: string;
  description: string | null;
  stars: number;
  truncated: boolean;
  files: GitHubTreeItem[];
}

interface GitHubModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (files: ProjectFile[], attachToChat: boolean) => void;
}

function GitHubGlyph({ className = 'h-10 w-10' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z"
      />
    </svg>
  );
}

export function GitHubModal({ open, onClose, onImported }: GitHubModalProps) {
  const [repoUrl, setRepoUrl] = useState('sujithrenu10-design/SUJITH-AI-');
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [loadingTree, setLoadingTree] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [repoData, setRepoData] = useState<RepoMetadata | null>(null);
  const [filter, setFilter] = useState('');
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [attachAfterImport, setAttachAfterImport] = useState(true);

  if (!open) return null;

  const handleLoadTree = async (targetRepo?: string) => {
    const queryRepo = (targetRepo !== undefined ? targetRepo : repoUrl).trim();
    if (!queryRepo) {
      setError('Enter a GitHub repository URL or owner/repo.');
      return;
    }
    setLoadingTree(true);
    setError(null);
    setRepoData(null);
    setSelectedPaths(new Set());

    try {
      const resp = await fetch('/api/github/tree', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repoUrl: queryRepo, token: token.trim() || undefined }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to load repository.');
      }
      setRepoData(data as RepoMetadata);
      // Preselect common core files
      const defaults = (data.files as GitHubTreeItem[])
        .filter((f) =>
          /^(README\.md|package\.json|index\.html|server\.ts|src\/App\.(tsx|jsx|ts|js))$/i.test(f.path)
        )
        .map((f) => f.path);
      setSelectedPaths(new Set(defaults.length > 0 ? defaults : (data.files as GitHubTreeItem[]).slice(0, 15).map(f => f.path)));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to fetch GitHub repository.');
    } finally {
      setLoadingTree(false);
    }
  };

  const handleImportSelected = async () => {
    if (!repoData) return;
    const pathsToImport = selectedPaths.size > 0 
      ? Array.from(selectedPaths) 
      : repoData.files.slice(0, 40).map(f => f.path);
    if (pathsToImport.length === 0) return;

    setImporting(true);
    setError(null);

    try {
      const resp = await fetch('/api/github/files', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          owner: repoData.owner,
          repo: repoData.repo,
          branch: repoData.branch,
          paths: pathsToImport,
          token: token.trim() || undefined,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to download selected files.');
      }

      const now = Date.now();
      const projectFiles: ProjectFile[] = (
        data.files as Array<{ path: string; content: string; size: number }>
      ).map((f) => ({
        id: `${repoData.fullName}:${f.path}`,
        repoFullName: repoData.fullName,
        branch: repoData.branch,
        path: f.path,
        content: f.content,
        size: f.size,
        importedAt: now,
      }));

      await saveProjectFiles(projectFiles);
      onImported(projectFiles, attachAfterImport);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Import code from GitHub"
        className="animate-sheet-up relative z-10 flex max-h-[85vh] w-full max-w-lg flex-col rounded-[28px] border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-5 top-5 flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Header Icon & Title */}
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 text-slate-900 dark:text-white">
            <GitHubGlyph className="h-10 w-10" />
          </div>
          <h2 className="text-[20px] font-bold tracking-tight text-slate-900 dark:text-white">
            Import code from GitHub
          </h2>
          <p className="mt-1.5 px-4 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Google AI Studio supports web and Android apps, and will convert other apps automatically. Imported code won&apos;t stay synced with GitHub.
          </p>
        </div>

        {/* Search input for repository */}
        <div className="mt-5 space-y-3">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleLoadTree();
                }
              }}
              placeholder="Search or enter owner/repo (e.g. sujithrenu10-design/SUJITH-AI-)"
              className="h-11 w-full rounded-2xl border border-slate-200 bg-slate-50/80 pl-10 pr-20 text-xs font-medium text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <button
              type="button"
              disabled={loadingTree}
              onClick={() => void handleLoadTree()}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700"
            >
              {loadingTree ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Load'}
            </button>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowToken((v) => !v)}
              className="inline-flex items-center gap-1 text-[11.5px] font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              <KeyRound className="h-3 w-3" />
              <span>{showToken ? 'Hide token' : 'Add optional GitHub token for private repos'}</span>
            </button>
            {showToken && (
              <input
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="ghp_..."
                className="mt-2 h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            )}
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}
        </div>

        {/* Repository Result Card matching user screenshot */}
        <div className="mt-4 min-h-0 flex-1 overflow-y-auto space-y-3">
          {!repoData && !loadingTree && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-center dark:border-slate-800 dark:bg-slate-800/50">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Default repository ready for import
              </p>
              <div className="mt-3 flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3 text-left shadow-2xs dark:border-slate-700 dark:bg-slate-900">
                <div className="min-w-0 flex-1 pr-2">
                  <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                    sujithrenu10-design/SUJITH-AI-
                  </p>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
                      main
                    </span>
                    <span className="text-[11px] text-slate-400">Ready</span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={loadingTree}
                  onClick={() => void handleLoadTree('sujithrenu10-design/SUJITH-AI-')}
                  className="inline-flex h-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 px-4 text-xs font-bold text-white transition-colors hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
                >
                  {loadingTree ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Import'}
                </button>
              </div>
            </div>
          )}

          {loadingTree && (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
              Loading repository structure...
            </div>
          )}

          {repoData && (
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800">
                <div className="min-w-0 flex-1 pr-2">
                  <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                    {repoData.fullName}
                  </p>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
                      {repoData.branch}
                    </span>
                    <span className="text-[11px] text-slate-500">{repoData.files.length} files found</span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => void handleImportSelected()}
                  className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
                >
                  {importing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5" />
                      <span>Import All</span>
                    </>
                  )}
                </button>
              </div>

              {/* File list preview */}
              <div className="max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white text-xs dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-900">
                {repoData.files.slice(0, 50).map((f) => (
                  <div key={f.path} className="flex items-center justify-between px-3 py-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <FileCode className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span className="truncate font-mono-code text-[11.5px] text-slate-700 dark:text-slate-300">
                        {f.path}
                      </span>
                    </div>
                    <span className="shrink-0 text-[10.5px] text-slate-400">{formatBytes(f.size)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
