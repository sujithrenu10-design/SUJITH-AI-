import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Bookmark,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Code2,
  Copy,
  Download,
  Folder,
  FolderGit2,
  Gauge,
  KeyRound,
  Menu,
  MessageSquare,
  MoreVertical,
  PencilRuler,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Terminal,
  Trash2,
} from 'lucide-react';
import { MODEL_OPTIONS } from '../types';
import { ApiKeysPlatform } from './ApiKeysPlatform';
import { ModelBrandLogo } from './BrandLogo';
import type {
  AppNotification,
  ChatSession,
  ProjectFile,
  SavedApp,
  WorkspaceSummary,
  WorkspaceView,
} from '../types';

interface PageShellProps {
  title: string;
  subtitle?: string;
  onBack: () => void;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
}

function PageShell({ title, subtitle, onBack, rightSlot, children }: PageShellProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#F8FAFC] dark:bg-slate-950">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to Playground"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-slate-900 dark:text-white">{title}</h2>
            {subtitle && (
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
            )}
          </div>
        </div>
        {rightSlot}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="mx-auto w-full max-w-4xl">{children}</div>
      </div>
    </div>
  );
}

/* 1. HISTORY PAGE */
export function HistoryPage({
  chats,
  activeChatId,
  onSelectChat,
  onNewChat,
  onDeleteChat,
  onToggleBookmark,
  onBack,
}: {
  chats: ChatSession[];
  activeChatId: string;
  onSelectChat: (id: string) => void;
  onNewChat: () => void;
  onDeleteChat: (id: string) => void;
  onToggleBookmark: (id: string) => void;
  onBack: () => void;
}) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'bookmarked'>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return chats.filter((c) => {
      if (filter === 'bookmarked' && !c.bookmarked) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q))
      );
    });
  }, [chats, query, filter]);

  return (
    <PageShell
      title="History"
      subtitle={`${chats.length} conversations stored in IndexedDB`}
      onBack={onBack}
      rightSlot={
        <button
          type="button"
          onClick={onNewChat}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          New Chat
        </button>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter history by title or message..."
              className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`min-h-[44px] rounded-xl px-3.5 text-xs font-semibold ${
                filter === 'all'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              All ({chats.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('bookmarked')}
              className={`min-h-[44px] rounded-xl px-3.5 text-xs font-semibold ${
                filter === 'bookmarked'
                  ? 'bg-blue-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              Bookmarked ({chats.filter((c) => c.bookmarked).length})
            </button>
          </div>
        </div>

        <div className="space-y-2.5">
          {filtered.map((chat) => {
            const active = chat.id === activeChatId;
            const lastMsg = chat.messages[chat.messages.length - 1];
            return (
              <div
                key={chat.id}
                className={`flex items-center gap-3 rounded-2xl border p-3.5 transition-colors ${
                  active
                    ? 'border-blue-500 bg-blue-50/70 dark:border-blue-500/70 dark:bg-blue-950/30'
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectChat(chat.id)}
                  className="flex min-w-0 flex-1 items-start gap-3 text-left"
                >
                  <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-600 dark:bg-blue-900/50 dark:text-blue-400">
                    <MessageSquare className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                        {chat.title}
                      </span>
                      <span className="shrink-0 text-xs tabular-nums text-slate-400">
                        {new Date(chat.updatedAt).toLocaleDateString()} · {chat.messages.length} msg
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
                      {lastMsg?.content || 'No messages yet'}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleBookmark(chat.id)}
                  aria-label="Toggle bookmark"
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                    chat.bookmarked ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'
                  }`}
                >
                  <Bookmark className={`h-4.5 w-4.5 ${chat.bookmarked ? 'fill-current' : ''}`} />
                </button>
                {chats.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteChat(chat.id)}
                    aria-label="Delete chat"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-4.5 w-4.5" />
                  </button>
                )}
              </div>
            );
          })}
          {filtered.length === 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              No matching conversations found.
            </div>
          )}
        </div>
      </div>
    </PageShell>
  );
}

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} ${mins === 1 ? 'minute' : 'minutes'} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} ${days === 1 ? 'day' : 'days'} ago`;
  return new Date(ts).toLocaleDateString();
}

interface UnifiedAppRow {
  uid: string;
  kind: 'workspace' | 'github' | 'saved-snapshot';
  id: string;
  title: string;
  description: string;
  tabGroup: 'by-you' | 'by-others';
  iconBg: string;
  iconType: 'chat' | 'tools';
  updatedAt: number;
  createdAt: number;
  filesCount: number;
  code?: string;
  repoFiles?: ProjectFile[];
}

/* 2. MY APPS PAGE (Real Disk Workspace Folder History) */
export function MyAppsPage({
  savedApps,
  projectFiles,
  onOpenDrawer,
  onOpenWorkspace,
  onOpenBuildWithCode,
  onDeleteSavedApp,
  onNavigate,
  onOpenImporter,
}: {
  savedApps: SavedApp[];
  projectFiles: ProjectFile[];
  onOpenDrawer: () => void;
  onOpenWorkspace: (workspaceId: string, tab?: 'preview' | 'files' | 'terminal') => void;
  onOpenBuildWithCode: (code: string, title?: string) => void;
  onDeleteSavedApp: (id: string) => void;
  onNavigate: (view: WorkspaceView) => void;
  onOpenImporter: () => void;
  onBack: () => void;
}) {
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'by-you' | 'recents' | 'by-others'>('by-you');
  const [searchQuery, setSearchQuery] = useState('');
  const [itemsPerPage, setItemsPerPage] = useState(50);
  const [page, setPage] = useState(1);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<{ id: string; title: string } | null>(null);

  const loadWorkspaces = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await fetch('/api/workspaces');
      if (!resp.ok) return;
      const data = (await resp.json()) as { workspaces?: WorkspaceSummary[] };
      if (Array.isArray(data.workspaces)) {
        setWorkspaces(data.workspaces);
      }
    } catch {
      // ignore offline transient check
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspaces();
  }, [loadWorkspaces]);

  const repoGroups = useMemo(() => {
    const map = new Map<string, ProjectFile[]>();
    for (const f of projectFiles) {
      const list = map.get(f.repoFullName) || [];
      list.push(f);
      map.set(f.repoFullName, list);
    }
    return Array.from(map.entries());
  }, [projectFiles]);

  const allRows = useMemo<UnifiedAppRow[]>(() => {
    const rows: UnifiedAppRow[] = [];

    for (const ws of workspaces) {
      rows.push({
        uid: `ws:${ws.id}`,
        kind: 'workspace',
        id: ws.id,
        title: ws.title,
        description: ws.description,
        tabGroup: ws.source === 'gallery' ? 'by-others' : 'by-you',
        iconBg: ws.source === 'github' ? '#43A047' : '#38BDF8',
        iconType: ws.source === 'github' ? 'tools' : 'chat',
        updatedAt: ws.updatedAt,
        createdAt: ws.createdAt,
        filesCount: ws.filesCount,
      });
    }

    for (const [repo, files] of repoGroups) {
      const latest = files.reduce((max, f) => Math.max(max, f.importedAt || 0), 0) || Date.now();
      const earliest = files.reduce((min, f) => Math.min(min, f.importedAt || latest), latest);
      const shortName = repo.split('/').pop() || repo;
      rows.push({
        uid: `gh:${repo}`,
        kind: 'github',
        id: repo,
        title: shortName,
        description: `Imported from GitHub: ${repo} (${files.length} files)`,
        tabGroup: 'by-you',
        iconBg: '#43A047',
        iconType: 'tools',
        updatedAt: latest,
        createdAt: earliest,
        filesCount: files.length,
        repoFiles: files,
      });
    }

    for (const app of savedApps) {
      // Avoid duplicating if already present as a disk workspace with same title
      if (rows.some((r) => r.kind === 'workspace' && r.title.toLowerCase() === app.name.toLowerCase())) {
        continue;
      }
      rows.push({
        uid: `snap:${app.id}`,
        kind: 'saved-snapshot',
        id: app.id,
        title: app.name,
        description: app.description || 'Saved from Build workspace',
        tabGroup: 'by-you',
        iconBg: '#38BDF8',
        iconType: 'chat',
        updatedAt: app.updatedAt,
        createdAt: app.updatedAt,
        filesCount: 1,
        code: app.code,
      });
    }

    rows.sort((a, b) => b.updatedAt - a.updatedAt);
    return rows;
  }, [repoGroups, savedApps, workspaces]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allRows.filter((row) => {
      if (activeTab === 'by-others' && row.tabGroup !== 'by-others') return false;
      if (!q) return true;
      return (
        row.title.toLowerCase().includes(q) ||
        row.description.toLowerCase().includes(q) ||
        row.id.toLowerCase().includes(q)
      );
    });
  }, [activeTab, allRows, searchQuery]);

  const totalCount = filteredRows.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / itemsPerPage));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * itemsPerPage;
  const pageRows = filteredRows.slice(startIdx, startIdx + itemsPerPage);
  const endIdx = Math.min(startIdx + pageRows.length, totalCount);

  useEffect(() => {
    setPage(1);
  }, [activeTab, searchQuery, itemsPerPage]);

  const handleDeleteRow = async (row: UnifiedAppRow) => {
    setOpenRowMenuId(null);
    if (row.kind === 'workspace') {
      await fetch(`/api/workspace/${encodeURIComponent(row.id)}`, { method: 'DELETE' }).catch(
        () => undefined
      );
      await loadWorkspaces();
    } else if (row.kind === 'saved-snapshot') {
      onDeleteSavedApp(row.id);
    } else if (row.kind === 'github') {
      onNavigate('github');
    }
  };

  const handleOpenRepoAsWorkspace = async (row: UnifiedAppRow) => {
    setOpenRowMenuId(null);
    if (!row.repoFiles || row.repoFiles.length === 0) {
      onNavigate('github');
      return;
    }
    const newWsId = `gh-${Date.now().toString(36)}`;
    await fetch(`/api/workspace/${encodeURIComponent(newWsId)}/meta`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: row.title,
        description: row.description,
        source: 'github',
      }),
    }).catch(() => undefined);
    for (const f of row.repoFiles.slice(0, 40)) {
      await fetch(`/api/workspace/${encodeURIComponent(newWsId)}/file`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: f.path, content: f.content }),
      }).catch(() => undefined);
    }
    onOpenWorkspace(newWsId, 'files');
  };

  const handleExportWorkspace = async (workspaceId: string, title: string) => {
    setOpenRowMenuId(null);
    try {
      const resp = await fetch(`/api/workspace/${encodeURIComponent(workspaceId)}/export`);
      if (!resp.ok) return;
      const bundle = await resp.json();
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-workspace.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // ignore export failure
    }
  };

  const handleSubmitRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameTarget.title.trim()) return;
    await fetch(`/api/workspace/${encodeURIComponent(renameTarget.id)}/meta`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: renameTarget.title.trim() }),
    }).catch(() => undefined);
    setRenameTarget(null);
    await loadWorkspaces();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-white text-[#1F1F1F] dark:bg-slate-950 dark:text-slate-100">
      {/* Top Hamburger Bar */}
      <div className="shrink-0 px-4 pb-1 pt-[max(14px,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={onOpenDrawer}
          aria-label="Open navigation drawer"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-[#E5E7EB] bg-white text-[#444746] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <Menu className="h-[18px] w-[18px]" strokeWidth={1.9} />
        </button>
      </div>

      {/* Apps Title + Segmented Pill + Overflow Menu */}
      <div className="mx-auto flex w-full max-w-4xl shrink-0 items-center justify-between gap-2 px-4 py-2.5">
        <h1 className="text-[26px] font-normal tracking-[-0.015em] text-[#1F1F1F] dark:text-white">
          Apps
        </h1>

        <div className="flex items-center gap-1">
          <div className="inline-flex items-center rounded-full border border-[#E5E7EB] bg-[#F8F9FA] p-[3px] dark:border-slate-700 dark:bg-slate-900">
            {(
              [
                { id: 'by-you', label: 'By you' },
                { id: 'recents', label: 'Recents' },
                { id: 'by-others', label: 'By others' },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-full px-3 py-1.5 text-[12.5px] transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white font-medium text-[#1F1F1F] shadow-2xs dark:bg-slate-800 dark:text-white'
                      : 'font-normal text-[#444746] hover:text-[#1F1F1F] dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setHeaderMenuOpen((v) => !v)}
              aria-label="Apps actions"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#444746] hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <MoreVertical className="h-[18px] w-[18px]" />
            </button>
            {headerMenuOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setHeaderMenuOpen(false)} />
                <div className="absolute right-0 top-[calc(100%+6px)] z-40 w-48 rounded-2xl border border-[#E5E7EB] bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      onNavigate('build');
                    }}
                    className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13px] font-medium text-[#1F1F1F] hover:bg-slate-100 dark:text-white dark:hover:bg-slate-800"
                  >
                    <Plus className="h-4 w-4 text-blue-600" />
                    New app
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      onOpenImporter();
                    }}
                    className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13px] text-[#3C4043] hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <FolderGit2 className="h-4 w-4" />
                    Import GitHub repo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      onNavigate('termux');
                    }}
                    className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13px] text-[#3C4043] hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Terminal className="h-4 w-4" />
                    Open Termux
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      void loadWorkspaces();
                    }}
                    className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13px] text-[#3C4043] hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className="h-4 w-4" />
                    Refresh workspaces
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Search Bar */}
      <div className="mx-auto w-full max-w-4xl shrink-0 px-4 pb-3 pt-1">
        <div className="flex h-[44px] items-center gap-2.5 rounded-full border border-[#DADCE0] bg-white px-4 focus-within:border-[#2563EB] dark:border-slate-700 dark:bg-slate-900">
          <Search className="h-[18px] w-[18px] shrink-0 text-[#5F6368]" strokeWidth={1.8} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search for an app"
            className="w-full bg-transparent text-[14.5px] text-[#1F1F1F] placeholder:text-[#5F6368] focus:outline-none dark:text-white dark:placeholder:text-slate-400"
          />
        </div>
      </div>

      {/* Scrollable Apps Cards + Pagination */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 pt-1">
        <div className="mx-auto w-full max-w-4xl space-y-3.5">
          {loading && allRows.length === 0 ? (
            <div className="rounded-[16px] border border-[#E5E7EB] bg-white p-10 text-center text-sm text-[#5F6368] dark:border-slate-800 dark:bg-slate-900">
              Loading saved app workspaces...
            </div>
          ) : pageRows.length === 0 ? (
            <div className="rounded-[16px] border border-[#E5E7EB] bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[15px] font-medium text-[#1F1F1F] dark:text-white">
                No apps found
              </p>
              <p className="mt-1 text-[13px] text-[#5F6368] dark:text-slate-400">
                Every project and file folder you build in New app automatically saves here.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('build')}
                className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-full bg-[#1C1B1F] px-5 text-[13px] font-medium text-white dark:bg-blue-600"
              >
                <Plus className="h-4 w-4" />
                New app
              </button>
            </div>
          ) : (
            pageRows.map((row) => {
              const menuOpen = openRowMenuId === row.uid;
              return (
                <div
                  key={row.uid}
                  onClick={() => {
                    if (row.kind === 'workspace') {
                      onOpenWorkspace(row.id, 'preview');
                    } else if (row.kind === 'saved-snapshot' && row.code) {
                      onOpenBuildWithCode(row.code, row.title);
                    } else {
                      void handleOpenRepoAsWorkspace(row);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (row.kind === 'workspace') onOpenWorkspace(row.id, 'preview');
                      else if (row.kind === 'saved-snapshot' && row.code)
                        onOpenBuildWithCode(row.code, row.title);
                      else void handleOpenRepoAsWorkspace(row);
                    }
                  }}
                  className="relative cursor-pointer rounded-[16px] border border-[#E5E7EB] bg-white p-4 transition-colors hover:border-[#CBD5E1] dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div
                        className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[10px] text-white"
                        style={{ backgroundColor: row.iconBg }}
                      >
                        {row.iconType === 'tools' ? (
                          <PencilRuler className="h-5 w-5" strokeWidth={1.9} />
                        ) : (
                          <MessageSquare className="h-5 w-5" strokeWidth={1.9} />
                        )}
                      </div>
                      <div className="min-w-0">
                        <h3 className="truncate text-[15.5px] font-normal text-[#1F1F1F] dark:text-white">
                          {row.title}
                        </h3>
                        <p className="mt-0.5 truncate text-[13.5px] text-[#5F6368] dark:text-slate-400">
                          {row.description}
                        </p>
                      </div>
                    </div>

                    <div
                      className="relative shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => setOpenRowMenuId(menuOpen ? null : row.uid)}
                        aria-label={`More actions for ${row.title}`}
                        className="flex h-8 w-8 items-center justify-center rounded-full text-[#5F6368] hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                      >
                        <MoreVertical className="h-[18px] w-[18px]" />
                      </button>

                      {menuOpen && (
                        <>
                          <div
                            className="fixed inset-0 z-30"
                            onClick={() => setOpenRowMenuId(null)}
                          />
                          <div className="absolute right-0 top-[calc(100%+4px)] z-40 w-48 rounded-2xl border border-[#E5E7EB] bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                            {row.kind === 'workspace' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenRowMenuId(null);
                                    onOpenWorkspace(row.id, 'preview');
                                  }}
                                  className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13px] font-medium text-[#1F1F1F] hover:bg-slate-100 dark:text-white dark:hover:bg-slate-800"
                                >
                                  <Play className="h-3.5 w-3.5 text-blue-600" />
                                  Open Preview
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenRowMenuId(null);
                                    onOpenWorkspace(row.id, 'files');
                                  }}
                                  className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13px] text-[#3C4043] hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                                >
                                  <Folder className="h-3.5 w-3.5" />
                                  Files &amp; Folders ({row.filesCount})
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenRowMenuId(null);
                                    onOpenWorkspace(row.id, 'terminal');
                                  }}
                                  className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13px] text-[#3C4043] hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                                >
                                  <Terminal className="h-3.5 w-3.5" />
                                  Open Terminal
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleExportWorkspace(row.id, row.title)}
                                  className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13px] text-[#3C4043] hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                  Export JSON
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenRowMenuId(null);
                                    setRenameTarget({ id: row.id, title: row.title });
                                  }}
                                  className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13px] text-[#3C4043] hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                                >
                                  <Code2 className="h-3.5 w-3.5" />
                                  Rename app
                                </button>
                              </>
                            )}
                            {row.kind === 'github' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleOpenRepoAsWorkspace(row)}
                                  className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13px] font-medium text-[#1F1F1F] hover:bg-slate-100 dark:text-white dark:hover:bg-slate-800"
                                >
                                  <Play className="h-3.5 w-3.5 text-emerald-600" />
                                  Open in Workspace
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenRowMenuId(null);
                                    onNavigate('github');
                                  }}
                                  className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13px] text-[#3C4043] hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                                >
                                  <FolderGit2 className="h-3.5 w-3.5" />
                                  Inspect Repo Files
                                </button>
                              </>
                            )}
                            {row.kind === 'saved-snapshot' && row.code && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenRowMenuId(null);
                                  onOpenBuildWithCode(row.code!, row.title);
                                }}
                                className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13px] font-medium text-[#1F1F1F] hover:bg-slate-100 dark:text-white dark:hover:bg-slate-800"
                              >
                                <Play className="h-3.5 w-3.5 text-blue-600" />
                                Open in Build
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleDeleteRow(row)}
                              className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13px] font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="my-3.5 border-t border-[#E8EAED] dark:border-slate-800" />

                  <div className="space-y-1.5 text-[13.5px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#5F6368] dark:text-slate-400">Updated</span>
                      <span className="tabular-nums text-[#1F1F1F] dark:text-slate-200">
                        {formatRelativeTime(row.updatedAt)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#5F6368] dark:text-slate-400">Created</span>
                      <span className="tabular-nums text-[#1F1F1F] dark:text-slate-200">
                        {formatRelativeTime(row.createdAt)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}

          {/* Pagination Footer (100% screenshot match) */}
          <div className="pt-3 text-[13px] text-[#5F6368] dark:text-slate-400">
            <div className="flex items-center justify-end gap-2.5">
              <span>Items per page:</span>
              <select
                value={itemsPerPage}
                onChange={(e) => setItemsPerPage(Number(e.target.value))}
                aria-label="Items per page"
                className="h-10 rounded-[12px] border border-[#DADCE0] bg-white px-3 text-[13.5px] text-[#1F1F1F] focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
              </select>
            </div>

            <div className="mt-3 flex items-center justify-end gap-4">
              <span className="tabular-nums">
                {totalCount === 0 ? '0 – 0 of 0' : `${startIdx + 1} – ${endIdx} of ${totalCount}`}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage(1)}
                  aria-label="First page"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[#5F6368] hover:bg-slate-100 disabled:text-[#C4C9D4] dark:disabled:text-slate-700"
                >
                  <ChevronsLeft className="h-4.5 w-4.5" />
                </button>
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[#5F6368] hover:bg-slate-100 disabled:text-[#C4C9D4] dark:disabled:text-slate-700"
                >
                  <ChevronLeft className="h-4.5 w-4.5" />
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Next page"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[#5F6368] hover:bg-slate-100 disabled:text-[#C4C9D4] dark:disabled:text-slate-700"
                >
                  <ChevronRight className="h-4.5 w-4.5" />
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage(totalPages)}
                  aria-label="Last page"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[#5F6368] hover:bg-slate-100 disabled:text-[#C4C9D4] dark:disabled:text-slate-700"
                >
                  <ChevronsRight className="h-4.5 w-4.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Rename Workspace Modal */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="fixed inset-0" onClick={() => setRenameTarget(null)} />
          <form
            onSubmit={handleSubmitRename}
            className="relative z-10 w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Rename app</h3>
            <input
              type="text"
              autoFocus
              value={renameTarget.title}
              onChange={(e) => setRenameTarget({ ...renameTarget, title: e.target.value })}
              className="mt-3 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="h-10 rounded-xl px-4 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-10 rounded-xl bg-[#1C1B1F] px-4 text-xs font-semibold text-white dark:bg-blue-600"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* 3. GALLERY PAGE (Interactive Runnable Starter Templates) */
const GALLERY_TEMPLATES: Array<{
  id: string;
  title: string;
  category: string;
  description: string;
  code: string;
  prompt: string;
}> = [
  {
    id: 'pomodoro',
    title: 'Focus Timer App',
    category: 'Productivity',
    description: '25-minute interactive Pomodoro countdown timer with start, pause, and reset.',
    prompt: 'Build a clean mobile focus timer app with audio chime and custom intervals.',
    code: `<!doctype html>
