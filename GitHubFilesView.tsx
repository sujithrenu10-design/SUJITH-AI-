import React, { useMemo, useState } from 'react';
import { FileCode, FolderGit2, Plus, Search, Send, Trash2 } from 'lucide-react';
import { formatBytes } from '../lib/files';
import type { ProjectFile } from '../types';

interface GitHubFilesViewProps {
  files: ProjectFile[];
  onOpenImporter: () => void;
  onAttachFileToChat: (file: ProjectFile) => void;
  onDeleteFile: (id: string) => Promise<void>;
}

export function GitHubFilesView({
  files,
  onOpenImporter,
  onAttachFileToChat,
  onDeleteFile,
}: GitHubFilesViewProps) {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(files[0]?.id || null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return files;
    return files.filter(
      (f) => f.path.toLowerCase().includes(q) || f.repoFullName.toLowerCase().includes(q)
    );
  }, [files, search]);

  const activeFile = useMemo(
    () => files.find((f) => f.id === selectedId) || filtered[0] || null,
    [files, filtered, selectedId]
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-white dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-[#F4F6FD] px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <FolderGit2 className="h-5 w-5 text-blue-600 dark:text-blue-400" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Workspace Files ({files.length})
          </h2>
        </div>
        <button
          type="button"
          onClick={onOpenImporter}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          Import Repo
        </button>
      </div>

      {files.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <FolderGit2 className="h-12 w-12 text-slate-300 dark:text-slate-700" />
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">
            No GitHub files imported yet
          </h3>
          <p className="max-w-sm text-sm text-slate-500 dark:text-slate-400">
            Import files from any public or private GitHub repository into IndexedDB storage so you can inspect them or attach them to AI chats.
          </p>
          <button
            type="button"
            onClick={onOpenImporter}
            className="mt-1 inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Import from GitHub
          </button>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
          <div className="flex min-h-0 flex-col border-b border-slate-200 lg:col-span-4 lg:border-b-0 lg:border-r dark:border-slate-800">
            <div className="p-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search imported files..."
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>
            <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto lg:max-h-none lg:flex-1 dark:divide-slate-800">
              {filtered.map((file) => {
                const selected = activeFile?.id === file.id;
                return (
                  <div
                    key={file.id}
                    className={`flex items-center justify-between gap-2 px-3.5 py-2.5 ${
                      selected
                        ? 'bg-blue-50 dark:bg-blue-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(file.id)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <FileCode className="h-4 w-4 shrink-0 text-slate-400" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-mono-code text-xs font-medium text-slate-900 dark:text-slate-100">
                          {file.path}
                        </p>
                        <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {file.repoFullName} · {formatBytes(file.size)}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteFile(file.id)}
                      aria-label={`Delete ${file.path}`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex min-h-0 flex-col lg:col-span-8">
            {activeFile && (
              <>
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
                  <span className="truncate font-mono-code text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {activeFile.repoFullName}/{activeFile.path}
                  </span>
                  <button
                    type="button"
                    onClick={() => onAttachFileToChat(activeFile)}
                    className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Attach to Chat
                  </button>
                </div>
                <pre className="font-mono-code min-h-0 flex-1 overflow-auto bg-[#0F172A] p-4 text-[12.5px] leading-relaxed text-slate-100">
                  <code>{activeFile.content}</code>
                </pre>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
