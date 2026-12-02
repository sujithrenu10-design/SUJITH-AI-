import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AlignLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Play,
  Replace,
  Save,
  Search,
  X,
} from 'lucide-react';
import { formatCodeByLanguage, renderHighlightedLines } from '../lib/syntaxHighlight';
import type { CompilerErrorMarker, WorkspaceFileEntry } from '../types';

interface CodeEditorProps {
  files: WorkspaceFileEntry[];
  openTabs: string[];
  activePath: string;
  buffers: Record<string, string>;
  dirtyPaths: Record<string, boolean>;
  errorMarkers: CompilerErrorMarker[];
  isSaving: boolean;
  onSelectTab: (path: string) => void;
  onCloseTab: (path: string) => void;
  onChangeBuffer: (path: string, nextValue: string) => void;
  onSaveFile: (path: string) => Promise<void>;
  onRunPreview: () => Promise<void>;
}

export function CodeEditor({
  files,
  openTabs,
  activePath,
  buffers,
  dirtyPaths,
  errorMarkers,
  isSaving,
  onSelectTab,
  onCloseTab,
  onChangeBuffer,
  onSaveFile,
  onRunPreview,
}: CodeEditorProps) {
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [justSaved, setJustSaved] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  const activeEntry = useMemo(
    () => files.find((f) => f.path === activePath) || null,
    [files, activePath]
  );
  const content = activePath ? buffers[activePath] ?? '' : '';
  const isDirty = Boolean(activePath && dirtyPaths[activePath]);
  const language = activeEntry?.language || 'text';

  const linesCount = useMemo(() => {
    if (!content) return 1;
    return content.split('\n').length;
  }, [content]);

  const activeFileErrors = useMemo(
    () => errorMarkers.filter((e) => !e.file || e.file === activePath),
    [errorMarkers, activePath]
  );

  const errorLineSet = useMemo(() => {
    const set = new Set<number>();
    for (const err of activeFileErrors) {
      if (typeof err.line === 'number' && err.line > 0) {
        set.add(err.line);
      }
    }
    return set;
  }, [activeFileErrors]);

  const highlightedNodes = useMemo(
    () => renderHighlightedLines(content, language),
    [content, language]
  );

  const matchCount = useMemo(() => {
    if (!findQuery || !content) return 0;
    const lower = content.toLowerCase();
    const q = findQuery.toLowerCase();
    let count = 0;
    let idx = 0;
    while ((idx = lower.indexOf(q, idx)) !== -1) {
      count += 1;
      idx += q.length;
    }
    return count;
  }, [content, findQuery]);

  const triggerSave = async () => {
    if (!activePath) return;
    await onSaveFile(activePath);
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 1400);
  };

  const handleFormatCode = () => {
    if (!activePath || !content) return;
    const formatted = formatCodeByLanguage(content, language);
    if (formatted !== content) {
      onChangeBuffer(activePath, formatted);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void triggerSave();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFindOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleFindNext = (reverse = false) => {
    const el = textareaRef.current;
    if (!el || !findQuery) return;
    const lower = content.toLowerCase();
    const q = findQuery.toLowerCase();
    let pos = -1;
    if (!reverse) {
      pos = lower.indexOf(q, el.selectionEnd);
      if (pos === -1) pos = lower.indexOf(q, 0);
    } else {
      const start = Math.max(0, el.selectionStart - 1);
      pos = lower.lastIndexOf(q, start);
      if (pos === -1) pos = lower.lastIndexOf(q);
    }
    if (pos >= 0) {
      el.focus();
      el.setSelectionRange(pos, pos + findQuery.length);
    }
  };

  const handleReplaceAll = () => {
    if (!activePath || !findQuery) return;
    const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const updated = content.replace(new RegExp(escaped, 'gi'), replaceQuery);
    onChangeBuffer(activePath, updated);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0B1120] text-slate-100">
      {/* Multi-file tab bar + Format / Find / Save / Run actions */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 bg-[#0F172A] px-2.5 py-1.5">
        <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {openTabs.length === 0 ? (
            <span className="px-2 text-xs text-slate-400">No open files</span>
          ) : (
            openTabs.map((tabPath) => {
              const active = tabPath === activePath;
              const dirty = Boolean(dirtyPaths[tabPath]);
              return (
                <div
                  key={tabPath}
                  className={`flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 text-xs ${
                    active
                      ? 'border-blue-500/50 bg-[#1E293B] text-white'
                      : 'border-transparent bg-slate-900/60 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectTab(tabPath)}
                    className="font-mono-code max-w-[140px] truncate text-left"
                  >
                    {tabPath}
                  </button>
                  {dirty && <span className="h-1.5 w-1.5 rounded-full bg-amber-400" title="Unsaved changes" />}
                  <button
                    type="button"
                    onClick={() => onCloseTab(tabPath)}
                    aria-label={`Close ${tabPath}`}
                    className="rounded p-0.5 text-slate-400 hover:bg-slate-700 hover:text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {activeEntry && (
            <span className="hidden rounded-md bg-slate-800 px-2 py-1 font-mono-code text-[11px] uppercase text-slate-300 sm:inline-block">
              {activeEntry.language}
            </span>
          )}
          <button
            type="button"
            onClick={handleFormatCode}
            disabled={!activePath || !content}
            title="Format Code"
            aria-label="Format code"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 disabled:opacity-40"
          >
            <AlignLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setFindOpen((v) => !v)}
            title="Find & Replace (Ctrl+F)"
            aria-label="Find and replace"
            className={`flex h-8 w-8 items-center justify-center rounded-lg border text-xs ${
              findOpen
                ? 'border-blue-500 bg-blue-600/20 text-blue-300'
                : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <Search className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void triggerSave()}
            disabled={!activePath || isSaving}
            className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
              isDirty
                ? 'bg-blue-600 text-white hover:bg-blue-700'
                : 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
            } disabled:opacity-40`}
          >
            {justSaved ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Save className="h-3.5 w-3.5" />}
            <span>{isSaving ? 'Saving' : justSaved ? 'Saved' : 'Save'}</span>
          </button>

          <button
            type="button"
            onClick={() => void onRunPreview()}
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <Play className="h-3 w-3 fill-current" />
            <span>Run</span>
          </button>
        </div>
      </div>

      {/* Search & Replace Toolbar */}
      {findOpen && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 bg-[#111827] px-3 py-2 text-xs">
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              placeholder="Find..."
              className="w-28 bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none sm:w-36"
            />
            <span className="tabular-nums text-[11px] text-slate-400">{matchCount}</span>
            <button
              type="button"
              onClick={() => handleFindNext(true)}
              aria-label="Previous match"
              className="rounded p-0.5 hover:bg-slate-800"
            >
              <ChevronUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleFindNext(false)}
              aria-label="Next match"
              className="rounded p-0.5 hover:bg-slate-800"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1">
            <Replace className="h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={replaceQuery}
              onChange={(e) => setReplaceQuery(e.target.value)}
              placeholder="Replace..."
              className="w-24 bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none sm:w-32"
            />
            <button
              type="button"
              onClick={handleReplaceAll}
              className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
            >
              All
            </button>
          </div>

          <button
            type="button"
            onClick={() => setFindOpen(false)}
            aria-label="Close find bar"
            className="ml-auto rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Real Compiler / Syntax Error Markers */}
      {activeFileErrors.length > 0 && (
        <div className="shrink-0 border-b border-rose-900/60 bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
            <div className="space-y-0.5">
              {activeFileErrors.slice(0, 3).map((err, i) => (
                <p key={i} className="font-mono-code text-[11.5px]">
                  {err.file ? `${err.file}${err.line ? `:${err.line}` : ''}: ` : ''}
                  {err.message}
                </p>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Main Editor Surface with Synced Line Numbers + Syntax Highlighting Layer */}
      {activePath ? (
        <div className="relative flex min-h-0 flex-1 overflow-hidden bg-[#0B1120]">
          <div
            ref={gutterRef}
            aria-hidden="true"
            className="font-mono-code w-11 shrink-0 select-none overflow-hidden border-r border-slate-800/80 bg-[#090E1A] py-3.5 pr-2 text-right text-[12.5px] leading-[1.6] text-slate-500 tabular-nums"
          >
            {Array.from({ length: linesCount }, (_, i) => {
              const lineNo = i + 1;
              const hasErr = errorLineSet.has(lineNo);
              return (
                <div
                  key={lineNo}
                  className={hasErr ? 'rounded-r bg-rose-500/20 font-bold text-rose-400' : undefined}
                >
                  {lineNo}
                </div>
              );
            })}
          </div>

          <div className="relative min-h-0 flex-1 overflow-hidden">
            <pre
              ref={preRef}
              aria-hidden="true"
              className="font-mono-code pointer-events-none absolute inset-0 overflow-hidden whitespace-pre px-3.5 py-3.5 text-[12.5px] leading-[1.6]"
            >
              {highlightedNodes}
            </pre>

            <textarea
              ref={textareaRef}
              value={content}
              onScroll={(e) => {
                const top = e.currentTarget.scrollTop;
                const left = e.currentTarget.scrollLeft;
                if (gutterRef.current) gutterRef.current.scrollTop = top;
                if (preRef.current) {
                  preRef.current.scrollTop = top;
                  preRef.current.scrollLeft = left;
                }
              }}
              onChange={(e) => onChangeBuffer(activePath, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Tab') {
                  e.preventDefault();
                  const el = e.currentTarget;
                  const start = el.selectionStart;
                  const end = el.selectionEnd;
                  const next = content.slice(0, start) + '  ' + content.slice(end);
                  onChangeBuffer(activePath, next);
                  requestAnimationFrame(() => {
                    el.selectionStart = el.selectionEnd = start + 2;
                  });
                } else if (e.key === 'Enter') {
                  const el = e.currentTarget;
                  const start = el.selectionStart;
                  const lineStart = content.lastIndexOf('\n', start - 1) + 1;
                  const currentLine = content.slice(lineStart, start);
                  const indentMatch = currentLine.match(/^(\s+)/);
                  if (indentMatch) {
                    e.preventDefault();
                    const indent = indentMatch[1];
                    const next = content.slice(0, start) + '\n' + indent + content.slice(el.selectionEnd);
                    onChangeBuffer(activePath, next);
                    requestAnimationFrame(() => {
                      el.selectionStart = el.selectionEnd = start + 1 + indent.length;
                    });
                  }
                }
              }}
              spellCheck={false}
              autoCapitalize="none"
              autoCorrect="off"
              className="font-mono-code relative z-10 h-full w-full resize-none overflow-auto whitespace-pre bg-transparent px-3.5 py-3.5 text-[12.5px] leading-[1.6] text-transparent caret-white selection:bg-blue-500/35 focus:outline-none"
            />
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center text-sm text-slate-400">
          <p>Select a file from the Files tab or build an app in Chat.</p>
        </div>
      )}
    </div>
  );
}

