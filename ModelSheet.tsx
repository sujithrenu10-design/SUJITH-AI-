import React, { useEffect, useMemo, useState } from 'react';
import { Check, Search, Sparkles, X } from 'lucide-react';
import { MODEL_OPTIONS } from '../types';
import type { ModelCategory, ModelOption, ModelProviderStyle, SujithModelRuntimeInfo } from '../types';
import { ModelBrandLogo } from './BrandLogo';

interface ModelSheetProps {
  open: boolean;
  selectedId: string;
  models?: ModelOption[];
  onSelect: (id: string) => void;
  onClose: () => void;
}

const PROVIDERS: Array<{ id: 'all' | ModelProviderStyle; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'sujith', label: 'SUJITH AI' },
];

const CATEGORIES: Array<{ id: 'all' | ModelCategory; label: string }> = [
  { id: 'all', label: 'All Types' },
  { id: 'flagship', label: 'Flagship' },
  { id: 'reasoning', label: 'Reasoning' },
  { id: 'coding', label: 'Coding' },
  { id: 'vision', label: 'Vision & Media' },
  { id: 'lightweight', label: 'Lightweight' },
];

export function ModelSheet({
  open,
  selectedId,
  models = MODEL_OPTIONS,
  onSelect,
  onClose,
}: ModelSheetProps) {
  const [search, setSearch] = useState('');
  const [activeProvider, setActiveProvider] = useState<'all' | ModelProviderStyle>('all');
  const [activeCategory, setActiveCategory] = useState<'all' | ModelCategory>('all');
  const [runtimeMap, setRuntimeMap] = useState<Record<string, SujithModelRuntimeInfo>>({});

  useEffect(() => {
    if (!open) return;
    let active = true;
    fetch('/api/platform/models')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { models?: SujithModelRuntimeInfo[] } | null) => {
        if (!active || !data?.models) return;
        const map: Record<string, SujithModelRuntimeInfo> = {};
        for (const m of data.models) {
          map[m.id] = m;
        }
        setRuntimeMap(map);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open]);

  const filteredModels = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/\s+/g, ' ');
    return models.filter((m) => {
      const matchProv = activeProvider === 'all' || m.iconStyle === activeProvider;
      if (!matchProv) return false;
      const matchCat = activeCategory === 'all' || m.category === activeCategory;
      if (!matchCat) return false;
      if (!q) return true;
      const compactLabel = m.label.toLowerCase().replace(/\s+/g, '');
      const compactQuery = q.replace(/\s+/g, '');
      return (
        m.label.toLowerCase().includes(q) ||
        compactLabel.includes(compactQuery) ||
        m.providerName.toLowerCase().includes(q) ||
        m.actualModelId.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.providerBadge.toLowerCase().includes(q)
      );
    });
  }, [activeCategory, activeProvider, models, search]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Select AI Model"
        className="animate-sheet-up relative z-10 flex max-h-[88vh] w-full max-w-2xl flex-col rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-3xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="mx-auto mb-1 mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />

        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Choose AI Model</h2>
              <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                {models.length} Models
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {models.length} Specialized SUJITH AI Engines · Real Backend Inference
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close model picker"
            className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Search Bar, Provider Tabs & Category Filters */}
        <div className="shrink-0 space-y-2.5 border-b border-slate-100 px-5 py-3 dark:border-slate-800">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SUJITH-1-ASTRA, SUJITH-C1-FORGE, SUJITH-IMG-1..."
              className="h-10 w-full rounded-2xl border border-slate-200 bg-slate-50 pl-10 pr-4 text-xs font-medium text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder-slate-500 dark:focus:border-blue-400"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                Clear
              </button>
            )}
          </div>

          {/* Provider filter row with official logos */}
          <div className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {PROVIDERS.map((prov) => {
              const isSelected = activeProvider === prov.id;
              return (
                <button
                  key={prov.id}
                  type="button"
                  onClick={() => setActiveProvider(prov.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11.5px] font-semibold transition-colors ${
                    isSelected
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {prov.id !== 'all' && (
                    <span className={`flex h-4 w-4 items-center justify-center rounded-full ${isSelected ? 'bg-white p-0.5' : ''}`}>
                      <ModelBrandLogo style={prov.id} className="h-3.5 w-3.5" />
                    </span>
                  )}
                  <span>{prov.label}</span>
                </button>
              );
            })}
          </div>

          {/* Category filter row */}
          <div className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                  activeCategory === cat.id
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* Models Scrollable List */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-2">
          {filteredModels.length === 0 ? (
            <div className="py-12 text-center">
              <Sparkles className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
              <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-300">
                No matching models found
              </p>
              <p className="text-xs text-slate-400">Try a different search term, provider, or category filter</p>
            </div>
          ) : (
            filteredModels.map((model) => {
              const active = model.id === selectedId;
              const rt = runtimeMap[model.id];
              const isUnavailable = rt ? !rt.available : false;
              return (
                <button
                  key={model.id}
                  type="button"
                  onClick={() => {
                    onSelect(model.id);
                    onClose();
                  }}
                  className={`flex w-full items-start gap-3.5 rounded-2xl border p-3.5 text-left transition-colors ${
                    active
                      ? 'border-blue-500 bg-blue-50/70 dark:border-blue-500/70 dark:bg-blue-950/40'
                      : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-700 dark:bg-slate-800">
                    <ModelBrandLogo style={model.iconStyle} className="h-6 w-6" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="truncate text-[14.5px] font-bold text-slate-900 dark:text-white">
                        {model.label}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {rt && (
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                              rt.status === 'operational'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                : rt.status === 'available' || rt.status === 'connecting'
                                ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                                : rt.status === 'disabled'
                                ? 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                                : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                            }`}
                          >
                            {rt.status === 'operational'
                              ? 'Operational'
                              : rt.status === 'available'
                              ? 'Available'
                              : rt.status === 'connecting'
                              ? 'Connecting'
                              : rt.status === 'integration_required'
                              ? 'Integration Required'
                              : rt.status === 'authentication_error'
                              ? 'Auth Error'
                              : rt.status === 'disabled'
                              ? 'Disabled'
                              : 'Unavailable'}
                          </span>
                        )}
                        {model.contextWindow && (
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {model.contextWindow}
                          </span>
                        )}
                        <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                          {model.providerBadge}
                        </span>
                      </div>
                    </div>

                    <p className="mt-0.5 font-mono-code text-[11px] font-medium text-slate-500">
                      {model.providerName} ·{' '}
                      {model.isCustom ? 'Custom · ' : ''}
                      {rt?.provider === 'custom-http' ? `Custom Gateway (${model.actualModelId})` : model.actualModelId}
                    </p>

                    <p className="mt-1 text-[12.5px] leading-snug text-slate-600 dark:text-slate-300">
                      {isUnavailable && rt?.unavailableReason ? rt.unavailableReason : model.description}
                    </p>
                  </div>

                  <div className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center">
                    {active && <Check className="h-5 w-5 text-blue-600 dark:text-blue-400" />}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