<html>
  <body style="font-family: Inter, sans-serif; display:grid; place-items:center; min-height:100vh; margin:0; background:#f4f6fd;">
    <div style="background:#fff; padding:28px; border-radius:24px; border:1px solid #dce3f0; text-align:center; width:280px;">
      <p style="margin:0; font-size:12px; font-weight:700; color:#2563eb;">FOCUS TIMER</p>
      <h1 id="t" style="font-size:48px; margin:12px 0; font-variant-numeric:tabular-nums; color:#0f172a;">25:00</h1>
      <div style="display:flex; gap:8px; justify-content:center;">
        <button onclick="toggle()" id="btn" style="padding:10px 18px; border-radius:12px; border:0; background:#1d6fe8; color:#fff; font-weight:600;">Start</button>
        <button onclick="reset()" style="padding:10px 14px; border-radius:12px; border:1px solid #dce3f0; background:#fff; font-weight:600;">Reset</button>
      </div>
    </div>
    <script>
      let sec=1500, id=null;
      function draw(){ const m=String(Math.floor(sec/60)).padStart(2,'0'), s=String(sec%60).padStart(2,'0'); t.textContent=m+':'+s; }
      function toggle(){ if(id){ clearInterval(id); id=null; btn.textContent='Start'; } else { btn.textContent='Pause'; id=setInterval(()=>{ if(sec>0){sec--;draw();} else clearInterval(id); },1000); } }
      function reset(){ clearInterval(id); id=null; sec=1500; btn.textContent='Start'; draw(); }
    </script>
  </body>
