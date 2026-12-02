import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  Bell,
  Bot,
  Box,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  Crown,
  Database,
  Eye,
  EyeOff,
  FileText,
  Image as ImageIcon,
  Info,
  KeyRound,
  Lock,
  Mic,
  Palette,
  Play,
  Plus,
  RotateCcw,
  Save,
  Search,
  Server,
  Settings as SettingsIcon,
  ShieldCheck,
  Sun,
  Trash2,
  User,
  Video,
} from 'lucide-react';
import { MODEL_OPTIONS } from '../types';
import type {
  AppSettings,
  EnvironmentCapabilities,
  ModelOption,
  SujithApiKeyPublic,
  SujithKeyPublicStatus,
  SujithModelRuntimeInfo,
  SujithUpstreamProvider,
} from '../types';
import { ModelBrandLogo, SujithBadgeLogo } from './BrandLogo';
import {
  AboutSujithSubpage,
  AiEnginesSubpage,
  DataStorageSubpage,
  ImageGenerationSubpage,
  REASONING_LEVELS,
  SPEECH_LANGUAGES,
  SecurityLoginSubpage,
  SettingsChoiceGroup,
  SettingsToggleRow,
  SystemPromptsSubpage,
  UsageLimitsSubpage,
  VoiceAudioSubpage,
} from './SettingsSubpages';

interface SettingsPageProps {
  settings: AppSettings;
  models?: ModelOption[];
  chatCount?: number;
  savedAppsCount?: number;
  projectFilesCount?: number;
  userEmail?: string;
  userName?: string;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onModelsUpdated?: () => void;
  onBack: () => void;
  onExportWorkspace: () => void;
  onClearChats: () => Promise<void>;
  onClearFiles: () => Promise<void>;
  onLogout?: () => void;
  onNotify: (title: string, detail: string, kind?: 'info' | 'success' | 'error') => void;
  initialSubpage?: SettingsSubpageId;
}

export type SettingsSubpageId =
  | 'home'
  | 'customize'
  | 'general'
  | 'models'
  | 'api-keys'
  | 'usage'
  | 'notifications'
  | 'voice'
  | 'appearance'
  | 'memory'
  | 'privacy'
  | 'security'
  | 'engines'
  | 'prompts'
  | 'reasoning'
  | 'image-gen'
  | 'video-gen'
  | 'search'
  | 'agent'
  | 'data'
  | 'about';

interface MenuEntry {
  id: Exclude<SettingsSubpageId, 'home'>;
  title: string;
  subtitle: string;
  keywords: string;
  iconBg: string;
  iconColor: string;
  icon: React.ComponentType<{ className?: string }>;
}

const MENU_ENTRIES: MenuEntry[] = [
  {
    id: 'customize',
    title: 'Customize SUJITH AI',
    subtitle: 'Personalize your AI experience',
    keywords: 'tone model behavior personalize customize',
    iconBg: 'bg-violet-50',
    iconColor: 'text-violet-600',
    icon: Palette,
  },
  {
    id: 'general',
    title: 'General',
    subtitle: 'App language, preferences and more',
    keywords: 'language startup enter stream defaults',
    iconBg: 'bg-slate-100',
    iconColor: 'text-slate-700',
    icon: SettingsIcon,
  },
  {
    id: 'models',
    title: 'Model Management',
    subtitle: `Manage all SUJITH models`,
    keywords: 'astra nexus omega logic math forge architect sujith model catalog default status',
    iconBg: 'bg-blue-50',
    iconColor: 'text-blue-600',
    icon: Box,
  },
  {
    id: 'api-keys',
    title: 'SUJITH API Keys',
    subtitle: 'Add, manage and test API keys',
    keywords: 'api key token sk-sujith backend url test connection',
    iconBg: 'bg-sky-50',
    iconColor: 'text-sky-600',
    icon: KeyRound,
  },
  {
    id: 'usage',
    title: 'Usage & Limits',
    subtitle: 'Track usage and set limits',
    keywords: 'tokens requests rate limits quota history latency',
    iconBg: 'bg-emerald-50',
    iconColor: 'text-emerald-600',
    icon: BarChart3,
  },
  {
    id: 'notifications',
    title: 'Notifications',
    subtitle: 'Manage notifications and alerts',
    keywords: 'push alerts sound notifications',
    iconBg: 'bg-rose-50',
    iconColor: 'text-rose-600',
    icon: Bell,
  },
  {
    id: 'voice',
    title: 'Voice & Audio',
    subtitle: 'Voice settings and audio controls',
    keywords: 'speech tts microphone speed language audio',
    iconBg: 'bg-indigo-50',
    iconColor: 'text-indigo-600',
    icon: Mic,
  },
  {
    id: 'appearance',
    title: 'Appearance',
    subtitle: 'Theme, colors and display settings',
    keywords: 'light dark system theme font size density accent color',
    iconBg: 'bg-amber-50',
    iconColor: 'text-amber-600',
    icon: Sun,
  },
  {
    id: 'memory',
    title: 'Personalization & Memory',
    subtitle: 'Customize responses and memory',
    keywords: 'memory instructions saved preferences notes',
    iconBg: 'bg-cyan-50',
    iconColor: 'text-cyan-600',
    icon: User,
  },
  {
    id: 'privacy',
    title: 'Safety & Privacy',
    subtitle: 'Privacy controls and content safety',
    keywords: 'privacy content safety logs permissions',
    iconBg: 'bg-teal-50',
    iconColor: 'text-teal-600',
    icon: ShieldCheck,
  },
  {
    id: 'security',
    title: 'Security & Login',
    subtitle: 'Account security and login settings',
    keywords: 'account email password session login sign out',
    iconBg: 'bg-slate-100',
    iconColor: 'text-slate-700',
    icon: Lock,
  },
  {
    id: 'engines',
    title: 'AI Engines',
    subtitle: 'Configure AI engines and features',
    keywords: 'toolchain node java android website build engine health',
    iconBg: 'bg-blue-50',
    iconColor: 'text-blue-600',
    icon: Cpu,
  },
  {
    id: 'prompts',
    title: 'System Prompts',
    subtitle: 'Manage system prompts and instructions',
    keywords: 'system prompt presets create edit save',
    iconBg: 'bg-indigo-50',
    iconColor: 'text-indigo-600',
    icon: FileText,
  },
  {
    id: 'reasoning',
    title: 'Reasoning & Thinking',
    subtitle: 'Set reasoning depth and logic mode',
    keywords: 'auto low medium high xhigh thinking depth',
    iconBg: 'bg-purple-50',
    iconColor: 'text-purple-600',
    icon: Brain,
  },
  {
    id: 'image-gen',
    title: 'Image Generation',
    subtitle: 'Image settings and quality',
    keywords: 'image studio hd ultra aspect ratio visual generation',
    iconBg: 'bg-sky-50',
    iconColor: 'text-sky-600',
    icon: ImageIcon,
  },
  {
    id: 'video-gen',
    title: 'Video Generation',
    subtitle: 'Video quality and preferences',
    keywords: 'video duration resolution 1080p 720p',
    iconBg: 'bg-emerald-50',
    iconColor: 'text-emerald-600',
    icon: Video,
  },
  {
    id: 'search',
    title: 'Search & Research',
    subtitle: 'Web search and research settings',
    keywords: 'web search deep research citations freshness sources',
    iconBg: 'bg-blue-50',
    iconColor: 'text-blue-600',
    icon: Search,
  },
  {
    id: 'agent',
    title: 'Agent Configuration',
    subtitle: 'Configure AI agent and tools',
    keywords: 'agent tools shell files automation verification',
    iconBg: 'bg-cyan-50',
    iconColor: 'text-cyan-600',
    icon: Bot,
  },
  {
    id: 'data',
    title: 'Data & Storage',
    subtitle: 'Manage data and storage',
    keywords: 'export backup storage chats files clear wipe',
    iconBg: 'bg-blue-50',
    iconColor: 'text-blue-600',
    icon: Database,
  },
  {
    id: 'about',
    title: 'About SUJITH AI',
    subtitle: 'App info, version and credits',
    keywords: 'version credits info architecture',
    iconBg: 'bg-sky-50',
    iconColor: 'text-sky-600',
    icon: Info,
  },
];

