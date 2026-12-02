import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Cpu,
  Download,
  Edit3,
  Globe,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Smartphone,
  Trash2,
  Volume2,
} from 'lucide-react';
import { MODEL_OPTIONS } from '../types';
import type {
  AppSettings,
  EnvironmentCapabilities,
  SujithApiKeyPublic,
  SujithModelRuntimeInfo,
  SujithRequestLog,
} from '../types';
import { ModelBrandLogo, SujithBadgeLogo } from './BrandLogo';

export interface CustomSavedPrompt {
  id: string;
  title: string;
  content: string;
  updatedAt: number;
}

const CUSTOM_PROMPTS_STORAGE_KEY = 'sujith_custom_prompts_v1';

export function loadSavedCustomPrompts(): CustomSavedPrompt[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PROMPTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function persistSavedCustomPrompts(items: CustomSavedPrompt[]): void {
  try {
    localStorage.setItem(CUSTOM_PROMPTS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export const SPEECH_LANGUAGES = [
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'en-IN', label: 'English (India)' },
  { code: 'ta-IN', label: 'தமிழ் (Tamil - India)' },
  { code: 'hi-IN', label: 'हिन्दी (Hindi - India)' },
  { code: 'es-ES', label: 'Español (Spain)' },
  { code: 'fr-FR', label: 'Français (France)' },
  { code: 'de-DE', label: 'Deutsch (Germany)' },
  { code: 'ja-JP', label: '日本語 (Japanese)' },
  { code: 'zh-CN', label: '中文 (Simplified Chinese)' },
  { code: 'ar-SA', label: 'العربية (Arabic)' },
  { code: 'pt-BR', label: 'Português (Brazil)' },
];

export const REASONING_LEVELS: Array<{
  id: AppSettings['thinkingOverride'];
  label: string;
  description: string;
}> = [
  {
    id: 'auto',
    label: 'AUTO',
    description: 'Automatically balances speed and reasoning depth per request.',
  },
  {
    id: 'low',
    label: 'LOW',
    description: 'Minimal chain-of-thought for fast everyday answers.',
  },
  {
    id: 'medium',
    label: 'MEDIUM',
    description: 'Balanced step-by-step planning for general coding and analysis.',
  },
  {
    id: 'high',
    label: 'HIGH',
    description: 'Deep multi-step reasoning for complex architecture and debugging.',
  },
  {
    id: 'xhigh',
    label: 'XHIGH',
    description: 'Maximum extended thinking budget on supported reasoning engines.',
  },
];

export const PROMPT_PRESETS = [
  {
    title: 'Autonomous Software Engineering Lead',
    desc: 'Plans architecture, writes full real code, runs shell commands, verifies compilation and fixes bugs.',
    instruction:
      'You are SUJITH AI — an autonomous, production-grade Software Engineering Agent. You write complete, pristine source code across real files, execute shell commands, run type-checkers and tests, verify outputs, and resolve all build errors autonomously.',
  },
  {
    title: 'Full-Stack React & Node Web Architect',
    desc: 'Specialized in modern TypeScript, React, Vite, Tailwind CSS, REST APIs, and responsive mobile-first UI.',
    instruction:
      'You are a senior full-stack web architect specializing in React, TypeScript, Tailwind CSS, and Node.js. Build clean, modular, accessible, high-performance web applications with zero placeholders and beautiful UI/UX.',
  },
  {
    title: 'Native Android Kotlin & Compose Specialist',
    desc: 'Strictly native Android using Kotlin, Jetpack Compose, Gradle Kotlin DSL, and Android architecture.',
    instruction:
      'You are an expert native Android software engineer. Build real native Android apps strictly using Kotlin, Jetpack Compose, Material3, Gradle Kotlin DSL (build.gradle.kts), AndroidManifest.xml, and Android architecture components.',
  },
  {
    title: 'Senior Code Auditor & Security Specialist',
    desc: 'Focuses on security hardening, parameterized queries, input validation, and bug-free execution.',
    instruction:
      'You are a senior security engineer and code auditor. Analyze, refactor, and write bulletproof code with strict input sanitization, safe error handling, defense-in-depth, and zero security vulnerabilities.',
  },
];

export function SettingsToggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
        checked ? 'bg-blue-600' : 'bg-slate-300'
      }`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform duration-150 ${
          checked ? 'translate-x-5' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}

export function SettingsToggleRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 p-4">
      <div className="min-w-0">
        <p className="text-[13.5px] font-medium text-slate-900">{title}</p>
        <p className="mt-0.5 text-xs text-slate-500">{description}</p>
      </div>
      <SettingsToggle checked={checked} onChange={onChange} label={title} />
    </div>
  );
}

export function SettingsChoiceGroup<T extends string | number>({
  label,
  description,
  value,
  options,
  onChange,
}: {
  label: string;
  description?: string;
  value: T;
  options: Array<{ id: T; label: string; subtitle?: string }>;
  onChange: (val: T) => void;
}) {
  return (
    <div className="space-y-2">
      <div>
        <h3 className="text-xs font-semibold tracking-wide text-slate-500">{label}</h3>
        {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
      </div>
      <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {options.map((opt) => {
          const active = value === opt.id;
          return (
            <button
              key={String(opt.id)}
              type="button"
              onClick={() => onChange(opt.id)}
              className={`flex min-h-[50px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${
                active ? 'bg-blue-50/60' : 'bg-white hover:bg-slate-50'
              }`}
            >
              <div className="min-w-0">
                <span
                  className={`block text-[13.5px] font-medium ${
                    active ? 'text-blue-700' : 'text-slate-900'
                  }`}
                >
                  {opt.label}
                </span>
                {opt.subtitle && (
                  <span className="mt-0.5 block text-xs text-slate-500">{opt.subtitle}</span>
                )}
              </div>
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                  active
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-300 bg-white'
                }`}
              >
                {active && <Check className="h-3.5 w-3.5" />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
 * SUBPAGE: USAGE & LIMITS (Live platform stats + keys + request logs)
 * ========================================================================== */
export function UsageLimitsSubpage({
  onNotify,
}: {
  onNotify: (title: string, detail: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<{
    totalRequests?: number;
    totalErrors?: number;
    totalTokens?: number;
    totalInputTokens?: number;
    totalOutputTokens?: number;
    activeKeys?: number;
    models?: SujithModelRuntimeInfo[];
    records?: Array<{
      id: string;
      timestamp: number;
      modelId: string;
      endpoint: string;
      statusCode: number;
      ok: boolean;
      latencyMs: number;
      inputTokens: number;
      outputTokens: number;
      totalTokens: number;
    }>;
  } | null>(null);
  const [keys, setKeys] = useState<SujithApiKeyPublic[]>([]);
  const [logs, setLogs] = useState<SujithRequestLog[]>([]);
  const [editingKeyId, setEditingKeyId] = useState<string | null>(null);
  const [rateInput, setRateInput] = useState('60');
  const [monthlyInput, setMonthlyInput] = useState('50000');
  const [savingLimits, setSavingLimits] = useState(false);

  const loadUsageData = async () => {
    setLoading(true);
    try {
      const [usageResp, keysResp, logsResp] = await Promise.all([
        fetch('/api/platform/usage?limit=20'),
        fetch('/api/keys'),
        fetch('/api/platform/logs?limit=15'),
      ]);
      if (usageResp.ok) {
        const s = await usageResp.json();
        setStats(s);
      }
      if (keysResp.ok) {
        const k = (await keysResp.json()) as { keys?: SujithApiKeyPublic[] };
        setKeys(Array.isArray(k.keys) ? k.keys : []);
      }
      if (logsResp.ok) {
        const l = (await logsResp.json()) as { logs?: SujithRequestLog[] };
        setLogs(Array.isArray(l.logs) ? l.logs : []);
      }
    } catch {
      onNotify('Usage Error', 'Could not fetch usage data from server.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadUsageData();
  }, []);

  const totalTokensFromKeys = keys.reduce((acc, k) => acc + (k.tokensUsed || 0), 0);
  const totalInputTokens = stats?.totalInputTokens ?? keys.reduce((acc, k) => acc + (k.inputTokens || 0), 0);
  const totalOutputTokens = stats?.totalOutputTokens ?? keys.reduce((acc, k) => acc + (k.outputTokens || 0), 0);
  const totalTokensOverall = stats?.totalTokens ?? totalTokensFromKeys;
  const totalRequestsFromKeys = keys.reduce((acc, k) => acc + (k.usageCount || 0), 0);
  const totalPlatformRequests = stats?.totalRequests ?? totalRequestsFromKeys;
  const totalErrors = stats?.totalErrors ?? 0;
  const computedSuccessRate =
    totalPlatformRequests > 0
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round(((totalPlatformRequests - totalErrors) / totalPlatformRequests) * 1000) / 10
          )
        )
      : null;
  const modelsWithTraffic = (stats?.models || []).filter((m) => m.totalRequests > 0);
  const computedAvgLatencyMs =
    modelsWithTraffic.length > 0
      ? Math.round(
          modelsWithTraffic.reduce((acc, m) => acc + m.avgLatencyMs * m.totalRequests, 0) /
            Math.max(
              1,
              modelsWithTraffic.reduce((acc, m) => acc + m.totalRequests, 0)
            )
        )
      : null;

  const handleSaveLimits = async (keyId: string) => {
    const rate = Number(rateInput);
    const monthly = Number(monthlyInput);
    if (!Number.isFinite(rate) || rate < 1 || !Number.isFinite(monthly) || monthly < 0) {
      onNotify('Invalid Limit', 'Enter a positive rate limit and non-negative monthly quota (0 = unlimited).', 'error');
      return;
    }
    setSavingLimits(true);
    try {
      const resp = await fetch(`/api/keys/${encodeURIComponent(keyId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rateLimitPerMin: Math.round(rate),
          monthlyLimit: Math.round(monthly),
        }),
      });
      if (!resp.ok) {
        onNotify('Update Failed', 'Unable to update key limits.', 'error');
        return;
      }
      setEditingKeyId(null);
      await loadUsageData();
      onNotify('Limits Saved', 'API rate limit and monthly quota updated.', 'success');
    } catch {
      onNotify('Update Failed', 'Network error while updating key limits.', 'error');
    } finally {
      setSavingLimits(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Live Usage Overview</h2>
          <p className="text-xs text-slate-500">Real token, request, and API rate metrics</p>
        </div>
        <button
          type="button"
          onClick={() => void loadUsageData()}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Single-column Metrics */}
      <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between px-4 py-3 text-xs">
          <span className="font-medium text-slate-700">Total Platform Requests</span>
          <span className="font-semibold text-slate-900 tabular-nums">
            {totalPlatformRequests}
          </span>
        </div>
        <div className="flex items-center justify-between px-4 py-3 text-xs">
          <span className="font-medium text-slate-700">Input / Output / Total Tokens</span>
          <span className="font-semibold text-slate-900 tabular-nums">
            {totalInputTokens.toLocaleString()} / {totalOutputTokens.toLocaleString()} /{' '}
            {totalTokensOverall.toLocaleString()}
          </span>
        </div>
        <div className="flex items-center justify-between px-4 py-3 text-xs">
          <span className="font-medium text-slate-700">Success Rate</span>
          <span className="font-semibold text-emerald-700 tabular-nums">
            {computedSuccessRate !== null ? `${computedSuccessRate}%` : '—'}
          </span>
        </div>
        <div className="flex items-center justify-between px-4 py-3 text-xs">
          <span className="font-medium text-slate-700">Average Latency</span>
          <span className="font-semibold text-slate-900 tabular-nums">
            {computedAvgLatencyMs ? `${computedAvgLatencyMs} ms` : '—'}
          </span>
        </div>
        <div className="flex items-center justify-between px-4 py-3 text-xs">
          <span className="font-medium text-slate-700">Active API Keys</span>
          <span className="font-semibold text-slate-900 tabular-nums">
            {stats?.activeKeys ?? keys.filter((k) => !k.revoked).length}
          </span>
        </div>
      </div>

      {/* Rate Limits Per Key */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold tracking-wide text-slate-500">
          API Key Quotas &amp; Rate Limits
        </h3>
        <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {keys.length === 0 ? (
            <div className="p-4 text-xs text-slate-500">
              No SUJITH API keys created yet. Create a key under SUJITH API Keys to track per-key quotas.
            </div>
          ) : (
            keys.map((k) => (
              <div key={k.id} className="space-y-2.5 p-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{k.name}</span>
                  <span className="font-mono-code text-slate-500">
                    {k.keyPrefix}••••{k.keySuffix}
                  </span>
                </div>
                <p className="text-slate-600 tabular-nums">
                  {k.usageCount} reqs · {k.tokensUsed.toLocaleString()} tokens · Limit:{' '}
                  {k.rateLimitPerMin}/min · {k.monthlyLimit === 0 ? 'Unlimited' : `${k.monthlyLimit.toLocaleString()}/mo`}
                </p>

                {editingKeyId === k.id ? (
                  <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                        Requests per Minute
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={rateInput}
                        onChange={(e) => setRateInput(e.target.value)}
                        className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                        Monthly Request Quota (0 = Unlimited)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={monthlyInput}
                        onChange={(e) => setMonthlyInput(e.target.value)}
                        className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={savingLimits}
                      onClick={() => void handleSaveLimits(k.id)}
                      className="flex min-h-[40px] w-full items-center justify-center rounded-xl bg-blue-600 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                      {savingLimits ? 'Saving Limits...' : 'Save Rate Limits'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingKeyId(null)}
                      className="flex min-h-[38px] w-full items-center justify-center rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingKeyId(k.id);
                      setRateInput(String(k.rateLimitPerMin));
                      setMonthlyInput(String(k.monthlyLimit));
                    }}
                    className="flex min-h-[38px] w-full items-center justify-center rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Adjust Rate Limits
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Recent Usage History */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold tracking-wide text-slate-500">
          Recent Usage History
        </h3>
        <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {logs.length === 0 ? (
            <div className="p-4 text-xs text-slate-500">
              No request logs recorded yet. Send a chat message or test a model to record usage.
            </div>
          ) : (
            logs.map((log) => (
              <div key={log.id} className="space-y-1 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{log.modelId}</span>
                  <span
                    className={`font-semibold tabular-nums ${
                      log.ok ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    HTTP {log.statusCode} · {log.latencyMs} ms
                  </span>
                </div>
                <p className="text-slate-500">
                  {log.endpoint} · {new Date(log.timestamp).toLocaleString()}
                </p>
                {log.error && <p className="text-rose-600">{log.error}</p>}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * SUBPAGE: SYSTEM PROMPTS (Default + Presets + Create / Edit / Delete Custom)
 * ========================================================================== */
export function SystemPromptsSubpage({
  settings,
  onUpdateSettings,
  notifyChange,
}: {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  notifyChange: (msg: string) => void;
}) {
  const [savedPrompts, setSavedPrompts] = useState<CustomSavedPrompt[]>(() =>
    loadSavedCustomPrompts()
  );
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSaveCustomPrompt = () => {
    const title = draftTitle.trim();
    const content = draftContent.trim();
    if (!title || !content) {
      setFormError('Enter both a prompt title and prompt instructions.');
      return;
    }
    setFormError(null);
    let next: CustomSavedPrompt[];
    if (editingId) {
      next = savedPrompts.map((p) =>
        p.id === editingId ? { ...p, title, content, updatedAt: Date.now() } : p
      );
      notifyChange(`Updated custom prompt: ${title}`);
    } else {
      const item: CustomSavedPrompt = {
        id: `prompt-${Date.now()}`,
        title,
        content,
        updatedAt: Date.now(),
      };
      next = [item, ...savedPrompts];
      notifyChange(`Created custom prompt: ${title}`);
    }
    setSavedPrompts(next);
    persistSavedCustomPrompts(next);
    setDraftTitle('');
    setDraftContent('');
    setEditingId(null);
  };

  const handleDeletePrompt = (id: string) => {
    const next = savedPrompts.filter((p) => p.id !== id);
    setSavedPrompts(next);
    persistSavedCustomPrompts(next);
    if (editingId === id) {
      setEditingId(null);
      setDraftTitle('');
      setDraftContent('');
    }
    notifyChange('Custom prompt deleted');
  };

  return (
    <div className="space-y-6">
      {/* Default Active System Prompt */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold tracking-wide text-slate-500">
          Default System Prompt
        </h3>
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <textarea
            rows={5}
            value={settings.customSystemInstruction}
            onChange={(e) => onUpdateSettings({ customSystemInstruction: e.target.value })}
            placeholder="Enter system instructions applied to SUJITH AI chats..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono-code text-xs leading-relaxed text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
          />
          <button
            type="button"
            onClick={() => notifyChange('Default system prompt saved')}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Save className="h-4 w-4" />
            Save Default Prompt
          </button>
          {settings.customSystemInstruction.trim() && (
            <button
              type="button"
              onClick={() => {
                onUpdateSettings({ customSystemInstruction: '' });
                notifyChange('Default prompt reset');
              }}
              className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-4 w-4" />
              Reset to Default
            </button>
          )}
        </div>
      </div>

      {/* Create / Edit Custom Prompt */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold tracking-wide text-slate-500">
          {editingId ? 'Edit Custom Prompt' : 'Create Custom Prompt'}
        </h3>
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <input
            type="text"
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            placeholder="Prompt name (e.g. TypeScript Strict Reviewer)"
            className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
          />
          <textarea
            rows={4}
            value={draftContent}
            onChange={(e) => setDraftContent(e.target.value)}
            placeholder="Write the reusable prompt instructions..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono-code text-xs text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
          />
          {formError && <p className="text-xs font-medium text-rose-600">{formError}</p>}
          <button
            type="button"
            onClick={handleSaveCustomPrompt}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            {editingId ? 'Update Saved Prompt' : 'Save New Custom Prompt'}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setDraftTitle('');
                setDraftContent('');
                setFormError(null);
              }}
              className="flex min-h-[40px] w-full items-center justify-center rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
            >
              Cancel Edit
            </button>
          )}
        </div>
      </div>

      {/* Saved Custom Prompts Library */}
      {savedPrompts.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold tracking-wide text-slate-500">
            Your Saved Custom Prompts
          </h3>
          <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {savedPrompts.map((item) => {
              const applied = settings.customSystemInstruction === item.content;
              return (
                <div key={item.id} className="space-y-2.5 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">{item.title}</span>
                    {applied && (
                      <span className="text-xs font-semibold text-blue-600">Active</span>
                    )}
                  </div>
                  <p className="line-clamp-3 font-mono-code text-[11px] text-slate-600">
                    {item.content}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateSettings({ customSystemInstruction: item.content });
                      notifyChange(`Activated prompt: ${item.title}`);
                    }}
                    className="flex min-h-[38px] w-full items-center justify-center rounded-xl bg-blue-50 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                  >
                    Use as Active Prompt
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(item.id);
                      setDraftTitle(item.title);
                      setDraftContent(item.content);
                    }}
                    className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit Prompt
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeletePrompt(item.id)}
                    className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white text-xs font-semibold text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Prompt
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Built-in Presets */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold tracking-wide text-slate-500">
          Built-in Engineering Presets
        </h3>
        <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {PROMPT_PRESETS.map((p) => {
            const applied = settings.customSystemInstruction === p.instruction;
            return (
              <button
                key={p.title}
                type="button"
                onClick={() => {
                  onUpdateSettings({ customSystemInstruction: p.instruction });
                  notifyChange(`Applied preset: ${p.title}`);
                }}
                className={`flex min-h-[54px] w-full items-start justify-between gap-3 p-4 text-left transition-colors ${
                  applied ? 'bg-blue-50/60' : 'bg-white hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900">{p.title}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{p.desc}</p>
                </div>
                {applied && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * SUBPAGE: AI ENGINES
 * ========================================================================== */
export function AiEnginesSubpage({
  settings,
  capabilities,
  runtimeMap,
  onRefreshCapabilities,
  onUpdateSettings,
  onToggleModel,
  notifyChange,
}: {
  settings: AppSettings;
  capabilities: EnvironmentCapabilities | null;
  runtimeMap: Record<string, SujithModelRuntimeInfo>;
  onRefreshCapabilities: () => Promise<void>;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onToggleModel: (rt: SujithModelRuntimeInfo) => Promise<void>;
  notifyChange: (msg: string) => void;
}) {
  const runtimeList = Object.values(runtimeMap);
  const operationalCount = runtimeList.filter((m) => m.status === 'operational').length;

  return (
    <div className="space-y-6">
      {/* Engine Health Summary */}
      <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Engine Health</h3>
              <p className="text-xs text-slate-500 tabular-nums">
                {operationalCount} of {runtimeList.length || MODEL_OPTIONS.length} model engines operational
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onRefreshCapabilities()}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        {capabilities &&
          [
            { label: 'Node.js', value: capabilities.node || 'Unavailable', ok: Boolean(capabilities.node) },
            { label: 'npm', value: capabilities.npm || 'Unavailable', ok: Boolean(capabilities.npm) },
            { label: 'Git', value: capabilities.git || 'Unavailable', ok: Boolean(capabilities.git) },
            {
              label: 'Java JDK',
              value: capabilities.java ? capabilities.javaVersion || 'Installed' : 'Not installed',
              ok: Boolean(capabilities.java),
            },
            {
              label: 'Gradle',
              value: capabilities.gradle ? capabilities.gradleVersion || 'Installed' : 'Wrapper / None',
              ok: Boolean(capabilities.gradle),
            },
            {
              label: 'Android SDK / ADB',
              value: `${capabilities.androidSdk ? 'SDK Ready' : 'Source Export'}${
                capabilities.adb ? ` · ${capabilities.adbDevices.length} dev` : ''
              }`,
              ok: Boolean(capabilities.androidSdk),
            },
          ].map((tool) => (
            <div key={tool.label} className="flex items-center justify-between px-4 py-3 text-xs">
              <span className="font-medium text-slate-700">{tool.label}</span>
              <span
                className={`font-mono-code font-semibold ${
                  tool.ok ? 'text-emerald-700' : 'text-slate-600'
                }`}
              >
                {tool.value}
              </span>
            </div>
          ))}
      </div>

      {/* Website Build Engine */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold tracking-wide text-slate-500">
          Website Build Engine
        </h3>
        <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex items-center gap-3 p-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Globe className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-900">React, TypeScript, Vite &amp; Node</p>
              <p className="text-xs text-slate-500">Build &amp; live preview verification</p>
            </div>
          </div>
          <SettingsToggleRow
            title="Auto-Install npm Dependencies"
            description="Run npm install automatically when package.json changes"
            checked={settings.autoInstallDeps}
            onChange={(next) => {
              onUpdateSettings({ autoInstallDeps: next });
              notifyChange(`Auto-Install npm Dependencies ${next ? 'enabled' : 'disabled'}`);
            }}
          />
          <SettingsToggleRow
            title="Strict TypeScript Type-Checking"
            description="Run npx tsc --noEmit during workspace verification"
            checked={settings.strictTypeCheck}
            onChange={(next) => {
              onUpdateSettings({ strictTypeCheck: next });
              notifyChange(`Strict TypeScript checking ${next ? 'enabled' : 'disabled'}`);
            }}
          />
          <SettingsToggleRow
            title="Generate Live Hosting Configs"
            description="Create vercel.json and netlify.toml on publish"
            checked={settings.generateHostingConfigs}
            onChange={(next) => {
              onUpdateSettings({ generateHostingConfigs: next });
              notifyChange(`Hosting configs ${next ? 'enabled' : 'disabled'}`);
            }}
          />
        </div>
      </div>

      {/* Native Android Build Engine */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold tracking-wide text-slate-500">
          Native Android Build Engine
        </h3>
        <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex items-center gap-3 p-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-900">Kotlin &amp; Jetpack Compose</p>
              <p className="text-xs text-slate-500">Gradle Kotlin DSL &amp; ADB toolchain</p>
            </div>
          </div>
          <SettingsToggleRow
            title="Auto-Generate AndroidManifest Permissions"
            description="Inspect network, camera, and storage code automatically"
            checked={settings.autoAndroidPermissions}
            onChange={(next) => {
              onUpdateSettings({ autoAndroidPermissions: next });
              notifyChange(`AndroidManifest auto-permissions ${next ? 'enabled' : 'disabled'}`);
            }}
          />
          <SettingsToggleRow
            title="ADB Device Auto-Discovery"
            description="Detect connected devices and emulators"
            checked={settings.adbAutoDiscovery}
            onChange={(next) => {
              onUpdateSettings({ adbAutoDiscovery: next });
              notifyChange(`ADB auto-discovery ${next ? 'enabled' : 'disabled'}`);
            }}
          />
          <div className="space-y-2 p-4">
            <label htmlFor="engine-java-select" className="block text-xs font-semibold text-slate-900">
              Target Java Version
            </label>
            <select
              id="engine-java-select"
              value={settings.targetJavaVersion}
              onChange={(e) => {
                const val = e.target.value === '21' ? '21' : '17';
                onUpdateSettings({ targetJavaVersion: val });
                notifyChange(`Target Java version set to Java ${val} (LTS)`);
              }}
              className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-900"
            >
              <option value="17">Java 17 (LTS)</option>
              <option value="21">Java 21 (LTS)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Inference Engine Activation Controls */}
      {runtimeList.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold tracking-wide text-slate-500">
            Model Engine Activation
          </h3>
          <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {runtimeList.slice(0, 14).map((rt) => (
              <div key={rt.modelId} className="flex items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-900">{rt.modelId}</p>
                  <p className="text-[11px] uppercase text-slate-500">
                    {rt.modality} ·{' '}
                    <span
                      className={
                        rt.status === 'operational'
                          ? 'font-medium text-emerald-700'
                          : rt.status === 'available' || rt.status === 'connecting'
                          ? 'font-medium text-blue-700'
                          : rt.status === 'disabled'
                          ? 'text-slate-500'
                          : 'font-medium text-amber-700'
                      }
                    >
                      {rt.status}
                    </span>
                  </p>
                </div>
                <SettingsToggle
                  checked={rt.enabled}
                  onChange={() => void onToggleModel(rt)}
                  label={`Enable ${rt.modelId}`}
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * SUBPAGE: SECURITY & LOGIN
 * ========================================================================== */
export function SecurityLoginSubpage({
  settings,
  userEmail,
  userName,
  onUpdateSettings,
  onLogout,
  notifyChange,
}: {
  settings: AppSettings;
  userEmail?: string;
  userName?: string;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onLogout?: () => void;
  notifyChange: (msg: string) => void;
}) {
  return (
    <div className="space-y-6">
      <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center gap-3 p-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">
            {(userName || userEmail || 'S').slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">
              {userName || 'SUJITH Workspace'}
            </p>
            <p className="truncate text-xs text-slate-500">
              {userEmail || 'Local Workspace Session'}
            </p>
          </div>
        </div>
        <div className="flex items-center justify-between px-4 py-3 text-xs">
          <span className="font-medium text-slate-700">Encryption</span>
          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            AES-256-GCM Server Keystore
          </span>
        </div>
        <div className="flex items-center justify-between px-4 py-3 text-xs">
          <span className="font-medium text-slate-700">Session Status</span>
          <span className="font-semibold text-slate-900">Active</span>
        </div>
      </div>

      <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <SettingsToggleRow
          title="Keep Session Signed In"
          description="Persist encrypted local session across browser reloads"
          checked={settings.sessionPersistence ?? true}
          onChange={(next) => {
            onUpdateSettings({ sessionPersistence: next });
            notifyChange(`Session persistence ${next ? 'enabled' : 'disabled'}`);
          }}
        />
        <SettingsToggleRow
          title="Require API Key Verification"
          description="Validate SUJITH AI API KEY status before external API calls"
          checked={settings.requireKeyVerification ?? true}
          onChange={(next) => {
            onUpdateSettings({ requireKeyVerification: next });
            notifyChange(`Key verification ${next ? 'enabled' : 'disabled'}`);
          }}
        />
      </div>

      {onLogout && (
        <button
          type="button"
          onClick={onLogout}
          className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100"
        >
          <LogOut className="h-4 w-4" />
          Sign Out of SUJITH AI
        </button>
      )}
    </div>
  );
}

/* ============================================================================
 * SUBPAGE: VOICE & AUDIO
 * ========================================================================== */
export function VoiceAudioSubpage({
  settings,
  onUpdateSettings,
  onNotify,
  notifyChange,
}: {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onNotify: (title: string, detail: string, kind?: 'info' | 'success' | 'error') => void;
  notifyChange: (msg: string) => void;
}) {
  return (
    <div className="space-y-6">
      <SettingsChoiceGroup
        label="Voice Selection"
        description="Choose the default SUJITH AI voice profile for audio replies"
        value={settings.voiceName || 'Kore'}
        options={[
          { id: 'Kore', label: 'Kore', subtitle: 'Balanced, clear studio voice' },
          { id: 'Puck', label: 'Puck', subtitle: 'Energetic conversational voice' },
          { id: 'Charon', label: 'Charon', subtitle: 'Deep, calm narrative voice' },
          { id: 'Fenrir', label: 'Fenrir', subtitle: 'Crisp technical presenter voice' },
          { id: 'Aoede', label: 'Aoede', subtitle: 'Warm natural assistant voice' },
        ]}
        onChange={(val) => {
          onUpdateSettings({ voiceName: val });
          notifyChange(`Voice set to ${val}`);
        }}
      />

      <SettingsChoiceGroup
        label="Speech Speed"
        value={settings.speechSpeed ?? 1.0}
        options={[
          { id: 0.75, label: '0.75x (Slow)' },
          { id: 1.0, label: '1.0x (Normal)' },
          { id: 1.25, label: '1.25x (Fast)' },
          { id: 1.5, label: '1.5x (Very Fast)' },
        ]}
        onChange={(val) => {
          onUpdateSettings({ speechSpeed: val });
          notifyChange(`Speech speed set to ${val}x`);
        }}
      />

      <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="space-y-2 p-4">
          <label htmlFor="voice-lang-select" className="block text-xs font-semibold text-slate-900">
            Voice Input &amp; Speech Language
          </label>
          <select
            id="voice-lang-select"
            value={settings.speechLang}
            onChange={(e) => {
              onUpdateSettings({ speechLang: e.target.value });
              notifyChange(`Speech language set to ${e.target.value}`);
            }}
            className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-900"
          >
            {SPEECH_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label}
              </option>
            ))}
          </select>
        </div>

        <SettingsToggleRow
          title="Auto-Speak Text-to-Speech"
          description="Automatically read assistant replies aloud"
          checked={settings.autoSpeak}
          onChange={(next) => {
            onUpdateSettings({ autoSpeak: next });
            notifyChange(`Text-to-speech ${next ? 'enabled' : 'disabled'}`);
          }}
        />

        <SettingsToggleRow
          title="Live Voice Auto-Send"
          description="Submit voice turn automatically when you pause speaking"
          checked={settings.liveVoiceAutoSend ?? true}
          onChange={(next) => {
            onUpdateSettings({ liveVoiceAutoSend: next });
            notifyChange(`Live voice auto-send ${next ? 'enabled' : 'disabled'}`);
          }}
        />
      </div>

      <SettingsChoiceGroup
        label="Microphone Input Mode"
        value={settings.microphoneGain || 'normal'}
        options={[
          { id: 'normal', label: 'Normal Sensitivity', subtitle: 'Standard noise cancellation' },
          { id: 'high', label: 'High Gain', subtitle: 'Better pickup in quiet rooms' },
          { id: 'studio', label: 'Studio Raw', subtitle: 'Uncompressed speech capture' },
        ]}
        onChange={(val) => {
          onUpdateSettings({ microphoneGain: val });
          notifyChange(`Microphone mode set to ${val}`);
        }}
      />

      <button
        type="button"
        onClick={() => {
          if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
            onNotify(
              'Voice Output Unavailable',
              'SpeechSynthesis is not supported in this browser.',
              'error'
            );
            return;
          }
          window.speechSynthesis.cancel();
          const utt = new SpeechSynthesisUtterance(
            `SUJITH AI voice ${settings.voiceName || 'Kore'} is ready.`
          );
          utt.lang = settings.speechLang || 'en-US';
          utt.rate = settings.speechSpeed ?? 1.0;
          window.speechSynthesis.speak(utt);
          onNotify('Voice Test', `Speaking sample (${settings.speechLang})`, 'info');
        }}
        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50"
      >
        <Volume2 className="h-4 w-4 text-blue-600" />
        Test Voice Output
      </button>
    </div>
  );
}

/* ============================================================================
 * SUBPAGE: IMAGE GENERATION
 * ========================================================================== */
export function ImageGenerationSubpage({
  settings,
  onUpdateSettings,
  notifyChange,
}: {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  notifyChange: (msg: string) => void;
}) {
  const imageModels = MODEL_OPTIONS.filter(
    (m) => m.modality === 'image' || m.capabilities?.imageGen
  );

  return (
    <div className="space-y-6">
      <SettingsChoiceGroup
        label="Image Quality"
        value={settings.imageQuality || 'hd'}
        options={[
          { id: 'standard', label: 'Standard', subtitle: 'Faster generation speed' },
          { id: 'hd', label: 'High Definition (HD)', subtitle: 'Crisp detail and balanced latency' },
          { id: 'ultra', label: 'Ultra Detail', subtitle: 'Maximum sharpness and prompt adherence' },
        ]}
        onChange={(val) => {
          onUpdateSettings({ imageQuality: val });
          notifyChange(`Image quality set to ${val.toUpperCase()}`);
        }}
      />

      <SettingsChoiceGroup
        label="Default Image Size / Aspect Ratio"
        value={settings.imageAspectRatio || '1:1'}
        options={[
          { id: '1:1', label: '1:1 Square', subtitle: 'Avatars, icons & social posts' },
          { id: '16:9', label: '16:9 Widescreen', subtitle: 'Banners & desktop wallpapers' },
          { id: '9:16', label: '9:16 Portrait', subtitle: 'Mobile screens & vertical media' },
          { id: '4:3', label: '4:3 Landscape', subtitle: 'Product cards & presentations' },
          { id: '3:4', label: '3:4 Editorial', subtitle: 'Posters & vertical prints' },
        ]}
        onChange={(val) => {
          onUpdateSettings({ imageAspectRatio: val });
          notifyChange(`Image aspect ratio set to ${val}`);
        }}
      />

      <SettingsChoiceGroup
        label="Visual Style Preference"
        value={settings.imageStyle || 'natural'}
        options={[
          { id: 'natural', label: 'Natural & Photorealistic' },
          { id: 'vivid', label: 'Vivid & Cinematic' },
          { id: 'minimal', label: 'Clean & Minimalist' },
        ]}
        onChange={(val) => {
          onUpdateSettings({ imageStyle: val });
          notifyChange(`Image style set to ${val}`);
        }}
      />

      <div className="space-y-2">
        <h3 className="text-xs font-semibold tracking-wide text-slate-500">
          SUJITH Image Models ({imageModels.length})
        </h3>
        <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {imageModels.map((m) => {
            const active = settings.modelPreset === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  onUpdateSettings({ modelPreset: m.id });
                  notifyChange(`Active model switched to ${m.label}`);
                }}
                className={`flex w-full items-center justify-between gap-3 p-4 text-left ${
                  active ? 'bg-blue-50/60' : 'bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <ModelBrandLogo style={m.iconStyle} className="h-5 w-5 shrink-0" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-900">{m.label}</p>
                    <p className="truncate text-xs text-slate-500">{m.description}</p>
                  </div>
                </div>
                {active && <CheckCircle2 className="h-4 w-4 shrink-0 text-blue-600" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * SUBPAGE: DATA & STORAGE
 * ========================================================================== */
export function DataStorageSubpage({
  chatCount,
  projectFilesCount,
  savedAppsCount,
  onExportWorkspace,
  onClearFiles,
  onClearChats,
  notifyChange,
}: {
  chatCount: number;
  projectFilesCount: number;
  savedAppsCount: number;
  onExportWorkspace: () => void;
  onClearFiles: () => Promise<void>;
  onClearChats: () => Promise<void>;
  notifyChange: (msg: string) => void;
}) {
  const [confirmResetChats, setConfirmResetChats] = useState(false);

  return (
    <div className="space-y-6">
      <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between px-4 py-3 text-xs">
          <span className="font-medium text-slate-700">Saved Chat Sessions</span>
          <span className="font-semibold text-slate-900 tabular-nums">{chatCount}</span>
        </div>
        <div className="flex items-center justify-between px-4 py-3 text-xs">
          <span className="font-medium text-slate-700">IndexedDB Workspace Files</span>
          <span className="font-semibold text-slate-900 tabular-nums">{projectFilesCount}</span>
        </div>
        <div className="flex items-center justify-between px-4 py-3 text-xs">
          <span className="font-medium text-slate-700">Saved Apps</span>
          <span className="font-semibold text-slate-900 tabular-nums">{savedAppsCount}</span>
        </div>
      </div>

      <div className="space-y-2.5">
        <button
          type="button"
          onClick={onExportWorkspace}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50"
        >
          <Download className="h-4 w-4 text-blue-600" />
          Export Full Workspace JSON
        </button>

        <button
          type="button"
          onClick={async () => {
            await onClearFiles();
            notifyChange('Local files cache cleared');
          }}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50"
        >
          <RefreshCw className="h-4 w-4 text-amber-600" />
          Clear GitHub &amp; Workspace Cache
        </button>
      </div>

      <div className="space-y-2.5 rounded-2xl border border-rose-200 bg-rose-50/60 p-4">
        <p className="text-xs font-semibold text-rose-800">Delete All Chat History</p>
        <p className="text-xs text-rose-700/90">
          Permanently remove all saved chat conversations and reset your active workspace.
        </p>
        <button
          type="button"
          onClick={async () => {
            if (!confirmResetChats) {
              setConfirmResetChats(true);
              return;
            }
            await onClearChats();
            setConfirmResetChats(false);
            notifyChange('All chat sessions deleted');
          }}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-700"
        >
          <Trash2 className="h-4 w-4" />
          {confirmResetChats ? 'Tap Again to Permanently Delete' : 'Clear All Chat History'}
        </button>
      </div>
    </div>
  );
}

/* ============================================================================
 * SUBPAGE: ABOUT SUJITH AI
 * ========================================================================== */
export function AboutSujithSubpage() {
  return (
    <div className="space-y-6">
      <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center gap-3.5 p-4">
          <SujithBadgeLogo size={48} />
          <div>
            <h3 className="text-base font-bold text-slate-900">SUJITH AI</h3>
            <p className="text-xs font-medium text-blue-600">
              Version 3.5.0 · Smarter · Faster · More Powerful
            </p>
          </div>
        </div>
        <div className="p-4 text-xs leading-relaxed text-slate-600">
          SUJITH AI is a production-grade AI workspace &amp; autonomous engineering suite supporting multi-model chat, real image and video generation, web search grounding, native Android &amp; web builds, and encrypted API key management.
        </div>
        <div className="flex items-center justify-between px-4 py-3 text-xs">
          <span className="font-medium text-slate-700">Available SUJITH Models</span>
          <span className="font-semibold text-slate-900 tabular-nums">{MODEL_OPTIONS.length}</span>
        </div>
        <div className="flex items-center justify-between px-4 py-3 text-xs">
          <span className="font-medium text-slate-700">Native Build Engines</span>
          <span className="font-semibold text-slate-900 tabular-nums">2</span>
        </div>
        <div className="flex items-center justify-between px-4 py-3 text-xs">
          <span className="font-medium text-slate-700">Inference Mode</span>
          <span className="font-semibold text-emerald-700">100% Real Backend</span>
        </div>
        <div className="flex items-center justify-between px-4 py-3 text-xs">
          <span className="font-medium text-slate-700">Keystore Encryption</span>
          <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
            <KeyRound className="h-3.5 w-3.5 text-blue-600" />
            AES-256-GCM
          </span>
        </div>
      </div>
    </div>
  );
}