</html>`,
  },
  {
    id: 'calc',
    title: 'Unit & Currency Converter',
    category: 'Utility',
    description: 'Instant metric/imperial & temperature converter written in vanilla HTML/JS.',
    prompt: 'Extend this unit converter with length, weight, and data storage conversions.',
    code: `<!doctype html>
<html>
  <body style="font-family: Inter, sans-serif; padding:24px; background:#f8fafc;">
    <div style="max-width:340px; margin:auto; background:#fff; padding:20px; border-radius:20px; border:1px solid #e2e8f0;">
      <h2 style="margin:0 0 12px; font-size:18px; color:#0f172a;">Celsius ↔ Fahrenheit</h2>
      <input id="c" type="number" value="25" oninput="f.value=(this.value*9/5+32).toFixed(1)" style="width:100%; padding:10px; border-radius:10px; border:1px solid #cbd5e1; margin-bottom:10px; box-sizing:border-box;" />
      <input id="f" type="number" value="77.0" oninput="c.value=((this.value-32)*5/9).toFixed(1)" style="width:100%; padding:10px; border-radius:10px; border:1px solid #cbd5e1; box-sizing:border-box;" />
    </div>
  </body>
</html>`,
  },
  {
    id: 'json-fmt',
    title: 'JSON Formatter & Validator',
    category: 'Developer',
    description: 'Paste raw JSON to validate syntax and pretty-print with 2-space indentation.',
    prompt: 'Create a developer JSON diff and schema validator utility.',
    code: `<!doctype html>
