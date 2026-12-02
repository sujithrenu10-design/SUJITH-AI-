import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCode,
  FilePlus,
  FileText,
  Folder,
  FolderPlus,
  Globe,
  Lightbulb,
  Maximize2,
  Menu,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  MoreHorizontal,
  Package,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Smartphone,
  Square,
  Tablet,
  Terminal,
  Trash2,
  Undo2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { formatBytes, processSelectedFiles } from '../lib/files';
import { MarkdownRenderer } from '../lib/markdown';
import type {
  AgentTimelineStep,
  Attachment,
  BuildPlatform,
  BuildRequirement,
  ModelOption,
  ProjectFile,
  PublishResult,
  WorkspaceFileEntry,
  WorkspaceServerStatus,
  WorkspaceVerificationReport,
} from '../types';
import { ModelBrandLogo } from './BrandLogo';
import { CodeEditor } from './CodeEditor';
import { TermuxView } from './TermuxView';
import { AttachMenu } from './AttachMenu';
import type { AttachAction } from './AttachMenu';
import { GitHubModal } from './GitHubModal';
import { ModelSelectorPopup } from './ModelSelectorPopup';
import type { ModelTier } from './ModelSelectorPopup';

type AgentActionKind =
  | 'thought'
  | 'plan'
  | 'read'
  | 'edit'
  | 'command'
  | 'verify'
  | 'fix'
  | 'complete'
  | 'error';

interface BuildMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  modelLabel?: string;
  elapsedSeconds?: number;
  attachments?: Attachment[];
  agentStatus?: string;
  actionKind?: AgentActionKind;
  timeline?: AgentTimelineStep[];
  isError?: boolean;
  errorCode?: number | string;
}

interface BuildViewProps {
  workspaceId?: string;
  initialCode?: string;
  hasInitialBuild?: boolean;
  initialPreviewTab?: 'preview' | 'files' | 'editor' | 'terminal';
  activeModel: ModelOption;
  models?: ModelOption[];
  onSelectModel?: (id: string) => void;
  thinkingOverride?: string;
  onSelectTier?: (tier: ModelTier) => void;
  enableSearch: boolean;
  customSystemInstruction: string;
  speechLang: string;
  strictTypeCheck?: boolean;
  defaultGenerateHostingConfigs?: boolean;
  projectFiles: ProjectFile[];
  onRefreshProjectFiles: () => Promise<void>;
  onOpenDrawer: () => void;
  onOpenModelSheet: () => void;
  onNewWorkspace?: () => void;
  onSaveApp: (name: string, code: string) => void;
  onExitBuild: () => void;
  onOpenApiKeys?: () => void;
  onNotify: (title: string, detail: string, kind?: 'info' | 'success' | 'error') => void;
}

interface SpeechRecInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function FourColorRingBadge({
  kind,
  spinning = true,
}: {
  kind?: AgentActionKind;
  spinning?: boolean;
}) {
  const showPrism = !kind || kind === 'thought' || kind === 'complete';
  const IconComp =
    kind === 'edit'
      ? Pencil
      : kind === 'command'
      ? Terminal
      : kind === 'verify'
      ? ShieldCheck
      : kind === 'fix' || kind === 'error'
      ? Wrench
      : kind === 'read'
      ? FileText
      : Lightbulb;

  return (
    <div className="relative flex h-[22px] w-[22px] shrink-0 items-center justify-center">
      <svg
        viewBox="0 0 28 28"
        className={`h-[22px] w-[22px] ${spinning ? 'animate-spin' : ''}`}
        style={{ animationDuration: '2s' }}
        aria-hidden="true"
      >
        <circle cx="14" cy="14" r="12" fill="#FFFFFF" className="dark:fill-slate-900" />
        <circle
          cx="14"
          cy="14"
          r="10.8"
          fill="none"
          stroke="#4285F4"
          strokeWidth="2.4"
          strokeDasharray="17 51"
          strokeDashoffset="0"
          strokeLinecap="round"
        />
        <circle
          cx="14"
          cy="14"
          r="10.8"
          fill="none"
          stroke="#EA4335"
          strokeWidth="2.4"
          strokeDasharray="17 51"
          strokeDashoffset="-17"
          strokeLinecap="round"
        />
        <circle
          cx="14"
          cy="14"
          r="10.8"
          fill="none"
          stroke="#FBBC04"
          strokeWidth="2.4"
          strokeDasharray="17 51"
          strokeDashoffset="-34"
          strokeLinecap="round"
        />
        <circle
          cx="14"
          cy="14"
          r="10.8"
          fill="none"
          stroke="#34A853"
          strokeWidth="2.4"
          strokeDasharray="17 51"
          strokeDashoffset="-51"
          strokeLinecap="round"
        />
      </svg>
      {showPrism ? (
        <svg viewBox="0 0 24 24" fill="#1A73E8" className="absolute h-3 w-3" aria-hidden="true">
          <path d="M12 2C12.7 7.1 16.9 11.3 22 12C16.9 12.7 12.7 16.9 12 22C11.3 16.9 7.1 12.7 2 12C7.1 11.3 11.3 7.1 12 2Z" />
        </svg>
      ) : (
        <IconComp className="absolute h-2.5 w-2.5 text-[#3C4043] dark:text-slate-200" strokeWidth={2} />
      )}
    </div>
  );
}

const WORKSPACE_STORAGE_KEY = 'sujith_active_build_workspace_id';

function getOrCreateWorkspaceId(): string {
  try {
    const existing = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (existing && /^[A-Za-z0-9_-]{3,48}$/.test(existing)) {
      return existing;
    }
    const created = `ws-${Date.now().toString(36)}`;
    localStorage.setItem(WORKSPACE_STORAGE_KEY, created);
    return created;
  } catch {
    return 'ws-default';
  }
}

