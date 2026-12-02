import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Cpu,
  Edit3,
  MessageSquare,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import { ModelBrandLogo } from './BrandLogo';
import type {
  ModelCategory,
  ModelModality,
  ModelOption,
  SujithModelRuntimeInfo,
  SujithUpstreamProvider,
} from '../types';

interface ModelStudioViewProps {
  models: ModelOption[];
  activeModelId: string;
  onSelectForChat: (id: string) => void;
  onModelsUpdated: () => Promise<void> | void;
  onBack: () => void;
  onNotify: (title: string, detail: string, kind?: 'info' | 'success' | 'error') => void;
}

export function ModelStudioView({
  models,
  activeModelId,
  onSelectForChat,
  onModelsUpdated,
  onBack,
  onNotify,
}: ModelStudioViewProps) {
  const [runtimes, setRuntimes] = useState<SujithModelRuntimeInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterScope, setFilterScope] = useState<'all' | 'custom'>('all');
  const [showBuilder, setShowBuilder] = useState(false);

  // Create Custom Model state
  const [modelIdInput, setModelIdInput] = useState('');
  const [purposeInput, setPurposeInput] = useState('');
  const [descriptionInput, setDescriptionInput] = useState('');
  const [categoryInput, setCategoryInput] = useState<ModelCategory>('coding');
  const [modalityInput, setModalityInput] = useState<ModelModality>('text');
  const [contextInput, setContextInput] = useState('2M tokens');
  const [providerInput, setProviderInput] = useState<SujithUpstreamProvider>('sujith');
  const [upstreamAliasInput, setUpstreamAliasInput] = useState('');
  const [customEndpointInput, setCustomEndpointInput] = useState('');
  const [systemInstructionInput, setSystemInstructionInput] = useState('');
  const [capSearch, setCapSearch] = useState(true);
  const [capCoding, setCapCoding] = useState(true);
  const [capReasoning, setCapReasoning] = useState(true);
  const [capVision, setCapVision] = useState(true);
  const [creating, setCreating] = useState(false);
  const [builderError, setBuilderError] = useState<string | null>(null);

  // Inline edit / test state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editProvider, setEditProvider] = useState<SujithUpstreamProvider>('sujith');
  const [editUpstreamModel, setEditUpstreamModel] = useState('');
  const [editEndpointUrl, setEditEndpointUrl] = useState('');
  const [editSystemInstruction, setEditSystemInstruction] = useState('');
  const [editPurpose, setEditPurpose] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [testingModelId, setTestingModelId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<
    Record<string, { ok: boolean; latencyMs?: number; text?: string; error?: string }>
  >({});

  const loadRuntimes = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await fetch('/api/platform/models');
      if (!resp.ok) return;
      const data = (await resp.json()) as { models?: SujithModelRuntimeInfo[] };
      if (Array.isArray(data.models)) setRuntimes(data.models);
    } catch {
      // ignore offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRuntimes();
  }, [loadRuntimes]);

  const filteredRuntimes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return runtimes.filter((rt) => {
      if (filterScope === 'custom' && !rt.isCustom) return false;
      if (!q) return true;
      return (
        rt.modelId.toLowerCase().includes(q) ||
        rt.purpose.toLowerCase().includes(q) ||
        rt.description.toLowerCase().includes(q) ||
        rt.upstreamModel.toLowerCase().includes(q)
      );
    });
  }, [filterScope, runtimes, search]);

  const customCount = useMemo(
    () => runtimes.filter((m) => m.isCustom).length,
    [runtimes]
  );

  const handleCreateCustomModel = async (e: React.FormEvent) => {
    e.preventDefault();
    setBuilderError(null);

    const normalizedId = modelIdInput.trim().toUpperCase().replace(/\s+/g, '-');
    if (!normalizedId || normalizedId.length < 3) {
      setBuilderError('Enter a Model ID like SUJITH-PYTHON-PRO (min 3 characters).');
      return;
    }

    setCreating(true);
    try {
      const isText = modalityInput === 'text';
      const resp = await fetch('/api/platform/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modelId: normalizedId,
          purpose: purposeInput.trim() || 'Custom SUJITH Specialist',
          description:
            descriptionInput.trim() ||
            `Custom SUJITH AI ${modalityInput} engine configured in Model Studio.`,
          category: categoryInput,
          modality: modalityInput,
          contextWindow: contextInput.trim() || '2M tokens',
          provider: providerInput,
          upstreamModel: upstreamAliasInput.trim() || normalizedId,
          customEndpointUrl: providerInput === 'custom-http' ? customEndpointInput.trim() : '',
          systemInstruction: systemInstructionInput.trim(),
          capabilities: isText
            ? {
                text: true,
                streaming: true,
                reasoning: capReasoning,
                coding: capCoding,
                vision: capVision,
                search: capSearch,
              }
            : {
                imageGen: modalityInput === 'image',
                videoGen: modalityInput === 'video',
                audioGen: modalityInput === 'audio',
                voiceTts: modalityInput === 'voice',
              },
        }),
      });
      const data = (await resp.json()) as {
        model?: SujithModelRuntimeInfo;
        error?: string;
      };
      if (!resp.ok || !data.model) {
        const msg = data.error || 'Failed to create custom SUJITH model.';
        setBuilderError(msg);
        onNotify('Model Creation Failed', msg, 'error');
        return;
      }

      setModelIdInput('');
      setPurposeInput('');
      setDescriptionInput('');
      setUpstreamAliasInput('');
      setCustomEndpointInput('');
      setSystemInstructionInput('');
      setShowBuilder(false);
      await loadRuntimes();
      await onModelsUpdated();
      onNotify('Custom Model Created', `${data.model.modelId} is now live in SUJITH AI.`, 'success');
    } catch {
      setBuilderError('Network error while creating custom model.');
    } finally {
      setCreating(false);
    }
  };

  const openEditor = (rt: SujithModelRuntimeInfo) => {
    if (editingId === rt.modelId) {
      setEditingId(null);
      return;
    }
    setEditingId(rt.modelId);
    setEditProvider(rt.provider);
    setEditUpstreamModel(rt.upstreamModel || rt.modelId);
    setEditEndpointUrl(rt.customEndpointUrl || '');
    setEditSystemInstruction(rt.systemInstruction || '');
    setEditPurpose(rt.purpose);
    setEditDescription(rt.description);
  };

  const handleSaveEdit = async (rt: SujithModelRuntimeInfo) => {
    setSavingEdit(true);
    try {
      const payload: Record<string, unknown> = {
        provider: editProvider,
        upstreamModel: editUpstreamModel.trim() || rt.modelId,
        customEndpointUrl: editProvider === 'custom-http' ? editEndpointUrl.trim() : '',
        systemInstruction: editSystemInstruction.trim(),
      };
      if (rt.isCustom) {
        payload.purpose = editPurpose.trim();
        payload.description = editDescription.trim();
      }
      const resp = await fetch(`/api/platform/models/${encodeURIComponent(rt.modelId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await resp.json()) as { error?: string };
      if (!resp.ok) {
        onNotify('Update Failed', data.error || 'Could not update model.', 'error');
        return;
      }
      setEditingId(null);
      await loadRuntimes();
      await onModelsUpdated();
      onNotify('Model Updated', `Saved changes to ${rt.modelId}.`, 'success');
    } catch {
      onNotify('Update Failed', 'Network error updating model.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleEnabled = async (rt: SujithModelRuntimeInfo) => {
    try {
      const resp = await fetch(`/api/platform/models/${encodeURIComponent(rt.modelId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !rt.enabled }),
      });
      if (!resp.ok) return;
      await loadRuntimes();
      await onModelsUpdated();
      onNotify(
        rt.enabled ? 'Model Disabled' : 'Model Enabled',
        `${rt.modelId} is now ${rt.enabled ? 'disabled' : 'enabled'}.`,
        'info'
      );
    } catch {
      // ignore
    }
  };

  const handleDeleteCustom = async (rt: SujithModelRuntimeInfo) => {
    try {
      const resp = await fetch(`/api/platform/models/${encodeURIComponent(rt.modelId)}`, {
        method: 'DELETE',
      });
      const data = (await resp.json()) as { error?: string };
      if (!resp.ok) {
        onNotify('Delete Failed', data.error || 'Cannot delete model.', 'error');
        return;
      }
      await loadRuntimes();
      await onModelsUpdated();
      onNotify('Model Deleted', `Removed custom model ${rt.modelId}.`, 'info');
    } catch {
      onNotify('Delete Failed', 'Network error removing model.', 'error');
    }
  };

  const handleTestModel = async (rt: SujithModelRuntimeInfo) => {
    setTestingModelId(rt.modelId);
    try {
      const resp = await fetch(`/api/platform/models/${encodeURIComponent(rt.modelId)}/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        latencyMs?: number;
        text?: string;
        error?: string;
      };
      setTestResults((prev) => ({
        ...prev,
        [rt.modelId]: {
          ok: Boolean(data.ok),
          latencyMs: data.latencyMs,
          text: data.text,
          error: data.error,
        },
      }));
      await loadRuntimes();
      if (data.ok) {
        onNotify('Model Probe Passed', `${rt.modelId} responded in ${data.latencyMs} ms`, 'success');
      } else {
        onNotify('Model Probe Failed', data.error || 'Gateway check failed.', 'error');
      }
    } catch {
      setTestResults((prev) => ({
        ...prev,
        [rt.modelId]: { ok: false, error: 'Network error contacting backend.' },
      }));
    } finally {
      setTestingModelId(null);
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
                Custom SUJITH Model Studio
              </h1>
              <p className="truncate text-xs text-slate-500 tabular-nums">
                {runtimes.length || models.length} Total Engines · {customCount} Custom Models · Real Gateway Routing
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => void loadRuntimes()}
              aria-label="Refresh model catalog"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setShowBuilder((v) => !v)}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-blue-600 px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              <span>{showBuilder ? 'Close Builder' : 'New SUJITH Model'}</span>
            </button>
          </div>
        </div>

        {/* Custom Model Builder Form */}
        {showBuilder && (
          <form
            onSubmit={handleCreateCustomModel}
            className="space-y-4 rounded-2xl border border-blue-200 bg-white p-4 shadow-2xs sm:p-5"
          >
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-blue-600" />
              <h2 className="text-sm font-bold text-slate-900">Create Custom SUJITH Model</h2>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  SUJITH Model ID *
                </label>
                <input
                  type="text"
                  value={modelIdInput}
                  onChange={(e) => setModelIdInput(e.target.value)}
                  placeholder="SUJITH-PYTHON-PRO"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono-code text-xs uppercase text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Role / Specialty Badge
                </label>
                <input
                  type="text"
                  value={purposeInput}
                  onChange={(e) => setPurposeInput(e.target.value)}
                  placeholder="Backend & Algorithms Specialist"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Category
                </label>
                <select
                  value={categoryInput}
                  onChange={(e) => setCategoryInput(e.target.value as ModelCategory)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-900"
                >
                  <option value="flagship">Flagship</option>
                  <option value="reasoning">Reasoning</option>
                  <option value="coding">Coding</option>
                  <option value="vision">Vision &amp; Media</option>
                  <option value="lightweight">Lightweight</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Modality
                </label>
                <select
                  value={modalityInput}
                  onChange={(e) => setModalityInput(e.target.value as ModelModality)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-900"
                >
                  <option value="text">Text / Chat / Code</option>
                  <option value="image">Image Generation</option>
                  <option value="video">Video Generation</option>
                  <option value="audio">Audio / Music</option>
                  <option value="voice">Voice / TTS</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Context Window Label
                </label>
                <input
                  type="text"
                  value={contextInput}
                  onChange={(e) => setContextInput(e.target.value)}
                  placeholder="2M tokens"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Gateway Routing
                </label>
                <select
                  value={providerInput}
                  onChange={(e) =>
                    setProviderInput(e.target.value === 'custom-http' ? 'custom-http' : 'sujith')
                  }
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-900"
                >
                  <option value="sujith">Shared SUJITH Gateway</option>
                  <option value="custom-http">Custom Dedicated HTTP Gateway URL</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Upstream Gateway Model Alias (Optional)
                </label>
                <input
                  type="text"
                  value={upstreamAliasInput}
                  onChange={(e) => setUpstreamAliasInput(e.target.value)}
                  placeholder="Defaults to SUJITH Model ID above"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono-code text-xs text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {providerInput === 'custom-http' && (
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Dedicated Gateway Base URL *
                </label>
                <input
                  type="url"
                  value={customEndpointInput}
                  onChange={(e) => setCustomEndpointInput(e.target.value)}
                  placeholder="https://your-custom-model-gateway.com/v1"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono-code text-xs text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                Description
              </label>
              <input
                type="text"
                value={descriptionInput}
                onChange={(e) => setDescriptionInput(e.target.value)}
                placeholder="Describe what this custom SUJITH model specializes in..."
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                System Instruction (Persona &amp; Guardrails)
              </label>
              <textarea
                rows={3}
                value={systemInstructionInput}
                onChange={(e) => setSystemInstructionInput(e.target.value)}
                placeholder="You are SUJITH-PYTHON-PRO. Write clean, typed, well-tested Python & TypeScript..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono-code text-xs text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            {modalityInput === 'text' && (
              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-700">
                {[
                  { label: 'Reasoning', val: capReasoning, set: setCapReasoning },
                  { label: 'Coding', val: capCoding, set: setCapCoding },
                  { label: 'Vision', val: capVision, set: setCapVision },
                  { label: 'Web Search', val: capSearch, set: setCapSearch },
                ].map((c) => (
                  <label key={c.label} className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={c.val}
                      onChange={(e) => c.set(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="font-medium">{c.label}</span>
                  </label>
                ))}
              </div>
            )}

            {builderError && <p className="text-xs font-medium text-rose-600">{builderError}</p>}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowBuilder(false)}
                className="inline-flex h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                {creating ? 'Creating...' : 'Create Model'}
              </button>
            </div>
          </form>
        )}

        {/* Search & Filter */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFilterScope('all')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                filterScope === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              All Models ({runtimes.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterScope('custom')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                filterScope === 'custom'
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              Custom Models ({customCount})
            </button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search models or aliases..."
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        {/* Registry Cards */}
        <div className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
          {filteredRuntimes.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              {filterScope === 'custom'
                ? 'No custom models created yet. Click "New SUJITH Model" above to add your first custom engine.'
                : 'No models matched your search.'}
            </div>
          ) : (
            filteredRuntimes.map((rt) => {
              const isSelected = rt.id === activeModelId;
              const probe = testResults[rt.modelId];
              return (
                <div
                  key={rt.modelId}
                  className={`space-y-3 p-4 ${isSelected ? 'bg-blue-50/35' : 'bg-white'}`}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white">
                        <ModelBrandLogo style="sujith" className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate font-mono-code text-sm font-bold text-slate-900">
                            {rt.modelId}
                          </span>
                          {rt.isCustom && (
                            <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[10.5px] font-semibold text-blue-700">
                              Custom
                            </span>
                          )}
                          {isSelected && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600">
                              <Check className="h-3.5 w-3.5" />
                              Active in Chat
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                          {rt.purpose} · {rt.modality.toUpperCase()} ·{' '}
                          <span
                            className={`font-semibold ${
                              rt.status === 'operational'
                                ? 'text-emerald-700'
                                : rt.status === 'available' || rt.status === 'connecting'
                                ? 'text-blue-700'
                                : rt.status === 'disabled'
                                ? 'text-slate-500'
                                : 'text-amber-700'
                            }`}
                          >
                            {rt.status}
                          </span>
                          {` · ${rt.totalRequests} reqs`}
                          {rt.avgLatencyMs > 0 ? ` · ${rt.avgLatencyMs} ms` : ''}
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">
                          {rt.description}
                        </p>
                        {rt.upstreamModel !== rt.modelId && (
                          <p className="mt-1 font-mono-code text-[11px] text-slate-500">
                            Gateway alias: {rt.upstreamModel}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onSelectForChat(rt.id)}
                        className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>Use</span>
                      </button>
                      <button
                        type="button"
                        disabled={testingModelId === rt.modelId}
                        onClick={() => void handleTestModel(rt)}
                        className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                      >
                        <Play className="h-3.5 w-3.5 text-blue-600" />
                        <span>{testingModelId === rt.modelId ? 'Testing...' : 'Test'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditor(rt)}
                        className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>{editingId === rt.modelId ? 'Close' : 'Edit'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleEnabled(rt)}
                        className="inline-flex h-9 items-center whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {rt.enabled ? 'Disable' : 'Enable'}
                      </button>
                      {rt.isCustom && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteCustom(rt)}
                          aria-label={`Delete ${rt.modelId}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {probe && (
                    <div
                      className={`rounded-xl border px-3 py-2 text-xs ${
                        probe.ok
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-rose-200 bg-rose-50 text-rose-800'
                      }`}
                    >
                      {probe.ok
                        ? `Verified (${probe.latencyMs} ms): ${probe.text || 'OK'}`
                        : `Probe failed: ${probe.error || 'Unknown error'}`}
                    </div>
                  )}

                  {editingId === rt.modelId && (
                    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                      {rt.isCustom && (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                              Specialty Badge
                            </label>
                            <input
                              type="text"
                              value={editPurpose}
                              onChange={(e) => setEditPurpose(e.target.value)}
                              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                              Description
                            </label>
                            <input
                              type="text"
                              value={editDescription}
                              onChange={(e) => setEditDescription(e.target.value)}
                              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900"
                            />
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                            Routing Provider
                          </label>
                          <select
                            value={editProvider}
                            onChange={(e) =>
                              setEditProvider(
                                e.target.value === 'custom-http' ? 'custom-http' : 'sujith'
                              )
                            }
                            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900"
                          >
                            <option value="sujith">Shared SUJITH Gateway</option>
                            <option value="custom-http">Custom Dedicated HTTP Gateway</option>
                          </select>
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                            Upstream Gateway Model Alias
                          </label>
                          <input
                            type="text"
                            value={editUpstreamModel}
                            onChange={(e) => setEditUpstreamModel(e.target.value)}
                            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono-code text-xs text-slate-900"
                          />
                        </div>
                      </div>

                      {editProvider === 'custom-http' && (
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                            Custom Gateway URL
                          </label>
                          <input
                            type="url"
                            value={editEndpointUrl}
                            onChange={(e) => setEditEndpointUrl(e.target.value)}
                            placeholder="https://your-gateway.com/v1"
                            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono-code text-xs text-slate-900"
                          />
                        </div>
                      )}

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                          System Instruction
                        </label>
                        <textarea
                          rows={3}
                          value={editSystemInstruction}
                          onChange={(e) => setEditSystemInstruction(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 bg-white p-2.5 font-mono-code text-xs text-slate-900"
                        />
                      </div>

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="inline-flex h-9 items-center rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingEdit}
                          onClick={() => void handleSaveEdit(rt)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                        >
                          <Save className="h-3.5 w-3.5" />
                          {savingEdit ? 'Saving...' : 'Save Model Config'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </main>
  );
}
