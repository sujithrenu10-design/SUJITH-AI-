import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  Download,
  MessageSquare,
  Plus,
  Search,
  Sun,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { MODEL_OPTIONS } from '../types';
import type { AppSettings, ChatSession, EngineStatus } from '../types';

interface ChatHistorySheetProps {
  open: boolean;
  chats: ChatSession[];
  activeChatId: string;
  onSelectChat: (id: string) => void;
  onNewChat: () => void;
  onDeleteChat: (id: string) => void;
  onToggleBookmark: (id: string) => void;
  onClose: () => void;
}

export function ChatHistorySheet({
  open,
  chats,
  activeChatId,
  onSelectChat,
  onNewChat,
  onDeleteChat,
  onToggleBookmark,
  onClose,
}: ChatHistorySheetProps) {
  const [onlyBookmarked, setOnlyBookmarked] = useState(false);

  const visibleChats = useMemo(
    () => (onlyBookmarked ? chats.filter((c) => c.bookmarked) : chats),
    [chats, onlyBookmarked]
  );

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Chat History"
        className="animate-sheet-up relative z-10 flex max-h-[82vh] w-full max-w-lg flex-col rounded-t-3xl border border-slate-200 bg-white pb-[max(16px,env(safe-area-inset-bottom))] pt-3 shadow-2xl sm:rounded-3xl dark:border-slate-700 dark:bg-slate-900"
      >
        <div className="mx-auto mb-2.5 h-1.5 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
        <div className="flex items-center justify-between border-b border-slate-100 px-5 pb-3 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Chat History</h2>
            <p className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {chats.length} conversation{chats.length === 1 ? '' : 's'} saved in IndexedDB
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onNewChat();
                onClose();
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              New
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close chat history"
              className="flex h-11 w-11 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 px-5 py-2.5">
          <button
            type="button"
            onClick={() => setOnlyBookmarked(false)}
            className={`min-h-[36px] rounded-xl px-3 text-xs font-semibold transition-colors ${
              !onlyBookmarked
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            All ({chats.length})
          </button>
          <button
            type="button"
            onClick={() => setOnlyBookmarked(true)}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
              onlyBookmarked
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" />
            Bookmarked ({chats.filter((c) => c.bookmarked).length})
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-5 pb-2">
          {visibleChats.map((chat) => {
            const active = chat.id === activeChatId;
            const preview =
              chat.messages[chat.messages.length - 1]?.content?.slice(0, 90) ||
              'Empty conversation';
            return (
              <div
                key={chat.id}
                className={`flex items-center gap-2 rounded-2xl border p-3 transition-colors ${
                  active
                    ? 'border-blue-500 bg-blue-50/70 dark:border-blue-500/70 dark:bg-blue-950/40'
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectChat(chat.id);
                    onClose();
                  }}
                  className="flex min-w-0 flex-1 items-start gap-3 text-left"
                >
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-600 dark:bg-blue-900/50 dark:text-blue-400">
                    <MessageSquare className="h-4.5 w-4.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                        {chat.title}
                      </span>
                      <span className="shrink-0 text-[11px] tabular-nums text-slate-400">
                        {chat.messages.length} msg
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                      {preview}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleBookmark(chat.id)}
                  aria-label="Toggle bookmark"
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors ${
                    chat.bookmarked
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Bookmark className={`h-4 w-4 ${chat.bookmarked ? 'fill-current' : ''}`} />
                </button>

                {chats.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteChat(chat.id)}
                    aria-label={`Delete ${chat.title}`}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            );
          })}
          {visibleChats.length === 0 && (
            <p className="py-10 text-center text-sm text-slate-500">
              No bookmarked chats yet.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

interface SearchChatsModalProps {
  open: boolean;
  chats: ChatSession[];
  onSelectChat: (id: string) => void;
  onClose: () => void;
}

export function SearchChatsModal({ open, chats, onSelectChat, onClose }: SearchChatsModalProps) {
  const [query, setQuery] = useState('');

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter(
      (chat) =>
        chat.title.toLowerCase().includes(q) ||
        chat.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [chats, query]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/45 p-4 pt-16 backdrop-blur-[2px]">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search Chats"
        className="relative z-10 flex max-h-[75vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <Search className="h-5 w-5 text-slate-400" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search messages across all chats..."
            className="h-10 flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
          {matches.map((chat) => {
            const q = query.trim().toLowerCase();
            const matchingMsg = q
              ? chat.messages.find((m) => m.content.toLowerCase().includes(q))
              : chat.messages[chat.messages.length - 1];
            return (
              <button
                key={chat.id}
                type="button"
                onClick={() => {
                  onSelectChat(chat.id);
                  onClose();
                }}
                className="flex w-full flex-col gap-1 px-5 py-3.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">
                    {chat.title}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {new Date(chat.updatedAt).toLocaleDateString()}
                  </span>
                </div>
                <p className="line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                  {matchingMsg?.content || 'No messages yet'}
                </p>
              </button>
            );
          })}
          {matches.length === 0 && (
            <div className="p-8 text-center text-sm text-slate-500">
              No chats match &ldquo;{query}&rdquo;.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface ToolsSettingsModalProps {
  open: boolean;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onExportWorkspace: () => void;
  onClearChats: () => Promise<void>;
  onClearFiles: () => Promise<void>;
  onClose: () => void;
}

export function ToolsSettingsModal({
  open,
  settings,
  onUpdateSettings,
  onExportWorkspace,
  onClearChats,
  onClearFiles,
  onClose,
}: ToolsSettingsModalProps) {
  const [confirmClearChats, setConfirmClearChats] = useState(false);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Tools and Settings"
        className="animate-sheet-up relative z-10 w-full max-w-lg rounded-t-3xl border border-slate-200 bg-white px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-3 shadow-2xl sm:rounded-3xl dark:border-slate-700 dark:bg-slate-900"
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Tools &amp; Settings</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Configure grounding, reasoning depth, voice playback, and workspace data
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tools and settings"
            className="flex h-11 w-11 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3">
          <label className="flex min-h-[56px] cursor-pointer items-center justify-between rounded-2xl border border-slate-200 px-4 py-3 dark:border-slate-800">
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Live Web Search Grounding
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ground answers with real-time Google Search &amp; citations
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.enableSearch}
              onChange={(e) => onUpdateSettings({ enableSearch: e.target.checked })}
              className="h-5 w-5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
          </label>

          <label className="flex min-h-[56px] cursor-pointer items-center justify-between rounded-2xl border border-slate-200 px-4 py-3 dark:border-slate-800">
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Auto-Speak Responses
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Read assistant replies aloud automatically using Speech Synthesis
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.autoSpeak}
              onChange={(e) => onUpdateSettings({ autoSpeak: e.target.checked })}
              className="h-5 w-5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
          </label>

          <div className="rounded-2xl border border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Reasoning Depth
              </p>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {settings.thinkingOverride.toUpperCase()}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {(['auto', 'low', 'medium', 'high', 'xhigh'] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => onUpdateSettings({ thinkingOverride: level })}
                  className={`min-h-[38px] rounded-xl text-xs font-semibold capitalize transition-colors ${
                    settings.thinkingOverride === level
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {level}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={onExportWorkspace}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-4 w-4" />
              Export Chats JSON
            </button>
            <button
              type="button"
              onClick={() => void onClearFiles()}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Trash2 className="h-4 w-4" />
              Clear GitHub Cache
            </button>
          </div>

          <button
            type="button"
            onClick={async () => {
              if (!confirmClearChats) {
                setConfirmClearChats(true);
                return;
              }
              await onClearChats();
              setConfirmClearChats(false);
              onClose();
            }}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          >
            <Trash2 className="h-4 w-4" />
            {confirmClearChats ? 'Tap again to confirm deleting all chats' : 'Reset All Chats'}
          </button>
        </div>
      </div>
    </div>
  );
}

interface ProfileModalProps {
  open: boolean;
  settings: AppSettings;
  chatCount: number;
  fileCount: number;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onUpgrade?: () => void;
  onLogout?: () => void;
  onClose: () => void;
  userName?: string;
  userEmail?: string;
}

export function ProfileModal({
  open,
  onUpgrade,
  onLogout,
  onClose,
  userName = 'Sujith Renu',
  userEmail = 'sujithrenu10@gmail.com',
}: ProfileModalProps) {
  if (!open) return null;

  const initial = (userName || userEmail || 'S')[0].toUpperCase();

  return (
    <div className="fixed inset-0 z-[60]">
      <div
        className="fixed inset-0 bg-black/20"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Google Account"
        className="fixed bottom-[66px] left-2.5 z-10 w-[290px] max-w-[calc(100vw-20px)] rounded-[24px] bg-[#F1F3F4] px-5 pb-4 pt-4 shadow-[0_6px_28px_rgba(0,0,0,0.2)] animate-in fade-in zoom-in-95 duration-150 dark:border dark:border-slate-700/80 dark:bg-[#28292A]"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full text-[#444746] transition-colors hover:bg-black/5 dark:text-slate-300 dark:hover:bg-white/10"
        >
          <X className="h-[18px] w-[18px]" strokeWidth={2} />
        </button>

        {/* Google Logo */}
        <div className="flex justify-center pt-0.5">
          <div className="flex items-center text-[21px] font-medium tracking-[-0.02em] font-sans select-none">
            <span style={{ color: '#4285F4' }}>G</span>
            <span style={{ color: '#EA4335' }}>o</span>
            <span style={{ color: '#FBBC05' }}>o</span>
            <span style={{ color: '#4285F4' }}>g</span>
            <span style={{ color: '#34A853' }}>l</span>
            <span style={{ color: '#EA4335' }}>e</span>
          </div>
        </div>

        {/* User Profile Row (horizontal, matching Google AI Studio) */}
        <div className="mb-4 mt-3.5 flex items-center gap-3.5 text-left">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#00796B] text-[18px] font-normal text-white">
            {initial}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-[15px] font-medium leading-tight text-[#1F1F1F] dark:text-white">
              {userName}
            </h3>
            <p className="mt-0.5 truncate text-[13px] font-normal leading-tight text-[#5F6368] dark:text-slate-400">
              {userEmail}
            </p>
          </div>
        </div>

        {/* Three Pill Buttons */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              if (onUpgrade) onUpgrade();
            }}
            className="flex h-[42px] w-full cursor-pointer items-center justify-center rounded-full border border-[#C4C7C5] bg-transparent px-4 text-[14px] font-medium text-[#1F1F1F] transition-colors hover:bg-black/[0.04] active:bg-black/[0.08] dark:border-slate-600 dark:text-slate-100 dark:hover:bg-white/10"
          >
            Upgrade to SUJITH AI
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              if (onLogout) onLogout();
            }}
            className="flex h-[42px] w-full cursor-pointer items-center justify-center rounded-full border border-[#C4C7C5] bg-transparent px-4 text-[14px] font-medium text-[#1F1F1F] transition-colors hover:bg-black/[0.04] active:bg-black/[0.08] dark:border-slate-600 dark:text-slate-100 dark:hover:bg-white/10"
          >
            Switch account
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              if (onLogout) onLogout();
            }}
            className="flex h-[42px] w-full cursor-pointer items-center justify-center rounded-full border border-[#C4C7C5] bg-transparent px-4 text-[14px] font-medium text-[#1F1F1F] transition-colors hover:bg-black/[0.04] active:bg-black/[0.08] dark:border-slate-600 dark:text-slate-100 dark:hover:bg-white/10"
          >
            Sign out
          </button>
        </div>

        {/* Footer Links */}
        <div className="mt-4 flex items-center justify-center gap-2 text-[12px] font-normal text-[#444746] dark:text-slate-400">
          <a href="#privacy" onClick={(e) => e.preventDefault()} className="hover:underline">
            Privacy Policy
          </a>
          <span className="text-[#747775] dark:text-slate-500">•</span>
          <a href="#terms" onClick={(e) => e.preventDefault()} className="hover:underline">
            Terms of Service
          </a>
        </div>
      </div>
    </div>
  );
}

interface StatusModalProps {
  open: boolean;
  status: EngineStatus;
  lastError: string | null;
  modelId: string;
  enableSearch: boolean;
  onClose: () => void;
}

export function StatusModal({
  open,
  status,
  lastError,
  modelId,
  enableSearch,
  onClose,
}: StatusModalProps) {
  if (!open) return null;

  const model = MODEL_OPTIONS.find((m) => m.id === modelId) || MODEL_OPTIONS[0];
  const todayStr = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Engine Status"
        className="relative z-10 w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">IDE Engine Status</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close status"
            className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-2.5 text-sm">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400">State</span>
            <span className="font-bold text-slate-900 dark:text-white">{status}</span>
          </div>
          <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400">Active Model</span>
            <span className="font-semibold text-slate-900 dark:text-white">{model.label}</span>
          </div>
          <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400">Search Grounding</span>
            <span className="font-semibold text-slate-900 dark:text-white">
              {enableSearch && model.supportsSearch ? 'Enabled' : 'Off'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500 dark:text-slate-400">System Date</span>
            <span className="text-right text-xs font-medium text-slate-700 dark:text-slate-300">
              {todayStr}
            </span>
          </div>
          {lastError && (
            <div className="mt-2 rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {lastError}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
