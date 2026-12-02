import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BarChart2,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleDollarSign,
  Copy,
  Database,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Menu,
  MoreVertical,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import { MODEL_OPTIONS } from '../types';
import type {
  GeneratedMedia,
  SujithApiKeyPublic,
  SujithModelRuntimeInfo,
  SujithProjectRecord,
  SujithRequestLog,
  SujithUpstreamProvider,
} from '../types';

function formatShortDate(ts: number): string {
  return new Date(ts).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function ApiKeysPlatform({
  onOpenDrawer,
}: {
  onOpenDrawer: () => void;
  onBack?: () => void;
}) {
  const [keys, setKeys] = useState<SujithApiKeyPublic[]>([]);
  const [projects, setProjects] = useState<SujithProjectRecord[]>([]);
  const [models, setModels] = useState<SujithModelRuntimeInfo[]>([]);
  const [logs, setLogs] = useState<SujithRequestLog[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedProjectId, setSelectedProjectId] = useState<string>('all');
  const [groupBy, setGroupBy] = useState<'api-key' | 'project'>('api-key');

  // Plaintext keys created/regenerated during THIS tab session only (never stored on disk)
  const [sessionSecrets, setSessionSecrets] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; kind: 'ok' | 'err' } | null>(null);

  // Create key modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyProjectId, setNewKeyProjectId] = useState('proj-default');
  const [creatingNewProject, setCreatingNewProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newKeyRateLimit, setNewKeyRateLimit] = useState(60);
  const [newKeyMonthlyLimit, setNewKeyMonthlyLimit] = useState(10000);
  const [newKeyExpiry, setNewKeyExpiry] = useState<'never' | '7' | '30' | '90' | '365'>('never');
  const [newKeyBillingTier, setNewKeyBillingTier] = useState('Free tier');
  const [creatingKey, setCreatingKey] = useState(false);

  // One-time revealed key modal
  const [revealedKey, setRevealedKey] = useState<{
    record: SujithApiKeyPublic;
    plaintext: string;
    isRegenerated?: boolean;
  } | null>(null);
  const [revealedVisible, setRevealedVisible] = useState(true);

  // Copy notice modal for older keys whose plaintext was not created in this session
  const [hashedKeyNotice, setHashedKeyNotice] = useState<SujithApiKeyPublic | null>(null);

  // Rename modal
  const [renameTarget, setRenameTarget] = useState<{ id: string; name: string } | null>(null);

  // Billing / Rate Limits modal ($ icon)
  const [limitsTarget, setLimitsTarget] = useState<{
    key: SujithApiKeyPublic;
    rateLimitPerMin: number;
    monthlyLimit: number;
    billingTier: string;
    expiresInDays: 'keep' | 'never' | '30' | '90' | '365';
  } | null>(null);

  // Usage & Test Key modal (BarChart icon)
  const [usageKeyTarget, setUsageKeyTarget] = useState<SujithApiKeyPublic | null>(null);
  const [verifyInput, setVerifyInput] = useState('');
  const [verifyResult, setVerifyResult] = useState<{
    ok: boolean;
    message: string;
    rateRemaining?: number;
  } | null>(null);
  const [verifying, setVerifying] = useState(false);

  // Model Management & Logs modal (Database icon)
  const [platformOpen, setPlatformOpen] = useState(false);
  const [platformTab, setPlatformTab] = useState<'models' | 'logs'>('models');
  const [logFilterKeyId, setLogFilterKeyId] = useState<string>('all');
  const [editingModelId, setEditingModelId] = useState<string | null>(null);
  const [editModelForm, setEditModelForm] = useState<{
    provider: SujithUpstreamProvider;
    customEndpointUrl: string;
    systemInstruction: string;
  } | null>(null);
  const [testingModelId, setTestingModelId] = useState<string | null>(null);
  const [modelTestResults, setModelTestResults] = useState<
    Record<
      string,
      {
        ok: boolean;
        latencyMs?: number;
        text?: string;
        media?: GeneratedMedia[];
        error?: string;
      }
    >
  >({});

  // Docs & API Testing Playground modal (FileText icon)
  const [docsOpen, setDocsOpen] = useState(false);
  const [docsTab, setDocsTab] = useState<'playground' | 'docs'>('playground');
  const [pgApiKey, setPgApiKey] = useState('');
  const [pgEndpoint, setPgEndpoint] = useState<
    'models' | 'chat' | 'images' | 'videos' | 'audio'
  >('chat');
  const [pgModel, setPgModel] = useState('SUJITH-1-ASTRA');
  const [pgPrompt, setPgPrompt] = useState('Explain what SUJITH-1-ASTRA does in 2 concise sentences.');
  const [pgRunning, setPgRunning] = useState(false);
  const [pgOutput, setPgOutput] = useState<{
    status: number;
    jsonText: string;
    media?: GeneratedMedia[];
  } | null>(null);

  const showNotice = useCallback((msg: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ msg, kind });
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  const fetchAll = useCallback(async () => {
    try {
      const [keysResp, modelsResp, logsResp] = await Promise.all([
        fetch('/api/keys'),
        fetch('/api/platform/models'),
        fetch('/api/platform/logs?limit=120'),
      ]);
      if (keysResp.ok) {
        const kd = (await keysResp.json()) as {
          keys?: SujithApiKeyPublic[];
          projects?: SujithProjectRecord[];
        };
        if (Array.isArray(kd.keys)) setKeys(kd.keys);
        if (Array.isArray(kd.projects)) {
          setProjects(kd.projects);
          if (kd.projects.length > 0 && !kd.projects.some((p) => p.id === newKeyProjectId)) {
            setNewKeyProjectId(kd.projects[0].id);
          }
        }
      }
      if (modelsResp.ok) {
        const md = (await modelsResp.json()) as { models?: SujithModelRuntimeInfo[] };
        if (Array.isArray(md.models)) setModels(md.models);
      }
      if (logsResp.ok) {
        const ld = (await logsResp.json()) as { logs?: SujithRequestLog[] };
        if (Array.isArray(ld.logs)) setLogs(ld.logs);
      }
    } catch {
      // ignore transient network failure
    } finally {
      setLoading(false);
    }
  }, [newKeyProjectId]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const filteredKeys = useMemo(() => {
    if (selectedProjectId === 'all') return keys;
    return keys.filter((k) => k.projectId === selectedProjectId);
  }, [keys, selectedProjectId]);

  const groupedByProject = useMemo(() => {
    const map = new Map<string, { projectName: string; projectNumber: string; items: SujithApiKeyPublic[] }>();
    for (const k of filteredKeys) {
      const existing = map.get(k.projectId);
      if (existing) {
        existing.items.push(k);
      } else {
        map.set(k.projectId, {
          projectName: k.projectName,
          projectNumber: k.projectNumber,
          items: [k],
        });
      }
    }
    return Array.from(map.entries());
  }, [filteredKeys]);

  const handleCopyKey = async (k: SujithApiKeyPublic) => {
    const secret = sessionSecrets[k.id];
    if (secret) {
      try {
        await navigator.clipboard.writeText(secret);
        setCopiedId(k.id);
        showNotice(`Copied key ...${k.keySuffix}`);
        window.setTimeout(() => setCopiedId(null), 1600);
        return;
      } catch {
        showNotice('Clipboard unavailable', 'err');
        return;
      }
    }
    setHashedKeyNotice(k);
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingKey) return;
    setCreatingKey(true);
    try {
      let targetProjectId = newKeyProjectId;
      if (creatingNewProject && newProjectName.trim()) {
        const pResp = await fetch('/api/projects', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: newProjectName.trim(), billingTier: newKeyBillingTier }),
        });
        const pData = (await pResp.json()) as { project?: SujithProjectRecord; error?: string };
        if (!pResp.ok || !pData.project) {
          throw new Error(pData.error || 'Failed to create project');
        }
        targetProjectId = pData.project.id;
      }

      const resp = await fetch('/api/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newKeyName.trim() || undefined,
          projectId: targetProjectId,
          rateLimitPerMin: Number(newKeyRateLimit) || 60,
          monthlyLimit: Number(newKeyMonthlyLimit) || 0,
          expiresInDays: newKeyExpiry === 'never' ? null : Number(newKeyExpiry),
          billingTier: newKeyBillingTier,
        }),
      });
      const data = (await resp.json()) as {
        key?: SujithApiKeyPublic;
        plaintextKey?: string;
        error?: string;
      };
      if (!resp.ok || !data.key || !data.plaintextKey) {
        throw new Error(data.error || 'Failed to create API key');
      }

      const createdKey = data.key;
      const plaintext = data.plaintextKey;
      setSessionSecrets((prev) => ({ ...prev, [createdKey.id]: plaintext }));
      setPgApiKey(plaintext);
      setVerifyInput(plaintext);
      setCreateOpen(false);
      setNewKeyName('');
      setNewProjectName('');
      setCreatingNewProject(false);
      setRevealedVisible(true);
      setRevealedKey({ record: createdKey, plaintext, isRegenerated: false });
      await fetchAll();
    } catch (err: unknown) {
      showNotice(err instanceof Error ? err.message : 'Create failed', 'err');
    } finally {
      setCreatingKey(false);
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameTarget.name.trim()) return;
    try {
      const resp = await fetch(`/api/keys/${encodeURIComponent(renameTarget.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: renameTarget.name.trim() }),
      });
      if (!resp.ok) throw new Error('Rename failed');
      setRenameTarget(null);
      showNotice('API key renamed');
      await fetchAll();
    } catch (err: unknown) {
      showNotice(err instanceof Error ? err.message : 'Rename failed', 'err');
    }
  };

  const handleLimitsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!limitsTarget) return;
    try {
      const payload: Record<string, unknown> = {
        rateLimitPerMin: Number(limitsTarget.rateLimitPerMin) || 60,
        monthlyLimit: Math.max(0, Number(limitsTarget.monthlyLimit) || 0),
        billingTier: limitsTarget.billingTier,
      };
      if (limitsTarget.expiresInDays !== 'keep') {
        payload.expiresInDays =
          limitsTarget.expiresInDays === 'never' ? null : Number(limitsTarget.expiresInDays);
      }
      const resp = await fetch(`/api/keys/${encodeURIComponent(limitsTarget.key.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!resp.ok) throw new Error('Failed to update limits');
      setLimitsTarget(null);
      showNotice('Rate limits & billing tier updated');
      await fetchAll();
    } catch (err: unknown) {
      showNotice(err instanceof Error ? err.message : 'Update failed', 'err');
    }
  };

  const handleRegenerateKey = async (k: SujithApiKeyPublic) => {
    setOpenMenuId(null);
    setHashedKeyNotice(null);
    try {
      const resp = await fetch(`/api/keys/${encodeURIComponent(k.id)}/regenerate`, {
        method: 'POST',
      });
      const data = (await resp.json()) as {
        key?: SujithApiKeyPublic;
        plaintextKey?: string;
        error?: string;
      };
      if (!resp.ok || !data.key || !data.plaintextKey) {
        throw new Error(data.error || 'Failed to regenerate key');
      }
      const regenerated = data.key;
      const plaintext = data.plaintextKey;
      setSessionSecrets((prev) => ({ ...prev, [regenerated.id]: plaintext }));
      setPgApiKey(plaintext);
      setVerifyInput(plaintext);
      setRevealedVisible(true);
      setRevealedKey({ record: regenerated, plaintext, isRegenerated: true });
      await fetchAll();
    } catch (err: unknown) {
      showNotice(err instanceof Error ? err.message : 'Regenerate failed', 'err');
    }
  };

  const handleToggleRevoke = async (k: SujithApiKeyPublic) => {
    setOpenMenuId(null);
    try {
      const resp = await fetch(`/api/keys/${encodeURIComponent(k.id)}/revoke`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revoked: !k.revoked }),
      });
      if (!resp.ok) throw new Error('Failed to update key state');
      showNotice(!k.revoked ? 'API key revoked' : 'API key reactivated');
      await fetchAll();
    } catch (err: unknown) {
      showNotice(err instanceof Error ? err.message : 'Action failed', 'err');
    }
  };

  const handleDeleteKey = async (k: SujithApiKeyPublic) => {
    setOpenMenuId(null);
    try {
      const resp = await fetch(`/api/keys/${encodeURIComponent(k.id)}`, {
        method: 'DELETE',
      });
      if (!resp.ok) throw new Error('Delete failed');
      setSessionSecrets((prev) => {
        const next = { ...prev };
        delete next[k.id];
        return next;
      });
      showNotice(`Deleted ...${k.keySuffix}`);
      await fetchAll();
    } catch (err: unknown) {
      showNotice(err instanceof Error ? err.message : 'Delete failed', 'err');
    }
  };

  const handleVerifyKey = async (candidateKey?: string) => {
    const raw = (candidateKey ?? verifyInput).trim();
    if (!raw) {
      setVerifyResult({ ok: false, message: 'Paste a sk-sujith-... API key to verify.' });
      return;
    }
    setVerifying(true);
    setVerifyResult(null);
    try {
      const resp = await fetch('/api/keys/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${raw}`,
        },
        body: JSON.stringify({ apiKey: raw }),
      });
      const data = (await resp.json()) as {
        valid?: boolean;
        key?: SujithApiKeyPublic;
        rateRemaining?: number;
        error?: string;
      };
      if (resp.ok && data.valid && data.key) {
        setVerifyResult({
          ok: true,
          message: `Authenticated (${data.key.name} · ...${data.key.keySuffix})`,
          rateRemaining: data.rateRemaining,
        });
      } else {
        setVerifyResult({
          ok: false,
          message: data.error || `Rejected (${resp.status})`,
        });
      }
    } catch {
      setVerifyResult({ ok: false, message: 'Network error verifying key.' });
    } finally {
      setVerifying(false);
    }
  };

  const handleToggleModel = async (m: SujithModelRuntimeInfo) => {
    try {
      const resp = await fetch(`/api/platform/models/${encodeURIComponent(m.modelId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !m.enabled }),
      });
      if (!resp.ok) throw new Error('Failed to toggle model');
      showNotice(`${m.modelId} ${!m.enabled ? 'enabled' : 'disabled'}`);
      await fetchAll();
    } catch (err: unknown) {
      showNotice(err instanceof Error ? err.message : 'Toggle failed', 'err');
    }
  };

  const handleSaveModelConfig = async (modelId: string) => {
    if (!editModelForm) return;
    try {
      const resp = await fetch(`/api/platform/models/${encodeURIComponent(modelId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editModelForm),
      });
      const data = (await resp.json()) as { error?: string };
      if (!resp.ok) throw new Error(data.error || 'Save failed');
      setEditingModelId(null);
      setEditModelForm(null);
      showNotice(`Saved config for ${modelId}`);
      await fetchAll();
    } catch (err: unknown) {
      showNotice(err instanceof Error ? err.message : 'Save failed', 'err');
    }
  };

  const handleTestModel = async (modelId: string) => {
    setTestingModelId(modelId);
    try {
      const resp = await fetch(`/api/platform/models/${encodeURIComponent(modelId)}/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        latencyMs?: number;
        text?: string;
        media?: GeneratedMedia[];
        error?: string;
      };
      setModelTestResults((prev) => ({
        ...prev,
        [modelId]: {
          ok: Boolean(data.ok),
          latencyMs: data.latencyMs,
          text: data.text,
          media: data.media,
          error: data.error,
        },
      }));
      await fetchAll();
    } catch (err: unknown) {
      setModelTestResults((prev) => ({
        ...prev,
        [modelId]: {
          ok: false,
          error: err instanceof Error ? err.message : 'Test request failed',
        },
      }));
    } finally {
      setTestingModelId(null);
    }
  };

  const runPlayground = async (e: React.FormEvent) => {
    e.preventDefault();
    const bearer = pgApiKey.trim();
    if (!bearer) {
      showNotice('Enter a sk-sujith-... API key first', 'err');
      return;
    }
    setPgRunning(true);
    setPgOutput(null);
    try {
      let url = '/api/v1/models';
      let init: RequestInit = {
        method: 'GET',
        headers: { Authorization: `Bearer ${bearer}` },
      };

      if (pgEndpoint !== 'models') {
        url =
          pgEndpoint === 'chat'
            ? '/api/v1/chat/completions'
            : pgEndpoint === 'images'
            ? '/api/v1/images/generations'
            : pgEndpoint === 'videos'
            ? '/api/v1/videos/generations'
            : '/api/v1/audio/generations';

        const payload =
          pgEndpoint === 'chat'
            ? {
                model: pgModel,
                messages: [{ role: 'user', content: pgPrompt }],
                stream: false,
              }
            : {
                model: pgModel,
                prompt: pgPrompt,
              };

        init = {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${bearer}`,
          },
          body: JSON.stringify(payload),
        };
      }

      const resp = await fetch(url, init);
      const data = (await resp.json()) as Record<string, unknown>;
      const media: GeneratedMedia[] = [];

      // Collect media from either chat completion or dedicated generation endpoints
      const choices = data.choices as Array<{ message?: { media?: GeneratedMedia[] } }> | undefined;
      if (choices?.[0]?.message?.media) {
        media.push(...choices[0].message.media);
      }
      const dataItems = data.data as Array<{ mime_type?: string; data_url?: string }> | undefined;
      if (Array.isArray(dataItems)) {
        for (const item of dataItems) {
          if (item.data_url && item.mime_type) {
            const kind = item.mime_type.startsWith('image/')
              ? 'image'
              : item.mime_type.startsWith('video/')
              ? 'video'
              : 'audio';
            media.push({ kind, mimeType: item.mime_type, dataUrl: item.data_url });
          }
        }
      }

      // Redact multi-KB base64 inside displayed JSON preview so UI stays crisp
      const displayJson = JSON.stringify(
        data,
        (key, value) =>
          (key === 'dataUrl' || key === 'data_url') && typeof value === 'string' && value.length > 140
            ? `${value.slice(0, 72)}... (${Math.round(value.length / 1024)} KB data URL)`
            : value,
        2
      );

      setPgOutput({ status: resp.status, jsonText: displayJson, media });
      await fetchAll();
    } catch (err: unknown) {
      setPgOutput({
        status: 0,
        jsonText: err instanceof Error ? err.message : 'Playground request failed',
      });
    } finally {
      setPgRunning(false);
    }
  };

  const renderKeyCard = (k: SujithApiKeyPublic) => {
    const isMenuOpen = openMenuId === k.id;
    const isExpired = k.expiresAt !== null && k.expiresAt < Date.now();
    return (
      <div
        key={k.id}
        className="rounded-[18px] border border-[#E5E7EB] bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-medium text-[#1A73E8] dark:text-blue-400">
                ...{k.keySuffix}
              </span>
              {k.revoked && (
                <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-[10.5px] font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                  Revoked
                </span>
              )}
              {!k.revoked && isExpired && (
                <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[10.5px] font-medium text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                  Expired
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-[14px] text-[#5F6368] dark:text-slate-400">
              {k.name}
            </p>
          </div>

          <div className="relative flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={() => void handleCopyKey(k)}
              title="Copy API key"
              aria-label={`Copy ${k.name}`}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[#444746] hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {copiedId === k.id ? (
                <Check className="h-[17px] w-[17px] text-emerald-600" strokeWidth={2} />
              ) : (
                <Copy className="h-[17px] w-[17px]" strokeWidth={1.8} />
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                setLimitsTarget({
                  key: k,
                  rateLimitPerMin: k.rateLimitPerMin,
                  monthlyLimit: k.monthlyLimit,
                  billingTier: k.billingTier,
                  expiresInDays: 'keep',
                })
              }
              title="Billing tier, rate limits & expiry"
              aria-label={`Billing and limits for ${k.name}`}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[#444746] hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <CircleDollarSign className="h-[17px] w-[17px]" strokeWidth={1.8} />
            </button>

            <button
              type="button"
              onClick={() => {
                setUsageKeyTarget(k);
                setVerifyResult(null);
                if (sessionSecrets[k.id]) setVerifyInput(sessionSecrets[k.id]);
              }}
              title="Usage analytics & live key verification"
              aria-label={`Usage for ${k.name}`}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[#444746] hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <BarChart2 className="h-[17px] w-[17px]" strokeWidth={1.8} />
            </button>

            <button
              type="button"
              onClick={() => {
                setLogFilterKeyId(k.id);
                setPlatformTab('models');
                setPlatformOpen(true);
                void fetchAll();
              }}
              title="14-Model Management & Request Logs"
              aria-label={`Models and logs for ${k.name}`}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[#444746] hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Database className="h-[17px] w-[17px]" strokeWidth={1.8} />
            </button>

            <button
              type="button"
              onClick={() => setOpenMenuId(isMenuOpen ? null : k.id)}
              title="More key actions"
              aria-label={`More actions for ${k.name}`}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[#444746] hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <MoreVertical className="h-[17px] w-[17px]" strokeWidth={1.8} />
            </button>

            {isMenuOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setOpenMenuId(null)} />
                <div className="absolute right-0 top-[calc(100%+4px)] z-40 w-52 rounded-2xl border border-[#E5E7EB] bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuId(null);
                      setRenameTarget({ id: k.id, name: k.name });
                    }}
                    className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13px] text-[#1F1F1F] hover:bg-slate-100 dark:text-white dark:hover:bg-slate-800"
                  >
                    <Edit3 className="h-3.5 w-3.5 text-[#5F6368]" />
                    Rename key
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuId(null);
                      if (sessionSecrets[k.id]) setPgApiKey(sessionSecrets[k.id]);
                      setDocsTab('playground');
                      setDocsOpen(true);
                    }}
                    className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13px] text-[#1F1F1F] hover:bg-slate-100 dark:text-white dark:hover:bg-slate-800"
                  >
                    <Play className="h-3.5 w-3.5 text-[#1A73E8]" />
                    Test in API Playground
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRegenerateKey(k)}
                    className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13px] text-[#1F1F1F] hover:bg-slate-100 dark:text-white dark:hover:bg-slate-800"
                  >
                    <RefreshCw className="h-3.5 w-3.5 text-[#5F6368]" />
                    Regenerate key
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleRevoke(k)}
                    className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13px] text-[#1F1F1F] hover:bg-slate-100 dark:text-white dark:hover:bg-slate-800"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-[#5F6368]" />
                    {k.revoked ? 'Reactivate key' : 'Revoke key'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteKey(k)}
                    className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13px] font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete key
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="my-3.5 border-t border-[#E8EAED] dark:border-slate-800" />

        <div className="space-y-2.5 text-[13.5px]">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[#5F6368] dark:text-slate-400">Project</span>
            <button
              type="button"
              onClick={() =>
                setSelectedProjectId((prev) => (prev === k.projectId ? 'all' : k.projectId))
              }
              className="truncate text-right text-[#1A73E8] hover:underline dark:text-blue-400"
            >
              {k.projectName}
            </button>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[#5F6368] dark:text-slate-400">Project ID</span>
            <span className="truncate text-right text-[#1F1F1F] dark:text-slate-200">
              {k.projectNumber}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[#5F6368] dark:text-slate-400">Created</span>
            <span className="text-right tabular-nums text-[#1F1F1F] dark:text-slate-200">
              {formatShortDate(k.createdAt)}
            </span>
          </div>
          <div className="flex items-start justify-between gap-3">
            <span className="text-[#5F6368] dark:text-slate-400">Billing tier</span>
            <div className="text-right">
              <button
                type="button"
                onClick={() =>
                  setLimitsTarget({
                    key: k,
                    rateLimitPerMin: k.rateLimitPerMin,
                    monthlyLimit: k.monthlyLimit,
                    billingTier: k.billingTier,
                    expiresInDays: 'keep',
                  })
                }
                className="block w-full text-right text-[#1A73E8] hover:underline dark:text-blue-400"
              >
                {k.billingTier === 'Free tier' ? 'Set up billing' : 'Manage billing'}
              </button>
              <span className="block text-[12.5px] text-[#5F6368] dark:text-slate-400">
                {k.billingTier}
                {k.usageCount > 0 ? ` · ${k.usageCount} reqs` : ''}
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-white text-[#1F1F1F] dark:bg-slate-950 dark:text-slate-100">
      {/* Top Hamburger Bar matching screenshot */}
      <div className="shrink-0 px-4 pb-2 pt-[max(14px,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={onOpenDrawer}
          aria-label="Open navigation drawer"
          className="flex h-10 w-10 items-center justify-center rounded-[12px] border border-[#E2E4E9] bg-white text-[#444746] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <Menu className="h-[18px] w-[18px]" strokeWidth={1.9} />
        </button>
      </div>

      {/* Title Row: "API Keys" + Doc icon + "Create API key" outlined pill */}
      <div className="mx-auto flex w-full max-w-4xl shrink-0 items-center justify-between gap-2 px-4 pb-3 pt-1">
        <h1 className="text-[24px] font-normal tracking-[-0.015em] text-[#1F1F1F] dark:text-white">
          API Keys
        </h1>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setDocsTab('playground');
              setDocsOpen(true);
            }}
            title="SUJITH API Docs & Live Playground"
            aria-label="Open SUJITH API Docs and Playground"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#444746] hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <FileText className="h-[19px] w-[19px]" strokeWidth={1.8} />
          </button>

          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex h-9 items-center justify-center rounded-full border border-[#DADCE0] bg-white px-4 text-[13.5px] font-medium text-[#1F1F1F] transition-colors hover:bg-slate-50 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
          >
            Create API key
          </button>
        </div>
      </div>

      {/* Full-width Project Filter Select */}
      <div className="mx-auto w-full max-w-4xl shrink-0 px-4 pb-3.5">
        <div className="relative">
          <select
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            aria-label="Filter by project"
            className="h-[48px] w-full appearance-none rounded-[12px] border border-[#C7C9CE] bg-white pl-4 pr-10 text-[15px] font-normal text-[#1F1F1F] focus:border-[#1A73E8] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            <option value="all">All projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#444746] dark:text-slate-400"
            strokeWidth={1.8}
          />
        </div>
      </div>

      {/* Group by row */}
      <div className="mx-auto flex w-full max-w-4xl shrink-0 items-center justify-between gap-2 px-4 pb-4">
        <div className="flex items-center gap-2">
          <span className="mr-0.5 text-[13.5px] text-[#444746] dark:text-slate-400">
            Group by
          </span>
          <button
            type="button"
            onClick={() => setGroupBy('api-key')}
            className={`inline-flex h-[34px] items-center gap-2 rounded-full border px-3.5 text-[13px] transition-colors ${
              groupBy === 'api-key'
                ? 'border-[#DADCE0] bg-white font-medium text-[#1F1F1F] dark:border-slate-600 dark:bg-slate-800 dark:text-white'
                : 'border-[#DADCE0] bg-white font-normal text-[#444746] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {groupBy === 'api-key' && (
              <span className="h-1.5 w-1.5 rounded-full bg-[#1F1F1F] dark:bg-white" />
            )}
            <span>API Key</span>
          </button>

          <button
            type="button"
            onClick={() => setGroupBy('project')}
            className={`inline-flex h-[34px] items-center gap-2 rounded-full border px-3.5 text-[13px] transition-colors ${
              groupBy === 'project'
                ? 'border-[#DADCE0] bg-white font-medium text-[#1F1F1F] dark:border-slate-600 dark:bg-slate-800 dark:text-white'
                : 'border-[#DADCE0] bg-white font-normal text-[#444746] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {groupBy === 'project' && (
              <span className="h-1.5 w-1.5 rounded-full bg-[#1F1F1F] dark:bg-white" />
            )}
            <span>Project</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setLogFilterKeyId('all');
            setPlatformTab('models');
            setPlatformOpen(true);
            void fetchAll();
          }}
          className="inline-flex h-[32px] items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white px-3 text-[12px] font-medium text-[#444746] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
        >
          <Sliders className="h-3.5 w-3.5" />
          <span>{models.length || MODEL_OPTIONS.length} Models</span>
        </button>
      </div>

      {/* Inline Toast */}
      {toast && (
        <div
          role="status"
          className={`fixed left-1/2 top-16 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2 text-xs font-medium shadow-lg ${
            toast.kind === 'err' ? 'bg-rose-600 text-white' : 'bg-[#1F1F1F] text-white'
          }`}
        >
          {toast.kind === 'err' ? (
            <AlertCircle className="h-3.5 w-3.5" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
          )}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Key Cards List */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8">
        <div className="mx-auto w-full max-w-4xl space-y-3.5">
          {loading ? (
            <div className="rounded-[18px] border border-[#E5E7EB] bg-white p-8 text-center text-sm text-[#5F6368] dark:border-slate-800 dark:bg-slate-900">
              Loading API keys...
            </div>
          ) : filteredKeys.length === 0 ? (
            <div className="rounded-[18px] border border-[#E5E7EB] bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-blue-50 text-[#1A73E8] dark:bg-blue-950/60 dark:text-blue-400">
                <KeyRound className="h-5 w-5" />
              </div>
              <p className="mt-3 text-[15px] font-medium text-[#1F1F1F] dark:text-white">
                No SUJITH API keys created yet
              </p>
              <p className="mt-1 text-[13px] text-[#5F6368] dark:text-slate-400">
                Generate a cryptographically secure sk-sujith key to access all {models.length || MODEL_OPTIONS.length} custom models via /api/v1.
              </p>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-full border border-[#DADCE0] bg-white px-4 text-[13.5px] font-medium text-[#1F1F1F] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <Plus className="h-4 w-4" />
                Create API key
              </button>
            </div>
          ) : groupBy === 'api-key' ? (
            filteredKeys.map((k) => renderKeyCard(k))
          ) : (
            groupedByProject.map(([projId, group]) => (
              <div key={projId} className="space-y-2.5">
                <div className="flex items-center justify-between px-1 pt-1">
                  <div>
                    <h2 className="text-[14px] font-medium text-[#1F1F1F] dark:text-white">
                      {group.projectName}
                    </h2>
                    <p className="text-[12px] text-[#5F6368] dark:text-slate-400">
                      {group.projectNumber} · {group.items.length} key
                      {group.items.length === 1 ? '' : 's'}
                    </p>
                  </div>
                </div>
                {group.items.map((k) => renderKeyCard(k))}
              </div>
            ))
          )}
        </div>
      </div>

      {/* MODAL 1: CREATE API KEY */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="fixed inset-0" onClick={() => setCreateOpen(false)} />
          <form
            onSubmit={handleCreateKey}
            className="relative z-10 max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-[#E5E7EB] bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#1F1F1F] dark:text-white">
                Create SUJITH API key
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#5F6368] hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="mb-1 block font-medium text-[#444746] dark:text-slate-300">
                  Key name
                </label>
                <input
                  type="text"
                  value={newKeyName}
                  onChange={(e) => setNewKeyName(e.target.value)}
                  placeholder={`SUJITH API Key ${keys.length + 1}`}
                  className="h-10 w-full rounded-xl border border-[#DADCE0] bg-white px-3 text-sm text-[#1F1F1F] focus:border-[#1A73E8] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="font-medium text-[#444746] dark:text-slate-300">Project</label>
                  <button
                    type="button"
                    onClick={() => setCreatingNewProject((v) => !v)}
                    className="text-[11.5px] font-medium text-[#1A73E8] hover:underline"
                  >
                    {creatingNewProject ? 'Use existing project' : '+ Create new project'}
                  </button>
                </div>
                {creatingNewProject ? (
                  <input
                    type="text"
                    required
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    placeholder="My Production AI App"
                    className="h-10 w-full rounded-xl border border-[#DADCE0] bg-white px-3 text-sm text-[#1F1F1F] focus:border-[#1A73E8] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                ) : (
                  <select
                    value={newKeyProjectId}
                    onChange={(e) => setNewKeyProjectId(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[#DADCE0] bg-white px-3 text-sm text-[#1F1F1F] focus:border-[#1A73E8] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.projectNumber})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-[#444746] dark:text-slate-300">
                    Rate limit (req / min)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={5000}
                    value={newKeyRateLimit}
                    onChange={(e) => setNewKeyRateLimit(Number(e.target.value))}
                    className="h-10 w-full rounded-xl border border-[#DADCE0] bg-white px-3 text-sm text-[#1F1F1F] focus:border-[#1A73E8] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[#444746] dark:text-slate-300">
                    Monthly cap (0 = unlim)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={newKeyMonthlyLimit}
                    onChange={(e) => setNewKeyMonthlyLimit(Number(e.target.value))}
                    className="h-10 w-full rounded-xl border border-[#DADCE0] bg-white px-3 text-sm text-[#1F1F1F] focus:border-[#1A73E8] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-[#444746] dark:text-slate-300">
                    Expiration
                  </label>
                  <select
                    value={newKeyExpiry}
                    onChange={(e) =>
                      setNewKeyExpiry(e.target.value as 'never' | '7' | '30' | '90' | '365')
                    }
                    className="h-10 w-full rounded-xl border border-[#DADCE0] bg-white px-3 text-sm text-[#1F1F1F] focus:border-[#1A73E8] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="never">Never expires</option>
                    <option value="7">7 days</option>
                    <option value="30">30 days</option>
                    <option value="90">90 days</option>
                    <option value="365">1 year</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[#444746] dark:text-slate-300">
                    Billing tier
                  </label>
                  <select
                    value={newKeyBillingTier}
                    onChange={(e) => setNewKeyBillingTier(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[#DADCE0] bg-white px-3 text-sm text-[#1F1F1F] focus:border-[#1A73E8] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="Free tier">Free tier</option>
                    <option value="Pay-as-you-go">Pay-as-you-go</option>
                    <option value="Enterprise">Enterprise</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="h-10 rounded-full px-4 text-xs font-medium text-[#5F6368] hover:bg-slate-100 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingKey}
                className="h-10 rounded-full bg-[#1A73E8] px-5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {creatingKey ? 'Generating...' : 'Create API key'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 2: ONE-TIME PLAINTEXT KEY REVEAL */}
      {revealedKey && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
          <div className="relative z-10 w-full max-w-md rounded-3xl border border-[#E5E7EB] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                <h3 className="text-base font-semibold text-[#1F1F1F]">
                  {revealedKey.isRegenerated ? 'Key regenerated' : 'API key created'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRevealedKey(null)}
                aria-label="Close"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#5F6368] hover:bg-slate-100 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-[#5F6368]">
              Copy and store this cryptographic key now. Only a SHA-256 hash is saved on the server—for
              security, the plaintext secret will not be recoverable after you close this session.
            </p>

            <div className="mt-4 flex items-center gap-2 rounded-2xl border border-[#DADCE0] bg-[#F8F9FA] p-3">
              <code className="min-w-0 flex-1 truncate font-mono text-xs text-[#1F1F1F] select-all">
                {revealedVisible ? revealedKey.plaintext : '•'.repeat(32)}
              </code>
              <button
                type="button"
                onClick={() => setRevealedVisible((v) => !v)}
                aria-label="Toggle visibility"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#5F6368] hover:bg-slate-200 transition-colors"
              >
                {revealedVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(revealedKey.plaintext);
                  showNotice('Copied API key to clipboard');
                }}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[#1A73E8] px-3.5 text-xs font-medium text-white hover:bg-blue-700 transition-colors"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy
              </button>
            </div>

            <div className="mt-5 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  setPgApiKey(revealedKey.plaintext);
                  setRevealedKey(null);
                  setDocsTab('playground');
                  setDocsOpen(true);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#DADCE0] bg-white px-4 text-xs font-medium text-[#1A73E8] hover:bg-blue-50 transition-colors"
              >
                <Play className="h-3.5 w-3.5" />
                Test in Playground
              </button>
              <button
                type="button"
                onClick={() => setRevealedKey(null)}
                className="h-9 rounded-full bg-[#1F1F1F] px-6 text-xs font-medium text-white hover:bg-black transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: HASHED KEY NOTICE (for pre-existing keys without session plaintext) */}
      {hashedKeyNotice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="fixed inset-0" onClick={() => setHashedKeyNotice(null)} />
          <div className="relative z-10 w-full max-w-sm rounded-3xl border border-[#E5E7EB] bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <h3 className="text-base font-semibold text-[#1F1F1F] dark:text-white">
              Hashed Secret Protection
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-[#5F6368] dark:text-slate-400">
              For security, key <strong>{hashedKeyNotice.name}</strong> (...
              {hashedKeyNotice.keySuffix}) is stored as a one-way SHA-256 hash. Regenerate it if you
              lost your original copy.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setHashedKeyNotice(null)}
                className="h-9 rounded-full px-4 text-xs font-medium text-[#5F6368] hover:bg-slate-100"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => void handleRegenerateKey(hashedKeyNotice)}
                className="h-9 rounded-full bg-[#1A73E8] px-4 text-xs font-medium text-white hover:bg-blue-700"
              >
                Regenerate key
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: RENAME KEY */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="fixed inset-0" onClick={() => setRenameTarget(null)} />
          <form
            onSubmit={handleRenameSubmit}
            className="relative z-10 w-full max-w-sm rounded-3xl border border-[#E5E7EB] bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <h3 className="text-base font-semibold text-[#1F1F1F] dark:text-white">Rename API key</h3>
            <input
              type="text"
              autoFocus
              required
              value={renameTarget.name}
              onChange={(e) => setRenameTarget({ ...renameTarget, name: e.target.value })}
              className="mt-3 h-10 w-full rounded-xl border border-[#DADCE0] bg-white px-3 text-sm text-[#1F1F1F] focus:border-[#1A73E8] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="h-9 rounded-full px-4 text-xs font-medium text-[#5F6368] hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 rounded-full bg-[#1A73E8] px-4 text-xs font-medium text-white"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 5: BILLING TIER & RATE LIMITS ($ icon) */}
      {limitsTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="fixed inset-0" onClick={() => setLimitsTarget(null)} />
          <form
            onSubmit={handleLimitsSubmit}
            className="relative z-10 w-full max-w-sm rounded-3xl border border-[#E5E7EB] bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <h3 className="text-base font-semibold text-[#1F1F1F] dark:text-white">
              Billing &amp; Request Limits
            </h3>
            <p className="mt-0.5 text-xs text-[#5F6368] dark:text-slate-400">
              {limitsTarget.key.name} (...{limitsTarget.key.keySuffix})
            </p>

            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium text-[#444746] dark:text-slate-300">
                  Billing tier
                </label>
                <select
                  value={limitsTarget.billingTier}
                  onChange={(e) =>
                    setLimitsTarget({ ...limitsTarget, billingTier: e.target.value })
                  }
                  className="h-10 w-full rounded-xl border border-[#DADCE0] bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="Free tier">Free tier</option>
                  <option value="Pay-as-you-go">Pay-as-you-go</option>
                  <option value="Enterprise">Enterprise</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#444746] dark:text-slate-300">
                  Rate limit (requests / minute)
                </label>
                <input
                  type="number"
                  min={1}
                  max={5000}
                  value={limitsTarget.rateLimitPerMin}
                  onChange={(e) =>
                    setLimitsTarget({
                      ...limitsTarget,
                      rateLimitPerMin: Number(e.target.value),
                    })
                  }
                  className="h-10 w-full rounded-xl border border-[#DADCE0] bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#444746] dark:text-slate-300">
                  Monthly request limit (0 = unlimited)
                </label>
                <input
                  type="number"
                  min={0}
                  value={limitsTarget.monthlyLimit}
                  onChange={(e) =>
                    setLimitsTarget({
                      ...limitsTarget,
                      monthlyLimit: Number(e.target.value),
                    })
                  }
                  className="h-10 w-full rounded-xl border border-[#DADCE0] bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#444746] dark:text-slate-300">
                  Update expiration
                </label>
                <select
                  value={limitsTarget.expiresInDays}
                  onChange={(e) =>
                    setLimitsTarget({
                      ...limitsTarget,
                      expiresInDays: e.target.value as 'keep' | 'never' | '30' | '90' | '365',
                    })
                  }
                  className="h-10 w-full rounded-xl border border-[#DADCE0] bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="keep">
                    Keep current (
                    {limitsTarget.key.expiresAt
                      ? formatShortDate(limitsTarget.key.expiresAt)
                      : 'Never expires'}
                    )
                  </option>
                  <option value="never">Never expires</option>
                  <option value="30">30 days from now</option>
                  <option value="90">90 days from now</option>
                  <option value="365">1 year from now</option>
                </select>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLimitsTarget(null)}
                className="h-9 rounded-full px-4 text-xs font-medium text-[#5F6368] hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 rounded-full bg-[#1A73E8] px-5 text-xs font-medium text-white"
              >
                Save limits
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 6: KEY USAGE & LIVE AUTH TEST (BarChart icon) */}
      {usageKeyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="fixed inset-0" onClick={() => setUsageKeyTarget(null)} />
          <div className="relative z-10 w-full max-w-md rounded-3xl border border-[#E5E7EB] bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-[#1F1F1F] dark:text-white">
                  {usageKeyTarget.name}
                </h3>
                <p className="text-xs text-[#1A73E8]">...{usageKeyTarget.keySuffix}</p>
              </div>
              <button
                type="button"
                onClick={() => setUsageKeyTarget(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#5F6368] hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-2xl border border-[#E5E7EB] p-3 dark:border-slate-800">
                <span className="block text-lg font-semibold tabular-nums text-[#1F1F1F] dark:text-white">
                  {usageKeyTarget.usageCount}
                </span>
                <span className="text-[11px] text-[#5F6368]">Requests</span>
              </div>
              <div className="rounded-2xl border border-[#E5E7EB] p-3 dark:border-slate-800">
                <span className="block text-lg font-semibold tabular-nums text-rose-600">
                  {usageKeyTarget.errorCount}
                </span>
                <span className="text-[11px] text-[#5F6368]">Errors</span>
              </div>
              <div className="rounded-2xl border border-[#E5E7EB] p-3 dark:border-slate-800">
                <span className="block text-lg font-semibold tabular-nums text-[#1F1F1F] dark:text-white">
                  {usageKeyTarget.rateLimitPerMin}/m
                </span>
                <span className="text-[11px] text-[#5F6368]">Rate Limit</span>
              </div>
            </div>

            <div className="mt-3 space-y-1.5 rounded-2xl bg-[#F8F9FA] p-3 text-xs dark:bg-slate-800/70">
              <div className="flex justify-between">
                <span className="text-[#5F6368]">Monthly Quota</span>
                <span className="font-medium">
                  {usageKeyTarget.monthlyLimit === 0
                    ? 'Unlimited'
                    : `${usageKeyTarget.usageCount} / ${usageKeyTarget.monthlyLimit}`}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5F6368]">Expiration</span>
                <span className="font-medium">
                  {usageKeyTarget.expiresAt
                    ? formatShortDate(usageKeyTarget.expiresAt)
                    : 'Never expires'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5F6368]">Last Used</span>
                <span className="font-medium">
                  {usageKeyTarget.lastUsedAt ? formatDateTime(usageKeyTarget.lastUsedAt) : 'Never'}
                </span>
              </div>
            </div>

            <div className="mt-4 border-t border-[#E8EAED] pt-3 dark:border-slate-800">
              <label className="mb-1.5 block text-xs font-medium text-[#444746] dark:text-slate-300">
                Test Authentication (/api/keys/verify)
              </label>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={verifyInput}
                  onChange={(e) => setVerifyInput(e.target.value)}
                  placeholder="sk-sujith-..."
                  className="h-9 flex-1 rounded-xl border border-[#DADCE0] bg-white px-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => void handleVerifyKey()}
                  className="h-9 rounded-full bg-[#1A73E8] px-4 text-xs font-medium text-white hover:bg-blue-700"
                >
                  {verifying ? 'Testing...' : 'Verify'}
                </button>
              </div>
              {verifyResult && (
                <p
                  className={`mt-2 text-xs font-medium ${
                    verifyResult.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600'
                  }`}
                >
                  {verifyResult.message}
                  {verifyResult.rateRemaining !== undefined
                    ? ` · Remaining/min: ${verifyResult.rateRemaining}`
                    : ''}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 7: 14-MODEL MANAGEMENT & REQUEST LOGS (Database icon) */}
      {platformOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-[2px]">
          <div className="fixed inset-0" onClick={() => setPlatformOpen(false)} />
          <div className="relative z-10 flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[#E5E7EB] bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-[#E8EAED] px-5 py-3.5 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <Activity className="h-5 w-5 text-[#1A73E8]" />
                <div>
                  <h3 className="text-base font-semibold text-[#1F1F1F] dark:text-white">
                    SUJITH Engine Management &amp; Logs
                  </h3>
                  <p className="text-[11.5px] text-[#5F6368] dark:text-slate-400">
                    {models.length || MODEL_OPTIONS.length} SUJITH models, centralized routing, live verification &amp; token telemetry
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPlatformOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#5F6368] hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center justify-between border-b border-[#E8EAED] px-5 py-2 dark:border-slate-800">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPlatformTab('models')}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium ${
                    platformTab === 'models'
                      ? 'bg-[#1F1F1F] text-white dark:bg-white dark:text-[#1F1F1F]'
                      : 'text-[#5F6368] hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  All Custom Models ({models.length || MODEL_OPTIONS.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlatformTab('logs');
                    void fetchAll();
                  }}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium ${
                    platformTab === 'logs'
                      ? 'bg-[#1F1F1F] text-white dark:bg-white dark:text-[#1F1F1F]'
                      : 'text-[#5F6368] hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  Request &amp; Error Logs ({logs.length})
                </button>
              </div>
              <button
                type="button"
                onClick={() => void fetchAll()}
                className="inline-flex h-8 items-center gap-1 rounded-full border border-[#DADCE0] px-3 text-xs text-[#444746] hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                <RefreshCw className="h-3 w-3" />
                Refresh
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {platformTab === 'models' ? (
                <div className="space-y-3">
                  {models.map((m) => {
                    const testRes = modelTestResults[m.modelId];
                    const isEditing = editingModelId === m.modelId && editModelForm;
                    return (
                      <div
                        key={m.modelId}
                        className="rounded-2xl border border-[#E5E7EB] p-3.5 dark:border-slate-800"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-semibold text-[#1F1F1F] dark:text-white">
                                {m.modelId}
                              </span>
                              <span
                                className={`rounded-md px-1.5 py-0.5 text-[10.5px] font-medium ${
                                  m.status === 'operational'
                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : m.status === 'available' || m.status === 'connecting'
                                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                                    : m.status === 'disabled'
                                    ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                                    : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                                }`}
                              >
                                {m.status === 'operational'
                                  ? 'Operational'
                                  : m.status === 'available'
                                  ? 'Available'
                                  : m.status === 'connecting'
                                  ? 'Connecting'
                                  : m.status === 'integration_required'
                                  ? 'Integration Required'
                                  : m.status === 'authentication_error'
                                  ? 'Auth Error'
                                  : m.status === 'disabled'
                                  ? 'Disabled'
                                  : 'Unavailable'}
                              </span>
                              <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10.5px] font-medium uppercase text-[#1A73E8] dark:bg-blue-950/50 dark:text-blue-300">
                                {m.modality}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-[#5F6368]">
                              {m.purpose} · Engine:{' '}
                              <code className="font-mono">
                                {m.provider === 'custom-http' ? 'Custom Gateway URL' : 'SUJITH AI Engine'}
                              </code>{' '}
                              · <code className="font-mono">{m.integrationType}</code>
                            </p>
                            {m.unavailableReason && (
                              <p className="mt-1 text-[11px] font-medium text-rose-600">
                                {m.unavailableReason}
                              </p>
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleToggleModel(m)}
                              className={`h-8 rounded-full border px-3 text-xs font-medium ${
                                m.enabled
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                                  : 'border-[#DADCE0] bg-white text-[#5F6368] dark:border-slate-700 dark:bg-slate-800'
                              }`}
                            >
                              {m.enabled ? 'Enabled' : 'Disabled'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (editingModelId === m.modelId) {
                                  setEditingModelId(null);
                                  setEditModelForm(null);
                                } else {
                                  setEditingModelId(m.modelId);
                                  setEditModelForm({
                                    provider: m.provider,
                                    customEndpointUrl: m.customEndpointUrl,
                                    systemInstruction: m.systemInstruction,
                                  });
                                }
                              }}
                              className="h-8 rounded-full border border-[#DADCE0] px-3 text-xs font-medium text-[#1F1F1F] hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                            >
                              Config
                            </button>
                            <button
                              type="button"
                              disabled={testingModelId === m.modelId}
                              onClick={() => void handleTestModel(m.modelId)}
                              className="inline-flex h-8 items-center gap-1 rounded-full bg-[#1A73E8] px-3 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                            >
                              <Play className="h-3 w-3" />
                              {testingModelId === m.modelId ? 'Testing...' : 'Test'}
                            </button>
                          </div>
                        </div>

                        <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-[#5F6368] dark:text-slate-400">
                          <span>Requests: {m.totalRequests}</span>
                          <span>Success: {m.successCount}</span>
                          <span>Errors: {m.errorCount}</span>
                          <span>Tokens: {(m.tokensUsed || 0).toLocaleString()}</span>
                          <span>Avg latency: {m.avgLatencyMs} ms</span>
                        </div>

                        {isEditing && (
                          <div className="mt-3 space-y-2.5 border-t border-[#E8EAED] pt-3 text-xs dark:border-slate-800">
                            <div>
                              <label className="mb-1 block font-medium text-[#444746] dark:text-slate-300">
                                Routing Mode
                              </label>
                              <select
                                value={editModelForm.provider}
                                onChange={(e) =>
                                  setEditModelForm({
                                    ...editModelForm,
                                    provider: e.target.value as SujithUpstreamProvider,
                                  })
                                }
                                className="h-9 w-full rounded-xl border border-[#DADCE0] bg-white px-2.5 text-xs"
                              >
                                <option value="sujith">SUJITH AI Engine</option>
                                <option value="custom-http">Custom Gateway URL</option>
                              </select>
                            </div>
                            {editModelForm.provider === 'custom-http' && (
                              <div>
                                <label className="mb-1 block font-medium text-[#444746] dark:text-slate-300">
                                  Custom HTTPS Inference Endpoint URL
                                </label>
                                <input
                                  type="url"
                                  value={editModelForm.customEndpointUrl}
                                  onChange={(e) =>
                                    setEditModelForm({
                                      ...editModelForm,
                                      customEndpointUrl: e.target.value,
                                    })
                                  }
                                  placeholder="https://api.example.com/v1/chat/completions"
                                  className="h-9 w-full rounded-xl border border-[#DADCE0] bg-white px-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                                />
                              </div>
                            )}
                            <div>
                              <label className="mb-1 block font-medium text-[#444746] dark:text-slate-300">
                                System Instructions
                              </label>
                              <textarea
                                rows={2}
                                value={editModelForm.systemInstruction}
                                onChange={(e) =>
                                  setEditModelForm({
                                    ...editModelForm,
                                    systemInstruction: e.target.value,
                                  })
                                }
                                className="w-full rounded-xl border border-[#DADCE0] bg-white p-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                              />
                            </div>
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingModelId(null);
                                  setEditModelForm(null);
                                }}
                                className="h-8 rounded-full px-3 text-xs text-[#5F6368]"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleSaveModelConfig(m.modelId)}
                                className="h-8 rounded-full bg-[#1A73E8] px-4 text-xs font-medium text-white"
                              >
                                Save model config
                              </button>
                            </div>
                          </div>
                        )}

                        {testRes && (
                          <div
                            className={`mt-2.5 rounded-xl p-2.5 text-xs ${
                              testRes.ok
                                ? 'bg-emerald-50/70 text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'
                                : 'bg-rose-50/80 text-rose-800 dark:bg-rose-950/30 dark:text-rose-200'
                            }`}
                          >
                            {testRes.ok ? (
                              <div className="space-y-2">
                                <p className="font-semibold">
                                  Passed in {testRes.latencyMs} ms
                                </p>
                                {testRes.text && <p className="whitespace-pre-wrap">{testRes.text}</p>}
                                {testRes.media?.map((med, i) => (
                                  <div key={i}>
                                    {med.kind === 'image' && (
                                      <img
                                        src={med.dataUrl}
                                        alt="Test output"
                                        className="max-h-40 rounded-lg"
                                      />
                                    )}
                                    {med.kind === 'video' && (
                                      <video
                                        src={med.dataUrl}
                                        controls
                                        playsInline
                                        className="max-h-40 rounded-lg"
                                      />
                                    )}
                                    {(med.kind === 'audio' || med.kind === 'voice') && (
                                      <audio src={med.dataUrl} controls className="w-full" />
                                    )}
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <p>{testRes.error}</p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#5F6368]">Filter by key:</span>
                    <select
                      value={logFilterKeyId}
                      onChange={(e) => setLogFilterKeyId(e.target.value)}
                      className="h-8 rounded-lg border border-[#DADCE0] bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value="all">All requests</option>
                      {keys.map((k) => (
                        <option key={k.id} value={k.id}>
                          {k.name} (...{k.keySuffix})
                        </option>
                      ))}
                    </select>
                  </div>
                  {logs
                    .filter((l) => logFilterKeyId === 'all' || l.keyId === logFilterKeyId)
                    .map((log) => (
                      <div
                        key={log.id}
                        className="rounded-xl border border-[#E5E7EB] p-2.5 text-xs dark:border-slate-800"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded px-1.5 py-0.5 font-mono text-[10.5px] font-semibold ${
                                log.ok
                                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                  : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                              }`}
                            >
                              {log.statusCode}
                            </span>
                            <span className="font-semibold">{log.modelId}</span>
                            <span className="font-mono text-[11px] text-[#5F6368]">
                              {log.endpoint}
                            </span>
                          </div>
                          <span className="tabular-nums text-[11px] text-[#5F6368]">
                            {log.keySuffix ? `...${log.keySuffix} · ` : ''}
                            {log.latencyMs} ms · {formatDateTime(log.timestamp)}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-[#5F6368] dark:text-slate-400">
                          {log.error || log.summary}
                        </p>
                      </div>
                    ))}
                  {logs.length === 0 && (
                    <p className="py-8 text-center text-xs text-[#5F6368]">
                      No requests logged yet.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 8: SUJITH API v1 DOCS & LIVE PLAYGROUND (FileText icon) */}
      {docsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-[2px]">
          <div className="fixed inset-0" onClick={() => setDocsOpen(false)} />
          <div className="relative z-10 flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[#E5E7EB] bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-[#E8EAED] px-5 py-3.5 dark:border-slate-800">
              <div>
                <h3 className="text-base font-semibold text-[#1F1F1F] dark:text-white">
                  SUJITH API v1 Platform
                </h3>
                <p className="text-[11.5px] text-[#5F6368] dark:text-slate-400">
                  Real authenticated endpoints, all {models.length || MODEL_OPTIONS.length} SUJITH model IDs &amp; interactive testing
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDocsOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#5F6368] hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex gap-2 border-b border-[#E8EAED] px-5 py-2 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDocsTab('playground')}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium ${
                  docsTab === 'playground'
                    ? 'bg-[#1F1F1F] text-white dark:bg-white dark:text-[#1F1F1F]'
                    : 'text-[#5F6368] hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                API Testing Playground
              </button>
              <button
                type="button"
                onClick={() => setDocsTab('docs')}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium ${
                  docsTab === 'docs'
                    ? 'bg-[#1F1F1F] text-white dark:bg-white dark:text-[#1F1F1F]'
                    : 'text-[#5F6368] hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                Endpoints &amp; Examples
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4 text-xs">
              {docsTab === 'playground' ? (
                <form onSubmit={runPlayground} className="space-y-3">
                  <div>
                    <label className="mb-1 block font-medium text-[#444746] dark:text-slate-300">
                      Bearer API Key (sk-sujith-...)
                    </label>
                    <input
                      type="password"
                      value={pgApiKey}
                      onChange={(e) => setPgApiKey(e.target.value)}
                      placeholder="Paste your created sk-sujith-... key"
                      className="h-10 w-full rounded-xl border border-[#DADCE0] bg-white px-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-medium text-[#444746] dark:text-slate-300">
                        Endpoint
                      </label>
                      <select
                        value={pgEndpoint}
                        onChange={(e) => {
                          const ep = e.target.value as 'models' | 'chat' | 'images' | 'videos' | 'audio';
                          setPgEndpoint(ep);
                          if (ep === 'images') setPgModel('SUJITH-IMG-1');
                          else if (ep === 'videos') setPgModel('SUJITH-VID-1');
                          else if (ep === 'audio') setPgModel('SUJITH-AUD-1');
                        }}
                        className="h-10 w-full rounded-xl border border-[#DADCE0] bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      >
                        <option value="chat">POST /api/v1/chat/completions</option>
                        <option value="models">GET /api/v1/models</option>
                        <option value="images">POST /api/v1/images/generations</option>
                        <option value="videos">POST /api/v1/videos/generations</option>
                        <option value="audio">POST /api/v1/audio/generations</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block font-medium text-[#444746] dark:text-slate-300">
                        SUJITH Model ID
                      </label>
                      <select
                        value={pgModel}
                        disabled={pgEndpoint === 'models'}
                        onChange={(e) => setPgModel(e.target.value)}
                        className="h-10 w-full rounded-xl border border-[#DADCE0] bg-white px-3 text-xs disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      >
                        {models.map((m) => (
                          <option key={m.modelId} value={m.modelId}>
                            {m.modelId} ({m.modality})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {pgEndpoint !== 'models' && (
                    <div>
                      <label className="mb-1 block font-medium text-[#444746] dark:text-slate-300">
                        Prompt
                      </label>
                      <textarea
                        rows={3}
                        value={pgPrompt}
                        onChange={(e) => setPgPrompt(e.target.value)}
                        className="w-full rounded-xl border border-[#DADCE0] bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={pgRunning}
                      className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#1A73E8] px-5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {pgRunning ? 'Sending request...' : 'Send Live API Request'}
                    </button>
                  </div>

                  {pgOutput && (
                    <div className="space-y-2.5 rounded-2xl border border-[#E5E7EB] bg-[#F8F9FA] p-3 dark:border-slate-800 dark:bg-slate-950">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">HTTP {pgOutput.status}</span>
                      </div>
                      {pgOutput.media && pgOutput.media.length > 0 && (
                        <div className="space-y-2">
                          {pgOutput.media.map((med, i) => (
                            <div key={i}>
                              {med.kind === 'image' && (
                                <img src={med.dataUrl} alt="API result" className="max-h-56 rounded-xl" />
                              )}
                              {med.kind === 'video' && (
                                <video
                                  src={med.dataUrl}
                                  controls
                                  playsInline
                                  className="max-h-56 rounded-xl"
                                />
                              )}
                              {(med.kind === 'audio' || med.kind === 'voice') && (
                                <audio src={med.dataUrl} controls className="w-full" />
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                      <pre className="max-h-64 overflow-auto font-mono text-[11px] text-[#1F1F1F] dark:text-slate-200">
                        {pgOutput.jsonText}
                      </pre>
                    </div>
                  )}
                </form>
              ) : (
                <div className="space-y-4">
                  <div>
                    <h4 className="font-semibold text-[#1F1F1F] dark:text-white">
                      Authentication &amp; Base Endpoints
                    </h4>
                    <p className="mt-1 text-[#5F6368] dark:text-slate-400">
                      Pass your SUJITH API key in <code>Authorization: Bearer sk-sujith-...</code> or{' '}
                      <code>x-api-key</code>.
                    </p>
                    <pre className="mt-2 overflow-x-auto rounded-2xl bg-slate-900 p-3 font-mono text-[11px] text-slate-100">
{`curl -X POST ${window.location.origin}/api/v1/chat/completions \\
  -H "Authorization: Bearer sk-sujith-YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "SUJITH-1-ASTRA",
    "messages": [{"role": "user", "content": "Hello SUJITH AI"}],
    "stream": false
  }'`}
                    </pre>
                  </div>

                  <div>
                    <h4 className="font-semibold text-[#1F1F1F] dark:text-white">
                      Media Generation Endpoints (Modality-Enforced)
                    </h4>
                    <pre className="mt-2 overflow-x-auto rounded-2xl bg-slate-900 p-3 font-mono text-[11px] text-slate-100">
{`POST /api/v1/images/generations  -> model: "SUJITH-IMG-1" | "SUJITH-IMG-PRO"
POST /api/v1/videos/generations  -> model: "SUJITH-VID-1"
POST /api/v1/audio/generations   -> model: "SUJITH-AUD-1" | "SUJITH-VOX-1"
GET  /api/v1/models              -> lists all ${models.length || MODEL_OPTIONS.length} models + live capability flags`}
                    </pre>
                  </div>

                  <div>
                    <h4 className="mb-1.5 font-semibold text-[#1F1F1F] dark:text-white">
                      All {models.length || MODEL_OPTIONS.length} Custom SUJITH Models
                    </h4>
                    <div className="divide-y divide-[#E8EAED] rounded-2xl border border-[#E5E7EB] dark:divide-slate-800 dark:border-slate-800">
                      {models.map((m) => (
                        <div key={m.modelId} className="flex items-center justify-between gap-2 px-3 py-2">
                          <div className="min-w-0">
                            <span className="font-mono font-semibold">{m.modelId}</span>
                            <span className="ml-2 text-[#5F6368]">{m.purpose}</span>
                          </div>
                          <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10.5px] uppercase dark:bg-slate-800">
                            {m.modality}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