export function SettingsPage({
  settings,
  models = MODEL_OPTIONS,
  chatCount = 0,
  savedAppsCount = 0,
  projectFilesCount = 0,
  userEmail,
  userName,
  onUpdateSettings,
  onModelsUpdated,
  onBack,
  onExportWorkspace,
  onClearChats,
  onClearFiles,
  onLogout,
  onNotify,
  initialSubpage,
}: SettingsPageProps) {
  const [activeSubpage, setActiveSubpage] = useState<SettingsSubpageId>(initialSubpage || 'home');
  const [settingsSearch, setSettingsSearch] = useState('');
  const [modelSearch, setModelSearch] = useState('');
  const [showSavedToast, setShowSavedToast] = useState(false);

  // Single SUJITH API KEY & Gateway management state
  const [sujithKeyInput, setSujithKeyInput] = useState('');
  const [showSujithKey, setShowSujithKey] = useState(false);
  const [sujithKeyStatus, setSujithKeyStatus] = useState<SujithKeyPublicStatus | null>(null);
  const [keyBusy, setKeyBusy] = useState<'client' | 'delete' | 'test' | null>(null);
  const [keyFeedback, setKeyFeedback] = useState<{
    kind: 'success' | 'error' | 'warning';
    text: string;
  } | null>(null);
  const [gatewayUrlInput, setGatewayUrlInput] = useState('');
  const [gatewayTokenInput, setGatewayTokenInput] = useState('');
  const [showGatewayToken, setShowGatewayToken] = useState(false);
  const [gatewayBusy, setGatewayBusy] = useState<'save' | 'clear' | null>(null);
  const [gatewayFeedback, setGatewayFeedback] = useState<{
    kind: 'success' | 'error' | 'warning';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (initialSubpage) {
      setActiveSubpage(initialSubpage);
    }
  }, [initialSubpage]);

  // Client sk-sujith key generator state inside SUJITH API Keys page
  const [generatedKeys, setGeneratedKeys] = useState<SujithApiKeyPublic[]>([]);
  const [newKeyName, setNewKeyName] = useState('');
  const [newlyCreatedSecret, setNewlyCreatedSecret] = useState<string | null>(null);
  const [creatingClientKey, setCreatingClientKey] = useState(false);

  // Models & Engine state
  const [runtimeMap, setRuntimeMap] = useState<Record<string, SujithModelRuntimeInfo>>({});
  const [capabilities, setCapabilities] = useState<EnvironmentCapabilities | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [configModelId, setConfigModelId] = useState<string | null>(null);
  const [modelCfgProvider, setModelCfgProvider] = useState<SujithUpstreamProvider>('sujith');
  const [modelCfgUrl, setModelCfgUrl] = useState('');
  const [modelCfgPrompt, setModelCfgPrompt] = useState('');
  const [savingModelCfg, setSavingModelCfg] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const notifyChange = (msg: string) => {
    setShowSavedToast(true);
    setTimeout(() => setShowSavedToast(false), 2000);
    onNotify('Settings Saved', msg, 'success');
  };

  const openSubpage = (id: SettingsSubpageId) => {
    setActiveSubpage(id);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const loadSujithKeyStatus = async () => {
    try {
      const resp = await fetch('/api/settings/sujith-key');
      if (!resp.ok) return;
      const data = (await resp.json()) as { status?: SujithKeyPublicStatus };
      if (data.status) {
        setSujithKeyStatus(data.status);
      }
    } catch {
      // ignore offline check
    }
  };

  const loadGeneratedKeys = async () => {
    try {
      const resp = await fetch('/api/keys');
      if (!resp.ok) return;
      const data = (await resp.json()) as { keys?: SujithApiKeyPublic[] };
      if (Array.isArray(data.keys)) {
        setGeneratedKeys(data.keys);
      }
    } catch {
      // ignore
    }
  };

  const loadRuntimeModels = async () => {
    try {
      const resp = await fetch('/api/platform/models');
      if (!resp.ok) return;
      const data = (await resp.json()) as { models?: SujithModelRuntimeInfo[] };
      if (Array.isArray(data.models)) {
        const map: Record<string, SujithModelRuntimeInfo> = {};
        for (const m of data.models) map[m.id] = m;
        setRuntimeMap(map);
      }
    } catch {
      // ignore offline check
    }
  };

  const loadHealthCapabilities = async () => {
    try {
      const resp = await fetch('/api/health');
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        capabilities?: EnvironmentCapabilities | null;
        sujithKey?: SujithKeyPublicStatus;
      };
      if (data.capabilities) setCapabilities(data.capabilities);
      if (data.sujithKey) {
        setSujithKeyStatus(data.sujithKey);
      }
    } catch {
      // ignore offline check
    }
  };

  useEffect(() => {
    void loadRuntimeModels();
    void loadSujithKeyStatus();
    void loadHealthCapabilities();
    void loadGeneratedKeys();
  }, []);

  const saveKeyStringToSettings = async (rawKey: string) => {
    const trimmedKey = rawKey.trim();
    if (!trimmedKey) {
      setKeyFeedback({
        kind: 'error',
        text: 'Enter your SUJITH AI API KEY first.',
      });
      return;
    }

    setKeyBusy('client');
    setKeyFeedback(null);
    try {
      const resp = await fetch('/api/settings/sujith-key', {
        method: sujithKeyStatus?.keyConfigured ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: trimmedKey }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        status?: SujithKeyPublicStatus;
        notice?: string;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        const msg = data.error || 'Failed to save SUJITH AI API KEY.';
        setKeyFeedback({ kind: 'error', text: msg });
        onNotify('SUJITH API KEY Error', msg, 'error');
        return;
      }
      if (data.status) setSujithKeyStatus(data.status);
      setSujithKeyInput('');
      setShowSujithKey(false);
      await loadRuntimeModels();
      onModelsUpdated?.();

      if (data.status && !data.status.integrationConfigured && data.notice) {
        setKeyFeedback({ kind: 'warning', text: data.notice });
        onNotify('SUJITH API KEY Saved', data.notice, 'info');
      } else {
        const msg =
          data.notice ||
          'SUJITH AI API KEY saved and verified. Built-in Lifetime Free Gateway is ready.';
        setKeyFeedback({ kind: 'success', text: msg });
        notifyChange(msg);
      }
    } catch {
      setKeyFeedback({ kind: 'error', text: 'Network error while saving SUJITH AI API KEY.' });
    } finally {
      setKeyBusy(null);
    }
  };

  const handleSaveClientKey = async () => {
    await saveKeyStringToSettings(sujithKeyInput);
  };

  const handleClearClientKey = async () => {
    setKeyBusy('client');
    setKeyFeedback(null);
    try {
      const resp = await fetch('/api/settings/sujith-key', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clearApiKey: true }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        status?: SujithKeyPublicStatus;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        setKeyFeedback({
          kind: 'error',
          text: data.error || 'Failed to remove SUJITH AI API KEY.',
        });
        return;
      }
      if (data.status) setSujithKeyStatus(data.status);
      setSujithKeyInput('');
      await loadRuntimeModels();
      onModelsUpdated?.();
      const msg = 'SUJITH AI API KEY removed.';
      setKeyFeedback({ kind: 'success', text: msg });
      notifyChange(msg);
    } catch {
      setKeyFeedback({ kind: 'error', text: 'Network error while removing SUJITH AI API KEY.' });
    } finally {
      setKeyBusy(null);
    }
  };

  const handleDeleteSujithKey = async () => {
    setKeyBusy('delete');
    setKeyFeedback(null);
    try {
      const resp = await fetch('/api/settings/sujith-key', { method: 'DELETE' });
      const data = (await resp.json()) as {
        ok?: boolean;
        status?: SujithKeyPublicStatus;
        error?: string;
      };
      if (!resp.ok) {
        setKeyFeedback({ kind: 'error', text: data.error || 'Failed to clear SUJITH API key.' });
        return;
      }
      if (data.status) setSujithKeyStatus(data.status);
      setSujithKeyInput('');
      await loadRuntimeModels();
      onModelsUpdated?.();
      const msg = 'Saved SUJITH API KEY deleted from backend.';
      setKeyFeedback({ kind: 'success', text: msg });
      notifyChange(msg);
    } catch {
      setKeyFeedback({ kind: 'error', text: 'Network error while deleting key.' });
    } finally {
      setKeyBusy(null);
    }
  };

  const handleSaveGatewayConfig = async () => {
    const trimmedUrl = gatewayUrlInput.trim();
    const trimmedToken = gatewayTokenInput.trim();
    if (!trimmedUrl && !trimmedToken) {
      setGatewayFeedback({
        kind: 'error',
        text: 'Enter your SUJITH Backend Gateway URL (or Bearer Token if URL is already saved).',
      });
      return;
    }

    setGatewayBusy('save');
    setGatewayFeedback(null);
    try {
      const payload: Record<string, string> = {};
      if (trimmedUrl) payload.gatewayUrl = trimmedUrl;
      if (trimmedToken) payload.gatewayApiKey = trimmedToken;

      const resp = await fetch('/api/settings/sujith-key', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        status?: SujithKeyPublicStatus;
        notice?: string;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        const msg = data.error || 'Failed to save SUJITH Backend Gateway URL.';
        setGatewayFeedback({ kind: 'error', text: msg });
        onNotify('Gateway Config Error', msg, 'error');
        return;
      }
      if (data.status) setSujithKeyStatus(data.status);
      setGatewayUrlInput('');
      setGatewayTokenInput('');
      await Promise.all([loadRuntimeModels(), loadHealthCapabilities()]);
      onModelsUpdated?.();
      const msg =
        data.notice ||
        'SUJITH Backend Gateway saved. Tap Test Connection above to verify live connectivity.';
      setGatewayFeedback({ kind: 'success', text: msg });
      notifyChange('SUJITH Backend Gateway updated');
    } catch {
      setGatewayFeedback({ kind: 'error', text: 'Network error while saving SUJITH Gateway URL.' });
    } finally {
      setGatewayBusy(null);
    }
  };

  const handleClearGatewayConfig = async () => {
    setGatewayBusy('clear');
    setGatewayFeedback(null);
    try {
      const resp = await fetch('/api/settings/sujith-key', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clearGateway: true }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        status?: SujithKeyPublicStatus;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        setGatewayFeedback({ kind: 'error', text: data.error || 'Failed to clear saved gateway.' });
        return;
      }
      if (data.status) setSujithKeyStatus(data.status);
      setGatewayUrlInput('');
      setGatewayTokenInput('');
      await Promise.all([loadRuntimeModels(), loadHealthCapabilities()]);
      onModelsUpdated?.();
      setGatewayFeedback({
        kind: 'success',
        text: 'Custom Gateway URL cleared. Built-in Lifetime Free Gateway is now active.',
      });
      notifyChange('Restored Built-in Lifetime Free Gateway');
    } catch {
      setGatewayFeedback({ kind: 'error', text: 'Network error while clearing saved gateway.' });
    } finally {
      setGatewayBusy(null);
    }
  };

  const handleTestSujithKey = async () => {
    setKeyBusy('test');
    setKeyFeedback(null);
    try {
      const bodyPayload: Record<string, string> = {};
      if (sujithKeyInput.trim()) bodyPayload.apiKey = sujithKeyInput.trim();

      const resp = await fetch('/api/settings/sujith-key/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
        keyValid?: boolean;
        integrationConfigured?: boolean;
        connectionStatus?: SujithKeyPublicStatus['connectionStatus'];
        status?: SujithKeyPublicStatus;
      };
      if (data.status) setSujithKeyStatus(data.status);
      await loadRuntimeModels();
      onModelsUpdated?.();
      if (data.ok) {
        const msg = data.message || 'Connection verified against SUJITH AI Gateway.';
        setKeyFeedback({ kind: 'success', text: msg });
        onNotify('Connection Verified', msg, 'success');
      } else {
        const isPendingIntegration = Boolean(data.keyValid && !data.integrationConfigured);
        const errText = data.error || data.message || 'API connection test failed.';
        setKeyFeedback({
          kind: isPendingIntegration ? 'warning' : 'error',
          text: errText,
        });
        onNotify('Connection Check', errText, isPendingIntegration ? 'info' : 'error');
      }
    } catch {
      setKeyFeedback({ kind: 'error', text: 'Network error testing API connection.' });
    } finally {
      setKeyBusy(null);
    }
  };

  const handleCreateGeneratedKey = async () => {
    const name = newKeyName.trim() || 'SUJITH Settings Key';
    setCreatingClientKey(true);
    setNewlyCreatedSecret(null);
    try {
      const resp = await fetch('/api/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const data = (await resp.json()) as {
        plaintextKey?: string;
        rawKey?: string;
        error?: string;
      };
      const secret = data.plaintextKey || data.rawKey;
      if (!resp.ok || !secret) {
        onNotify('Key Creation Failed', data.error || 'Unable to generate sk-sujith key.', 'error');
        return;
      }
      setNewlyCreatedSecret(secret);
      setNewKeyName('');
      await loadGeneratedKeys();
      notifyChange(`Generated API key: ${name}`);
    } catch {
      onNotify('Key Creation Failed', 'Network error generating key.', 'error');
    } finally {
      setCreatingClientKey(false);
    }
  };

  const handleToggleRevokeGeneratedKey = async (id: string, nextRevoked: boolean) => {
    try {
      const resp = await fetch(`/api/keys/${encodeURIComponent(id)}/revoke`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revoked: nextRevoked }),
      });
      if (!resp.ok) return;
      await Promise.all([loadGeneratedKeys(), loadSujithKeyStatus()]);
      notifyChange(nextRevoked ? 'API key revoked' : 'API key reactivated');
    } catch {
      // ignore
    }
  };

  const handleRotateGeneratedKey = async (id: string) => {
    try {
      const resp = await fetch(`/api/keys/${encodeURIComponent(id)}/regenerate`, {
        method: 'POST',
      });
      const data = (await resp.json()) as {
        plaintextKey?: string;
        error?: string;
      };
      if (!resp.ok || !data.plaintextKey) {
        onNotify('Rotate Failed', data.error || 'Could not regenerate API key.', 'error');
        return;
      }
      setNewlyCreatedSecret(data.plaintextKey);
      await Promise.all([loadGeneratedKeys(), loadSujithKeyStatus()]);
      notifyChange('Rotated API key — save and activate the new secret below');
    } catch {
      onNotify('Rotate Failed', 'Network error rotating key.', 'error');
    }
  };

  const handleDeleteGeneratedKey = async (id: string) => {
    try {
      const resp = await fetch(`/api/keys/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!resp.ok) return;
      await Promise.all([loadGeneratedKeys(), loadSujithKeyStatus()]);
      notifyChange('API key deleted');
    } catch {
      // ignore
    }
  };

  const handleToggleSujithModel = async (runtime: SujithModelRuntimeInfo) => {
    try {
      const resp = await fetch(`/api/platform/models/${encodeURIComponent(runtime.modelId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !runtime.enabled }),
      });
      if (!resp.ok) return;
      await loadRuntimeModels();
      onModelsUpdated?.();
      notifyChange(`${runtime.modelId} ${!runtime.enabled ? 'enabled' : 'disabled'}`);
    } catch {
      // ignore
    }
  };

  const handleSaveModelConfiguration = async (modelId: string) => {
    setSavingModelCfg(true);
    try {
      const resp = await fetch(`/api/platform/models/${encodeURIComponent(modelId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: modelCfgProvider,
          customEndpointUrl: modelCfgUrl.trim(),
          systemInstruction: modelCfgPrompt.trim(),
        }),
      });
      if (!resp.ok) {
        const d = (await resp.json().catch(() => ({}))) as { error?: string };
        onNotify('Model Update Failed', d.error || 'Could not save model configuration.', 'error');
        return;
      }
      setConfigModelId(null);
      await loadRuntimeModels();
      onModelsUpdated?.();
      notifyChange(`Updated ${modelId} configuration`);
    } catch {
      onNotify('Model Update Failed', 'Network error saving model config.', 'error');
    } finally {
      setSavingModelCfg(false);
    }
  };

  const handleQuickTestModel = async (runtime: SujithModelRuntimeInfo) => {
    setTestingId(runtime.modelId);
    try {
      const resp = await fetch(`/api/platform/models/${encodeURIComponent(runtime.modelId)}/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = (await resp.json()) as { ok?: boolean; latencyMs?: number; error?: string };
      await loadRuntimeModels();
      if (data.ok) {
        onNotify('Model Test Passed', `${runtime.modelId} responded in ${data.latencyMs} ms`, 'success');
      } else {
        onNotify('Model Test Failed', data.error || 'Engine check failed', 'error');
      }
    } catch {
      onNotify('Model Test Failed', 'Network error testing model', 'error');
    } finally {
      setTestingId(null);
    }
  };

  const filteredMenuEntries = useMemo(() => {
    const q = settingsSearch.trim().toLowerCase();
    if (!q) return MENU_ENTRIES;
    return MENU_ENTRIES.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q)
    );
  }, [settingsSearch]);

  const filteredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    if (!q) return models;
    return models.filter(
      (m) =>
        m.label.toLowerCase().includes(q) ||
        m.providerName.toLowerCase().includes(q) ||
        m.actualModelId.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.providerBadge.toLowerCase().includes(q)
    );
  }, [modelSearch, models]);

  const activeModel = useMemo(
    () => models.find((m) => m.id === settings.modelPreset) || models[0],
    [models, settings.modelPreset]
  );

  const activeMenuEntry = MENU_ENTRIES.find((item) => item.id === activeSubpage) || null;

  const needsKeyAttention =
    sujithKeyStatus &&
    (!sujithKeyStatus.keyConfigured ||
      sujithKeyStatus.authStatus !== 'active' ||
      !sujithKeyStatus.integrationConfigured ||
      sujithKeyStatus.lastTestOk === false);

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col overflow-x-hidden overflow-y-hidden bg-[#F7F9FC] text-slate-900">
      {/* HEADER: Settings Home vs Dedicated Subpage Header */}
      <header className="shrink-0 border-b border-slate-200/80 bg-[#F7F9FC] px-4 py-3 sm:px-6">
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3">
          {activeSubpage === 'home' ? (
            <>
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  onClick={onBack}
                  aria-label="Back to workspace"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-2xs transition-colors hover:bg-slate-50"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <SujithBadgeLogo size={36} />
                <div className="min-w-0">
                  <h1 className="truncate text-[16px] font-bold tracking-tight text-slate-900">
                    SUJITH AI
                  </h1>
                  <p className="truncate text-[11.5px] text-slate-500">
                    Settings &amp; Configuration
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onBack}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-blue-600 px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-700"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Done</span>
              </button>
            </>
          ) : (
            <>
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  onClick={() => openSubpage('home')}
                  aria-label="Back to Settings Home"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-2xs transition-colors hover:bg-slate-50"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="min-w-0">
                  <h1 className="truncate text-[16px] font-bold tracking-tight text-slate-900">
                    {activeMenuEntry?.title || 'Settings'}
                  </h1>
                  <p className="truncate text-[11.5px] text-slate-500">
                    {activeMenuEntry?.subtitle || 'SUJITH AI Configuration'}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {showSavedToast && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <Check className="h-3.5 w-3.5" />
                    Saved
                  </span>
                )}
                <button
                  type="button"
                  onClick={onBack}
                  className="inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-blue-600 px-3.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-700"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Done</span>
                </button>
              </div>
            </>
          )}
        </div>
      </header>

      {/* BODY */}
      <main
        ref={scrollContainerRef}
        className="min-h-0 w-full flex-1 overflow-x-hidden overflow-y-auto px-4 py-4 pb-12 sm:px-6"
      >
        <div className="mx-auto w-full max-w-2xl">
          {/* ================================================================
           * VIEW 0: SETTINGS HOME PAGE (20 INDIVIDUAL VERTICAL MENU OPTIONS)
           * ============================================================== */}
          {activeSubpage === 'home' && (
            <div className="space-y-3">
              {/* Search Settings Field */}
              <div className="relative">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={settingsSearch}
                  onChange={(e) => setSettingsSearch(e.target.value)}
                  placeholder="Search settings..."
                  className="h-11 w-full rounded-2xl border border-slate-200 bg-white pl-11 pr-4 text-sm text-slate-900 placeholder-slate-400 shadow-2xs focus:border-blue-600 focus:outline-none"
                />
              </div>

              {/* Optional key setup warning banner */}
              {needsKeyAttention && !settingsSearch.trim() && (
                <button
                  type="button"
                  onClick={() => openSubpage('api-keys')}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-left transition-colors hover:bg-amber-100/70"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-amber-950">
                        {!sujithKeyStatus?.keyConfigured
                          ? 'Configure your SUJITH AI API Key'
                          : sujithKeyStatus.authStatus !== 'active'
                          ? `SUJITH API Key is ${sujithKeyStatus.authStatus}`
                          : !sujithKeyStatus.integrationConfigured
                          ? 'Backend model integration pending'
                          : 'Verify your SUJITH AI API Key'}
                      </p>
                      <p className="truncate text-[11px] text-amber-800">
                        Tap to open SUJITH API Keys and test connection
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-amber-700" />
                </button>
              )}

              {/* Vertical List of All 20 Individual Settings Categories */}
              <div className="space-y-2">
                {filteredMenuEntries.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
                    No settings found for &ldquo;{settingsSearch}&rdquo;.
                  </div>
                ) : (
                  filteredMenuEntries.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => openSubpage(item.id)}
                        className="flex min-h-[60px] w-full items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-3.5 py-2.5 text-left shadow-2xs transition-colors hover:border-slate-300 hover:bg-slate-50/70 active:scale-[0.995]"
                      >
                        <div className="flex min-w-0 items-center gap-3.5">
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${item.iconBg} ${item.iconColor}`}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <span className="block truncate text-[14px] font-semibold text-slate-900">
                              {item.title}
                            </span>
                            <span className="block truncate text-[12px] text-slate-500">
                              {item.subtitle}
                            </span>
                          </div>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                      </button>
                    );
                  })
                )}
              </div>

              {/* Bottom Footer Card matching reference */}
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => openSubpage('about')}
                  className="flex w-full flex-col items-center justify-center rounded-2xl border border-slate-200/90 bg-white px-4 py-3 text-center shadow-2xs transition-colors hover:bg-slate-50"
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-700">
                    <Crown className="h-3.5 w-3.5 text-amber-500" />
                    <span>SUJITH AI v3.5.0</span>
                  </div>
                  <span className="mt-0.5 text-[11px] text-slate-500">
                    Smarter · Faster · More Powerful
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* ================================================================
           * SUBPAGE 1: CUSTOMIZE SUJITH AI
           * ============================================================== */}
          {activeSubpage === 'customize' && (
            <div className="space-y-6">
              <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <div className="space-y-2 p-4">
                  <label htmlFor="customize-model-select" className="block text-xs font-semibold text-slate-900">
                    Active Default Model
                  </label>
                  <select
                    id="customize-model-select"
                    value={settings.modelPreset}
                    onChange={(e) => {
                      onUpdateSettings({ modelPreset: e.target.value });
                      const label =
                        models.find((m) => m.id === e.target.value)?.label || e.target.value;
                      notifyChange(`Default model set to ${label}`);
                    }}
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-900"
                  >
                    {models.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label} ({m.providerBadge})
                      </option>
                    ))}
                  </select>
                </div>

                <SettingsToggleRow
                  title="Web Search Grounding"
                  description="Include live search citations in answers"
                  checked={settings.enableSearch}
                  onChange={(next) => {
                    onUpdateSettings({ enableSearch: next });
                    notifyChange(`Web Search Grounding ${next ? 'enabled' : 'disabled'}`);
                  }}
                />
              </div>

              <SettingsChoiceGroup
                label="Response Style & Tone"
                value={settings.responseTone || 'balanced'}
                options={[
                  { id: 'balanced', label: 'Balanced', subtitle: 'Clear and well-structured replies' },
                  { id: 'concise', label: 'Concise', subtitle: 'Short, direct answers without fluff' },
                  { id: 'detailed', label: 'Detailed', subtitle: 'Thorough explanations with examples' },
                  { id: 'technical', label: 'Engineering Focused', subtitle: 'Code-first, specification style' },
                ]}
                onChange={(val) => {
                  onUpdateSettings({ responseTone: val });
                  notifyChange(`Response tone set to ${val}`);
                }}
              />

              <div className="space-y-2">
                <h3 className="text-xs font-semibold tracking-wide text-slate-500">
                  Personalization Notes
                </h3>
                <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
                  <textarea
                    rows={4}
                    value={settings.personalizationNotes || ''}
                    onChange={(e) => onUpdateSettings({ personalizationNotes: e.target.value })}
                    placeholder="Share your role, preferred stack (e.g. TypeScript, Kotlin), or formatting rules..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => notifyChange('Personalization preferences saved')}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Save className="h-4 w-4" />
                    Save Customization
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
           * SUBPAGE 2: GENERAL
           * ============================================================== */}
          {activeSubpage === 'general' && (
            <div className="space-y-6">
              <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <div className="space-y-2 p-4">
                  <label htmlFor="general-app-language" className="block text-xs font-semibold text-slate-900">
                    App Language
                  </label>
                  <select
                    id="general-app-language"
                    value={settings.appLanguage || settings.speechLang || 'en-US'}
                    onChange={(e) => {
                      onUpdateSettings({ appLanguage: e.target.value, speechLang: e.target.value });
                      notifyChange(`App language set to ${e.target.value}`);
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
                  title="Send Message with Enter"
                  description="Press Enter to send chat messages (Shift+Enter for new line)"
                  checked={settings.sendWithEnter ?? true}
                  onChange={(next) => {
                    onUpdateSettings({ sendWithEnter: next });
                    notifyChange(`Send with Enter ${next ? 'enabled' : 'disabled'}`);
                  }}
                />

                <SettingsToggleRow
                  title="Stream Chat Responses"
                  description="Display AI tokens progressively as they are generated"
                  checked={settings.streamResponses ?? true}
                  onChange={(next) => {
                    onUpdateSettings({ streamResponses: next });
                    notifyChange(`Streaming responses ${next ? 'enabled' : 'disabled'}`);
                  }}
                />
              </div>

              <SettingsChoiceGroup
                label="Startup Behavior"
                value={settings.startupView || 'new-chat'}
                options={[
                  { id: 'new-chat', label: 'Start with New Chat', subtitle: 'Open a fresh conversation on launch' },
                  { id: 'last-chat', label: 'Resume Last Conversation', subtitle: 'Continue your most recent chat session' },
                ]}
                onChange={(val) => {
                  onUpdateSettings({ startupView: val });
                  notifyChange(`Startup behavior updated`);
                }}
              />

              <button
                type="button"
                onClick={() => {
                  onUpdateSettings({
                    appLanguage: 'en-US',
                    startupView: 'new-chat',
                    sendWithEnter: true,
                    streamResponses: true,
                  });
                  notifyChange('General preferences reset to defaults');
                }}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="h-4 w-4" />
                Reset General Preferences
              </button>
            </div>
          )}

          {/* ================================================================
           * SUBPAGE 3: MODEL MANAGEMENT
           * ============================================================== */}
          {activeSubpage === 'models' && (
            <div className="space-y-5">
              {/* Active Default Model Card */}
              <div className="rounded-2xl border border-blue-200 bg-white p-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50">
                    <ModelBrandLogo style={activeModel.iconStyle} className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900">
                        {activeModel.label}
                      </span>
                      <span className="shrink-0 text-xs font-semibold text-blue-600">
                        Default Model
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {activeModel.providerName} · {activeModel.actualModelId}
                      {activeModel.contextWindow ? ` · ${activeModel.contextWindow}` : ''}
                    </p>
                    <p className="text-xs text-slate-600">{activeModel.description}</p>
                  </div>
                </div>
              </div>

              {/* Search Models */}
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={modelSearch}
                  onChange={(e) => setModelSearch(e.target.value)}
                  placeholder={`Search all ${models.length} SUJITH models...`}
                  className="h-11 w-full rounded-2xl border border-slate-200 bg-white pl-10 pr-4 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:outline-none"
                />
              </div>

              {/* Full-width Model Rows */}
              <div className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                {filteredModels.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    No models matched &ldquo;{modelSearch}&rdquo;.
                  </div>
                ) : (
                  filteredModels.map((m) => {
                    const isSelected = m.id === settings.modelPreset;
                    const rt = runtimeMap[m.id];
                    const statusLabel = rt
                      ? rt.status === 'operational'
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
                        : 'Unavailable'
                      : 'Available';
                    const statusColor = rt
                      ? rt.status === 'operational'
                        ? 'text-emerald-700'
                        : rt.status === 'available' || rt.status === 'connecting'
                        ? 'text-blue-700'
                        : rt.status === 'disabled'
                        ? 'text-slate-500'
                        : 'text-amber-700'
                      : 'text-blue-700';
                    const caps = m.capabilities;
                    const capList = caps
                      ? [
                          caps.text && 'Text',
                          caps.reasoning && 'Reasoning',
                          caps.coding && 'Coding',
                          caps.vision && 'Vision',
                          caps.imageGen && 'Image Gen',
                          caps.videoGen && 'Video Gen',
                          caps.audioGen && 'Audio Gen',
                          caps.search && 'Search',
                          caps.streaming && 'Streaming',
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      : m.providerBadge;

                    return (
                      <div
                        key={m.id}
                        className={`space-y-3 p-4 ${isSelected ? 'bg-blue-50/40' : 'bg-white'}`}
                      >
                        <div className="flex items-start gap-3">
                          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50">
                            <ModelBrandLogo style={m.iconStyle} className="h-5 w-5" />
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-sm font-semibold text-slate-900">
                                {m.label}
                              </span>
                              {isSelected && (
                                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-blue-600">
                                  <CheckCircle2 className="h-4 w-4" />
                                  Default
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 tabular-nums">
                              <span className={`font-semibold ${statusColor}`}>{statusLabel}</span>
                              {m.contextWindow ? ` · ${m.contextWindow}` : ''}
                              {rt
                                ? ` · ${rt.totalRequests} reqs${
                                    rt.avgLatencyMs > 0 ? ` · ${rt.avgLatencyMs} ms` : ''
                                  }`
                                : ''}
                            </p>
                            <p className="text-xs text-slate-600">{m.description}</p>
                            <p className="text-[11px] text-slate-500">Capabilities: {capList}</p>
                          </div>
                        </div>

                        <div className="flex flex-col gap-2">
                          {!isSelected && (
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateSettings({ modelPreset: m.id });
                                notifyChange(`Default model set to ${m.label}`);
                              }}
                              className="flex min-h-[40px] w-full items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                            >
                              Set as Default Model
                            </button>
                          )}
                          {rt && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleToggleSujithModel(rt)}
                                className="flex min-h-[40px] w-full items-center justify-center rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                {rt.enabled ? 'Disable Model' : 'Enable Model'}
                              </button>
                              <button
                                type="button"
                                disabled={testingId === rt.modelId}
                                onClick={() => void handleQuickTestModel(rt)}
                                className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-blue-600 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                              >
                                <Play className="h-3.5 w-3.5" />
                                {testingId === rt.modelId ? 'Testing...' : 'Test Model'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (configModelId === rt.modelId) {
                                    setConfigModelId(null);
                                  } else {
                                    setConfigModelId(rt.modelId);
                                    setModelCfgProvider(rt.provider);
                                    setModelCfgUrl(rt.customEndpointUrl || '');
                                    setModelCfgPrompt(rt.systemInstruction || '');
                                  }
                                }}
                                className="flex min-h-[38px] w-full items-center justify-center rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                {configModelId === rt.modelId
                                  ? 'Close Model Configuration'
                                  : 'Configure Model'}
                              </button>

                              {configModelId === rt.modelId && (
                                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                                  <div>
                                    <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                                      Routing Provider
                                    </label>
                                    <select
                                      value={modelCfgProvider}
                                      onChange={(e) =>
                                        setModelCfgProvider(
                                          e.target.value === 'custom-http'
                                            ? 'custom-http'
                                            : 'sujith'
                                        )
                                      }
                                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900"
                                    >
                                      <option value="sujith">Built-in SUJITH Engine</option>
                                      <option value="custom-http">Custom HTTP Endpoint</option>
                                    </select>
                                  </div>
                                  {modelCfgProvider === 'custom-http' && (
                                    <div>
                                      <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                                        Custom Endpoint URL
                                      </label>
                                      <input
                                        type="url"
                                        value={modelCfgUrl}
                                        onChange={(e) => setModelCfgUrl(e.target.value)}
                                        placeholder="https://your-backend.com/v1"
                                        className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono-code text-xs text-slate-900"
                                      />
                                    </div>
                                  )}
                                  <div>
                                    <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                                      Model System Instruction
                                    </label>
                                    <textarea
                                      rows={3}
                                      value={modelCfgPrompt}
                                      onChange={(e) => setModelCfgPrompt(e.target.value)}
                                      className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-900"
                                    />
                                  </div>
                                  <button
                                    type="button"
                                    disabled={savingModelCfg}
                                    onClick={() => void handleSaveModelConfiguration(rt.modelId)}
                                    className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                                  >
                                    <Save className="h-3.5 w-3.5" />
                                    {savingModelCfg ? 'Saving...' : 'Save Configuration'}
                                  </button>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* ================================================================
           * SUBPAGE 4: SUJITH API KEYS
           * ============================================================== */}
          {activeSubpage === 'api-keys' && (
            <div className="space-y-6">
              {/* Authentication & Connection Status + Single SUJITH Key Editor */}
              <div className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <div className="space-y-3 p-4">
                  <div className="flex items-start gap-3">
                    <ModelBrandLogo style="sujith" className="mt-0.5 h-5 w-5 shrink-0" />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-sm font-semibold text-slate-900">
                        {sujithKeyStatus?.connectionStatus === 'operational'
                          ? `SUJITH AI Connected (${models.length} Models Operational)`
                          : sujithKeyStatus?.keyConfigured && sujithKeyStatus?.authStatus === 'active'
                          ? sujithKeyStatus.connectionStatus === 'integration_required'
                            ? 'SUJITH API Key Active (Integration Required)'
                            : sujithKeyStatus.lastTestOk === false ||
                              sujithKeyStatus.connectionStatus === 'service_unavailable' ||
                              sujithKeyStatus.connectionStatus === 'backend_error' ||
                              sujithKeyStatus.connectionStatus === 'authentication_error'
                            ? 'SUJITH API Key Active (Connection Failed)'
                            : 'SUJITH API Key Active (Test Connection Required)'
                          : sujithKeyStatus?.keyConfigured
                          ? `SUJITH API Key ${sujithKeyStatus.authStatus.toUpperCase()}`
                          : 'SUJITH AI API KEY Required'}
                      </p>
                      <p className="text-xs text-slate-500">
                        {sujithKeyStatus?.keyConfigured
                          ? `Active Key: ${
                              sujithKeyStatus.clientKeyPreview ||
                              sujithKeyStatus.maskedPreview ||
                              'Configured'
                            }`
                          : 'No SUJITH AI API KEY saved'}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-semibold">
                        <span
                          className={`rounded-md px-2 py-0.5 ${
                            sujithKeyStatus?.authStatus === 'active'
                              ? 'bg-emerald-50 text-emerald-700'
                              : sujithKeyStatus?.authStatus === 'unconfigured'
                              ? 'bg-slate-100 text-slate-600'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          Auth: {sujithKeyStatus?.authStatus || 'unconfigured'}
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 ${
                            sujithKeyStatus?.connectionStatus === 'operational'
                              ? 'bg-emerald-50 text-emerald-700'
                              : sujithKeyStatus?.connectionStatus === 'integration_required'
                              ? 'bg-amber-50 text-amber-800'
                              : sujithKeyStatus?.lastTestOk === false ||
                                sujithKeyStatus?.connectionStatus === 'invalid_key' ||
                                sujithKeyStatus?.connectionStatus === 'authentication_error' ||
                                sujithKeyStatus?.connectionStatus === 'backend_error' ||
                                sujithKeyStatus?.connectionStatus === 'service_unavailable'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          Connection:{' '}
                          {sujithKeyStatus?.connectionStatus === 'operational'
                            ? 'Connected'
                            : sujithKeyStatus?.connectionStatus === 'integration_required'
                            ? 'Integration Required'
                            : sujithKeyStatus?.lastTestOk === false ||
                              sujithKeyStatus?.connectionStatus === 'invalid_key' ||
                              sujithKeyStatus?.connectionStatus === 'authentication_error' ||
                              sujithKeyStatus?.connectionStatus === 'backend_error' ||
                              sujithKeyStatus?.connectionStatus === 'service_unavailable'
                            ? 'Connection Failed'
                            : sujithKeyStatus?.connectionStatus === 'connecting'
                            ? 'Connecting'
                            : 'Not Connected'}
                        </span>
                      </div>
                      {!keyFeedback && sujithKeyStatus?.lastTestedAt ? (
                        <p
                          className={`pt-1 text-xs font-medium ${
                            sujithKeyStatus.lastTestOk ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          Last check ({new Date(sujithKeyStatus.lastTestedAt).toLocaleTimeString()}):{' '}
                          {sujithKeyStatus.lastTestOk
                            ? 'Verified OK'
                            : sujithKeyStatus.lastTestError || 'Failed'}
                        </p>
                      ) : !keyFeedback && sujithKeyStatus?.connectionStatus === 'integration_required' ? (
                        <p className="pt-1 text-xs font-medium text-amber-800">
                          SUJITH Backend Gateway URL is not configured yet. Add your Gateway URL below or set SUJITH_API_URL on the server.
                        </p>
                      ) : !keyFeedback && sujithKeyStatus?.connectionStatus === 'invalid_key' ? (
                        <p className="pt-1 text-xs font-medium text-rose-700">
                          Saved SUJITH API key is invalid, revoked, or expired. Update or remove the key below.
                        </p>
                      ) : !keyFeedback &&
                        sujithKeyStatus?.keyConfigured &&
                        sujithKeyStatus?.authStatus === 'active' &&
                        sujithKeyStatus?.connectionStatus !== 'operational' ? (
                        <p className="pt-1 text-xs font-medium text-slate-600">
                          Tap Test Connection below to verify live backend connectivity.
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {keyFeedback && (
                    <div
                      className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                        keyFeedback.kind === 'success'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : keyFeedback.kind === 'warning'
                          ? 'border-amber-200 bg-amber-50 text-amber-900'
                          : 'border-rose-200 bg-rose-50 text-rose-800'
                      }`}
                    >
                      {keyFeedback.text}
                    </div>
                  )}
                </div>

                {/* Primary Single Key Input & Controls */}
                <div className="space-y-3 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="sujith-api-key-input"
                      className="text-xs font-semibold text-slate-900"
                    >
                      SUJITH AI API KEY
                    </label>
                    <span
                      className={`text-xs font-semibold ${
                        sujithKeyStatus?.authStatus === 'active'
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {sujithKeyStatus?.authStatus === 'active' ? 'Active' : 'Required'}
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-slate-500">
                    Enter your single{' '}
                    <code className="font-mono-code text-slate-700">sk-sujith-xxxxxxxxxxxxxxxx</code>{' '}
                    key to authenticate all {models.length} SUJITH models. Stored hashed &amp;
                    AES-256-GCM encrypted on the server.
                  </p>

                  <div className="relative">
                    <input
                      id="sujith-api-key-input"
                      type={showSujithKey ? 'text' : 'password'}
                      value={sujithKeyInput}
                      onChange={(e) => setSujithKeyInput(e.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={
                        sujithKeyStatus?.keyConfigured
                          ? 'Paste a new sk-sujith-... key to update...'
                          : 'Paste SUJITH AI API KEY (sk-sujith-...)'
                      }
                      className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-3.5 pr-11 font-mono-code text-xs text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSujithKey((prev) => !prev)}
                      aria-label={showSujithKey ? 'Hide SUJITH AI API KEY' : 'Show SUJITH AI API KEY'}
                      className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/60"
                    >
                      {showSujithKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={keyBusy !== null}
                    onClick={() => void handleSaveClientKey()}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    <Save className="h-4 w-4" />
                    {keyBusy === 'client'
                      ? 'Saving Key...'
                      : sujithKeyStatus?.keyConfigured
                      ? 'Update Key'
                      : 'Save Key'}
                  </button>

                  <button
                    type="button"
                    disabled={keyBusy !== null}
                    onClick={() => void handleTestSujithKey()}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
                  >
                    <Play className="h-4 w-4 text-blue-600" />
                    {keyBusy === 'test' ? 'Testing Connection...' : 'Test Connection'}
                  </button>

                  {sujithKeyStatus?.keyConfigured && (
                    <button
                      type="button"
                      disabled={keyBusy !== null}
                      onClick={() => void handleClearClientKey()}
                      className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                    >
                      <Trash2 className="h-4 w-4" />
                      Remove Key
                    </button>
                  )}

                  {sujithKeyStatus?.source === 'settings' && (
                    <button
                      type="button"
                      disabled={keyBusy !== null}
                      onClick={() => void handleDeleteSujithKey()}
                      className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                    >
                      <Trash2 className="h-4 w-4" />
                      {keyBusy === 'delete' ? 'Clearing...' : 'Delete Saved Credentials'}
                    </button>
                  )}
                </div>
              </div>

              {/* SUJITH Backend Gateway URL & Upstream Token Setup */}
              <div className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <div className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                        <Server className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900">
                          SUJITH BACKEND GATEWAY
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {sujithKeyStatus?.gatewaySource === 'builtin'
                            ? 'Active Engine: Built-in Lifetime Free Gateway (Zero Setup Required)'
                            : sujithKeyStatus?.integrationConfigured
                            ? `Active Endpoint: ${sujithKeyStatus.gatewayUrlPreview || 'Configured'}`
                            : 'Built-in Lifetime Free Gateway Ready'}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        sujithKeyStatus?.integrationConfigured
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {sujithKeyStatus?.gatewaySource === 'builtin'
                        ? 'Built-in Free'
                        : sujithKeyStatus?.gatewaySource === 'settings'
                        ? 'Custom UI'
                        : sujithKeyStatus?.gatewaySource === 'env'
                        ? 'Server Env'
                        : 'Built-in Free'}
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-slate-500">
                    The Built-in Lifetime Free Gateway runs Text, Coding, Image &amp; Voice models out of the box—no external URL needed. Optionally connect an OpenAI-compatible custom server below to override.
                  </p>

                  {sujithKeyStatus?.gatewayTokenConfigured && (
                    <p className="text-[11px] font-medium text-emerald-700">
                      Upstream Bearer Token configured on server.
                    </p>
                  )}

                  {gatewayFeedback && (
                    <div
                      className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                        gatewayFeedback.kind === 'success'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : gatewayFeedback.kind === 'warning'
                          ? 'border-amber-200 bg-amber-50 text-amber-900'
                          : 'border-rose-200 bg-rose-50 text-rose-800'
                      }`}
                    >
                      {gatewayFeedback.text}
                    </div>
                  )}

                  <div className="space-y-2.5">
                    <div>
                      <label
                        htmlFor="sujith-gateway-url-input"
                        className="mb-1 block text-[11px] font-semibold text-slate-700"
                      >
                        Optional Custom Gateway URL (https://... or /v1)
                      </label>
                      <input
                        id="sujith-gateway-url-input"
                        type="url"
                        value={gatewayUrlInput}
                        onChange={(e) => setGatewayUrlInput(e.target.value)}
                        autoComplete="off"
                        spellCheck={false}
                        placeholder={
                          sujithKeyStatus?.gatewaySource === 'builtin'
                            ? 'Optional override: https://your-sujith-gateway.com/v1'
                            : sujithKeyStatus?.gatewayUrlPreview ||
                              'https://your-sujith-gateway.com/v1'
                        }
                        className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 font-mono-code text-xs text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="sujith-gateway-token-input"
                        className="mb-1 block text-[11px] font-semibold text-slate-700"
                      >
                        Gateway Upstream Bearer Token (Optional)
                      </label>
                      <div className="relative">
                        <input
                          id="sujith-gateway-token-input"
                          type={showGatewayToken ? 'text' : 'password'}
                          value={gatewayTokenInput}
                          onChange={(e) => setGatewayTokenInput(e.target.value)}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder={
                            sujithKeyStatus?.gatewayTokenConfigured
                              ? 'Paste new upstream token to update (leave blank to keep current)'
                              : 'Optional bearer token for your SUJITH gateway'
                          }
                          className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-3.5 pr-11 font-mono-code text-xs text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowGatewayToken((prev) => !prev)}
                          aria-label={showGatewayToken ? 'Hide Gateway Token' : 'Show Gateway Token'}
                          className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/60"
                        >
                          {showGatewayToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={gatewayBusy !== null}
                      onClick={() => void handleSaveGatewayConfig()}
                      className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                      <Save className="h-4 w-4" />
                      {gatewayBusy === 'save' ? 'Saving Gateway...' : 'Save SUJITH Gateway'}
                    </button>

                    {sujithKeyStatus?.gatewaySource === 'settings' && (
                      <button
                        type="button"
                        disabled={gatewayBusy !== null}
                        onClick={() => void handleClearGatewayConfig()}
                        className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                      >
                        <Trash2 className="h-4 w-4" />
                        {gatewayBusy === 'clear' ? 'Clearing Gateway...' : 'Clear Saved UI Gateway'}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Generate & Manage sk-sujith-... Keys */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold tracking-wide text-slate-500">
                  Generated SUJITH Platform Keys ({generatedKeys.length})
                </h3>
                <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
                  <input
                    type="text"
                    value={newKeyName}
                    onChange={(e) => setNewKeyName(e.target.value)}
                    placeholder="New key label (e.g. Mobile App Key)"
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={creatingClientKey}
                    onClick={() => void handleCreateGeneratedKey()}
                    className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    <Plus className="h-4 w-4" />
                    {creatingClientKey ? 'Generating...' : 'Generate New sk-sujith Key'}
                  </button>

                  {newlyCreatedSecret && (
                    <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs">
                      <p className="font-semibold text-emerald-900">
                        New API Key Created (copy &amp; save now):
                      </p>
                      <p className="break-all font-mono-code text-emerald-950">
                        {newlyCreatedSecret}
                      </p>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <button
                          type="button"
                          disabled={keyBusy !== null}
                          onClick={() => void saveKeyStringToSettings(newlyCreatedSecret)}
                          className="flex min-h-[38px] flex-1 items-center justify-center rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                        >
                          Save &amp; Activate Key
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSujithKeyInput(newlyCreatedSecret);
                            notifyChange('Copied new key into SUJITH AI API KEY input');
                          }}
                          className="flex min-h-[38px] flex-1 items-center justify-center rounded-lg border border-emerald-300 bg-white px-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                        >
                          Copy to Input Above
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {generatedKeys.length > 0 && (
                  <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                    {generatedKeys.map((k) => (
                      <div key={k.id} className="space-y-2.5 p-4 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">{k.name}</span>
                          <span className="font-mono-code text-slate-500">
                            {k.keyPrefix}••••{k.keySuffix}
                          </span>
                        </div>
                        <p className="text-slate-500 tabular-nums">
                          {k.revoked ? 'Revoked' : 'Active'} · {k.usageCount} reqs ·{' '}
                          {(k.tokensUsed || 0).toLocaleString()} tokens · Limit {k.rateLimitPerMin}
                          /min
                        </p>
                        <div className="flex flex-col gap-2">
                          <button
                            type="button"
                            onClick={() => void handleToggleRevokeGeneratedKey(k.id, !k.revoked)}
                            className="flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            {k.revoked ? 'Reactivate Key' : 'Revoke Key'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRotateGeneratedKey(k.id)}
                            className="flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Rotate / Regenerate Key
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteGeneratedKey(k.id)}
                            className="flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white text-xs font-semibold text-rose-700 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete Key
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================================================================
           * SUBPAGE 5: USAGE & LIMITS
           * ============================================================== */}
          {activeSubpage === 'usage' && <UsageLimitsSubpage onNotify={onNotify} />}

          {/* ================================================================
           * SUBPAGE 6: NOTIFICATIONS
           * ============================================================== */}
          {activeSubpage === 'notifications' && (
            <div className="space-y-6">
              <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <SettingsToggleRow
                  title="Push Notifications"
                  description="Receive alerts for completed builds, imports, and key checks"
                  checked={settings.pushNotifications ?? true}
                  onChange={(next) => {
                    onUpdateSettings({ pushNotifications: next });
                    notifyChange(`Push notifications ${next ? 'enabled' : 'disabled'}`);
                  }}
                />
                <SettingsToggleRow
                  title="Response Ready Notifications"
                  description="Notify when long reasoning or media generation tasks finish"
                  checked={settings.responseNotifications ?? true}
                  onChange={(next) => {
                    onUpdateSettings({ responseNotifications: next });
                    notifyChange(`Response notifications ${next ? 'enabled' : 'disabled'}`);
                  }}
                />
                <SettingsToggleRow
                  title="Notification Sound Effects"
                  description="Play a subtle chime when responses or builds complete"
                  checked={settings.soundEffects ?? false}
                  onChange={(next) => {
                    onUpdateSettings({ soundEffects: next });
                    notifyChange(`Sound effects ${next ? 'enabled' : 'disabled'}`);
                  }}
                />
              </div>

              <button
                type="button"
                onClick={() =>
                  onNotify(
                    'SUJITH AI Notification Test',
                    'Your notification alerts are active and working.',
                    'success'
                  )
                }
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                <Bell className="h-4 w-4 text-blue-600" />
                Send Test Notification
              </button>
            </div>
          )}

          {/* ================================================================
           * SUBPAGE 7: VOICE & AUDIO
           * ============================================================== */}
          {activeSubpage === 'voice' && (
            <VoiceAudioSubpage
              settings={settings}
              onUpdateSettings={onUpdateSettings}
              onNotify={onNotify}
              notifyChange={notifyChange}
            />
          )}

          {/* ================================================================
           * SUBPAGE 8: APPEARANCE
           * ============================================================== */}
          {activeSubpage === 'appearance' && (
            <div className="space-y-6">
              <SettingsChoiceGroup
                label="Theme Mode"
                description="Choose your preferred interface theme"
                value={settings.themePreference || settings.theme || 'light'}
                options={[
                  { id: 'light', label: 'Light Theme', subtitle: 'Crisp white background with high contrast' },
                  { id: 'dark', label: 'Dark Theme', subtitle: 'Reduced glare dark preference' },
                  { id: 'system', label: 'System Theme', subtitle: 'Match device appearance preference' },
                ]}
                onChange={(val) => {
                  const resolved =
                    val === 'system'
                      ? window.matchMedia?.('(prefers-color-scheme: dark)').matches
                        ? 'dark'
                        : 'light'
                      : val;
                  onUpdateSettings({ themePreference: val, theme: resolved });
                  notifyChange(`Theme preference set to ${val}`);
                }}
              />

              <SettingsChoiceGroup
                label="Chat Density"
                value={settings.chatDensity || 'comfortable'}
                options={[
                  { id: 'comfortable', label: 'Comfortable', subtitle: 'Balanced spacing between chat bubbles' },
                  { id: 'compact', label: 'Compact', subtitle: 'Fit more conversation lines on screen' },
                ]}
                onChange={(val) => {
                  onUpdateSettings({ chatDensity: val });
                  notifyChange(`Chat appearance set to ${val}`);
                }}
              />

              <SettingsChoiceGroup
                label="Font Size"
                value={settings.fontSize || 'medium'}
                options={[
                  { id: 'small', label: 'Small (13px)' },
                  { id: 'medium', label: 'Medium (15px)' },
                  { id: 'large', label: 'Large (17px)' },
                ]}
                onChange={(val) => {
                  onUpdateSettings({ fontSize: val });
                  notifyChange(`Font size set to ${val}`);
                }}
              />

              <SettingsChoiceGroup
                label="Accent Color"
                value={settings.accentColor || 'blue'}
                options={[
                  { id: 'blue', label: 'SUJITH Blue' },
                  { id: 'indigo', label: 'Indigo' },
                  { id: 'emerald', label: 'Emerald' },
                  { id: 'slate', label: 'Monochrome Slate' },
                ]}
                onChange={(val) => {
                  onUpdateSettings({ accentColor: val });
                  notifyChange(`Accent color set to ${val}`);
                }}
              />
            </div>
          )}

          {/* ================================================================
           * SUBPAGE 9: PERSONALIZATION & MEMORY
           * ============================================================== */}
          {activeSubpage === 'memory' && (
            <div className="space-y-6">
              <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <SettingsToggleRow
                  title="Reference Saved Memory"
                  description="Allow SUJITH AI to remember helpful workspace context across sessions"
                  checked={settings.memoryEnabled ?? true}
                  onChange={(next) => {
                    onUpdateSettings({ memoryEnabled: next });
                    notifyChange(`Memory ${next ? 'enabled' : 'disabled'}`);
                  }}
                />
                <SettingsToggleRow
                  title="Remember Saved Preferences"
                  description="Persist model, reasoning, and formatting preferences automatically"
                  checked={settings.rememberPreferences ?? true}
                  onChange={(next) => {
                    onUpdateSettings({ rememberPreferences: next });
                    notifyChange(`Saved preferences ${next ? 'enabled' : 'disabled'}`);
                  }}
                />
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold tracking-wide text-slate-500">
                  Custom Memory &amp; Instructions
                </h3>
                <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
                  <textarea
                    rows={4}
                    value={settings.personalizationNotes || ''}
                    onChange={(e) => onUpdateSettings({ personalizationNotes: e.target.value })}
                    placeholder="Add details SUJITH AI should always keep in mind..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => notifyChange('Memory preferences saved')}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Save className="h-4 w-4" />
                    Save Memory Notes
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
           * SUBPAGE 10: SAFETY & PRIVACY
           * ============================================================== */}
          {activeSubpage === 'privacy' && (
            <div className="space-y-6">
              <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <SettingsToggleRow
                  title="Save Chat History Locally"
                  description="Store conversations in local IndexedDB for quick history access"
                  checked={settings.saveChatHistory ?? true}
                  onChange={(next) => {
                    onUpdateSettings({ saveChatHistory: next });
                    notifyChange(`Save chat history ${next ? 'enabled' : 'disabled'}`);
                  }}
                />
                <SettingsToggleRow
                  title="Redact Sensitive Keys in Logs"
                  description="Mask bearer tokens and API secrets in request telemetry"
                  checked={settings.redactSensitiveLogs ?? true}
                  onChange={(next) => {
                    onUpdateSettings({ redactSensitiveLogs: next });
                    notifyChange(`Log redaction ${next ? 'enabled' : 'disabled'}`);
                  }}
                />
                <SettingsToggleRow
                  title="Share Usage Diagnostics"
                  description="Allow anonymous reliability telemetry to improve workspace tools"
                  checked={settings.improveModelOptIn ?? false}
                  onChange={(next) => {
                    onUpdateSettings({ improveModelOptIn: next });
                    notifyChange(`Diagnostics sharing ${next ? 'enabled' : 'disabled'}`);
                  }}
                />
              </div>

              <SettingsChoiceGroup
                label="Content Safety Filter"
                value={settings.contentSafetyFilter || 'standard'}
                options={[
                  { id: 'standard', label: 'Standard', subtitle: 'Balanced safety checks for general work' },
                  { id: 'strict', label: 'Strict', subtitle: 'Extra filtering for enterprise environments' },
                  { id: 'minimal', label: 'Developer Minimal', subtitle: 'Reduced false positives on security code' },
                ]}
                onChange={(val) => {
                  onUpdateSettings({ contentSafetyFilter: val });
                  notifyChange(`Content safety level set to ${val}`);
                }}
              />

              <button
                type="button"
                onClick={() => openSubpage('data')}
                className="flex min-h-[44px] w-full items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                <span>Open Data &amp; Storage Management</span>
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </button>
            </div>
          )}

          {/* ================================================================
           * SUBPAGE 11: SECURITY & LOGIN
           * ============================================================== */}
          {activeSubpage === 'security' && (
            <SecurityLoginSubpage
              settings={settings}
              userEmail={userEmail}
              userName={userName}
              onUpdateSettings={onUpdateSettings}
              onLogout={onLogout}
              notifyChange={notifyChange}
            />
          )}

          {/* ================================================================
           * SUBPAGE 12: AI ENGINES
           * ============================================================== */}
          {activeSubpage === 'engines' && (
            <AiEnginesSubpage
              settings={settings}
              capabilities={capabilities}
              runtimeMap={runtimeMap}
              onRefreshCapabilities={loadHealthCapabilities}
              onUpdateSettings={onUpdateSettings}
              onToggleModel={handleToggleSujithModel}
              notifyChange={notifyChange}
            />
          )}

          {/* ================================================================
           * SUBPAGE 13: SYSTEM PROMPTS
           * ============================================================== */}
          {activeSubpage === 'prompts' && (
            <SystemPromptsSubpage
              settings={settings}
              onUpdateSettings={onUpdateSettings}
              notifyChange={notifyChange}
            />
          )}

          {/* ================================================================
           * SUBPAGE 14: REASONING & THINKING
           * ============================================================== */}
          {activeSubpage === 'reasoning' && (
            <div className="space-y-6">
              <SettingsChoiceGroup
                label="Default Reasoning Depth"
                description="Select internal chain-of-thought calculation depth for coding and analysis"
                value={settings.thinkingOverride}
                options={REASONING_LEVELS.map((l) => ({
                  id: l.id,
                  label: l.label,
                  subtitle: l.description,
                }))}
                onChange={(val) => {
                  onUpdateSettings({ thinkingOverride: val });
                  notifyChange(`Reasoning depth set to ${val.toUpperCase()}`);
                }}
              />

              <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <SettingsToggleRow
                  title="Stream Reasoning Output"
                  description="Stream live thinking updates while model plans answers"
                  checked={settings.streamResponses ?? true}
                  onChange={(next) => {
                    onUpdateSettings({ streamResponses: next });
                    notifyChange(`Streaming thinking ${next ? 'enabled' : 'disabled'}`);
                  }}
                />
                <SettingsToggleRow
                  title="Search Grounding During Reasoning"
                  description="Allow reasoning models to verify facts via live web search"
                  checked={settings.enableSearch}
                  onChange={(next) => {
                    onUpdateSettings({ enableSearch: next });
                    notifyChange(`Search grounding ${next ? 'enabled' : 'disabled'}`);
                  }}
                />
              </div>
            </div>
          )}

          {/* ================================================================
           * SUBPAGE 15: IMAGE GENERATION
           * ============================================================== */}
          {activeSubpage === 'image-gen' && (
            <ImageGenerationSubpage
              settings={settings}
              onUpdateSettings={onUpdateSettings}
              notifyChange={notifyChange}
            />
          )}

          {/* ================================================================
           * SUBPAGE 16: VIDEO GENERATION
           * ============================================================== */}
          {activeSubpage === 'video-gen' && (
            <div className="space-y-6">
              <SettingsChoiceGroup
                label="Video Quality"
                value={settings.videoQuality || 'high'}
                options={[
                  { id: 'standard', label: 'Standard', subtitle: 'Faster draft rendering' },
                  { id: 'high', label: 'High Quality', subtitle: 'Enhanced frame stability and clarity' },
                ]}
                onChange={(val) => {
                  onUpdateSettings({ videoQuality: val });
                  notifyChange(`Video quality set to ${val}`);
                }}
              />

              <SettingsChoiceGroup
                label="Default Duration"
                value={settings.videoDurationSec ?? 5}
                options={[
                  { id: 5, label: '5 Seconds' },
                  { id: 8, label: '8 Seconds' },
                  { id: 10, label: '10 Seconds' },
                ]}
                onChange={(val) => {
                  onUpdateSettings({ videoDurationSec: val });
                  notifyChange(`Video duration set to ${val}s`);
                }}
              />

              <SettingsChoiceGroup
                label="Resolution"
                value={settings.videoResolution || '1080p'}
                options={[
                  { id: '720p', label: '720p HD' },
                  { id: '1080p', label: '1080p Full HD' },
                ]}
                onChange={(val) => {
                  onUpdateSettings({ videoResolution: val });
                  notifyChange(`Video resolution set to ${val}`);
                }}
              />

              <SettingsChoiceGroup
                label="Aspect Ratio"
                value={settings.videoAspectRatio || '16:9'}
                options={[
                  { id: '16:9', label: '16:9 Widescreen' },
                  { id: '9:16', label: '9:16 Vertical' },
                  { id: '1:1', label: '1:1 Square' },
                ]}
                onChange={(val) => {
                  onUpdateSettings({ videoAspectRatio: val });
                  notifyChange(`Video aspect ratio set to ${val}`);
                }}
              />

              <button
                type="button"
                onClick={() => {
                  onUpdateSettings({ modelPreset: 'sujith-vid-1' });
                  notifyChange('Active model switched to SUJITH-VID-1');
                }}
                className="flex min-h-[44px] w-full items-center justify-center rounded-2xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Use SUJITH-VID-1 as Active Model
              </button>
            </div>
          )}

          {/* ================================================================
           * SUBPAGE 17: SEARCH & RESEARCH
           * ============================================================== */}
          {activeSubpage === 'search' && (
            <div className="space-y-6">
              <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <SettingsToggleRow
                  title="Enable Web Search Grounding"
                  description="Query live web sources to verify current information"
                  checked={settings.enableSearch}
                  onChange={(next) => {
                    onUpdateSettings({ enableSearch: next });
                    notifyChange(`Web Search ${next ? 'enabled' : 'disabled'}`);
                  }}
                />
                <SettingsToggleRow
                  title="Deep Research Mode"
                  description="Run multi-query synthesis and cross-check sources"
                  checked={settings.deepResearchMode ?? true}
                  onChange={(next) => {
                    onUpdateSettings({ deepResearchMode: next });
                    notifyChange(`Deep Research ${next ? 'enabled' : 'disabled'}`);
                  }}
                />
                <SettingsToggleRow
                  title="Show Inline Source Citations"
                  description="Attach clickable reference links below responses"
                  checked={settings.citeSourcesInline ?? true}
                  onChange={(next) => {
                    onUpdateSettings({ citeSourcesInline: next });
                    notifyChange(`Source citations ${next ? 'enabled' : 'disabled'}`);
                  }}
                />
              </div>

              <SettingsChoiceGroup
                label="Search Freshness Preference"
                value={settings.searchFreshness || 'any'}
                options={[
                  { id: 'any', label: 'All Time', subtitle: 'Best overall authoritative results' },
                  { id: 'week', label: 'Past Week', subtitle: 'Prioritize latest news and releases' },
                  { id: 'month', label: 'Past Month', subtitle: 'Recent documentation and updates' },
                ]}
                onChange={(val) => {
                  onUpdateSettings({ searchFreshness: val });
                  notifyChange(`Search freshness set to ${val}`);
                }}
              />
            </div>
          )}

          {/* ================================================================
           * SUBPAGE 18: AGENT CONFIGURATION
           * ============================================================== */}
          {activeSubpage === 'agent' && (
            <div className="space-y-6">
              <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <SettingsToggleRow
                  title="Autonomous Build Verification"
                  description="Run compile and type checks automatically after edits"
                  checked={settings.agentAutoVerify ?? true}
                  onChange={(next) => {
                    onUpdateSettings({ agentAutoVerify: next });
                    notifyChange(`Auto build verification ${next ? 'enabled' : 'disabled'}`);
                  }}
                />
                <SettingsToggleRow
                  title="Shell Execution Tool"
                  description="Allow autonomous agent to run build and test commands"
                  checked={settings.agentShellTool ?? true}
                  onChange={(next) => {
                    onUpdateSettings({ agentShellTool: next });
                    notifyChange(`Shell tool ${next ? 'enabled' : 'disabled'}`);
                  }}
                />
                <SettingsToggleRow
                  title="Workspace File Write Tool"
                  description="Allow creating and modifying project source files on disk"
                  checked={settings.agentFileWriteTool ?? true}
                  onChange={(next) => {
                    onUpdateSettings({ agentFileWriteTool: next });
                    notifyChange(`File write tool ${next ? 'enabled' : 'disabled'}`);
                  }}
                />
                <SettingsToggleRow
                  title="Web Fetch & Docs Tool"
                  description="Allow fetching public API docs and GitHub raw files"
                  checked={settings.agentWebFetchTool ?? true}
                  onChange={(next) => {
                    onUpdateSettings({ agentWebFetchTool: next });
                    notifyChange(`Web fetch tool ${next ? 'enabled' : 'disabled'}`);
                  }}
                />
                <SettingsToggleRow
                  title="Auto-Install npm Dependencies"
                  description="Install missing packages when updating package.json"
                  checked={settings.autoInstallDeps}
                  onChange={(next) => {
                    onUpdateSettings({ autoInstallDeps: next });
                    notifyChange(`Auto-install deps ${next ? 'enabled' : 'disabled'}`);
                  }}
                />
                <SettingsToggleRow
                  title="Strict TypeScript Checking"
                  description="Enforce tsc --noEmit verification before finishing builds"
                  checked={settings.strictTypeCheck}
                  onChange={(next) => {
                    onUpdateSettings({ strictTypeCheck: next });
                    notifyChange(`Strict TypeScript ${next ? 'enabled' : 'disabled'}`);
                  }}
                />
              </div>
            </div>
          )}

          {/* ================================================================
           * SUBPAGE 19: DATA & STORAGE
           * ============================================================== */}
          {activeSubpage === 'data' && (
            <DataStorageSubpage
              chatCount={chatCount}
              projectFilesCount={projectFilesCount}
              savedAppsCount={savedAppsCount}
              onExportWorkspace={onExportWorkspace}
              onClearFiles={onClearFiles}
              onClearChats={onClearChats}
              notifyChange={notifyChange}
            />
          )}

          {/* ================================================================
           * SUBPAGE 20: ABOUT SUJITH AI
           * ============================================================== */}
          {activeSubpage === 'about' && <AboutSujithSubpage />}
        </div>
      </main>
    </div>
  );
}