<html>
  <body style="font-family: Inter, sans-serif; padding:16px; background:#0f172a; color:#f8fafc;">
    <h3 style="margin:0 0 10px;">JSON Formatter</h3>
    <textarea id="in" rows="5" style="width:100%; border-radius:12px; padding:10px; background:#1e293b; color:#e2e8f0; border:1px solid #334155; box-sizing:border-box;">{"app":"SUJITH AI","ready":true}</textarea>
    <button onclick="fmt()" style="margin:10px 0; padding:10px 16px; border-radius:10px; border:0; background:#2563eb; color:#fff; font-weight:600;">Format JSON</button>
    <pre id="out" style="background:#020617; padding:12px; border-radius:12px; overflow:auto;"></pre>
    <script>
      function fmt(){ try{ out.textContent=JSON.stringify(JSON.parse(document.getElementById('in').value),null,2); } catch(e){ out.textContent='Invalid JSON: '+e.message; } }
      fmt();
    </script>
  </body>
</html>`,
  },
];

export function GalleryPage({
  onLaunchInBuild,
  onLaunchInPlayground,
  onBack,
}: {
  onLaunchInBuild: (code: string) => void;
  onLaunchInPlayground: (prompt: string) => void;
  onBack: () => void;
}) {
  return (
    <PageShell
      title="Gallery"
      subtitle="Runnable starter apps & AI prompt blueprints"
      onBack={onBack}
    >
      <div className="grid gap-3.5 sm:grid-cols-2">
        {GALLERY_TEMPLATES.map((tpl) => (
          <div
            key={tpl.id}
            className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                {tpl.category}
              </span>
              <h3 className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                {tpl.title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {tpl.description}
              </p>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onLaunchInBuild(tpl.code)}
                className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Play className="h-3.5 w-3.5" />
                Run in Build
              </button>
              <button
                type="button"
                onClick={() => onLaunchInPlayground(tpl.prompt)}
                className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Remix in Chat
              </button>
            </div>
          </div>
        ))}
      </div>
    </PageShell>
  );
}

/* 4. DASHBOARD PAGE */
export function DashboardPage({
  chats,
  savedApps,
  projectFiles,
  activeModelId,
  onBack,
}: {
  chats: ChatSession[];
  savedApps: SavedApp[];
  projectFiles: ProjectFile[];
  activeModelId: string;
  onBack: () => void;
}) {
  const [health, setHealth] = useState<{ ok: boolean; latencyMs: number; hasKey: boolean } | null>(
    null
  );
  const [checking, setChecking] = useState(false);

  const checkHealth = async () => {
    setChecking(true);
    const start = performance.now();
    try {
      const resp = await fetch('/api/health');
      const data = (await resp.json()) as { ok: boolean; hasKey: boolean };
      setHealth({
        ok: Boolean(data.ok),
        hasKey: Boolean(data.hasKey),
        latencyMs: Math.round(performance.now() - start),
      });
    } catch {
      setHealth({ ok: false, hasKey: false, latencyMs: 0 });
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    void checkHealth();
  }, []);

  const totalMessages = chats.reduce((sum, c) => sum + c.messages.length, 0);
  const totalBytes = projectFiles.reduce((sum, f) => sum + f.size, 0);

  return (
    <PageShell
      title="Dashboard"
      subtitle="Live workspace storage & server telemetry"
      onBack={onBack}
      rightSlot={
        <button
          type="button"
          onClick={() => void checkHealth()}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs text-slate-500 dark:text-slate-400">Saved Chats</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
              {chats.length}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs text-slate-500 dark:text-slate-400">Total Messages</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
              {totalMessages}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs text-slate-500 dark:text-slate-400">Build Apps</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
              {savedApps.length}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs text-slate-500 dark:text-slate-400">GitHub Files</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
              {projectFiles.length}
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Gauge className="h-4.5 w-4.5 text-blue-600" />
            Server &amp; Model Diagnostics
          </div>
          <div className="mt-3 space-y-2 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400">API Proxy Status</span>
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                {health?.ok ? `Healthy (${health.latencyMs} ms)` : 'Checking...'}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400">Active Model Preset</span>
              <span className="font-semibold text-slate-900 dark:text-white">{activeModelId}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">IndexedDB Repo Cache</span>
              <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
                {(totalBytes / 1024).toFixed(1)} KB
              </span>
            </div>
          </div>
        </div>
      </div>
    </PageShell>
  );
}

/* 5. DOCUMENTATION PAGE */
export function DocumentationPage({ onBack }: { onBack: () => void }) {
  const [filter, setFilter] = useState('');
  const [docTab, setDocTab] = useState<'curl' | 'python' | 'nodejs' | 'openai-sdk'>('curl');
  const [copiedCode, setCopiedCode] = useState(false);

  const liveOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const liveV1Base = `${liveOrigin}/v1`;

  const codeSnippets = {
    curl: `curl -X POST ${liveV1Base}/chat/completions \\
  -H "Authorization: Bearer sk-sujith-YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "SUJITH-1-ASTRA",
    "messages": [{"role": "user", "content": "Hello SUJITH AI"}],
    "stream": true
  }'`,
    python: `import requests

resp = requests.post(
    "${liveV1Base}/chat/completions",
    headers={"Authorization": "Bearer sk-sujith-YOUR_KEY"},
    json={
        "model": "SUJITH-1-ASTRA",
        "messages": [{"role": "user", "content": "Hello SUJITH AI"}],
    },
)
print(resp.json()["choices"][0]["message"]["content"])`,
    nodejs: `const resp = await fetch("${liveV1Base}/chat/completions", {
  method: "POST",
  headers: {
    "Authorization": "Bearer sk-sujith-YOUR_KEY",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    model: "SUJITH-1-ASTRA",
    messages: [{ role: "user", content: "Hello SUJITH AI" }],
  }),
});
const data = await resp.json();
console.log(data.choices[0].message.content);`,
    'openai-sdk': `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "${liveV1Base}",
  apiKey: "sk-sujith-YOUR_KEY",
});

const response = await client.chat.completions.create({
  model: "SUJITH-1-ASTRA",
  messages: [{ role: "user", content: "Hello SUJITH AI" }],
});
console.log(response.choices[0].message.content);`,
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(codeSnippets[docTab]);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // ignore
    }
  };

  const sections = [
    {
      title: 'Playground & Streaming AI',
      body: 'Send text, camera captures, photos, code files, or PDFs. Today’s system date is automatically injected into every prompt, and live web search retrieval activates when answering time-sensitive questions.',
    },
    {
      title: 'Voice Input & Live Voice Mode',
      body: 'Tap the blue microphone button for live speech-to-text dictation into the prompt box. Press and hold the microphone button for 0.5 seconds to launch hands-free Live Voice Mode with automatic spoken replies.',
    },
    {
      title: 'GitHub Import & IndexedDB',
      body: 'Tap + > Import from GitHub to load any public repository (or private repo with a token). Selected files persist locally in IndexedDB and are mounted inside My apps and the Termux shell.',
    },
    {
      title: 'Build Sandbox & Termux',
      body: 'Use New app to edit and preview live HTML/CSS/JS in a sandboxed iframe, or click Preview directly on any code block in chat. Use Termux inside My apps to inspect workspace files with ls, cat, touch, rm, and node -e.',
    },
    {
      title: `SUJITH API Platform & ${MODEL_OPTIONS.length} Custom Models`,
      body: `Open API Keys from the navigation drawer to generate hashed sk-sujith-... keys, inspect request logs, configure all ${MODEL_OPTIONS.length} custom SUJITH models, and test /api/v1/chat/completions, /api/v1/images/generations, /api/v1/videos/generations, and /api/v1/audio/generations live.`,
    },
  ].filter(
    (s) =>
      !filter.trim() ||
      s.title.toLowerCase().includes(filter.toLowerCase()) ||
      s.body.toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <PageShell title="Documentation" subtitle="SUJITH AI features & workflow guide" onBack={onBack}>
      <div className="space-y-6">
        {/* Three lines to switch API Documentation Card */}
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Three lines to switch</h2>
            <p className="mt-1 text-xs text-slate-600">
              Base URL <code className="font-mono-code font-bold text-blue-600">{liveV1Base}</code>, model <code className="font-mono-code font-bold text-blue-600">SUJITH-1-ASTRA</code>. Streaming, system prompts and the usual parameters work as they do everywhere else.
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
              <div className="flex gap-1">
                {(['curl', 'python', 'nodejs', 'openai-sdk'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setDocTab(tab)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold uppercase transition-colors ${
                      docTab === tab
                        ? 'bg-slate-900 text-white dark:bg-blue-600'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {tab === 'nodejs' ? 'Node.js' : tab === 'openai-sdk' ? 'OpenAI SDK' : tab}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedCode ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <pre className="overflow-x-auto rounded-2xl bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100 dark:bg-slate-950">
              {codeSnippets[docTab]}
            </pre>
          </div>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Search documentation..."
            className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
        </div>
        <div className="space-y-3">
          {sections.map((sec) => (
            <article
              key={sec.title}
              className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <BookOpen className="h-4 w-4 text-blue-600" />
                {sec.title}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {sec.body}
              </p>
            </article>
          ))}
        </div>
      </div>
    </PageShell>
  );
}

/* 6. NOTIFICATIONS PAGE */
export function NotificationsPage({
  items,
  onMarkAllRead,
  onClearAll,
  onBack,
}: {
  items: AppNotification[];
  onMarkAllRead: () => void;
  onClearAll: () => void;
  onBack: () => void;
}) {
  return (
    <PageShell
      title="Notifications"
      subtitle="Workspace activity, imports, and API alerts"
      onBack={onBack}
      rightSlot={
        items.length > 0 ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onMarkAllRead}
              className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Mark read
            </button>
            <button
              type="button"
              onClick={onClearAll}
              className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-red-600 dark:border-slate-700 dark:bg-slate-800"
            >
              Clear
            </button>
          </div>
        ) : undefined
      }
    >
      {items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <Bell className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-700" />
          <p className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-300">
            No notifications yet
          </p>
          <p className="mt-1 text-xs text-slate-500">
            GitHub imports, exports, and API status events will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((n) => (
            <div
              key={n.id}
              className={`rounded-2xl border p-3.5 ${
                n.kind === 'error'
                  ? 'border-red-200 bg-red-50/70 dark:border-red-900/50 dark:bg-red-950/30'
                  : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-slate-900 dark:text-white">{n.title}</span>
                <span className="text-[11px] text-slate-400">
                  {new Date(n.createdAt).toLocaleTimeString()}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{n.detail}</p>
            </div>
          ))}
        </div>
      )}
    </PageShell>
  );
}

/* 7. API KEYS & SUJITH PLATFORM PAGE (100% Screenshot Match + Real Key Generator & Model Management) */
export function ApiKeysPage({
  onOpenDrawer,
  onBack,
}: {
  onOpenDrawer: () => void;
  onBack: () => void;
}) {
  return <ApiKeysPlatform onOpenDrawer={onOpenDrawer} onBack={onBack} />;
}

/* 8. UPGRADE / SUJITH AI MODEL TIERS PAGE */
export function UpgradePage({
  activeModelId,
  models = MODEL_OPTIONS,
  onSelectModel,
  onBack,
}: {
  activeModelId: string;
  models?: typeof MODEL_OPTIONS;
  onSelectModel: (id: string) => void;
  onBack: () => void;
}) {
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('annual');
  const [proActive, setProActive] = useState(true);
  const [planNotice, setPlanNotice] = useState(false);

  return (
    <PageShell
      title="SUJITH AI Pro Plus Plan"
      subtitle={`Unlock all ${models.length} custom SUJITH models, unlimited tokens & priority GPU execution`}
      onBack={onBack}
    >
      <div className="space-y-6">
        {/* SUJITH AI Pro Plus Featured Subscription Card */}
        <div className="relative overflow-hidden rounded-3xl border border-blue-500/30 bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 p-6 text-white shadow-xl dark:border-blue-500/40">
          <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-blue-500/20 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-10 -left-10 h-40 w-40 rounded-full bg-emerald-500/20 blur-3xl pointer-events-none" />

          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-blue-500/20 px-3 py-1 text-xs font-semibold text-blue-300 ring-1 ring-blue-400/30">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                SUJITH AI Pro Plus • Active Tier
              </div>
              <h2 className="mt-3 text-2xl font-black tracking-tight text-white">
                Unlimited AI Engineering Suite
              </h2>
              <p className="mt-1 text-xs text-slate-300 max-w-lg leading-relaxed">
                Full access to all {models.length} proprietary SUJITH intelligence models, 2M+ token context windows, real-time web grounding, custom Termux GPU runners, and unrestricted API key generation.
              </p>
            </div>

            <div className="flex flex-col items-start sm:items-end shrink-0">
              <div className="flex items-baseline gap-1">
                <span className="text-3xl font-extrabold text-white">
                  {billingCycle === 'annual' ? '$19' : '$29'}
                </span>
                <span className="text-xs text-slate-400">/ month</span>
              </div>
              <span className="text-[11px] text-emerald-400 font-medium">
                {billingCycle === 'annual' ? 'Billed annually (Save 35%)' : 'Billed monthly'}
              </span>
            </div>
          </div>

          <div className="relative z-10 mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-white/10 text-xs text-slate-200">
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>All {models.length} SUJITH Custom Models Unlocked</span>
            </div>
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>Unlimited streaming tokens &amp; chat history</span>
            </div>
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>Priority Web Search Grounding</span>
            </div>
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>Termux Sandbox &amp; GitHub Sync</span>
            </div>
          </div>

          <div className="relative z-10 mt-5 flex flex-wrap items-center justify-between gap-2 pt-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setBillingCycle('annual')}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                  billingCycle === 'annual'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white/10 text-slate-300 hover:bg-white/20'
                }`}
              >
                Annual (Best Value)
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('monthly')}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                  billingCycle === 'monthly'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white/10 text-slate-300 hover:bg-white/20'
                }`}
              >
                Monthly
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setProActive(true);
                setPlanNotice(true);
                setTimeout(() => setPlanNotice(false), 3000);
              }}
              className="inline-flex h-10 items-center justify-center rounded-xl bg-emerald-500 px-5 text-xs font-bold text-slate-950 shadow-lg hover:bg-emerald-400 active:scale-95 transition-all cursor-pointer"
            >
              {planNotice
                ? 'Pro Plus Active & Synced!'
                : proActive
                ? 'Plan Active & Verified'
                : 'Upgrade to Pro Plus'}
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50 via-white to-emerald-50 p-5 dark:border-blue-900/50 dark:from-slate-900 dark:via-slate-900 dark:to-blue-950/30">
          <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Higher Quota &amp; Specialized SUJITH Engines
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Configure your key in <strong>Settings &gt; SUJITH API KEY</strong> and manage
            <code className="mx-1 rounded bg-slate-100 px-1 py-0.5 dark:bg-slate-800">sk-sujith-...</code>
            API keys in <strong>API Keys</strong> to unlock higher rate limits and all {models.length} SUJITH AI
            models. Switch active models below at any time.
          </p>
        </div>

        <div className="space-y-2.5">
          {models.map((m) => {
            const active = m.id === activeModelId;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectModel(m.id)}
                className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left transition-colors ${
                  active
                    ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-700 dark:bg-slate-800">
                    <ModelBrandLogo style={m.iconStyle} className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-white">{m.label}</p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {m.description}
                    </p>
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {active ? 'Active' : 'Use'}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </PageShell>
  );
}
