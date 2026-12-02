import React, { useEffect, useState } from 'react';
import {
  Bell,
  BookMarked,
  ChevronRight,
  Cpu,
  Gauge,
  History,
  KeyRound,
  Plus,
  Search,
  Settings,
  Terminal,
} from 'lucide-react';
import { MODEL_OPTIONS } from '../types';
import { SujithBadgeLogo } from './BrandLogo';
import type { WorkspaceView } from '../types';

interface SideDrawerProps {
  open: boolean;
  activeView: WorkspaceView;
  unreadNotifications: number;
  modelsCount?: number;
  userEmail: string;
  onSelectView: (view: WorkspaceView) => void;
  onOpenSettings: () => void;
  onOpenSearch: () => void;
  onOpenProfile: () => void;
  onClose: () => void;
}

function DrawerCollapseIcon({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M3 6h11" />
      <path d="M3 12h8" />
      <path d="M3 18h11" />
      <path d="M20 8l-4 4 4 4" />
    </svg>
  );
}

function PlaygroundPromptIcon({ className = 'h-[18px] w-[18px]' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h9" />
      <path d="M7 8h5" />
      <path d="M7 12h7" />
      <path d="M19 3v4M17 5h4" />
    </svg>
  );
}

function MyAppsGridIcon({ className = 'h-[18px] w-[18px]' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="3" y="4" width="7" height="7" rx="1" />
      <rect x="3" y="13" width="7" height="7" rx="1" />
      <rect x="13" y="13" width="7" height="7" rx="1" />
      <rect x="15.5" y="2.5" width="6" height="6" rx="1" transform="rotate(30 15.5 2.5)" />
    </svg>
  );
}

function GalleryFramesIcon({ className = 'h-[18px] w-[18px]' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="2.5" y="5.5" width="11" height="13" rx="1.5" />
      <path d="M4.5 15l2.5-3 2 2 1.5-1.5 2 2.5" />
      <circle cx="6.5" cy="9.5" r="1" fill="currentColor" stroke="none" />
      <rect x="16.5" y="5.5" width="5" height="5.5" rx="1" />
      <rect x="16.5" y="13" width="5" height="5.5" rx="1" />
    </svg>
  );
}

