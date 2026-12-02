import React, { useEffect, useState } from 'react';
import { Camera, FileText, Folder, Image as ImageIcon } from 'lucide-react';

export type AttachAction = 'camera' | 'photos' | 'files' | 'document' | 'github';

interface AttachMenuProps {
  open: boolean;
  onClose: () => void;
  onSelect: (action: AttachAction) => void;
  showGitHub?: boolean;
}

function GitHubGlyph({ className = 'h-4 w-4' }: { className?: string }) {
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

export function AttachMenu({ open, onClose, onSelect, showGitHub = false }: AttachMenuProps) {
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
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [open, rendered]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!rendered) return null;

  const allItems: Array<{
    action: AttachAction;
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      action: 'camera',
      label: 'Camera',
      icon: <Camera className="h-4 w-4" strokeWidth={1.8} />,
    },
    {
      action: 'photos',
      label: 'Photos',
      icon: <ImageIcon className="h-4 w-4" strokeWidth={1.8} />,
    },
    {
      action: 'files',
      label: 'Files',
      icon: <Folder className="h-4 w-4" strokeWidth={1.8} />,
    },
    {
      action: 'document',
      label: 'Document',
      icon: <FileText className="h-4 w-4" strokeWidth={1.8} />,
    },
    {
      action: 'github',
      label: 'Import from GitHub',
      icon: <GitHubGlyph className="h-4 w-4" />,
    },
  ];

  const items = allItems.filter((i) => (i.action === 'github' ? showGitHub : true));

  return (
    <>
      {/* Transparent tap-outside backdrop */}
      <div
        className="fixed inset-0 z-40"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Popup card positioned directly above the + button */}
      <div
        role="menu"
        aria-label="Attach options"
        className={`absolute bottom-[calc(100%+10px)] left-3 z-50 w-52 rounded-2xl border border-slate-200/90 bg-white p-1.5 shadow-[0_12px_32px_rgba(15,23,42,0.12)] dark:border-slate-700 dark:bg-slate-800 dark:shadow-[0_12px_32px_rgba(0,0,0,0.45)] ${
          closing ? 'animate-attach-out' : 'animate-attach-in'
        }`}
      >
        <div className="flex flex-col gap-0.5">
          {items.map((item) => (
            <button
              key={item.action}
              type="button"
              role="menuitem"
              onClick={() => {
                onSelect(item.action);
                onClose();
              }}
              className="group flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-slate-100/80 active:bg-slate-200/60 dark:hover:bg-slate-700/70 dark:active:bg-slate-700"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F1F3F5] text-slate-700 transition-colors group-hover:bg-[#E2E8F0] dark:bg-slate-700 dark:text-slate-200 dark:group-hover:bg-slate-600">
                {item.icon}
              </span>
              <span className="truncate text-[13.5px] font-medium text-slate-800 dark:text-slate-100">
                {item.label}
              </span>
            </button>
          ))}
        </div>

        {/* Bottom pointer arrow pointing toward + button */}
        <div
          aria-hidden="true"
          className="absolute -bottom-1.5 left-[30px] h-3 w-3 rotate-45 border-b border-r border-slate-200/90 bg-white dark:border-slate-700 dark:bg-slate-800"
        />
      </div>
    </>
  );
}
