import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  GitCompare,
  MessageSquare,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { MODEL_OPTIONS } from '../types';
import type { ModelOption } from '../types';
import {
  CURATED_PROMPT_PRESETS,
  loadUserPromptPresets,
  saveUserPromptPresets,
} from '../lib/promptLibrary';
import type { PromptPresetCategory, PromptPresetItem } from '../lib/promptLibrary';

interface PromptLibraryViewProps {
  models?: ModelOption[];
  onUseInChat: (prompt: string, recommendedModelId?: string) => void;
  onCompareInArena: (prompt: string) => void;
  onBack: () => void;
}

const CATEGORIES: Array<{ id: 'all' | PromptPresetCategory; label: string }> = [
  { id: 'all', label: 'All Presets' },
  { id: 'coding', label: 'Coding' },
  { id: 'architecture', label: 'Architecture' },
  { id: 'debugging', label: 'Debugging' },
  { id: 'study', label: 'Study' },
  { id: 'research', label: 'Research' },
];

export function PromptLibraryView({
  models = MODEL_OPTIONS,
  onUseInChat,
  onCompareInArena,
  onBack,
}: PromptLibraryViewProps) {
  const [userPresets, setUserPresets] = useState<PromptPresetItem[]>(() =>
    loadUserPromptPresets()
  );
  const [category, setCategory] = useState<'all' | PromptPresetCategory>('all');
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<PromptPresetCategory>('coding');
  const [newModelId, setNewModelId] = useState('sujith-c1-forge');
  const [newSummary, setNewSummary] = useState('');
  const [newPrompt, setNewPrompt] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const allPresets = useMemo(
    () => [...userPresets, ...CURATED_PROMPT_PRESETS],
    [userPresets]
  );

  const filteredPresets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allPresets.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.prompt.toLowerCase().includes(q) ||
        item.recommendedModelLabel.toLowerCase().includes(q)
      );
    });
  }, [allPresets, category, search]);

  const handleSavePreset = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    const prompt = newPrompt.trim();
    if (!title || !prompt) {
      setFormError('Enter both a preset title and prompt template.');
      return;
    }
    const chosenModel = models.find((m) => m.id === newModelId) || models[0];
    const item: PromptPresetItem = {
      id: `user-preset-${Date.now()}`,
      title,
      category: newCategory,
      recommendedModelId: chosenModel.id,
      recommendedModelLabel: chosenModel.label,
      summary: newSummary.trim() || 'Custom user workspace preset',
      prompt,
      isUserCreated: true,
    };
    const next = [item, ...userPresets];
    setUserPresets(next);
    saveUserPromptPresets(next);
    setNewTitle('');
    setNewSummary('');
    setNewPrompt('');
    setFormError(null);
    setCreating(false);
  };

  const handleDeleteUserPreset = (id: string) => {
    const next = userPresets.filter((item) => item.id !== id);
    setUserPresets(next);
    saveUserPromptPresets(next);
  };

  const handleCopyPrompt = async (item: PromptPresetItem) => {
    try {
      await navigator.clipboard.writeText(item.prompt);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <main className="min-h-0 flex-1 overflow-y-auto px-4 py-5 pb-12 sm:px-6">
      <div className="mx-auto w-full max-w-5xl space-y-5">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to Playground"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-2xs transition-colors hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold tracking-tight text-slate-900">
                Prompt Library
              </h1>
              <p className="truncate text-xs text-slate-500">
                Curated SUJITH engineering, debugging, architecture, and study workflows
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-blue-600 px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            <span>{creating ? 'Close Form' : 'Create Preset'}</span>
          </button>
        </div>

        {/* Create Preset Form */}
        {creating && (
          <form
            onSubmit={handleSavePreset}
            className="space-y-3 rounded-2xl border border-blue-200 bg-white p-4 shadow-2xs sm:p-5"
          >
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <Sparkles className="h-4 w-4 text-blue-600" />
              <span>Save Reusable SUJITH Prompt Preset</span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Preset title (e.g. DSA Recursion Coach)"
                className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as PromptPresetCategory)}
                className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              >
                <option value="coding">Coding</option>
                <option value="architecture">Architecture</option>
                <option value="debugging">Debugging</option>
                <option value="study">Study</option>
                <option value="research">Research</option>
              </select>
              <select
                value={newModelId}
                onChange={(e) => setNewModelId(e.target.value)}
                className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono-code text-xs font-medium text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              >
                {models
                  .filter((m) => (m.modality || 'text') === 'text')
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
              </select>
            </div>

            <input
              type="text"
              value={newSummary}
              onChange={(e) => setNewSummary(e.target.value)}
              placeholder="Short 1-line summary (optional)"
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />

            <textarea
              rows={4}
              value={newPrompt}
              onChange={(e) => setNewPrompt(e.target.value)}
              placeholder="Write your structured prompt template with [placeholders]..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono-code text-xs leading-relaxed text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />

            {formError && <p className="text-xs font-medium text-rose-600">{formError}</p>}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="inline-flex h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex h-10 items-center justify-center rounded-xl bg-blue-600 px-5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Save Preset
              </button>
            </div>
          </form>
        )}

        {/* Filter Bar */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  category === cat.id
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter presets or models..."
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        {/* Presets Grid */}
        {filteredPresets.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
            <BookOpen className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-700">No presets match this filter</p>
            <p className="mt-1 text-xs text-slate-500">
              Try another category or create your own reusable prompt template.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {filteredPresets.map((item) => (
              <article
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs transition-colors hover:border-slate-300"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono-code text-[11px] font-medium uppercase tracking-wide text-blue-600">
                        {item.category} · {item.recommendedModelLabel}
                        {item.isUserCreated ? ' · Custom' : ''}
                      </p>
                      <h2 className="mt-0.5 text-sm font-bold text-slate-900">{item.title}</h2>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleCopyPrompt(item)}
                        aria-label="Copy prompt template"
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        {copiedId === item.id ? (
                          <Check className="h-4 w-4 text-emerald-600" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </button>
                      {item.isUserCreated && (
                        <button
                          type="button"
                          onClick={() => handleDeleteUserPreset(item.id)}
                          aria-label="Delete custom preset"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-xs leading-relaxed text-slate-600">{item.summary}</p>

                  <pre className="max-h-28 overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-100 bg-slate-50 p-2.5 font-mono-code text-[11px] leading-relaxed text-slate-700">
                    {item.prompt}
                  </pre>
                </div>

                <div className="mt-3.5 flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => onUseInChat(item.prompt, item.recommendedModelId)}
                    className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    <span>Use in Chat</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onCompareInArena(item.prompt)}
                    className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <GitCompare className="h-3.5 w-3.5" />
                    <span>Arena</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