export function SideDrawer({
  open,
  activeView,
  unreadNotifications,
  modelsCount = MODEL_OPTIONS.length,
  userEmail,
  onSelectView,
  onOpenSettings,
  onOpenSearch,
  onOpenProfile,
  onClose,
}: SideDrawerProps) {
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
    } else if (rendered) {
      setClosing(true);
      const timer = setTimeout(() => {
        setRendered(false);
        setClosing(false);
      }, 180);
      return () => clearTimeout(timer);
    }
  }, [open, rendered]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!rendered) return null;

  const navigate = (view: WorkspaceView) => {
    onSelectView(view);
    onClose();
  };

  const navItemClass = (isActive: boolean) =>
    `flex min-h-[42px] w-full items-center gap-3 rounded-full px-3.5 text-left text-[14px] transition-colors ${
      isActive
        ? 'bg-[#EBEFF4] font-medium text-[#1F1F1F] dark:bg-slate-800 dark:text-white'
        : 'font-normal text-[#444746] hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
    }`;

  const avatarLetter = (userEmail.trim()[0] || 'S').toUpperCase();

  return (
    <div className="fixed inset-0 z-50 flex">
      {/* Dimmed background overlay */}
      <div
        className={`fixed inset-0 bg-black/40 dark:bg-black/60 ${
          closing ? 'animate-overlay-out' : 'animate-overlay-in'
        }`}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Left-side Navigation Drawer */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Navigation Drawer"
        className={`relative z-10 flex h-full w-[240px] max-w-[82vw] flex-col justify-between bg-white px-2.5 pb-[max(14px,env(safe-area-inset-bottom))] pt-[max(14px,env(safe-area-inset-top))] shadow-2xl sm:w-[264px] md:w-[276px] dark:bg-slate-900 ${
          closing ? 'animate-drawer-out' : 'animate-drawer-in'
        }`}
      >
        {/* Top + Scrollable Nav Sections */}
        <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar">
          {/* Header */}
          <div className="flex items-center justify-between px-2 pb-3 pt-1">
            <button
              type="button"
              onClick={() => navigate('home')}
              className="flex min-w-0 items-center gap-2 truncate text-left text-[18px] tracking-[-0.015em] text-[#1F1F1F] dark:text-white"
            >
              <SujithBadgeLogo size={28} />
              <span className="truncate">
                <span className="font-semibold">SUJITH</span>{' '}
                <span className="font-normal text-purple-600">AI</span>
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close navigation drawer"
              className="-mr-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#444746] transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <DrawerCollapseIcon className="h-5 w-5" />
            </button>
          </div>

          {/* EXPLORE */}
          <div className="pt-1.5">
            <div className="px-3.5 pb-1.5 pt-1 text-[11px] font-medium uppercase tracking-[0.06em] text-[#747775] dark:text-slate-400">
              EXPLORE
            </div>
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => navigate('home')}
                className={navItemClass(activeView === 'home')}
              >
                <PlaygroundPromptIcon className="h-[18px] w-[18px] shrink-0" />
                <span className="truncate">Playground</span>
              </button>

              <button
                type="button"
                onClick={() => navigate('history')}
                className={navItemClass(activeView === 'history')}
              >
                <History className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} />
                <span className="truncate">History</span>
              </button>
            </div>
          </div>

          {/* SUJITH STUDIO */}
          <div className="pt-4">
            <div className="px-3.5 pb-1.5 pt-1 text-[11px] font-medium uppercase tracking-[0.06em] text-[#747775] dark:text-slate-400">
              STUDIO
            </div>
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => navigate('model-studio')}
                className={navItemClass(activeView === 'model-studio')}
              >
                <Cpu className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} />
                <span className="truncate">Model Studio</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('api-playground')}
                className={navItemClass(activeView === 'api-playground')}
              >
                <Terminal className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} />
                <span className="truncate">API Playground</span>
              </button>
            </div>
          </div>

          {/* BUILD */}
          <div className="pt-4">
            <div className="px-3.5 pb-1.5 pt-1 text-[11px] font-medium uppercase tracking-[0.06em] text-[#747775] dark:text-slate-400">
              BUILD
            </div>
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => navigate('build')}
                className={navItemClass(activeView === 'build')}
              >
                <Plus className="h-[18px] w-[18px] shrink-0" strokeWidth={1.9} />
                <span className="truncate">New app</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('my-apps')}
                className={navItemClass(
                  activeView === 'my-apps' || activeView === 'github' || activeView === 'termux'
                )}
              >
                <MyAppsGridIcon className="h-[18px] w-[18px] shrink-0" />
                <span className="truncate">My apps</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('gallery')}
                className={navItemClass(activeView === 'gallery')}
              >
                <GalleryFramesIcon className="h-[18px] w-[18px] shrink-0" />
                <span className="truncate">Gallery</span>
              </button>
            </div>
          </div>

          {/* MANAGE */}
          <div className="pt-4">
            <div className="px-3.5 pb-1.5 pt-1 text-[11px] font-medium uppercase tracking-[0.06em] text-[#747775] dark:text-slate-400">
              MANAGE
            </div>
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => navigate('dashboard')}
                className={`${navItemClass(activeView === 'dashboard')} justify-between`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Gauge className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} />
                  <span className="truncate">Dashboard</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#5F6368] dark:text-slate-400" />
              </button>
              <button
                type="button"
                onClick={() => navigate('docs')}
                className={`${navItemClass(activeView === 'docs')} justify-between`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <BookMarked className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} />
                  <span className="truncate">Documentation</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#5F6368] dark:text-slate-400" />
              </button>
              <button
                type="button"
                onClick={() => navigate('settings')}
                className={`${navItemClass(activeView === 'settings')} justify-between`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Settings className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} />
                  <span className="truncate">Settings</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#5F6368] dark:text-slate-400" />
              </button>
            </div>
          </div>
        </div>

        {/* BOTTOM SECTION */}
        <div className="shrink-0 px-1 pt-3">
          {/* Premium Upgrade Card with subtle multi-color pastel glow */}
          <div className="relative">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-1 rounded-[18px] bg-gradient-to-br from-rose-300/45 via-sky-300/40 to-emerald-300/45 blur-[8px] dark:from-rose-500/25 dark:via-blue-500/25 dark:to-emerald-500/25"
            />
            <button
              type="button"
              onClick={() => navigate('upgrade')}
              className="relative w-full rounded-[15px] border border-[#E3E7EE] bg-white px-3.5 py-3 text-left shadow-xs transition-transform active:scale-[0.99] dark:border-slate-700 dark:bg-slate-800"
            >
              <p className="text-[13.5px] font-medium text-[#1F1F1F] dark:text-white">
                SUJITH AI Model Tiers
              </p>
              <p className="mt-0.5 text-[12px] leading-[1.35] text-[#5F6368] dark:text-slate-400">
                Access all {modelsCount} custom SUJITH models, quotas &amp; API tiers.
              </p>
            </button>
          </div>

          {/* 4 Bottom Action Icon Buttons */}
          <div className="mt-3 grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={() => navigate('notifications')}
              aria-label="Notifications"
              className={`relative flex h-11 items-center justify-center rounded-[12px] border transition-colors ${
                activeView === 'notifications'
                  ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-[#DADCE0] bg-white text-[#444746] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <Bell className="h-[18px] w-[18px]" strokeWidth={1.8} />
              {unreadNotifications > 0 && (
                <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-blue-600" />
              )}
            </button>

            <button
              type="button"
              onClick={() => navigate('settings')}
              aria-label="Settings"
              className={`flex h-11 items-center justify-center rounded-[12px] border transition-colors ${
                activeView === 'settings'
                  ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-[#DADCE0] bg-white text-[#444746] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <Settings className="h-[18px] w-[18px]" strokeWidth={1.8} />
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSearch();
              }}
              aria-label="Search"
              className="flex h-11 items-center justify-center rounded-[12px] border border-[#DADCE0] bg-white text-[#444746] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <Search className="h-[18px] w-[18px]" strokeWidth={1.8} />
            </button>

            <button
              type="button"
              onClick={() => navigate('api-keys')}
              aria-label="API Keys"
              className={`flex h-11 items-center justify-center rounded-[12px] border transition-colors ${
                activeView === 'api-keys'
                  ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-[#DADCE0] bg-white text-[#444746] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <KeyRound className="h-[18px] w-[18px]" strokeWidth={1.8} />
            </button>
          </div>

          {/* User Profile Pill */}
          <button
            type="button"
            onClick={() => {
              onOpenProfile();
            }}
            className="mt-2 flex min-h-[46px] w-full items-center gap-2.5 rounded-[14px] border border-[#DADCE0] bg-white px-2.5 text-left transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#0F7B4D] text-[13px] font-semibold text-white">
              {avatarLetter}
            </span>
            <span className="min-w-0 flex-1 truncate text-[12.5px] font-normal text-[#3C4043] dark:text-slate-200">
              {userEmail}
            </span>
          </button>
        </div>
      </aside>
    </div>
  );
}