export function BuildView({
  workspaceId: propWorkspaceId,
  initialCode,
  hasInitialBuild = false,
  initialPreviewTab = 'preview',
  activeModel,
  models,
  onSelectModel,
  thinkingOverride,
  onSelectTier,
  customSystemInstruction,
  speechLang,
  strictTypeCheck = true,
  defaultGenerateHostingConfigs = true,
  projectFiles,
  onRefreshProjectFiles,
  onOpenDrawer,
  onOpenModelSheet,
  onNewWorkspace,
  onSaveApp,
  onExitBuild,
  onOpenApiKeys,
  onNotify,
}: BuildViewProps) {
  const [fallbackWorkspaceId] = useState<string>(() => getOrCreateWorkspaceId());
  const workspaceId = propWorkspaceId || fallbackWorkspaceId;
  const [bottomMode, setBottomMode] = useState<'chat' | 'preview' | 'artifacts'>(() =>
    hasInitialBuild ? 'preview' : 'chat'
  );
  const [previewTab, setPreviewTab] = useState<'preview' | 'files' | 'editor' | 'terminal'>(
    initialPreviewTab
  );
  const [viewportMode, setViewportMode] = useState<'fit' | 'desktop' | 'tablet' | 'mobile'>('fit');
  const [platform, setPlatform] = useState<BuildPlatform>('website');
  const [fullscreenPreview, setFullscreenPreview] = useState(false);

  // Real disk workspace state synced from backend
  const [buildTitle, setBuildTitle] = useState('Build ai chat');
  const [workspaceFiles, setWorkspaceFiles] = useState<WorkspaceFileEntry[]>([]);
  const [requirements, setRequirements] = useState<BuildRequirement[]>([]);
  const [verificationReport, setVerificationReport] = useState<WorkspaceVerificationReport | null>(null);
  const [serverStatus, setServerStatus] = useState<WorkspaceServerStatus>({
    running: false,
    port: null,
    pid: null,
    mode: 'none',
    previewUrl: null,
    startedAt: null,
    logs: [],
    error: null,
  });
  const [hasUndoSnapshot, setHasUndoSnapshot] = useState(false);
  const [previewReloadKey, setPreviewReloadKey] = useState(1);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Real Code Editor state
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [activeEditorPath, setActiveEditorPath] = useState<string>('');
  const [editorBuffers, setEditorBuffers] = useState<Record<string, string>>({});
  const [dirtyPaths, setDirtyPaths] = useState<Record<string, boolean>>({});
  const [isSavingFile, setIsSavingFile] = useState(false);

  // Real File Explorer controls
  const [fileSearchQuery, setFileSearchQuery] = useState('');
  const [newEntryModal, setNewEntryModal] = useState<'file' | 'folder' | null>(null);
  const [newEntryPath, setNewEntryPath] = useState('');
  const [renameTarget, setRenameTarget] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<string | null>(null);

  // Publish / Export state
  const [publishLoading, setPublishLoading] = useState(false);
  const [publishResult, setPublishResult] = useState<PublishResult | null>(null);
  const [androidTarget, setAndroidTarget] = useState<'debug-apk' | 'release-apk' | 'release-aab'>('debug-apk');
  const [generateWebConfigs, setGenerateWebConfigs] = useState(defaultGenerateHostingConfigs);

  // Build Chat & Autonomous Agent state
  const [messages, setMessages] = useState<BuildMessage[]>([]);
  const [promptInput, setPromptInput] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [isBuilding, setIsBuilding] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [isListening, setIsListening] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [saveAppName, setSaveAppName] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [githubModalOpen, setGithubModalOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const photosInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const documentInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const speechRef = useRef<SpeechRecInstance | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const platformRef = useRef<BuildPlatform>(platform);
  platformRef.current = platform;

  const handleAttachAction = (action: AttachAction) => {
    if (action === 'camera') cameraInputRef.current?.click();
    else if (action === 'photos') photosInputRef.current?.click();
    else if (action === 'files') fileInputRef.current?.click();
    else if (action === 'document') documentInputRef.current?.click();
    else if (action === 'github') setGithubModalOpen(true);
  };

  const applyServerWorkspaceState = useCallback(
    (state: {
      title?: string;
      platform?: BuildPlatform;
      files?: WorkspaceFileEntry[];
      requirements?: BuildRequirement[];
      lastVerification?: WorkspaceVerificationReport | null;
      chatMessages?: BuildMessage[];
      serverStatus?: WorkspaceServerStatus;
      hasUndoSnapshot?: boolean;
    }) => {
      if (state.title) setBuildTitle(state.title);
      if (state.platform === 'website' || state.platform === 'android') {
        setPlatform(state.platform);
      }
      if (Array.isArray(state.files)) {
        setWorkspaceFiles(state.files);
      }
      if (Array.isArray(state.requirements)) {
        setRequirements(state.requirements);
      }
      if (state.lastVerification !== undefined) {
        setVerificationReport(state.lastVerification);
      }
      if (Array.isArray(state.chatMessages) && state.chatMessages.length > 0) {
        setMessages((prev) => (prev.length === 0 ? state.chatMessages! : prev));
      }
      if (state.serverStatus) {
        setServerStatus(state.serverStatus);
      }
      if (typeof state.hasUndoSnapshot === 'boolean') {
        setHasUndoSnapshot(state.hasUndoSnapshot);
      }
    },
    []
  );

  const refreshWorkspace = useCallback(
    async (targetPlatform?: BuildPlatform) => {
      try {
        const query = targetPlatform ? `?platform=${encodeURIComponent(targetPlatform)}` : '';
        const resp = await fetch(`/api/workspace/${encodeURIComponent(workspaceId)}${query}`);
        if (!resp.ok) return;
        const data = await resp.json();
        applyServerWorkspaceState(data);
        const resolvedPlatform: BuildPlatform =
          data.platform === 'android' ? 'android' : 'website';
        if (
          resolvedPlatform === 'website' &&
          Array.isArray(data.files) &&
          data.files.length > 0 &&
          data.serverStatus &&
          !data.serverStatus.running &&
          hasInitialBuild &&
          !initialCode
        ) {
          await fetch(`/api/workspace/${encodeURIComponent(workspaceId)}/server/start`, {
            method: 'POST',
          }).catch(() => undefined);
          const re = await fetch(
            `/api/workspace/${encodeURIComponent(workspaceId)}?platform=website`
          );
          if (re.ok) {
            applyServerWorkspaceState(await re.json());
            setPreviewReloadKey((k) => k + 1);
          }
        }
      } catch {
        // ignore transient network check
      }
    },
    [applyServerWorkspaceState, hasInitialBuild, initialCode, workspaceId]
  );

  const handleSwitchPlatform = useCallback(
    async (nextPlatform: BuildPlatform) => {
      if (nextPlatform === platform || isBuilding) return;
      setPlatform(nextPlatform);
      setOpenTabs([]);
      setActiveEditorPath('');
      setEditorBuffers({});
      setDirtyPaths({});
      setPublishResult(null);
      try {
        await fetch(`/api/workspace/${encodeURIComponent(workspaceId)}/meta`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ platform: nextPlatform }),
        });
        await refreshWorkspace(nextPlatform);
      } catch {
        // handled on next sync
      }
    },
    [isBuilding, platform, refreshWorkspace, workspaceId]
  );

  const openFileInEditor = useCallback(
    async (filePath: string, switchTab = true) => {
      try {
        const activePlat = platformRef.current;
        const resp = await fetch(
          `/api/workspace/${encodeURIComponent(workspaceId)}/file?path=${encodeURIComponent(filePath)}&platform=${encodeURIComponent(activePlat)}`
        );
        if (!resp.ok) return;
        const data = (await resp.json()) as { exists: boolean; path: string; content: string };
        if (!data.exists) return;

        setEditorBuffers((prev) => ({ ...prev, [data.path]: data.content }));
        setDirtyPaths((prev) => ({ ...prev, [data.path]: false }));
        setOpenTabs((prev) => (prev.includes(data.path) ? prev : [...prev, data.path]));
        setActiveEditorPath(data.path);
        if (switchTab) {
          setPreviewTab('editor');
        }
      } catch {
        onNotify('Read error', `Could not read ${filePath} from workspace disk`, 'error');
      }
    },
    [onNotify, workspaceId]
  );

  // Initial load from real disk workspace
  useEffect(() => {
    void refreshWorkspace();
  }, [refreshWorkspace]);

  // Seed disk workspace if opened from Gallery / Chat code block
  useEffect(() => {
    if (!hasInitialBuild || !initialCode) return;
    (async () => {
      try {
        await fetch(`/api/workspace/${encodeURIComponent(workspaceId)}/meta`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ platform: 'website' }),
        });
        await fetch(`/api/workspace/${encodeURIComponent(workspaceId)}/file?platform=website`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: 'index.html', content: initialCode }),
        });
        await fetch(`/api/workspace/${encodeURIComponent(workspaceId)}/server/start`, {
          method: 'POST',
        });
        const verifyResp = await fetch(
          `/api/workspace/${encodeURIComponent(workspaceId)}/verify?platform=website`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ strictTypeCheck }),
          }
        );
        if (verifyResp.ok) {
          const data = await verifyResp.json();
          if (data.state) applyServerWorkspaceState(data.state);
        }
        setPlatform('website');
        setBottomMode('preview');
        setPreviewTab('preview');
        setPreviewReloadKey((k) => k + 1);
      } catch {
        // handled by UI banner
      }
    })();
  }, [applyServerWorkspaceState, hasInitialBuild, initialCode, strictTypeCheck, workspaceId]);

  useEffect(() => {
    if (!isBuilding) return;
    setElapsedSec(0);
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isBuilding]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, messages[messages.length - 1]?.timeline?.length, messages[messages.length - 1]?.content]);

  const filteredFiles = useMemo(() => {
    const q = fileSearchQuery.trim().toLowerCase();
    if (!q) return workspaceFiles;
    return workspaceFiles.filter((f) => f.path.toLowerCase().includes(q));
  }, [fileSearchQuery, workspaceFiles]);

  const handleSaveEditorFile = async (filePath: string) => {
    const content = editorBuffers[filePath];
    if (typeof content !== 'string') return;
    setIsSavingFile(true);
    try {
      const resp = await fetch(
        `/api/workspace/${encodeURIComponent(workspaceId)}/file?platform=${encodeURIComponent(platform)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: filePath, content }),
        }
      );
      if (!resp.ok) {
        const err = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Failed to save file');
      }
      const data = await resp.json();
      if (data.state) applyServerWorkspaceState(data.state);
      setDirtyPaths((prev) => ({ ...prev, [filePath]: false }));
      setPreviewReloadKey((k) => k + 1);
    } catch (err: unknown) {
      onNotify('Save failed', err instanceof Error ? err.message : 'Write failed', 'error');
    } finally {
      setIsSavingFile(false);
    }
  };

  const handleServerAction = async (action: 'start' | 'stop' | 'restart') => {
    if (platform === 'android') return;
    try {
      setPreviewLoading(true);
      const resp = await fetch(`/api/workspace/${encodeURIComponent(workspaceId)}/server/${action}`, {
        method: 'POST',
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || `Server ${action} failed`);
      }
      setServerStatus(data);
      setPreviewReloadKey((k) => k + 1);
      await refreshWorkspace('website');
    } catch (err: unknown) {
      onNotify('Server error', err instanceof Error ? err.message : 'Server action failed', 'error');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleRunChecks = async () => {
    setIsChecking(true);
    try {
      const resp = await fetch(
        `/api/workspace/${encodeURIComponent(workspaceId)}/verify?platform=${encodeURIComponent(platform)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ strictTypeCheck }),
        }
      );
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Verification failed');
      if (data.state) applyServerWorkspaceState(data.state);
      setPreviewReloadKey((k) => k + 1);
      const rep = data.report as WorkspaceVerificationReport;
      onNotify(
        rep.overallPassed ? 'Verification passed' : 'Verification flagged issues',
        `Score: ${rep.totalScore}/100 · ${rep.filesVerifiedCount} files (${platform})`,
        rep.overallPassed ? 'success' : 'error'
      );
    } catch (err: unknown) {
      onNotify('Check error', err instanceof Error ? err.message : 'Failed to run checks', 'error');
    } finally {
      setIsChecking(false);
    }
  };

  const handleUndoBuild = async () => {
    try {
      const resp = await fetch(
        `/api/workspace/${encodeURIComponent(workspaceId)}/undo?platform=${encodeURIComponent(platform)}`,
        { method: 'POST' }
      );
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Undo failed');
      if (data.state) applyServerWorkspaceState(data.state);
      if (data.restored) {
        if (platform === 'website') {
          await handleServerAction('restart');
        }
        await handleRunChecks();
        onNotify('Restored snapshot', `Restored ${data.fileCount} file(s) from previous snapshot`, 'success');
      } else {
        onNotify('No snapshot', 'No previous build snapshot available to undo.', 'info');
      }
    } catch (err: unknown) {
      onNotify('Undo error', err instanceof Error ? err.message : 'Could not undo', 'error');
    }
  };

  const handleStopBuild = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsBuilding(false);
  };

  const handleResetCurrentWorkspace = async () => {
    handleStopBuild();
    await fetch(
      `/api/workspace/${encodeURIComponent(workspaceId)}/reset?platform=${encodeURIComponent(platform)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform }),
      }
    ).catch(() => undefined);
    setMessages([]);
    setWorkspaceFiles([]);
    setRequirements([]);
    setVerificationReport(null);
    setOpenTabs([]);
    setActiveEditorPath('');
    setEditorBuffers({});
    setDirtyPaths({});
    setPromptInput('');
    setAttachments([]);
    setPublishResult(null);
    setBuildTitle('Build ai chat');
    await refreshWorkspace(platform);
  };

  const handleStartNewBuild = async () => {
    handleStopBuild();
    if (onNewWorkspace && (workspaceFiles.length > 0 || messages.length > 0)) {
      onNewWorkspace();
      return;
    }
    await handleResetCurrentWorkspace();
  };

  const handleSendBuildPrompt = async (
    overrideText?: string,
    overrideBaseMessages?: BuildMessage[]
  ) => {
    const text = (overrideText !== undefined ? overrideText : promptInput).trim();
    const baseHistory = overrideBaseMessages ?? messages;
    if ((!text && attachments.length === 0) || isBuilding) return;

    if (baseHistory.length === 0 && text && buildTitle === 'Build ai chat') {
      const nextT = text.slice(0, 26) + (text.length > 26 ? '…' : '');
      setBuildTitle(nextT);
      void fetch(`/api/workspace/${encodeURIComponent(workspaceId)}/meta`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: nextT }),
      });
    }

    const userMsg: BuildMessage = {
      id: `bm-${Date.now()}-u`,
      role: 'user',
      content: text,
      attachments: attachments.length > 0 ? attachments : undefined,
    };

    const assistantId = `bm-${Date.now()}-a`;
    const assistantMsg: BuildMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      modelLabel: activeModel.label,
      agentStatus: 'Thinking',
      actionKind: 'thought',
      timeline: [],
    };

    setMessages([...baseHistory, userMsg, assistantMsg]);
    setExpandedCards((prev) => ({ ...prev, [assistantId]: false }));

    if (overrideText === undefined) {
      setPromptInput('');
      setAttachments([]);
    }

    setIsBuilding(true);
    const controller = new AbortController();
    abortRef.current = controller;
    const startedAt = Date.now();
    let finalText = '';
    let lastAgentStatus = 'Build complete';
    let lastActionKind: AgentActionKind = 'complete';
    let lastErrorCode: number | string | undefined;

    const upsertStep = (step: AgentTimelineStep) => {
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== assistantId) return m;
          const prevSteps = m.timeline || [];
          const existingIdx = prevSteps.findIndex((s) => s.id === step.id);
          if (existingIdx >= 0) {
            const copy = [...prevSteps];
            copy[existingIdx] = step;
            return { ...m, timeline: copy };
          }
          return { ...m, timeline: [...prevSteps, step] };
        })
      );
    };

    try {
      const apiMessages = [...baseHistory, userMsg].map((m) => ({
        role: m.role,
        content: m.content,
        attachments: m.attachments?.map((a) => ({
          name: a.name,
          mimeType: a.mimeType,
          kind: a.kind,
          data: a.data,
        })),
      }));

      const resp = await fetch('/api/agent/build/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          projectId: workspaceId,
          platform,
          modelPreset: activeModel.id,
          customSystemInstruction,
          messages: apiMessages,
        }),
      });

      if (!resp.ok || !resp.body) {
        const errJson = (await resp.json().catch(() => ({}))) as { error?: string; code?: number };
        lastErrorCode = resp.status;
        throw new Error(errJson.error || `Agent request failed (${resp.status})`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const evt of events) {
          const line = evt.split('\n').find((l) => l.startsWith('data: '));
          if (!line) continue;
          const payload = JSON.parse(line.slice(6)) as {
            type: string;
            status?: string;
            actionKind?: AgentActionKind;
            durationSec?: number;
            summary?: string;
            id?: string;
            kind?: AgentTimelineStep['kind'];
            label?: string;
            detail?: string;
            files?: Array<{ path: string; verified: boolean; bytes?: number }>;
            command?: string;
            exitCode?: number | null;
            output?: string;
            error?: string;
            code?: number;
            ok?: boolean;
            projectTitle?: string;
            requirements?: BuildRequirement[];
            report?: WorkspaceVerificationReport;
            state?: {
              title?: string;
              files?: WorkspaceFileEntry[];
              requirements?: BuildRequirement[];
              lastVerification?: WorkspaceVerificationReport | null;
              serverStatus?: WorkspaceServerStatus;
              hasUndoSnapshot?: boolean;
            };
            text?: string;
          };

          if (payload.type === 'agent_status' && payload.status) {
            lastAgentStatus = payload.status;
            if (payload.actionKind) lastActionKind = payload.actionKind;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      agentStatus: payload.status,
                      actionKind: payload.actionKind || m.actionKind,
                    }
                  : m
              )
            );
          } else if (payload.type === 'thought') {
            upsertStep({
              id: `thought-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              kind: 'thought',
              label: `Thought for ${payload.durationSec || 1} second${(payload.durationSec || 1) === 1 ? '' : 's'}`,
              detail: payload.summary || undefined,
              durationSec: payload.durationSec,
              status: 'success',
            });
          } else if (payload.type === 'tool_start') {
            upsertStep({
              id: payload.id || `tool-${Date.now()}`,
              kind: payload.kind || 'command',
              label: payload.label || 'Running',
              detail: payload.command || payload.detail,
              command: payload.command,
              status: 'running',
            });
          } else if (payload.type === 'tool_result') {
            upsertStep({
              id: payload.id || `tool-${Date.now()}`,
              kind: payload.kind || 'edit',
              label: payload.label || 'Action completed',
              detail: payload.detail,
              files: payload.files,
              command: payload.command,
              exitCode: payload.exitCode,
              output: payload.output || payload.error,
              status: payload.ok ? 'success' : 'error',
            });
          } else if (payload.type === 'requirements_update') {
            if (payload.projectTitle) setBuildTitle(payload.projectTitle);
            if (Array.isArray(payload.requirements)) setRequirements(payload.requirements);
          } else if (payload.type === 'checks_update' && payload.report) {
            setVerificationReport(payload.report);
          } else if (payload.type === 'workspace_sync' && payload.state) {
            applyServerWorkspaceState(payload.state);
            setPreviewReloadKey((k) => k + 1);
          } else if (payload.type === 'message_chunk' && payload.text) {
            finalText += payload.text;
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: finalText } : m))
            );
          } else if (payload.type === 'error') {
            lastErrorCode = payload.code;
            throw new Error(payload.error || 'Agent execution failed.');
          }
        }
      }

      const totalSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      let syncedMessages: BuildMessage[] = [];
      setMessages((prev) => {
        syncedMessages = prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content: finalText,
                elapsedSeconds: totalSec,
                agentStatus: lastAgentStatus || 'Build complete',
                actionKind: lastActionKind || 'complete',
              }
            : m
        );
        return syncedMessages;
      });
      void fetch(`/api/workspace/${encodeURIComponent(workspaceId)}/meta`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform,
          chatMessages: syncedMessages.map((m) => ({
            ...m,
            attachments: m.attachments?.map((a) => ({ id: a.id, name: a.name, mimeType: a.mimeType, size: a.size, kind: a.kind, data: '' })),
          })),
        }),
      }).catch(() => undefined);
      await refreshWorkspace(platform);
      onNotify('Build complete', 'Workspace updated & verified on disk', 'success');
    } catch (err: unknown) {
      const totalSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      if ((err as { name?: string })?.name === 'AbortError') {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content: finalText || '_Build stopped by user._',
                  elapsedSeconds: totalSec,
                  agentStatus: 'Stopped',
                  actionKind: 'error',
                }
              : m
          )
        );
      } else {
        const msg = err instanceof Error ? err.message : 'Build agent error.';
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content: msg,
                  isError: true,
                  errorCode: lastErrorCode,
                  elapsedSeconds: totalSec,
                  agentStatus: lastActionKind === 'verify' ? 'Compile applet' : 'Build failed',
                  actionKind: 'error',
                }
              : m
          )
        );
        onNotify('Build error', msg, 'error');
      }
    } finally {
      setIsBuilding(false);
      abortRef.current = null;
    }
  };

  const toggleVoiceInput = () => {
    if (isListening) {
      speechRef.current?.stop();
      setIsListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      onNotify('Voice unavailable', 'Speech recognition is not supported in this browser.', 'error');
      return;
    }
    const rec = new Rec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = speechLang || 'en-US';
    speechRef.current = rec;
    const base = promptInput.trim() ? promptInput.trim() + ' ' : '';
    let finalStr = '';
    rec.onresult = (ev) => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
        const r = ev.results[i];
        if (r.isFinal) finalStr += (r[0]?.transcript || '') + ' ';
        else interim += r[0]?.transcript || '';
      }
      setPromptInput((base + finalStr + interim).trimStart());
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);
    try {
      rec.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
    }
  };

  const handleDownloadBuild = async () => {
    try {
      const resp = await fetch(
        `/api/workspace/${encodeURIComponent(workspaceId)}/download-zip?platform=${encodeURIComponent(platform)}`
      );
      if (!resp.ok) throw new Error('ZIP export failed');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const slug = (buildTitle || 'sujith-project')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
      a.download = `${slug || 'sujith-project'}-${platform}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify(
        'Exported ZIP',
        `Downloaded ${workspaceFiles.length} ${platform} file(s) as .zip`,
        'success'
      );
    } catch {
      onNotify('Download failed', 'Could not export workspace ZIP archive.', 'error');
    }
  };

  const handleDownloadSingleFile = async (filePath: string) => {
    try {
      const resp = await fetch(
        `/api/workspace/${encodeURIComponent(workspaceId)}/file?path=${encodeURIComponent(filePath)}&platform=${encodeURIComponent(platform)}`
      );
      if (!resp.ok) throw new Error('Read failed');
      const data = (await resp.json()) as { exists: boolean; path: string; content: string };
      if (!data.exists) throw new Error('File not found');
      const blob = new Blob([data.content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filePath.split('/').pop() || 'file.txt';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      onNotify('Download failed', `Could not download ${filePath}.`, 'error');
    }
  };

  const handleUploadWorkspaceFiles = async (fileList: FileList) => {
    let uploaded = 0;
    for (const file of Array.from(fileList)) {
      if (file.size > 2 * 1024 * 1024) {
        onNotify('Skipped large file', `${file.name} exceeds 2MB text upload limit.`, 'error');
        continue;
      }
      try {
        const content = await file.text();
        const relPath = (
          (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name
        ).replace(/^\/+/, '');
        const resp = await fetch(
          `/api/workspace/${encodeURIComponent(workspaceId)}/file?platform=${encodeURIComponent(platform)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: relPath, content }),
          }
        );
        if (resp.ok) {
          uploaded += 1;
        }
      } catch {
        onNotify('Upload failed', `Could not upload ${file.name}.`, 'error');
      }
    }
    if (uploaded > 0) {
      await refreshWorkspace(platform);
      onNotify('Files uploaded', `Added ${uploaded} file(s) to ${platform} workspace.`, 'success');
    }
  };

  const handlePublishBuild = async () => {
    if (workspaceFiles.length === 0) return;
    setSaveAppName(buildTitle === 'Build ai chat' ? '' : buildTitle);
    setPublishResult(null);
    setSaveDialogOpen(true);
  };

  const handleRunPublish = async () => {
    setPublishLoading(true);
    try {
      const resp = await fetch(
        `/api/workspace/${encodeURIComponent(workspaceId)}/publish?platform=${encodeURIComponent(platform)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ androidTarget, generateWebConfigs }),
        }
      );
      const data = (await resp.json()) as PublishResult & { error?: string };
      if (!resp.ok) throw new Error(data.error || 'Publish step failed');
      setPublishResult(data);
      await refreshWorkspace(platform);
      if (data.ok) {
        onNotify(
          platform === 'website' ? 'Website Ready' : 'Android Package Ready',
          data.publishedUrl ? `Live at ${data.publishedUrl}` : 'Artifacts built cleanly.',
          'success'
        );
      } else {
        onNotify(
          'Toolchain notice',
          data.missingTools.length > 0
            ? `Missing: ${data.missingTools.join(', ')}`
            : 'Build step reported issues.',
          'info'
        );
      }
    } catch (err: unknown) {
      onNotify('Publish failed', err instanceof Error ? err.message : 'Publish failed', 'error');
    } finally {
      setPublishLoading(false);
    }
  };

  const handleConfirmNewEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newEntryPath.trim();
    if (!clean || !newEntryModal) return;
    try {
      if (newEntryModal === 'folder') {
        const resp = await fetch(
          `/api/workspace/${encodeURIComponent(workspaceId)}/folder?platform=${encodeURIComponent(platform)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: clean }),
          }
        );
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'Create folder failed');
        if (data.state) applyServerWorkspaceState(data.state);
      } else {
        const resp = await fetch(
          `/api/workspace/${encodeURIComponent(workspaceId)}/file?platform=${encodeURIComponent(platform)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: clean, content: '' }),
          }
        );
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'Create file failed');
        if (data.state) applyServerWorkspaceState(data.state);
        await openFileInEditor(clean, true);
      }
      setNewEntryModal(null);
      setNewEntryPath('');
    } catch (err: unknown) {
      onNotify('Workspace error', err instanceof Error ? err.message : 'Operation failed', 'error');
    }
  };

  const handleDeleteWorkspaceFile = async (filePath: string) => {
    try {
      const resp = await fetch(
        `/api/workspace/${encodeURIComponent(workspaceId)}/file?path=${encodeURIComponent(filePath)}&platform=${encodeURIComponent(platform)}`,
        { method: 'DELETE' }
      );
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Delete failed');
      if (data.state) applyServerWorkspaceState(data.state);
      setOpenTabs((prev) => prev.filter((t) => t !== filePath));
      if (activeEditorPath === filePath) {
        setActiveEditorPath('');
      }
      setDeleteConfirmTarget(null);
    } catch (err: unknown) {
      onNotify('Delete failed', err instanceof Error ? err.message : 'Could not delete', 'error');
    }
  };

  const handleRenameEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    try {
      const resp = await fetch(
        `/api/workspace/${encodeURIComponent(workspaceId)}/rename?platform=${encodeURIComponent(platform)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: renameTarget, to: renameValue.trim() }),
        }
      );
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Rename failed');
      if (data.state) applyServerWorkspaceState(data.state);
      setRenameTarget(null);
      setRenameValue('');
    } catch (err: unknown) {
      onNotify('Rename failed', err instanceof Error ? err.message : 'Could not rename', 'error');
    }
  };

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-white text-[#111827] dark:bg-slate-950 dark:text-slate-100">
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={async (e) => {
          if (e.target.files && e.target.files.length > 0) {
            const added = await processSelectedFiles(e.target.files);
            setAttachments((prev) => [...prev, ...added]);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={photosInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={async (e) => {
          if (e.target.files && e.target.files.length > 0) {
            const added = await processSelectedFiles(e.target.files);
            setAttachments((prev) => [...prev, ...added]);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={async (e) => {
          if (e.target.files && e.target.files.length > 0) {
            const added = await processSelectedFiles(e.target.files);
            setAttachments((prev) => [...prev, ...added]);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={documentInputRef}
        type="file"
        accept=".pdf,.doc,.docx,.txt,.md,.json,.csv,.ts,.tsx,.js,.jsx,.html,.css"
        multiple
        className="hidden"
        onChange={async (e) => {
          if (e.target.files && e.target.files.length > 0) {
            const added = await processSelectedFiles(e.target.files);
            setAttachments((prev) => [...prev, ...added]);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={uploadInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={async (e) => {
          if (e.target.files && e.target.files.length > 0) {
            await handleUploadWorkspaceFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {bottomMode === 'preview' ? (
        <>
          {/* PREVIEW MODE TOP HEADER */}
          {!fullscreenPreview && (
            <>
              <header className="flex shrink-0 items-center justify-between border-b border-[#E5E7EB] bg-white px-3 py-2.5 pt-[max(10px,env(safe-area-inset-top))] dark:border-slate-800 dark:bg-slate-900">
                <div className="flex min-w-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={onExitBuild}
                    aria-label="Back"
                    className="-ml-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#374151] hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <ChevronLeft className="h-6 w-6" strokeWidth={1.8} />
                  </button>
                  <div className="min-w-0">
                    <h1 className="truncate text-[19px] font-medium leading-tight text-[#111827] dark:text-white">
                      {buildTitle}
                    </h1>
                    <p className="text-[12px] leading-tight text-[#6B7280] tabular-nums dark:text-slate-400">
                      {workspaceFiles.length} {workspaceFiles.length === 1 ? 'file' : 'files'} ·{' '}
                      {platform === 'android' ? 'Android Native' : 'Website'}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => setFullscreenPreview(true)}
                    disabled={workspaceFiles.length === 0}
                    aria-label="Expand preview"
                    className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
                      workspaceFiles.length > 0
                        ? 'text-[#4B5563] hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                        : 'text-[#C4C9D4] dark:text-slate-700'
                    }`}
                  >
                    <Maximize2 className="h-5 w-5" strokeWidth={1.7} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadBuild()}
                    disabled={workspaceFiles.length === 0}
                    aria-label="Download workspace"
                    className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
                      workspaceFiles.length > 0
                        ? 'text-[#4B5563] hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                        : 'text-[#C4C9D4] dark:text-slate-700'
                    }`}
                  >
                    <Download className="h-5 w-5" strokeWidth={1.7} />
                  </button>
                </div>
              </header>

              {/* PREVIEW SUB-BAR: Preview | Files | </> Editor | >_ Terminal  +  Publish */}
              <div className="flex shrink-0 items-center gap-1.5 border-b border-[#E5E7EB] bg-[#F8F9FB] px-2.5 py-2 sm:gap-2 sm:px-3 sm:py-2.5 dark:border-slate-800 dark:bg-slate-900/90">
                <div className="no-scrollbar flex min-w-0 flex-1 items-center justify-between gap-0.5 overflow-x-auto rounded-full border border-[#E5E7EB] bg-white p-[3px] sm:p-1 dark:border-slate-700 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setPreviewTab('preview')}
                    className={`inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-full px-2 text-[11.5px] transition-colors sm:h-9 sm:gap-1.5 sm:px-2.5 sm:text-[13px] ${
                      previewTab === 'preview'
                        ? 'bg-[#EFF1F5] font-medium text-[#111827] dark:bg-slate-700 dark:text-white'
                        : 'font-normal text-[#4B5563] hover:text-[#111827] dark:text-slate-300'
                    }`}
                  >
                    <Eye className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" strokeWidth={1.9} />
                    <span>Preview</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('files')}
                    className={`inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-full px-2 text-[11.5px] transition-colors sm:h-9 sm:gap-1.5 sm:px-2.5 sm:text-[13px] ${
                      previewTab === 'files'
                        ? 'bg-[#EFF1F5] font-medium text-[#111827] dark:bg-slate-700 dark:text-white'
                        : 'font-normal text-[#4B5563] hover:text-[#111827] dark:text-slate-300'
                    }`}
                  >
                    <Folder className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" strokeWidth={1.9} />
                    <span>Files</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewTab('editor');
                      if (!activeEditorPath && workspaceFiles.length > 0) {
                        void openFileInEditor(workspaceFiles[0].path, true);
                      }
                    }}
                    className={`inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-full px-2 text-[11.5px] transition-colors sm:h-9 sm:gap-1.5 sm:px-2.5 sm:text-[13px] ${
                      previewTab === 'editor'
                        ? 'bg-[#EFF1F5] font-medium text-[#111827] dark:bg-slate-700 dark:text-white'
                        : 'font-normal text-[#4B5563] hover:text-[#111827] dark:text-slate-300'
                    }`}
                  >
                    <Code2 className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" strokeWidth={1.9} />
                    <span>Editor</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('terminal')}
                    className={`inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-full px-2 text-[11.5px] transition-colors sm:h-9 sm:gap-1.5 sm:px-2.5 sm:text-[13px] ${
                      previewTab === 'terminal'
                        ? 'bg-[#EFF1F5] font-medium text-[#111827] dark:bg-slate-700 dark:text-white'
                        : 'font-normal text-[#4B5563] hover:text-[#111827] dark:text-slate-300'
                    }`}
                  >
                    <Terminal className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" strokeWidth={1.9} />
                    <span>Terminal</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => void handlePublishBuild()}
                  disabled={workspaceFiles.length === 0}
                  className={`h-[38px] shrink-0 rounded-full px-3.5 text-[12.5px] font-medium text-white transition-colors sm:h-[42px] sm:px-4 sm:text-[13.5px] ${
                    workspaceFiles.length > 0
                      ? 'bg-[#1C1B1F] hover:bg-black dark:bg-blue-600 dark:hover:bg-blue-700'
                      : 'bg-[#BDBDBD] dark:bg-slate-700 dark:text-slate-400'
                  }`}
                >
                  Publish
                </button>
              </div>
            </>
          )}

          {/* PREVIEW MODE BODY */}
          <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-white dark:bg-slate-950">
            {fullscreenPreview && (
              <button
                type="button"
                onClick={() => setFullscreenPreview(false)}
                aria-label="Exit fullscreen preview"
                className="fixed right-3 top-3 z-30 flex h-10 w-10 items-center justify-center rounded-full bg-slate-900/80 text-white shadow-lg backdrop-blur-xs"
              >
                <Minimize2 className="h-4.5 w-4.5" />
              </button>
            )}

            {previewTab === 'preview' && (
              <>
                {workspaceFiles.length > 0 ? (
                  platform === 'android' ? (
                    <div className="flex min-h-0 flex-1 flex-col bg-[#F8FAFC] dark:bg-slate-950">
                      {!fullscreenPreview && (
                        <div className="no-scrollbar flex shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900">
                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                              <Smartphone className="h-3 w-3" />
                              Native Android (Kotlin / Gradle)
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleRunChecks()}
                              disabled={isChecking}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                              <ShieldCheck className="h-3 w-3 text-blue-600" />
                              <span>{isChecking ? 'Checking' : 'Run checks'}</span>
                            </button>
                            {hasUndoSnapshot && (
                              <button
                                type="button"
                                onClick={() => void handleUndoBuild()}
                                title="Undo last build snapshot"
                                className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                              >
                                <Undo2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {verificationReport && !verificationReport.overallPassed && (
                        <div className="flex items-center justify-between gap-2 border-b border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/60 dark:text-rose-200">
                          <div className="flex min-w-0 items-center gap-2">
                            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                            <span className="truncate">
                              {verificationReport.syntaxErrors[0]?.message ||
                                verificationReport.previewError ||
                                'Android project check detected issues.'}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setBottomMode('chat');
                              void handleSendBuildPrompt(
                                `Fix the detected Android build/syntax errors in android-app/ and re-verify: ${
                                  verificationReport.syntaxErrors
                                    .map((e) => `${e.file || ''}:${e.line || ''} ${e.message}`)
                                    .join('; ') || verificationReport.previewError
                                }`
                              );
                            }}
                            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-rose-600 px-2.5 text-[11px] font-semibold text-white hover:bg-rose-700"
                          >
                            <Wrench className="h-3 w-3" />
                            Fix with AI
                          </button>
                        </div>
                      )}

                      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
                        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                                Android Build Toolchain
                              </h3>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                Real environment probe for APK compilation &amp; device deployment
                              </p>
                            </div>
                            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                              {workspaceFiles.length} native file{workspaceFiles.length === 1 ? '' : 's'}
                            </span>
                          </div>

                          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                            <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950">
                              <p className="text-[11px] text-slate-500">Java JDK</p>
                              <p
                                className={`mt-0.5 truncate text-xs font-bold ${
                                  verificationReport?.environmentCapabilities.java
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-amber-600 dark:text-amber-400'
                                }`}
                              >
                                {verificationReport?.environmentCapabilities.java
                                  ? verificationReport.environmentCapabilities.javaVersion || 'Installed'
                                  : 'Not installed'}
                              </p>
                            </div>
                            <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950">
                              <p className="text-[11px] text-slate-500">Gradle</p>
                              <p
                                className={`mt-0.5 truncate text-xs font-bold ${
                                  verificationReport?.environmentCapabilities.gradle
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-amber-600 dark:text-amber-400'
                                }`}
                              >
                                {verificationReport?.environmentCapabilities.gradle
                                  ? verificationReport.environmentCapabilities.gradleVersion || 'Installed'
                                  : 'Not installed'}
                              </p>
                            </div>
                            <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950">
                              <p className="text-[11px] text-slate-500">Android SDK</p>
                              <p
                                className={`mt-0.5 truncate text-xs font-bold ${
                                  verificationReport?.environmentCapabilities.androidSdk
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-amber-600 dark:text-amber-400'
                                }`}
                              >
                                {verificationReport?.environmentCapabilities.androidSdk
                                  ? 'Installed'
                                  : 'Unavailable'}
                              </p>
                            </div>
                            <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950">
                              <p className="text-[11px] text-slate-500">ADB Devices</p>
                              <p className="mt-0.5 truncate text-xs font-bold text-slate-700 dark:text-slate-300">
                                {verificationReport?.environmentCapabilities.adbDevices?.length
                                  ? verificationReport.environmentCapabilities.adbDevices.join(', ')
                                  : verificationReport?.environmentCapabilities.adb
                                  ? 'None attached'
                                  : 'Unavailable'}
                              </p>
                            </div>
                          </div>

                          {(!verificationReport?.environmentCapabilities.androidSdk ||
                            !verificationReport?.environmentCapabilities.gradle) && (
                            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                              <p className="font-semibold">
                                Native APK compilation requires Java JDK + Gradle + Android SDK
                              </p>
                              <p className="mt-1 leading-relaxed">
                                Your Kotlin, Gradle, XML layout, and AndroidManifest files are saved and verified structurally on disk. Export the Android Studio ZIP below to open and build a signed APK/AAB locally or in CI.
                              </p>
                              <div className="mt-2.5 flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() => void handleDownloadBuild()}
                                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#1C1B1F] px-3 text-xs font-semibold text-white hover:bg-black"
                                >
                                  <Archive className="h-3.5 w-3.5" />
                                  Export Android ZIP
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handlePublishBuild()}
                                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200"
                                >
                                  <Package className="h-3.5 w-3.5" />
                                  APK / Bundle Options
                                </button>
                              </div>
                            </div>
                          )}
                        </div>

                        {verificationReport?.artifacts && verificationReport.artifacts.length > 0 && (
                          <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-2xs dark:border-emerald-900/50 dark:bg-slate-900">
                            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                              Built Android Packages ({verificationReport.artifacts.length})
                            </h3>
                            <div className="mt-2.5 space-y-2">
                              {verificationReport.artifacts.map((art) => (
                                <a
                                  key={art.path}
                                  href={`/api/workspace/${encodeURIComponent(workspaceId)}/artifact?platform=android&path=${encodeURIComponent(art.path)}`}
                                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800"
                                >
                                  <span className="truncate font-mono-code font-semibold text-slate-900 dark:text-white">
                                    {art.path}
                                  </span>
                                  <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-blue-600">
                                    <Download className="h-3.5 w-3.5" />
                                    {formatBytes(art.size)}
                                  </span>
                                </a>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            Native Android Source Tree
                          </h3>
                          <div className="mt-2.5 divide-y divide-slate-100 dark:divide-slate-800">
                            {workspaceFiles.slice(0, 12).map((f) => (
                              <button
                                key={f.path}
                                type="button"
                                onClick={() => void openFileInEditor(f.path, true)}
                                className="flex w-full items-center justify-between gap-2 py-2 text-left hover:text-blue-600"
                              >
                                <span className="truncate font-mono-code text-xs text-slate-800 dark:text-slate-200">
                                  {f.path}
                                </span>
                                <span className="shrink-0 text-[11px] text-slate-400">
                                  {formatBytes(f.size)}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex min-h-0 flex-1 flex-col">
                      {/* Functional Server & Viewport Toolbar */}
                      {!fullscreenPreview && (
                        <div className="no-scrollbar flex shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900">
                          <div className="flex shrink-0 items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                serverStatus.running
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                  : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  serverStatus.running ? 'bg-emerald-500' : 'bg-slate-400'
                                }`}
                              />
                              {serverStatus.running ? `Live :${serverStatus.port}` : 'Stopped'}
                            </span>

                            <button
                              type="button"
                              onClick={() =>
                                void handleServerAction(serverStatus.running ? 'stop' : 'start')
                              }
                              disabled={previewLoading}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                              {serverStatus.running ? (
                                <>
                                  <Square className="h-2.5 w-2.5 fill-current" /> Stop
                                </>
                              ) : (
                                <>
                                  <Play className="h-2.5 w-2.5 fill-current" /> Start
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => void handleServerAction('restart')}
                              disabled={previewLoading}
                              title="Restart server & reload preview"
                              aria-label="Restart server"
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            >
                              <RefreshCw className={`h-3 w-3 ${previewLoading ? 'animate-spin' : ''}`} />
                            </button>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            {(
                              [
                                { id: 'fit', icon: Maximize2, label: 'Fit' },
                                { id: 'mobile', icon: Smartphone, label: 'Mobile' },
                                { id: 'tablet', icon: Tablet, label: 'Tablet' },
                                { id: 'desktop', icon: Monitor, label: 'Desktop' },
                              ] as const
                            ).map((vp) => {
                              const VpIcon = vp.icon;
                              return (
                                <button
                                  key={vp.id}
                                  type="button"
                                  onClick={() => setViewportMode(vp.id)}
                                  title={`${vp.label} viewport`}
                                  className={`flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium ${
                                    viewportMode === vp.id
                                      ? 'bg-slate-900 text-white dark:bg-blue-600'
                                      : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300'
                                  }`}
                                >
                                  <VpIcon className="h-3 w-3" />
                                </button>
                              );
                            })}

                            <button
                              type="button"
                              onClick={() => void handleRunChecks()}
                              disabled={isChecking}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                              <ShieldCheck className="h-3 w-3 text-blue-600" />
                              <span>{isChecking ? 'Checking' : 'Run checks'}</span>
                            </button>

                            {hasUndoSnapshot && (
                              <button
                                type="button"
                                onClick={() => void handleUndoBuild()}
                                title="Undo last build snapshot"
                                className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                              >
                                <Undo2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Error banner if real syntax/build/server error was detected */}
                      {verificationReport && !verificationReport.overallPassed && (
                        <div className="flex items-center justify-between gap-2 border-b border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/60 dark:text-rose-200">
                          <div className="flex min-w-0 items-center gap-2">
                            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                            <span className="truncate">
                              {verificationReport.syntaxErrors[0]?.message ||
                                verificationReport.previewError ||
                                'Build verification detected issues.'}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setBottomMode('chat');
                              void handleSendBuildPrompt(
                                `Fix the detected build/preview errors in this workspace and re-verify: ${
                                  verificationReport.syntaxErrors
                                    .map((e) => `${e.file || ''}:${e.line || ''} ${e.message}`)
                                    .join('; ') || verificationReport.previewError
                                }`
                              );
                            }}
                            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-rose-600 px-2.5 text-[11px] font-semibold text-white hover:bg-rose-700"
                          >
                            <Wrench className="h-3 w-3" />
                            Fix with AI
                          </button>
                        </div>
                      )}

                      {/* Live HTTP Reverse-Proxied Iframe */}
                      <div className="flex min-h-0 flex-1 items-stretch justify-center overflow-auto bg-slate-100 dark:bg-slate-950">
                        <iframe
                          key={`${workspaceId}-${previewReloadKey}`}
                          title="Live Workspace Preview"
                          src={`/workspace-preview/${encodeURIComponent(workspaceId)}/?t=${previewReloadKey}`}
                          className={`h-full border-0 bg-white transition-all ${
                            viewportMode === 'mobile'
                              ? 'w-[390px] max-w-full border-x border-slate-300 shadow-lg'
                              : viewportMode === 'tablet'
                              ? 'w-[768px] max-w-full border-x border-slate-300 shadow-lg'
                              : 'w-full'
                          }`}
                        />
                      </div>
                    </div>
                  )
                ) : (
                  /* EMPTY STATE (Exact Screenshot 2 match) */
                  <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                    <div className="flex h-16 w-16 items-center justify-center rounded-[18px] border border-[#E5E7EB] bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                      <Code2 className="h-7 w-7 text-[#4B5563] dark:text-slate-300" strokeWidth={1.9} />
                    </div>
                    <h2 className="mt-5 text-[21px] font-semibold tracking-[-0.015em] text-[#111827] dark:text-white">
                      Your build will appear here
                    </h2>
                    <p className="mt-2 max-w-[295px] text-[14.5px] leading-[1.45] text-[#4B5563] dark:text-slate-400">
                      Describe a supported {platform === 'android' ? 'native Android app' : 'website'} in Chat. Generated source is checked before it enters your workspace.
                    </p>
                    <button
                      type="button"
                      onClick={() => setBottomMode('chat')}
                      className="mt-6 inline-flex min-h-[46px] items-center justify-center rounded-full bg-[#1C1B1F] px-6 text-[14px] font-medium text-white transition-transform hover:bg-black active:scale-95 dark:bg-white dark:text-slate-900"
                    >
                      Back to chat
                    </button>
                  </div>
                )}
              </>
            )}

            {previewTab === 'files' && (
              <div className="flex h-full min-h-0 flex-col p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {platform === 'android' ? 'Android' : 'Website'} Files ({workspaceFiles.length})
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setNewEntryModal('file');
                        setNewEntryPath('');
                      }}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-blue-600 px-2.5 text-xs font-semibold text-white"
                    >
                      <FilePlus className="h-3.5 w-3.5" />
                      File
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNewEntryModal('folder');
                        setNewEntryPath('');
                      }}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                      Folder
                    </button>
                    <button
                      type="button"
                      onClick={() => uploadInputRef.current?.click()}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Upload
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadBuild()}
                      disabled={workspaceFiles.length === 0}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      ZIP
                    </button>
                  </div>
                </div>

                {/* Search filter */}
                <div className="mb-3 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
                  <Search className="h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={fileSearchQuery}
                    onChange={(e) => setFileSearchQuery(e.target.value)}
                    placeholder="Filter workspace files..."
                    className="w-full bg-transparent text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
                  />
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto">
                  {filteredFiles.length === 0 ? (
                    <p className="py-12 text-center text-sm text-slate-500">
                      {workspaceFiles.length === 0
                        ? `No ${platform} files on workspace disk yet. Describe an app in Chat or upload files.`
                        : 'No files matched your filter.'}
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                      {filteredFiles.map((file) => (
                        <div
                          key={file.path}
                          className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                        >
                          <button
                            type="button"
                            onClick={() => void openFileInEditor(file.path, true)}
                            className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                          >
                            <FileCode className="h-4.5 w-4.5 shrink-0 text-blue-600" />
                            <div className="min-w-0">
                              <p className="truncate font-mono-code text-xs font-semibold text-slate-900 dark:text-white">
                                {file.path}
                              </p>
                              <p className="text-[11px] tabular-nums text-slate-400">
                                {formatBytes(file.size)} · {file.language}
                              </p>
                            </div>
                          </button>

                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleDownloadSingleFile(file.path)}
                              aria-label={`Download ${file.path}`}
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRenameTarget(file.path);
                                setRenameValue(file.path);
                              }}
                              aria-label={`Rename ${file.path}`}
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteConfirmTarget(file.path)}
                              aria-label={`Delete ${file.path}`}
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {previewTab === 'editor' && (
              <CodeEditor
                files={workspaceFiles}
                openTabs={openTabs}
                activePath={activeEditorPath}
                buffers={editorBuffers}
                dirtyPaths={dirtyPaths}
                errorMarkers={verificationReport?.syntaxErrors || []}
                isSaving={isSavingFile}
                onSelectTab={(p) => {
                  if (editorBuffers[p] === undefined) {
                    void openFileInEditor(p, false);
                  } else {
                    setActiveEditorPath(p);
                  }
                }}
                onCloseTab={(p) => {
                  setOpenTabs((prev) => {
                    const next = prev.filter((x) => x !== p);
                    if (activeEditorPath === p) {
                      setActiveEditorPath(next[next.length - 1] || '');
                    }
                    return next;
                  });
                }}
                onChangeBuffer={(p, nextVal) => {
                  setEditorBuffers((prev) => ({ ...prev, [p]: nextVal }));
                  setDirtyPaths((prev) => ({ ...prev, [p]: true }));
                }}
                onSaveFile={handleSaveEditorFile}
                onRunPreview={async () => {
                  if (activeEditorPath && dirtyPaths[activeEditorPath]) {
                    await handleSaveEditorFile(activeEditorPath);
                  }
                  if (platform === 'website') {
                    await handleServerAction('restart');
                  } else {
                    await handleRunChecks();
                  }
                  setPreviewTab('preview');
                }}
              />
            )}

            {previewTab === 'terminal' && (
              <div className="flex h-full flex-col">
                <TermuxView
                  workspaceId={workspaceId}
                  platform={platform}
                  capabilities={verificationReport?.environmentCapabilities ?? null}
                  projectFiles={projectFiles}
                  onRefreshFiles={onRefreshProjectFiles}
                  onWorkspaceSynced={() => refreshWorkspace(platform)}
                  onAskAi={(p) => {
                    setBottomMode('chat');
                    void handleSendBuildPrompt(p);
                  }}
                />
              </div>
            )}
          </div>
        </>
      ) : bottomMode === 'artifacts' ? (
        /* ARTIFACTS & 100-MARK VERIFICATION REPORT VIEW */
        <div className="flex min-h-0 flex-1 flex-col bg-[#F8FAFC] dark:bg-slate-950">
          <header className="flex shrink-0 items-center justify-between border-b border-[#E5E7EB] bg-white px-4 py-3 pt-[max(12px,env(safe-area-inset-top))] dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h2 className="text-[17px] font-semibold text-[#111827] dark:text-white">
                Verification &amp; Artifacts
              </h2>
              <p className="text-xs text-[#6B7280] dark:text-slate-400">
                Real disk, compiler, terminal, and live preview evidence
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleRunChecks()}
              disabled={isChecking}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1C1B1F] px-3.5 text-xs font-semibold text-white hover:bg-black disabled:opacity-50 dark:bg-blue-600"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {isChecking ? 'Verifying...' : 'Run checks'}
            </button>
          </header>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
            {/* 100-Mark Score Card */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Evidence-Based Evaluation
                  </p>
                  <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {verificationReport ? `${verificationReport.totalScore} / ${verificationReport.maxScore}` : 'Not verified'}
                  </p>
                </div>
                {verificationReport && (
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold ${
                      verificationReport.overallPassed
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                    }`}
                  >
                    {verificationReport.overallPassed ? 'PASS' : 'NEEDS ATTENTION'}
                  </span>
                )}
              </div>

              {verificationReport && (
                <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                  {verificationReport.breakdown.map((item) => (
                    <div key={item.key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          {item.label}
                        </span>
                        <span className="font-mono-code font-bold tabular-nums text-slate-900 dark:text-white">
                          {item.score}/{item.max}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{item.evidence}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Acceptance Requirements List */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Acceptance Criteria ({requirements.length})
              </h3>
              {requirements.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">
                  Requirements are registered automatically when you ask the builder agent to create or modify an app.
                </p>
              ) : (
                <div className="mt-3 space-y-2.5">
                  {requirements.map((req) => (
                    <div
                      key={req.id}
                      className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950"
                    >
                      {req.status === 'verified' ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      ) : req.status === 'failed' ? (
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                      ) : (
                        <span className="mt-1 h-3 w-3 shrink-0 rounded-full border-2 border-slate-400" />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          {req.id}: {req.title}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {req.evidence}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Container Runtime & Build Output */}
            {verificationReport && (
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Runtime &amp; Compiler Output
                </h3>
                <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    Node {verificationReport.environmentCapabilities.node || 'unavailable'}
                  </span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    npm {verificationReport.environmentCapabilities.npm || 'unavailable'}
                  </span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    Android SDK: {verificationReport.environmentCapabilities.androidSdk ? 'installed' : 'unavailable'}
                  </span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    Preview HTTP: {verificationReport.previewHttpStatus ?? 'none'}
                  </span>
                </div>
                {verificationReport.buildOutput && (
                  <pre className="font-mono-code mt-3 max-h-48 overflow-auto whitespace-pre-wrap rounded-xl bg-[#0F172A] p-3 text-[11.5px] text-slate-200">
                    {verificationReport.buildOutput}
                  </pre>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* CHAT MODE WITH COMPREHENSIVE STATUS TRACKER */
        <>
          <header className="flex shrink-0 items-center justify-between bg-white px-3 py-2.5 pt-[max(10px,env(safe-area-inset-top))] dark:bg-slate-900">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onOpenDrawer}
                aria-label="Open navigation drawer"
                className="-ml-1 flex h-11 w-11 items-center justify-center rounded-full text-[#3C4043] hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Menu className="h-6 w-6" strokeWidth={1.9} />
              </button>
              <ModelBrandLogo style="sujith" className="h-5 w-5" />
              <span className="truncate text-[20px] font-normal tracking-[-0.01em] text-[#3C4043]">
                {buildTitle === 'Build ai chat' ? 'SUJITH AI' : buildTitle}
              </span>
            </div>

            <button
              type="button"
              onClick={() => void handleStartNewBuild()}
              aria-label="Start new build"
              className="flex h-11 w-11 items-center justify-center rounded-full text-[#9CA3AF] hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            >
              <Plus className="h-6 w-6" strokeWidth={1.8} />
            </button>
          </header>

          <main className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <p className="max-w-[290px] text-[15px] text-[#5F6368] dark:text-slate-400">
                  Describe the {platform === 'website' ? 'website' : 'Android app'} you want to build. The autonomous agent plans, writes real workspace files, builds, and verifies live preview.
                </p>
              </div>
            ) : (
              <div className="mx-auto max-w-2xl space-y-5">
                {messages.map((msg, idx) => {
                  const isLast = idx === messages.length - 1;
                  if (msg.role === 'user') {
                    return (
                      <div key={msg.id} className="space-y-2">
                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className="flex flex-col items-start gap-1.5 rounded-2xl bg-[#F3F4F6] p-2.5 dark:bg-slate-800/80">
                            {msg.attachments.map((att) => (
                              <div
                                key={att.id}
                                className="inline-flex max-w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                              >
                                {att.kind === 'image' && att.previewUrl ? (
                                  <img
                                    src={att.previewUrl}
                                    alt={att.name}
                                    className="h-5 w-5 rounded object-cover"
                                  />
                                ) : (
                                  <FileText className="h-3.5 w-3.5 text-slate-400" />
                                )}
                                <span className="truncate font-medium">{att.name}</span>
                              </div>
                            ))}
                          </div>
                        )}
                        {msg.content && (
                          <div className="rounded-[20px] bg-[#F1F3F5] px-4 py-3 text-[15px] text-[#111827] dark:bg-slate-800 dark:text-white">
                            {msg.content}
                          </div>
                        )}
                        <div className="flex items-center justify-end gap-1 pr-1 text-[#747775]">
                          <button
                            type="button"
                            onClick={async () => {
                              await navigator.clipboard.writeText(msg.content);
                              setCopiedId(msg.id);
                              setTimeout(() => setCopiedId(null), 1500);
                            }}
                            aria-label="Copy prompt"
                            className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            {copiedId === msg.id ? (
                              <Check className="h-4 w-4 text-emerald-600" />
                            ) : (
                              <Copy className="h-4 w-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setPromptInput(msg.content)}
                            aria-label="Edit prompt"
                            className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  }

                  const streamingThis = isBuilding && isLast;
                  const steps = msg.timeline || [];
                  const isCardExpanded =
                    expandedCards[msg.id] !== undefined
                      ? expandedCards[msg.id]
                      : !streamingThis && steps.length > 0;

                  const editedFromSteps: Array<{ path: string }> = [];
                  const seenPaths = new Set<string>();
                  if (steps && steps.length > 0) {
                    for (const s of steps) {
                      if (s.files && Array.isArray(s.files)) {
                        for (const f of s.files) {
                          if (f.path && !seenPaths.has(f.path)) {
                            seenPaths.add(f.path);
                            editedFromSteps.push({ path: f.path });
                          }
                        }
                      }
                    }
                  }
                  const displayFiles =
                    editedFromSteps.length > 0
                      ? editedFromSteps
                      : workspaceFiles.map((f) => ({ path: f.path }));

                  return (
                    <div key={msg.id} className="space-y-3">
                      <p className="text-[13.5px] text-[#5F6368] tabular-nums dark:text-slate-400">
                        {msg.modelLabel || activeModel.label} •{' '}
                        {streamingThis
                          ? `Running for ${elapsedSec}s`
                          : `Ran for ${msg.elapsedSeconds || 1}s`}
                      </p>

                      {/* RUNNING / STREAMING BUILD STATUS */}
                      {streamingThis && (
                        <div className="space-y-2">
                          {!isCardExpanded ? (
                            <div className="space-y-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedCards((prev) => ({ ...prev, [msg.id]: true }))
                                }
                                className="group inline-flex items-center gap-2 text-left"
                              >
                                <FourColorRingBadge kind={msg.actionKind || 'thought'} />
                                <span className="text-[14.5px] font-normal text-[#1F1F1F] group-hover:text-blue-600 dark:text-[#E3E3E3] dark:group-hover:text-blue-400">
                                  {msg.agentStatus || 'Thinking'}
                                </span>
                                <ChevronRight className="h-4 w-4 text-[#5F6368] group-hover:text-slate-600 dark:group-hover:text-slate-300" />
                              </button>
                              <div>
                                <button
                                  type="button"
                                  onClick={handleStopBuild}
                                  className="inline-flex items-center gap-1.5 pl-0.5 text-[12.5px] text-[#5F6368] hover:text-[#1F1F1F] dark:text-slate-400 dark:hover:text-slate-200 transition-colors"
                                >
                                  <span className="flex h-3.5 w-3.5 items-center justify-center rounded-[2px] border border-[#5F6368] dark:border-slate-400" />
                                  <span>Stop build</span>
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xs dark:border-[#374151] dark:bg-[#1E1F20]">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedCards((prev) => ({ ...prev, [msg.id]: false }))
                                  }
                                  className="flex w-full items-center justify-between px-3.5 py-2.5 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <FourColorRingBadge kind={msg.actionKind || 'thought'} />
                                    <span className="text-[14.5px] font-medium text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
                                      {msg.agentStatus || 'Working'}
                                    </span>
                                  </div>
                                  <ChevronDown className="h-4 w-4 shrink-0 text-[#5F6368] dark:text-slate-400" />
                                </button>

                                <div className="space-y-3 border-t border-[#F1F3F4] px-4 py-3 dark:border-slate-800">
                                  {steps.length === 0 ? (
                                    <div className="flex items-center gap-2.5 py-1 text-[13px] text-[#5F6368] dark:text-slate-400">
                                      <Lightbulb className="h-4 w-4 shrink-0 text-[#5F6368]" strokeWidth={1.6} />
                                      <span>Thinking...</span>
                                    </div>
                                  ) : (
                                    <div className="space-y-3">
                                      {steps.map((step) => {
                                        const isThought = step.kind === 'thought';
                                        const isPlan = step.kind === 'plan';
                                        const isRead = step.kind === 'read';
                                        const isEdit = step.kind === 'edit';
                                        const isCommand = step.kind === 'command';
                                        const isVerify = step.kind === 'verify';
                                        const isFix = step.kind === 'fix';

                                        const StepIcon = isThought
                                          ? Lightbulb
                                          : isPlan
                                          ? Code2
                                          : isRead
                                          ? FileText
                                          : isEdit
                                          ? Pencil
                                          : isCommand
                                          ? Terminal
                                          : isVerify
                                          ? ShieldCheck
                                          : isFix
                                          ? Wrench
                                          : Lightbulb;

                                        return (
                                          <div key={step.id} className="space-y-1">
                                            <div className="flex items-center justify-between gap-2 text-[13px] text-[#1F1F1F] dark:text-[#E3E3E3]">
                                              <div className="flex items-center gap-2.5 min-w-0">
                                                <StepIcon
                                                  className={`h-4 w-4 shrink-0 ${
                                                    isFix
                                                      ? 'text-[#D93025]'
                                                      : 'text-[#5F6368] dark:text-slate-400'
                                                  }`}
                                                  strokeWidth={1.6}
                                                />
                                                <span
                                                  className={`truncate ${
                                                    isPlan || isFix ? 'font-medium' : 'font-normal'
                                                  }`}
                                                >
                                                  {step.label}
                                                </span>
                                              </div>
                                              {step.status === 'success' && !step.files?.length && (
                                                <CheckCircle2
                                                  className="h-4 w-4 shrink-0 text-[#1E8E3E]"
                                                  strokeWidth={2}
                                                />
                                              )}
                                              {step.status === 'running' && (
                                                <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
                                              )}
                                              {step.status === 'error' && (
                                                <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
                                              )}
                                            </div>

                                            {step.files && step.files.length > 0 ? (
                                              <div className="pl-6 space-y-1 pt-0.5">
                                                {step.files.map((f, fi) => (
                                                  <div
                                                    key={fi}
                                                    className="flex items-center justify-between text-[12.5px] font-mono-code text-[#1F1F1F] dark:text-[#E3E3E3]"
                                                  >
                                                    <span className="truncate">{f.path}</span>
                                                    <CheckCircle2
                                                      className="h-4 w-4 shrink-0 text-[#1E8E3E]"
                                                      strokeWidth={2}
                                                    />
                                                  </div>
                                                ))}
                                              </div>
                                            ) : step.detail ? (
                                              <p className="pl-6 text-[12px] text-[#5F6368] dark:text-slate-400 truncate">
                                                {step.detail}
                                              </p>
                                            ) : null}

                                            {step.command && (
                                              <p className="pl-6 font-mono-code text-[11.5px] text-[#1A73E8] dark:text-blue-300 truncate">
                                                $ {step.command}
                                              </p>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div>
                                <button
                                  type="button"
                                  onClick={handleStopBuild}
                                  className="inline-flex items-center gap-1.5 pl-0.5 text-[12.5px] text-[#5F6368] hover:text-[#1F1F1F] dark:text-slate-400 dark:hover:text-slate-200 transition-colors"
                                >
                                  <span className="flex h-3.5 w-3.5 items-center justify-center rounded-[2px] border border-[#5F6368] dark:border-slate-400" />
                                  <span>Stop build</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* COMPLETED BUILD STATUS */}
                      {!streamingThis && !msg.isError && (
                        <div className="space-y-3">
                          {isCardExpanded && steps.length > 0 ? (
                            <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xs dark:border-[#374151] dark:bg-[#1E1F20]">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedCards((prev) => ({ ...prev, [msg.id]: false }))
                                }
                                className="flex w-full items-center justify-between px-3.5 py-2.5 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <ModelBrandLogo style="sujith" className="h-4 w-4" />
                                  <span className="text-[14.5px] font-medium text-[#1F1F1F] truncate">
                                    Build complete
                                  </span>
                                </div>
                                <ChevronDown className="h-4 w-4 shrink-0 text-[#5F6368] dark:text-slate-400" />
                              </button>

                              <div className="space-y-3 border-t border-[#F1F3F4] px-4 py-3 dark:border-slate-800">
                                {steps.map((step) => {
                                  const isThought = step.kind === 'thought';
                                  const isPlan = step.kind === 'plan';
                                  const isRead = step.kind === 'read';
                                  const isEdit = step.kind === 'edit';
                                  const isCommand = step.kind === 'command';
                                  const isVerify = step.kind === 'verify';
                                  const isFix = step.kind === 'fix';

                                  const StepIcon = isThought
                                    ? Lightbulb
                                    : isPlan
                                    ? Code2
                                    : isRead
                                    ? FileText
                                    : isEdit
                                    ? Pencil
                                    : isCommand
                                    ? Terminal
                                    : isVerify
                                    ? ShieldCheck
                                    : isFix
                                    ? Wrench
                                    : Lightbulb;

                                  return (
                                    <div key={step.id} className="space-y-1">
                                      <div className="flex items-center justify-between gap-2 text-[13px] text-[#1F1F1F] dark:text-[#E3E3E3]">
                                        <div className="flex items-center gap-2.5 min-w-0">
                                          <StepIcon
                                            className={`h-4 w-4 shrink-0 ${
                                              isFix
                                                ? 'text-[#D93025]'
                                                : 'text-[#5F6368] dark:text-slate-400'
                                            }`}
                                            strokeWidth={1.6}
                                          />
                                          <span
                                            className={`truncate ${
                                              isPlan || isFix ? 'font-medium' : 'font-normal'
                                            }`}
                                          >
                                            {step.label}
                                          </span>
                                        </div>
                                        {!step.files?.length && (
                                          <CheckCircle2
                                            className="h-4 w-4 shrink-0 text-[#1E8E3E]"
                                            strokeWidth={2}
                                          />
                                        )}
                                      </div>

                                      {step.files && step.files.length > 0 ? (
                                        <div className="pl-6 space-y-1 pt-0.5">
                                          {step.files.map((f, fi) => (
                                            <div
                                              key={fi}
                                              className="flex items-center justify-between text-[12.5px] font-mono-code text-[#1F1F1F] dark:text-[#E3E3E3]"
                                            >
                                              <span className="truncate">{f.path}</span>
                                              <CheckCircle2
                                                className="h-4 w-4 shrink-0 text-[#1E8E3E]"
                                                strokeWidth={2}
                                              />
                                            </div>
                                          ))}
                                        </div>
                                      ) : step.detail ? (
                                        <p className="pl-6 text-[12px] text-[#5F6368] dark:text-slate-400 truncate">
                                          {step.detail}
                                        </p>
                                      ) : null}

                                      {step.command && (
                                        <p className="pl-6 font-mono-code text-[11.5px] text-[#1A73E8] dark:text-blue-300 truncate">
                                          $ {step.command}
                                        </p>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedCards((prev) => ({ ...prev, [msg.id]: true }))
                              }
                              className="group inline-flex items-center gap-2 text-left"
                            >
                              <ModelBrandLogo style="sujith" className="h-4 w-4" />
                              <span className="text-[14.5px] font-medium text-[#1F1F1F] group-hover:text-blue-600">
                                Build complete
                              </span>
                              <ChevronRight className="h-4 w-4 text-[#5F6368] group-hover:text-slate-600" />
                            </button>
                          )}

                          {/* Created / Edited Files Card */}
                          {displayFiles.length > 0 && (
                            <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xs divide-y divide-slate-100 dark:border-[#374151] dark:bg-[#1E1F20] dark:divide-slate-800/80">
                              {displayFiles.map((file) => (
                                <button
                                  key={file.path}
                                  type="button"
                                  onClick={() => void openFileInEditor(file.path, true)}
                                  className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                                >
                                  <span className="font-mono-code text-[14px] text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
                                    {file.path}
                                  </span>
                                  <CheckCircle2
                                    className="h-4.5 w-4.5 shrink-0 text-[#1E8E3E]"
                                    strokeWidth={2}
                                  />
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {!streamingThis && msg.isError && (
                        <div className="space-y-2.5 border-l-2 border-[#DC2626] py-1 pl-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[13.5px] font-normal text-[#374151] dark:text-slate-200">
                              This request needs your attention.
                            </span>
                            <span className="rounded-md bg-[#FEE2E2] px-2 py-0.5 font-mono-code text-[11px] font-semibold text-[#B91C1C]">
                              HTTP {msg.errorCode || 500} · BUILD_ERROR
                            </span>
                          </div>
                          <p className="text-[12.5px] font-medium underline text-[#4B5563] dark:text-slate-300">
                            Error details
                          </p>
                          <p className="text-[13.5px] leading-relaxed text-[#4B5563] dark:text-slate-300">
                            {msg.content}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {!isBuilding && (
                              <button
                                type="button"
                                onClick={() => {
                                  const idx = messages.findIndex((m) => m.id === msg.id);
                                  const prevUser = [...messages]
                                    .slice(0, idx)
                                    .reverse()
                                    .find((m) => m.role === 'user');
                                  if (!prevUser) return;
                                  const trimmed = messages.filter(
                                    (m) => m.id !== msg.id && m.id !== prevUser.id
                                  );
                                  void handleSendBuildPrompt(prevUser.content, trimmed);
                                }}
                                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 text-xs font-semibold text-red-700 hover:bg-red-100"
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                                Retry
                              </button>
                            )}
                            {onOpenApiKeys &&
                              (msg.errorCode === 401 ||
                                msg.errorCode === 403 ||
                                msg.errorCode === 503 ||
                                /api key|integration|sk-sujith/i.test(msg.content)) && (
                                <button
                                  type="button"
                                  onClick={onOpenApiKeys}
                                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                                >
                                  Open SUJITH API Keys
                                </button>
                              )}
                          </div>
                        </div>
                      )}

                      {!streamingThis && msg.content && !msg.isError && (
                        <div className="space-y-3">
                          <MarkdownRenderer content={msg.content} />
                          {workspaceFiles.length > 0 && (
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setBottomMode('preview');
                                  setPreviewTab('preview');
                                }}
                                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#1C1B1F] px-4 text-xs font-medium text-white dark:bg-blue-600"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                Open Preview ({workspaceFiles.length} file{workspaceFiles.length === 1 ? '' : 's'})
                              </button>
                              <button
                                type="button"
                                onClick={() => setBottomMode('artifacts')}
                                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                              >
                                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                                Report ({verificationReport?.totalScore ?? 0}/100)
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
                <div ref={chatEndRef} />
              </div>
            )}
          </main>

          {/* BUILD CHAT COMPOSER */}
          <div className="mx-auto w-full max-w-2xl shrink-0 px-3 pb-2">
            <div className="mb-2 inline-flex items-center gap-0.5 rounded-full bg-[#F1F3F5] p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => void handleSwitchPlatform('website')}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium transition-colors ${
                  platform === 'website'
                    ? 'bg-white text-[#111827] shadow-2xs dark:bg-slate-900 dark:text-white'
                    : 'text-[#6B7280] dark:text-slate-400'
                }`}
              >
                <Globe className="h-3.5 w-3.5" strokeWidth={1.8} />
                Website
              </button>
              <button
                type="button"
                onClick={() => void handleSwitchPlatform('android')}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium transition-colors ${
                  platform === 'android'
                    ? 'bg-white text-[#111827] shadow-2xs dark:bg-slate-900 dark:text-white'
                    : 'text-[#6B7280] dark:text-slate-400'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" strokeWidth={1.8} />
                Android
              </button>
            </div>

            <div className="rounded-[26px] border border-[#E5E7EB] bg-white p-3.5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] dark:border-slate-700 dark:bg-slate-900">
              {attachments.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {attachments.map((att) => (
                    <span
                      key={att.id}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                    >
                      <span className="max-w-[120px] truncate">{att.name}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setAttachments((prev) => prev.filter((i) => i.id !== att.id))
                        }
                        aria-label={`Remove ${att.name}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <textarea
                rows={2}
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendBuildPrompt();
                  }
                }}
                placeholder="Make changes, add new features, ask for anything"
                className="max-h-32 min-h-[46px] w-full resize-none bg-transparent text-[16px] leading-[1.4] text-[#111827] placeholder:text-[#6B7280] focus:outline-none dark:text-white dark:placeholder:text-slate-400"
              />

              <div className="mt-2.5 flex items-center justify-between gap-2">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setAttachMenuOpen((prev) => !prev)}
                    aria-label="Attach files and options"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#E5E7EB] bg-white text-[#4B5563] hover:bg-slate-50 active:scale-95 transition-all dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Plus
                      className={`h-5 w-5 transition-transform duration-150 ${
                        attachMenuOpen ? 'rotate-45 text-blue-600' : ''
                      }`}
                      strokeWidth={1.8}
                    />
                  </button>

                  <AttachMenu
                    open={attachMenuOpen}
                    onClose={() => setAttachMenuOpen(false)}
                    onSelect={handleAttachAction}
                    showGitHub={true}
                  />
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <ModelSelectorPopup
                    modelLabel={activeModel.label}
                    iconStyle={activeModel.iconStyle}
                    thinkingOverride={thinkingOverride}
                    onSelectTier={(tier) => onSelectTier?.(tier)}
                    onOpenModelSheet={onOpenModelSheet}
                    models={models}
                    onSelectModel={(id) => onSelectModel?.(id)}
                    className="min-w-0"
                  />

                  <button
                    type="button"
                    onClick={toggleVoiceInput}
                    aria-label="Voice dictation"
                    className={`flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
                      isListening
                        ? 'border-red-300 bg-red-50 text-red-600'
                        : 'border-[#E5E7EB] bg-white text-[#374151] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {isListening ? <MicOff className="h-4.5 w-4.5" /> : <Mic className="h-4.5 w-4.5" />}
                  </button>

                  {isBuilding ? (
                    <button
                      type="button"
                      onClick={handleStopBuild}
                      aria-label="Stop build"
                      className="relative flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#1C1B1F] dark:bg-slate-900 dark:text-white"
                    >
                      <svg
                        viewBox="0 0 36 36"
                        className="h-10 w-10 animate-spin"
                        style={{ animationDuration: '1.6s' }}
                        aria-hidden="true"
                      >
                        <circle
                          cx="18"
                          cy="18"
                          r="16"
                          fill="none"
                          stroke="#E5E7EB"
                          strokeWidth="2.4"
                        />
                        <circle
                          cx="18"
                          cy="18"
                          r="16"
                          fill="none"
                          stroke="#1C1B1F"
                          strokeWidth="2.4"
                          strokeDasharray="68 100"
                          strokeLinecap="round"
                        />
                      </svg>
                      <span className="absolute h-3 w-3 rounded-[2.5px] bg-[#1C1B1F] dark:bg-white" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleSendBuildPrompt()}
                      disabled={!promptInput.trim() && attachments.length === 0}
                      aria-label="Build app"
                      className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
                        promptInput.trim() || attachments.length > 0
                          ? 'bg-[#1C1B1F] text-white dark:bg-blue-600'
                          : 'bg-[#E5E7EB] text-[#9CA3AF] dark:bg-slate-800 dark:text-slate-500'
                      }`}
                    >
                      <ArrowUp className="h-4.5 w-4.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* PERSISTENT BOTTOM SWITCHER BAR */}
      {!fullscreenPreview && (
        <div className="relative flex shrink-0 items-center justify-between gap-3 border-t border-[#F1F5F9] bg-white px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-2.5 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={onExitBuild}
            aria-label="Back to Playground"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#4B5563] hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-5 w-5" strokeWidth={1.9} />
          </button>

          <div className="flex flex-1 max-w-[260px] items-center rounded-full bg-[#F1F3F5] p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setBottomMode('chat')}
              className={`h-9 flex-1 rounded-full text-[14.5px] transition-all ${
                bottomMode === 'chat'
                  ? 'bg-white font-semibold text-[#111827] shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'font-medium text-[#4B5563] dark:text-slate-400'
              }`}
            >
              Chat
            </button>
            <button
              type="button"
              onClick={() => setBottomMode('preview')}
              className={`h-9 flex-1 rounded-full text-[14.5px] transition-all ${
                bottomMode === 'preview' || bottomMode === 'artifacts'
                  ? 'bg-white font-semibold text-[#111827] shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'font-medium text-[#4B5563] dark:text-slate-400'
              }`}
            >
              Preview
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMoreMenuOpen((v) => !v)}
            aria-label="More build options"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#4B5563] hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <MoreHorizontal className="h-5 w-5" strokeWidth={1.9} />
          </button>

          {moreMenuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setMoreMenuOpen(false)} />
              <div className="absolute bottom-[calc(100%+8px)] right-3 z-50 w-52 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setBottomMode('artifacts');
                  }}
                  className="flex min-h-[40px] w-full items-center gap-2 rounded-xl px-3 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  Verification Report
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void handleRunChecks();
                  }}
                  className="flex min-h-[40px] w-full items-center gap-2 rounded-xl px-3 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <ShieldCheck className="h-4 w-4 text-blue-600" />
                  Run verification checks
                </button>
                {hasUndoSnapshot && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      void handleUndoBuild();
                    }}
                    className="flex min-h-[40px] w-full items-center gap-2 rounded-xl px-3 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Undo2 className="h-4 w-4" />
                    Undo last build
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void handlePublishBuild();
                  }}
                  disabled={workspaceFiles.length === 0}
                  className="flex min-h-[40px] w-full items-center gap-2 rounded-xl px-3 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Save className="h-4 w-4" />
                  Save to My apps
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void handleResetCurrentWorkspace();
                  }}
                  className="flex min-h-[40px] w-full items-center gap-2 rounded-xl px-3 text-left text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="h-4 w-4" />
                  Reset Workspace
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* New File / Folder Modal */}
      {newEntryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="fixed inset-0" onClick={() => setNewEntryModal(null)} />
          <form
            onSubmit={handleConfirmNewEntry}
            className="relative z-10 w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Create New {newEntryModal === 'folder' ? 'Folder' : 'File'}
            </h3>
            <input
              type="text"
              autoFocus
              value={newEntryPath}
              onChange={(e) => setNewEntryPath(e.target.value)}
              placeholder={newEntryModal === 'folder' ? 'e.g. src/components' : 'e.g. src/app.js'}
              className="font-mono-code mt-3 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewEntryModal(null)}
                className="h-10 rounded-xl px-4 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-10 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Rename File Modal */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="fixed inset-0" onClick={() => setRenameTarget(null)} />
          <form
            onSubmit={handleRenameEntry}
            className="relative z-10 w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Rename File</h3>
            <input
              type="text"
              autoFocus
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="font-mono-code mt-3 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="h-10 rounded-xl px-4 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-10 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white"
              >
                Rename
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="fixed inset-0" onClick={() => setDeleteConfirmTarget(null)} />
          <div className="relative z-10 w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Delete File</h3>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
              Permanently remove{' '}
              <span className="font-mono-code font-semibold text-slate-900 dark:text-white">
                {deleteConfirmTarget}
              </span>{' '}
              from your {platform} workspace?
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmTarget(null)}
                className="h-10 rounded-xl px-4 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteWorkspaceFile(deleteConfirmTarget)}
                className="h-10 rounded-xl bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Save / Publish & Package Modal */}
      {saveDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="fixed inset-0" onClick={() => setSaveDialogOpen(false)} />
          <div className="relative z-10 max-h-[88vh] w-full max-w-md overflow-y-auto rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {platform === 'android'
                    ? 'Publish Native Android App'
                    : 'Publish Live Website'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {platform === 'android'
                    ? 'Build APK/AAB packages or export your Android Studio project.'
                    : 'Generate production deploy configs, verify live hosting, or download ZIP.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSaveDialogOpen(false)}
                aria-label="Close publish dialog"
                className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {platform === 'website' ? (
              <div className="mt-4 space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={generateWebConfigs}
                    onChange={(e) => setGenerateWebConfigs(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  Generate vercel.json &amp; netlify.toml deploy configs
                </label>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleRunPublish()}
                    disabled={publishLoading}
                    className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    <Globe className="h-3.5 w-3.5" />
                    {publishLoading ? 'Building & Publishing...' : 'Build & Publish Live Website'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadBuild()}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Archive className="h-3.5 w-3.5" />
                    ZIP
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950">
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'debug-apk', label: 'Debug APK' },
                      { id: 'release-apk', label: 'Release APK' },
                      { id: 'release-aab', label: 'Bundle .aab' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAndroidTarget(opt.id)}
                      className={`h-9 rounded-xl border text-[11.5px] font-semibold transition-colors ${
                        androidTarget === opt.id
                          ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                          : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleRunPublish()}
                    disabled={publishLoading}
                    className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <Package className="h-3.5 w-3.5" />
                    {publishLoading ? 'Running Gradle...' : 'Build Signed / Debug Package'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadBuild()}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Archive className="h-3.5 w-3.5" />
                    Android ZIP
                  </button>
                </div>

                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Play Store release bundles require signingConfig (keystore.jks) plus Java JDK, Gradle, and Android SDK installed in your build environment.
                </p>
              </div>
            )}

            {publishResult && (
              <div
                className={`mt-3 space-y-2 rounded-2xl border p-3 text-xs ${
                  publishResult.ok
                    ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/50 dark:bg-emerald-950/30'
                    : 'border-amber-200 bg-amber-50/70 dark:border-amber-900/50 dark:bg-amber-950/30'
                }`}
              >
                {publishResult.publishedUrl && (
                  <a
                    href={publishResult.publishedUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 font-semibold text-blue-600 underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open Live Preview URL ({publishResult.publishedUrl})
                  </a>
                )}

                {(publishResult.missingTools || []).length > 0 && (
                  <p className="font-semibold text-amber-800 dark:text-amber-300">
                    Missing container tools: {(publishResult.missingTools || []).join(', ')}
                  </p>
                )}

                {(publishResult.instructions || []).length > 0 && (
                  <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-slate-700 dark:text-slate-300">
                    {(publishResult.instructions || []).map((inst, i) => (
                      <li key={i}>{inst}</li>
                    ))}
                  </ul>
                )}

                {(publishResult.artifacts || []).length > 0 && (
                  <div className="space-y-1">
                    {(publishResult.artifacts || []).map((art) => (
                      <a
                        key={art.path}
                        href={`/api/workspace/${encodeURIComponent(workspaceId)}/artifact?platform=${encodeURIComponent(platform)}&path=${encodeURIComponent(art.path)}`}
                        className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 dark:bg-slate-900 dark:text-blue-400"
                      >
                        <span className="truncate font-mono-code">{art.name}</span>
                        <span>{formatBytes(art.size)}</span>
                      </a>
                    ))}
                  </div>
                )}

                {publishResult.logs && (
                  <pre className="font-mono-code max-h-28 overflow-auto whitespace-pre-wrap rounded-xl bg-slate-900 p-2 text-[10.5px] text-slate-200">
                    {publishResult.logs}
                  </pre>
                )}
              </div>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const finalName = saveAppName.trim() || buildTitle || 'My Build App';
                const resp = await fetch(
                  `/api/workspace/${encodeURIComponent(workspaceId)}/export?platform=${encodeURIComponent(platform)}`
                );
                const bundle = (await resp.json()) as {
                  standaloneHtml: string | null;
                  files: Array<{ path: string; content: string }>;
                };
                const snapshotCode =
                  bundle.standaloneHtml || bundle.files[0]?.content || '';
                onSaveApp(finalName, snapshotCode);
                setBuildTitle(finalName);
                setSaveDialogOpen(false);
              }}
              className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800"
            >
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Save snapshot to My apps
              </label>
              <div className="mt-2 flex gap-2">
                <input
                  type="text"
                  value={saveAppName}
                  onChange={(e) => setSaveAppName(e.target.value)}
                  placeholder="App title"
                  className="h-10 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <button
                  type="submit"
                  className="h-10 shrink-0 rounded-xl bg-[#1C1B1F] px-4 text-xs font-semibold text-white dark:bg-blue-600"
                >
                  Save App
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <GitHubModal
        open={githubModalOpen}
        onClose={() => setGithubModalOpen(false)}
        onImported={(imported) => {
          void onRefreshProjectFiles();
          if (imported.length > 0) {
            const added: Attachment[] = imported.slice(0, 15).map((f) => ({
              id: `gh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: f.path,
              mimeType: 'text/plain',
              size: f.size,
              kind: 'text' as const,
              data: f.content.slice(0, 100_000),
            }));
            setAttachments((prev) => [...prev, ...added]);
          }
          onNotify('GitHub Import', `Imported ${imported.length} files from repository`, 'success');
        }}
      />
    </div>
  );
}