import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  Check,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Key,
  Maximize2,
  Menu,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  Play,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Square,
  User,
  Volume2,
  Wrench,
  X,
} from 'lucide-react';
import { ApiPlaygroundView } from './components/ApiPlaygroundView';
import { ArenaView } from './components/ArenaView';
import { AttachMenu } from './components/AttachMenu';
import type { AttachAction } from './components/AttachMenu';
import { ModelBrandLogo, SujithBadgeLogo } from './components/BrandLogo';
import { BuildView } from './components/BuildView';
import {
  ApiKeysPage,
  DashboardPage,
  DocumentationPage,
  GalleryPage,
  HistoryPage,
  MyAppsPage,
  NotificationsPage,
  UpgradePage,
} from './components/DrawerPages';
import { GitHubFilesView } from './components/GitHubFilesView';
import { GitHubModal } from './components/GitHubModal';
import { LiveVoiceModal } from './components/LiveVoiceModal';
import {
  ChatHistorySheet,
  ProfileModal,
  SearchChatsModal,
  StatusModal,
  ToolsSettingsModal,
} from './components/Modals';
import { ModelSheet } from './components/ModelSheet';
import { ModelSelectorPopup } from './components/ModelSelectorPopup';
import { ModelStudioView } from './components/ModelStudioView';
import { PromptLibraryView } from './components/PromptLibraryView';
import { SettingsPage } from './components/SettingsPage';
import type { SettingsSubpageId } from './components/SettingsPage';
import { SideDrawer } from './components/SideDrawer';
import { TermuxView } from './components/TermuxView';
import { LoginPage } from './components/LoginPage';
import { logoutGoogle } from './lib/firebaseAuth';
import { formatBytes, processSelectedFiles } from './lib/files';
import { MarkdownRenderer } from './lib/markdown';
import {
  clearAllChats,
  clearAllProjectFiles,
  createNewChatSession,
  deleteChatById,
  deleteProjectFile,
  getActiveChatId,
  getAllChats,
  getAllProjectFiles,
  loadNotifications,
  loadSavedApps,
  loadSettings,
  persistNotifications,
  removeAppSnapshot,
  saveAppSnapshot,
  saveChat,
  saveSettings,
  setActiveChatId,
} from './lib/storage';
import { MODEL_OPTIONS } from './types';
import type {
  AppNotification,
  AppSettings,
  Attachment,
  ChatMessage,
  ChatSession,
  EngineStatus,
  GeneratedMedia,
  GroundingSource,
  ModelOption,
  ProjectFile,
  SavedApp,
  SujithKeyPublicStatus,
  WorkspaceView,
} from './types';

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

export default function App() {
  const [currentUser, setCurrentUser] = useState<{ id: string; email: string; name: string } | null>(() => {
    try {
      const s = localStorage.getItem('sujith_auth_user');
      return s ? JSON.parse(s) : null;
    } catch {
      return null;
    }
  });

  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [catalogModels, setCatalogModels] = useState<ModelOption[]>(MODEL_OPTIONS);
  const [arenaInitialPrompt, setArenaInitialPrompt] = useState('');
  const [chats, setChats] = useState<ChatSession[]>([]);
  const [activeChatId, setActiveChatIdState] = useState<string>('');
  const [projectFiles, setProjectFiles] = useState<ProjectFile[]>([]);
  const [savedApps, setSavedApps] = useState<SavedApp[]>(() => loadSavedApps());
  const [notifications, setNotifications] = useState<AppNotification[]>(() => loadNotifications());
  const [workspaceView, setWorkspaceView] = useState<WorkspaceView>('home');
  const [settingsInitialSubpage, setSettingsInitialSubpage] = useState<SettingsSubpageId>('home');

  const [inputText, setInputText] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [status, setStatus] = useState<EngineStatus>('READY');
  const [lastError, setLastError] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);

  // Menus, drawers, and modals
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [modelSheetOpen, setModelSheetOpen] = useState(false);
  const [githubModalOpen, setGithubModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [liveVoiceOpen, setLiveVoiceOpen] = useState(false);
  const [liveVoiceExpanded, setLiveVoiceExpanded] = useState(false);
  const [liveVoicePhase, setLiveVoicePhase] = useState<'LISTENING' | 'THINKING' | 'SPEAKING' | 'PAUSED'>('LISTENING');
  const [liveVoiceTranscript, setLiveVoiceTranscript] = useState('');

  // Voice & Copy feedback
  const [isListening, setIsListening] = useState(false);
  const [copiedLast, setCopiedLast] = useState(false);
  const [toast, setToast] = useState<{ message: string; kind: 'info' | 'error' } | null>(null);
  const [sujithKeyStatus, setSujithKeyStatus] = useState<SujithKeyPublicStatus | null>(null);

  const pushNotification = useCallback(
    (title: string, detail: string, kind: AppNotification['kind'] = 'info') => {
      setNotifications((prev) => {
        const next: AppNotification[] = [
          {
            id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            title,
            detail,
            kind,
            createdAt: Date.now(),
            read: false,
          },
          ...prev.slice(0, 49),
        ];
        persistNotifications(next);
        return next;
      });
    },
    []
  );

  // Build Sandbox code & persistent workspace state
  const [buildCode, setBuildCode] = useState<string>('');
  const [hasInitialBuild, setHasInitialBuild] = useState(false);
  const [buildInitialTab, setBuildInitialTab] = useState<'preview' | 'files' | 'editor' | 'terminal'>('preview');
  const [activeBuildWorkspaceId, setActiveBuildWorkspaceId] = useState<string>(() => {
    try {
      const existing = localStorage.getItem('sujith_active_build_workspace_id');
      if (existing && /^[A-Za-z0-9_-]{3,48}$/.test(existing)) return existing;
    } catch {
      // ignore storage errors
    }
    const fresh = `ws-${Date.now().toString(36)}`;
    try {
      localStorage.setItem('sujith_active_build_workspace_id', fresh);
    } catch {
      // ignore
    }
    return fresh;
  });

  const createFreshWorkspaceId = useCallback(() => {
    const fresh = `ws-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    try {
      localStorage.setItem('sujith_active_build_workspace_id', fresh);
    } catch {
      // ignore
    }
    setActiveBuildWorkspaceId(fresh);
    return fresh;
  }, []);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const chatBottomRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const speechRecRef = useRef<SpeechRecInstance | null>(null);
  const micHoldTimerRef = useRef<number | null>(null);
  const micLongPressedRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);
  const lastVoiceAudioUrlRef = useRef<string | null>(null);
  const inlineVoiceAudioRef = useRef<HTMLAudioElement | null>(null);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const photosInputRef = useRef<HTMLInputElement>(null);
  const filesInputRef = useRef<HTMLInputElement>(null);
  const documentInputRef = useRef<HTMLInputElement>(null);

  const showToast = useCallback((message: string, kind: 'info' | 'error' = 'info') => {
    setToast({ message, kind });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3400);
  }, []);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next: AppSettings = { ...prev, ...patch, theme: 'light' };
      saveSettings(next);
      return next;
    });
  }, []);

  // Enforce light theme only & sync HttpOnly cookie session
  useEffect(() => {
    document.documentElement.classList.remove('dark');
    try {
      localStorage.removeItem('sujith_auth_token');
    } catch {
      // ignore
    }
    let mounted = true;
    void fetch('/api/auth/session', { credentials: 'include' })
      .then((resp) => (resp.ok ? resp.json() : null))
      .then((data: { authenticated?: boolean; user?: { id: string; email: string; name: string } | null } | null) => {
        if (!mounted || !data) return;
        if (data.authenticated && data.user) {
          setCurrentUser(data.user);
          try {
            localStorage.setItem('sujith_auth_user', JSON.stringify(data.user));
          } catch {
            // ignore
          }
        }
      })
      .catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, []);

  const openSettingsSubpage = useCallback((sub: SettingsSubpageId) => {
    setSettingsInitialSubpage(sub);
    setWorkspaceView('settings');
  }, []);

  const handleLogout = useCallback(() => {
    void logoutGoogle();
    void fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => undefined);
    setProfileOpen(false);
    setDrawerOpen(false);
    setCurrentUser(null);
    try {
      localStorage.removeItem('sujith_auth_user');
      localStorage.removeItem('sujith_auth_token');
    } catch {
      // ignore
    }
    setWorkspaceView('home');
    showToast('Signed out successfully');
  }, [showToast]);

  const refreshProjectFiles = useCallback(async () => {
    const files = await getAllProjectFiles();
    setProjectFiles(files);
  }, []);

  // Load chats and project files from IndexedDB
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [loadedChats, loadedFiles] = await Promise.all([
        getAllChats(),
        getAllProjectFiles(),
      ]);
      if (!mounted) return;

      if (loadedChats.length === 0) {
        const first = createNewChatSession(1);
        await saveChat(first);
        setChats([first]);
        setActiveChatIdState(first.id);
        setActiveChatId(first.id);
      } else {
        setChats(loadedChats);
        const savedActive = getActiveChatId();
        const found = loadedChats.find((c) => c.id === savedActive) || loadedChats[0];
        setActiveChatIdState(found.id);
        setActiveChatId(found.id);
      }
      setProjectFiles(loadedFiles);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const refreshSujithKeyStatus = useCallback(async () => {
    try {
      const resp = await fetch('/api/settings/sujith-key');
      if (!resp.ok) return;
      const data = (await resp.json()) as { status?: SujithKeyPublicStatus };
      if (data.status) {
        setSujithKeyStatus(data.status);
      }
    } catch {
      // keep existing key status offline
    }
  }, []);

  const refreshCatalogModels = useCallback(async () => {
    try {
      const resp = await fetch('/api/models');
      if (!resp.ok) return;
      const data = (await resp.json()) as { models?: ModelOption[] };
      if (Array.isArray(data.models) && data.models.length > 0) {
        setCatalogModels(data.models);
      }
    } catch {
      // keep existing catalog offline
    }
  }, []);

  useEffect(() => {
    void refreshCatalogModels();
    void refreshSujithKeyStatus();
  }, [refreshCatalogModels, refreshSujithKeyStatus]);

  useEffect(() => {
    if (workspaceView === 'home' || workspaceView === 'build') {
      void refreshSujithKeyStatus();
    }
  }, [workspaceView, refreshSujithKeyStatus]);

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) || chats[0] || null,
    [chats, activeChatId]
  );

  const activeModel = useMemo(
    () =>
      catalogModels.find((m) => m.id === settings.modelPreset) ||
      catalogModels[0] ||
      MODEL_OPTIONS[0],
    [catalogModels, settings.modelPreset]
  );

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, [inputText]);

  // Scroll chat to bottom when messages stream
  useEffect(() => {
    if (activeChat && activeChat.messages.length > 0) {
      chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeChat?.messages.length, activeChat?.messages[activeChat.messages.length - 1]?.content]);

  const selectChat = useCallback((id: string) => {
    setActiveChatIdState(id);
    setActiveChatId(id);
    setWorkspaceView('home');
  }, []);

  const handleNewChat = useCallback(async () => {
    const maxNum = chats.reduce((max, c) => Math.max(max, c.number || 1), 0);
    const created = createNewChatSession(maxNum + 1);
    await saveChat(created);
    setChats((prev) => [created, ...prev]);
    setActiveChatIdState(created.id);
    setActiveChatId(created.id);
    setAttachments([]);
    setInputText('');
    setStatus('READY');
    setLastError(null);
    setWorkspaceView('home');
    setTimeout(() => textareaRef.current?.focus(), 60);
  }, [chats]);

  const handleDeleteChat = useCallback(
    async (id: string) => {
      await deleteChatById(id);
      setChats((prev) => {
        const remaining = prev.filter((c) => c.id !== id);
        if (remaining.length === 0) {
          const fresh = createNewChatSession(1);
          void saveChat(fresh);
          setActiveChatIdState(fresh.id);
          setActiveChatId(fresh.id);
          return [fresh];
        }
        if (activeChatId === id) {
          setActiveChatIdState(remaining[0].id);
          setActiveChatId(remaining[0].id);
        }
        return remaining;
      });
    },
    [activeChatId]
  );

  const handleToggleBookmark = useCallback(
    async (targetId?: string) => {
      const idToToggle = targetId || activeChat?.id;
      if (!idToToggle) return;
      let nextState = false;
      setChats((prev) =>
        prev.map((c) => {
          if (c.id !== idToToggle) return c;
          nextState = !c.bookmarked;
          const updated = { ...c, bookmarked: nextState, updatedAt: Date.now() };
          void saveChat(updated);
          return updated;
        })
      );
      showToast(nextState ? 'Chat bookmarked' : 'Bookmark removed');
    },
    [activeChat?.id, showToast]
  );

  const handleCopyLastAnswer = useCallback(async () => {
    if (!activeChat) return;
    const lastAssistant = [...activeChat.messages]
      .reverse()
      .find((m) => m.role === 'assistant' && m.content.trim().length > 0);
    if (!lastAssistant) {
      showToast('No assistant answer to copy yet');
      return;
    }
    try {
      await navigator.clipboard.writeText(lastAssistant.content);
      setCopiedLast(true);
      showToast('Last answer copied');
      setTimeout(() => setCopiedLast(false), 1800);
    } catch {
      showToast('Clipboard access failed', 'error');
    }
  }, [activeChat, showToast]);

  const handleShareChat = useCallback(async () => {
    if (!activeChat || activeChat.messages.length === 0) {
      showToast('Start a conversation before sharing');
      return;
    }
    const transcript = activeChat.messages
      .map((m) => `${m.role === 'user' ? 'You' : 'SUJITH AI'}:\n${m.content}`)
      .join('\n\n---\n\n');

    if (navigator.share) {
      try {
        await navigator.share({
          title: `SUJITH AI · ${activeChat.title}`,
          text: transcript,
        });
        return;
      } catch {
        // User cancelled or share unsupported in iframe -> fall back to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(transcript);
      showToast('Chat transcript copied to clipboard');
    } catch {
      showToast('Unable to share transcript', 'error');
    }
  }, [activeChat, showToast]);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    try {
      const processed = await processSelectedFiles(fileList);
      setAttachments((prev) => [...prev, ...processed]);
      showToast(`Attached ${processed.length} file${processed.length === 1 ? '' : 's'}`);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to read file', 'error');
    }
  };

  const handleAttachAction = (action: AttachAction) => {
    if (action === 'camera') cameraInputRef.current?.click();
    else if (action === 'photos') photosInputRef.current?.click();
    else if (action === 'files') filesInputRef.current?.click();
    else if (action === 'document') documentInputRef.current?.click();
    else if (action === 'github') setGithubModalOpen(true);
  };

  const handleStopStreaming = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsStreaming(false);
    setStatus('READY');
  };

  const sendMessage = useCallback(
    async (
      overridePrompt?: string,
      overrideAttachments?: Attachment[],
      retryOpts?: {
        baseMessages?: ChatMessage[];
        modelPreset?: string;
        thinkingOverride?: AppSettings['thinkingOverride'];
        enableSearch?: boolean;
      }
    ): Promise<string> => {
      if (!activeChat || isStreaming) return '';
      const text = (overridePrompt !== undefined ? overridePrompt : inputText).trim();
      const filesToSend = overrideAttachments !== undefined ? overrideAttachments : attachments;
      const baseHistory = retryOpts?.baseMessages ?? activeChat.messages;
      const effectiveModelPreset = retryOpts?.modelPreset ?? settings.modelPreset;
      const effectiveThinking = retryOpts?.thinkingOverride ?? settings.thinkingOverride;
      const effectiveSearch = retryOpts?.enableSearch ?? settings.enableSearch;
      const effectiveModelLabel =
        catalogModels.find((m) => m.id === effectiveModelPreset)?.label || activeModel.label;

      if (!text && filesToSend.length === 0) return '';
      lastVoiceAudioUrlRef.current = null;

      const userMsg: ChatMessage = {
        id: `msg-${Date.now()}-u`,
        role: 'user',
        content: text,
        createdAt: Date.now(),
        attachments: filesToSend.length > 0 ? filesToSend : undefined,
      };

      const assistantMsgId = `msg-${Date.now()}-a`;
      const assistantPlaceholder: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        createdAt: Date.now(),
        modelLabel: effectiveModelLabel,
      };

      const nextTitle =
        baseHistory.length === 0 && text
          ? text.slice(0, 34) + (text.length > 34 ? '…' : '')
          : activeChat.title;

      const updatedMessages = [...baseHistory, userMsg, assistantPlaceholder];
      const optimisticChat: ChatSession = {
        ...activeChat,
        title: nextTitle,
        updatedAt: Date.now(),
        messages: updatedMessages,
      };

      setChats((prev) => prev.map((c) => (c.id === activeChat.id ? optimisticChat : c)));
      void saveChat(optimisticChat);

      if (overridePrompt === undefined) {
        setInputText('');
        setAttachments([]);
      }

      setIsStreaming(true);
      setStatus('THINKING');
      setLastError(null);

      const controller = new AbortController();
      abortControllerRef.current = controller;

      let accumulatedText = '';
      let generatedMedia: GeneratedMedia[] = [];
      let sources: GroundingSource[] = [];
      let lastStatusCode: number | undefined;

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

        const wantsStream = settings.streamResponses ?? true;
        const resp = await fetch('/api/chat/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            modelPreset: effectiveModelPreset,
            thinkingOverride: effectiveThinking,
            enableSearch: effectiveSearch,
            customSystemInstruction: settings.customSystemInstruction,
            voiceName: settings.voiceName,
            speechLang: settings.speechLang,
            stream: wantsStream,
            messages: apiMessages,
          }),
        });

        const contentType = resp.headers.get('content-type') || '';
        if (!resp.ok) {
          lastStatusCode = resp.status;
          const errText = await resp.text().catch(() => '');
          let msg = '';
          try {
            const errJson = JSON.parse(errText) as { error?: string; code?: number };
            if (typeof errJson.code === 'number') lastStatusCode = errJson.code;
            msg = errJson.error || '';
          } catch {
            if (/<(?:!doctype|html)/i.test(errText) || (resp.status >= 520 && resp.status <= 535)) {
              msg = `SUJITH Gateway (${resp.status}): Gateway endpoint returned an HTML error page. Please verify your Gateway URL in Settings > SUJITH API Keys.`;
            } else {
              msg = errText.slice(0, 150) || `Request failed (${resp.status})`;
            }
          }
          throw new Error(msg || `Request failed (${resp.status})`);
        }

        if (contentType.includes('application/json') || !resp.body) {
          const jsonRes = (await resp.json()) as {
            ok?: boolean;
            text?: string;
            media?: GeneratedMedia[];
            sources?: GroundingSource[];
            error?: string;
            code?: number;
          };
          if (jsonRes.ok === false || jsonRes.error) {
            lastStatusCode = jsonRes.code || resp.status;
            throw new Error(jsonRes.error || 'Model request failed.');
          }
          accumulatedText = jsonRes.text || '';
          generatedMedia = Array.isArray(jsonRes.media) ? jsonRes.media : [];
          sources = Array.isArray(jsonRes.sources) ? jsonRes.sources : [];
          const jsonVoiceMedia = generatedMedia.find(
            (item) => (item.kind === 'voice' || item.kind === 'audio') && item.dataUrl
          );
          if (jsonVoiceMedia) {
            lastVoiceAudioUrlRef.current = jsonVoiceMedia.dataUrl;
          }
        } else {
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
              const line = evt
                .split('\n')
                .find((l) => l.startsWith('data: '));
              if (!line) continue;

              const payload = JSON.parse(line.slice(6)) as {
                type: 'chunk' | 'media' | 'grounding' | 'done' | 'error';
                text?: string;
                media?: GeneratedMedia;
                sources?: GroundingSource[];
                error?: string;
                code?: number;
              };

              if (payload.type === 'chunk' && payload.text) {
                accumulatedText += payload.text;
                setChats((prev) =>
                  prev.map((c) => {
                    if (c.id !== activeChat.id) return c;
                    return {
                      ...c,
                      updatedAt: Date.now(),
                      messages: c.messages.map((m) =>
                        m.id === assistantMsgId ? { ...m, content: accumulatedText } : m
                      ),
                    };
                  })
                );
              } else if (payload.type === 'media' && payload.media) {
                if (
                  (payload.media.kind === 'voice' || payload.media.kind === 'audio') &&
                  payload.media.dataUrl
                ) {
                  lastVoiceAudioUrlRef.current = payload.media.dataUrl;
                }
                generatedMedia = [...generatedMedia, payload.media];
                setChats((prev) =>
                  prev.map((c) => {
                    if (c.id !== activeChat.id) return c;
                    return {
                      ...c,
                      updatedAt: Date.now(),
                      messages: c.messages.map((m) =>
                        m.id === assistantMsgId ? { ...m, media: generatedMedia } : m
                      ),
                    };
                  })
                );
              } else if (payload.type === 'grounding' && payload.sources) {
                sources = payload.sources;
              } else if (payload.type === 'error') {
                lastStatusCode = payload.code;
                throw new Error(payload.error || 'Model stream failed.');
              }
            }
          }
        }

        const finalChat: ChatSession = {
          ...optimisticChat,
          updatedAt: Date.now(),
          messages: optimisticChat.messages.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  content: accumulatedText || (generatedMedia.length > 0 ? '' : 'No response returned.'),
                  media: generatedMedia.length > 0 ? generatedMedia : undefined,
                  sources: sources.length > 0 ? sources : undefined,
                }
              : m
          ),
        };

        setChats((prev) => prev.map((c) => (c.id === activeChat.id ? finalChat : c)));
        await saveChat(finalChat);
        setStatus('READY');

        if (settings.autoSpeak && !liveVoiceOpen && !liveVoiceExpanded) {
          const voiceClip = lastVoiceAudioUrlRef.current;
          if (voiceClip) {
            const clip = new Audio(voiceClip);
            inlineVoiceAudioRef.current?.pause();
            inlineVoiceAudioRef.current = clip;
            void clip.play().catch(() => undefined);
          } else if (accumulatedText && 'speechSynthesis' in window) {
            window.speechSynthesis.cancel();
            const spoken = accumulatedText.replace(/```[\s\S]*?```/g, 'Code block omitted.');
            const utt = new SpeechSynthesisUtterance(spoken.slice(0, 1200));
            utt.lang = settings.speechLang;
            window.speechSynthesis.speak(utt);
          }
        }

        return accumulatedText;
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === 'AbortError') {
          const stoppedChat: ChatSession = {
            ...optimisticChat,
            updatedAt: Date.now(),
            messages: optimisticChat.messages.map((m) =>
              m.id === assistantMsgId
                ? { ...m, content: accumulatedText || '_Generation stopped._' }
                : m
            ),
          };
          setChats((prev) => prev.map((c) => (c.id === activeChat.id ? stoppedChat : c)));
          await saveChat(stoppedChat);
          setStatus('READY');
          return accumulatedText;
        }

        const errMsg = err instanceof Error ? err.message : 'Unable to reach AI backend.';
        if (lastStatusCode === 401) {
          void refreshSujithKeyStatus();
        }
        setStatus('ERROR');
        setLastError(errMsg);
        showToast(errMsg, 'error');

        const errorChat: ChatSession = {
          ...optimisticChat,
          updatedAt: Date.now(),
          messages: optimisticChat.messages.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  content: `Error: ${errMsg}`,
                  isError: true,
                  errorCode: lastStatusCode,
                  failedRequestMeta: {
                    prompt: text,
                    attachments: filesToSend,
                    modelPreset: effectiveModelPreset,
                    thinkingOverride: effectiveThinking,
                    enableSearch: effectiveSearch,
                    errorCode: lastStatusCode,
                  },
                }
              : m
          ),
        };
        setChats((prev) => prev.map((c) => (c.id === activeChat.id ? errorChat : c)));
        await saveChat(errorChat);
        return '';
      } finally {
        setIsStreaming(false);
        abortControllerRef.current = null;
      }
    },
    [
      activeChat,
      activeModel.label,
      attachments,
      catalogModels,
      inputText,
      isStreaming,
      liveVoiceExpanded,
      liveVoiceOpen,
      refreshSujithKeyStatus,
      settings,
      showToast,
    ]
  );

  const liveVoiceActiveRef = useRef(false);
  const liveSpeechRecRef = useRef<SpeechRecInstance | null>(null);

  const stopInlineLiveVoice = useCallback(() => {
    liveVoiceActiveRef.current = false;
    try {
      liveSpeechRecRef.current?.stop();
    } catch {
      // ignore
    }
    liveSpeechRecRef.current = null;
    if (inlineVoiceAudioRef.current) {
      inlineVoiceAudioRef.current.pause();
      inlineVoiceAudioRef.current.currentTime = 0;
      inlineVoiceAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsListening(false);
  }, []);

  const startInlineLiveVoiceCycle = useCallback(() => {
    if (!liveVoiceActiveRef.current) return;
    if (sujithKeyStatus && (!sujithKeyStatus.keyConfigured || sujithKeyStatus.authStatus !== 'active')) {
      liveVoiceActiveRef.current = false;
      setIsListening(false);
      setLiveVoicePhase('PAUSED');
      showToast('Enter your SUJITH API key in Settings > SUJITH API Keys first.', 'error');
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setLiveVoicePhase('LISTENING');
      return;
    }

    try {
      liveSpeechRecRef.current?.stop();
    } catch {
      // ignore
    }

    const rec = new SpeechRec();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = settings.speechLang || 'en-US';
    liveSpeechRecRef.current = rec;

    let finalUtterance = '';

    rec.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const t = res[0]?.transcript || '';
        if (res.isFinal) finalUtterance += t + ' ';
        else interim += t;
      }
      setLiveVoiceTranscript((finalUtterance + interim).trim());
    };

    rec.onerror = (ev) => {
      setIsListening(false);
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        setLiveVoicePhase('PAUSED');
        showToast('Microphone permission denied', 'error');
      }
    };

    const fallbackToBrowserSpeech = (answer: string) => {
      if (answer && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const spoken = answer.replace(/```[\s\S]*?```/g, 'Code block omitted.').replace(/[*#_`]/g, '');
        const utt = new SpeechSynthesisUtterance(spoken.slice(0, 1400));
        utt.lang = settings.speechLang || 'en-US';
        setLiveVoicePhase('SPEAKING');
        utt.onend = () => {
          if (liveVoiceActiveRef.current) {
            setLiveVoicePhase('LISTENING');
            startInlineLiveVoiceCycle();
          }
        };
        window.speechSynthesis.speak(utt);
      } else if (liveVoiceActiveRef.current) {
        setLiveVoicePhase('LISTENING');
        startInlineLiveVoiceCycle();
      }
    };

    rec.onend = async () => {
      setIsListening(false);
      const clean = finalUtterance.trim();
      if (!liveVoiceActiveRef.current) return;
      if (!clean) {
        return;
      }
      setLiveVoicePhase('THINKING');
      setLiveVoiceTranscript(clean);
      try {
        const answer = await sendMessage(clean, []);
        if (!liveVoiceActiveRef.current) return;
        setLiveVoiceTranscript('');
        if (!answer) {
          liveVoiceActiveRef.current = false;
          setLiveVoicePhase('PAUSED');
          return;
        }
        const serverAudioUrl = lastVoiceAudioUrlRef.current;
        if (serverAudioUrl) {
          if (inlineVoiceAudioRef.current) {
            inlineVoiceAudioRef.current.pause();
            inlineVoiceAudioRef.current = null;
          }
          const audio = new Audio(serverAudioUrl);
          inlineVoiceAudioRef.current = audio;
          setLiveVoicePhase('SPEAKING');
          audio.onended = () => {
            inlineVoiceAudioRef.current = null;
            if (liveVoiceActiveRef.current) {
              setLiveVoicePhase('LISTENING');
              startInlineLiveVoiceCycle();
            }
          };
          audio.onerror = () => {
            inlineVoiceAudioRef.current = null;
            fallbackToBrowserSpeech(answer);
          };
          audio.play().catch(() => {
            inlineVoiceAudioRef.current = null;
            fallbackToBrowserSpeech(answer);
          });
          return;
        }
        fallbackToBrowserSpeech(answer);
      } catch {
        if (liveVoiceActiveRef.current) {
          setLiveVoicePhase('PAUSED');
        }
      }
    };

    try {
      rec.start();
      setIsListening(true);
      setLiveVoicePhase('LISTENING');
    } catch {
      setIsListening(false);
      setLiveVoicePhase('LISTENING');
    }
  }, [sendMessage, settings.speechLang, showToast, sujithKeyStatus]);

  useEffect(() => {
    if (liveVoiceOpen && !liveVoiceExpanded) {
      liveVoiceActiveRef.current = true;
      setLiveVoiceTranscript('');
      setLiveVoicePhase('LISTENING');
      startInlineLiveVoiceCycle();
    } else {
      stopInlineLiveVoice();
    }
    return () => {
      stopInlineLiveVoice();
    };
  }, [liveVoiceOpen, liveVoiceExpanded, startInlineLiveVoiceCycle, stopInlineLiveVoice]);

  const toggleInlineLiveVoiceMic = useCallback(() => {
    if (liveVoicePhase === 'PAUSED' || (!isListening && liveVoicePhase === 'LISTENING')) {
      liveVoiceActiveRef.current = true;
      setLiveVoicePhase('LISTENING');
      startInlineLiveVoiceCycle();
    } else {
      liveVoiceActiveRef.current = false;
      try {
        liveSpeechRecRef.current?.stop();
      } catch {
        // ignore
      }
      if (inlineVoiceAudioRef.current) {
        inlineVoiceAudioRef.current.pause();
        inlineVoiceAudioRef.current.currentTime = 0;
        inlineVoiceAudioRef.current = null;
      }
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      setIsListening(false);
      setLiveVoicePhase('PAUSED');
    }
  }, [isListening, liveVoicePhase, startInlineLiveVoiceCycle]);

  const handleMicClick = () => {
    if (isListening && !liveVoiceOpen) {
      speechRecRef.current?.stop();
      setIsListening(false);
    }
    setLiveVoiceOpen((o) => !o);
  };

  const handleSpeakText = (text: string) => {
    if (!('speechSynthesis' in window)) {
      showToast('Text-to-speech not supported in this browser.', 'error');
      return;
    }
    window.speechSynthesis.cancel();
    const cleaned = text.replace(/```[\s\S]*?```/g, 'Code block omitted.').replace(/[*#_`]/g, '');
    const utt = new SpeechSynthesisUtterance(cleaned.slice(0, 1500));
    utt.lang = settings.speechLang;
    window.speechSynthesis.speak(utt);
  };

  const handleRunInBuild = (code: string, language: string) => {
    createFreshWorkspaceId();
    if (language === 'css') {
      setBuildCode(`<style>${code}</style><div class="preview">CSS loaded in Build Sandbox</div>`);
    } else if (language === 'js' || language === 'javascript') {
      setBuildCode(`<div id="app">Check console / DOM</div><script>${code}<\/script>`);
    } else {
      setBuildCode(code);
    }
    setHasInitialBuild(true);
    setBuildInitialTab('preview');
    setWorkspaceView('build');
  };

  const handleExportWorkspace = () => {
    const blob = new Blob([JSON.stringify({ chats, exportedAt: new Date().toISOString() }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sujith-ai-chats-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported chats JSON');
  };

  const hasComposerContent = inputText.trim().length > 0 || attachments.length > 0;
  const activeChatShortLabel = activeChat ? `Chat #${activeChat.number}` : 'Chat #1';

  const statusPillStyles =
    status === 'THINKING'
      ? {
          wrap: 'bg-[#FEF3C7] border-[#FCD34D] text-[#B45309] dark:bg-amber-950/60 dark:border-amber-700 dark:text-amber-300',
          dot: 'bg-[#D97706]',
        }
      : status === 'ERROR'
      ? {
          wrap: 'bg-[#FEE2E2] border-[#FCA5A5] text-[#B91C1C] dark:bg-red-950/60 dark:border-red-700 dark:text-red-300',
          dot: 'bg-[#DC2626]',
        }
      : {
          wrap: 'bg-[#E7F8EE] border-[#86E0A9] text-[#15803D] dark:bg-emerald-950/60 dark:border-emerald-700 dark:text-emerald-300',
          dot: 'bg-[#16A34A]',
        };

  if (!currentUser) {
    return (
      <LoginPage
        onLoginSuccess={(u) => {
          setCurrentUser(u);
          try {
            localStorage.setItem('sujith_auth_user', JSON.stringify(u));
          } catch {
            // ignore
          }
        }}
        onNotify={pushNotification}
      />
    );
  }

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-gradient-to-b from-[#F4F6FD] to-[#FFFFFF] text-[#0F172A] dark:from-[#0B1120] dark:to-[#0F172A] dark:text-slate-100">
      {/* Hidden native file pickers */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          void handleFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={photosInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={filesInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={documentInputRef}
        type="file"
        accept=".pdf,.doc,.docx,.txt,.md,.csv,.json,.ts,.tsx,.js,.py,.html,.css"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />

      {/* 1. HEADER & 2. CHIP ROW (hidden inside dedicated Build, Apps, and API Keys views) */}
      {workspaceView !== 'build' && workspaceView !== 'my-apps' && workspaceView !== 'api-keys' && (
        <>
          <header className="shrink-0 bg-[#F4F6FD] px-4 pb-2.5 pt-[max(12px,env(safe-area-inset-top))] dark:bg-[#0B1120]">
            <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  aria-label="Open workspace navigation"
                  className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#5B6270] transition-colors hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Menu className="h-6 w-6" strokeWidth={2} />
                </button>

                <button
                  type="button"
                  onClick={() => setWorkspaceView('home')}
                  className="flex min-w-0 items-center gap-2.5 text-left"
                >
                  <SujithBadgeLogo size={44} />
                  <span className="truncate text-[24px] font-extrabold tracking-[-0.02em] text-[#0F172A] sm:text-[26px] dark:text-white">
                    SUJITH AI
                  </span>
                </button>
              </div>

              <div className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => setLiveVoiceOpen((o) => !o)}
                  aria-label="Toggle Live Voice Assistant"
                  className="flex h-11 w-11 items-center justify-center rounded-full text-[#7C8594] transition-colors hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <Play className="h-[20px] w-[20px] fill-current text-blue-600 dark:text-blue-400" />
                </button>
                <button
                  type="button"
                  onClick={() => setToolsOpen(true)}
                  aria-label="Tools and settings"
                  className="flex h-11 w-11 items-center justify-center rounded-full text-[#7C8594] transition-colors hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <Wrench className="h-[22px] w-[22px]" strokeWidth={1.8} />
                </button>
                <button
                  type="button"
                  onClick={() => setProfileOpen(true)}
                  aria-label="Account and preferences"
                  className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-[#7C8594] transition-colors hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <User className="h-[22px] w-[22px]" strokeWidth={1.8} />
                </button>
              </div>
            </div>
          </header>

          {/* 2. CHIP ROW */}
          <div className="shrink-0 border-b border-[#E8ECF4] bg-[#F4F6FD]">
        <div className="no-scrollbar mx-auto flex w-full max-w-5xl items-center justify-between gap-1.5 overflow-x-auto px-3.5 pb-3 pt-0.5 sm:justify-start sm:gap-2.5 sm:px-4">
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="inline-flex h-[38px] shrink-0 items-center gap-1.5 rounded-full border border-[#DCE3F0] bg-white px-2.5 text-[13px] font-bold text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors hover:bg-slate-50 active:scale-[0.98] sm:h-[40px] sm:px-3 sm:text-[13.5px]"
            >
              <MessageSquare className="h-3.5 w-3.5 text-[#2563EB] sm:h-4 sm:w-4" strokeWidth={2.2} />
              <span className="whitespace-nowrap">{activeChatShortLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => setStatusOpen(true)}
              className={`inline-flex h-[38px] shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[13px] font-bold transition-colors active:scale-[0.98] sm:h-[40px] sm:px-3 sm:text-[13.5px] ${statusPillStyles.wrap}`}
            >
              <span
                className={`h-2 w-2 rounded-full sm:h-2.5 sm:w-2.5 ${statusPillStyles.dot} ${
                  status === 'THINKING' ? 'animate-pulse' : ''
                }`}
              />
              <span className="whitespace-nowrap">{status}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleNewChat()}
              className="inline-flex h-[38px] shrink-0 items-center gap-1.5 rounded-full border border-[#BFD0FF] bg-[#EAF0FF] px-2.5 text-[13px] font-bold text-[#2563EB] transition-colors hover:bg-blue-100 active:scale-[0.98] sm:h-[40px] sm:px-3 sm:text-[13.5px]"
            >
              <span className="h-2 w-2 rounded-full bg-[#2563EB] sm:h-2.5 sm:w-2.5" />
              <span className="whitespace-nowrap">New</span>
            </button>
          </div>

          <div className="flex shrink-0 items-center">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search chats"
              className="flex h-10 w-8 shrink-0 items-center justify-center rounded-full text-[#5B6270] transition-colors hover:bg-slate-200/60 sm:h-11 sm:w-9"
            >
              <Search className="h-[18px] w-[18px] sm:h-[20px] sm:w-[20px]" strokeWidth={1.9} />
            </button>
            <button
              type="button"
              onClick={() => void handleShareChat()}
              aria-label="Share chat"
              className={`flex h-10 w-8 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-slate-200/60 sm:h-11 sm:w-9 ${
                activeChat && activeChat.messages.length > 0
                  ? 'text-[#5B6270]'
                  : 'text-[#9CA3AF]'
              }`}
            >
              <Share2 className="h-[18px] w-[18px] sm:h-[20px] sm:w-[20px]" strokeWidth={1.9} />
            </button>
            <button
              type="button"
              onClick={() => void handleCopyLastAnswer()}
              aria-label="Copy last answer"
              className={`flex h-10 w-8 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-slate-200/60 sm:h-11 sm:w-9 ${
                copiedLast
                  ? 'text-emerald-600'
                  : activeChat && activeChat.messages.length > 0
                  ? 'text-[#5B6270]'
                  : 'text-[#9CA3AF]'
              }`}
            >
              {copiedLast ? (
                <Check className="h-[18px] w-[18px] sm:h-[20px] sm:w-[20px]" strokeWidth={2.2} />
              ) : (
                <Copy className="h-[18px] w-[18px] sm:h-[20px] sm:w-[20px]" strokeWidth={1.9} />
              )}
            </button>
            <button
              type="button"
              onClick={() => void handleToggleBookmark()}
              aria-label="Bookmark chat"
              className={`flex h-10 w-8 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-slate-200/60 sm:h-11 sm:w-9 ${
                activeChat?.bookmarked
                  ? 'text-[#2563EB]'
                  : 'text-[#5B6270]'
              }`}
            >
              <Bookmark
                className={`h-[18px] w-[18px] sm:h-[20px] sm:w-[20px] ${activeChat?.bookmarked ? 'fill-current' : ''}`}
                strokeWidth={1.9}
              />
            </button>
          </div>
        </div>
      </div>
        </>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed left-1/2 top-28 z-50 flex -translate-x-1/2 items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-semibold shadow-lg ${
            toast.kind === 'error'
              ? 'border border-red-200 bg-red-600 text-white dark:border-red-800'
              : 'border border-slate-200 bg-slate-900 text-white dark:border-slate-700 dark:bg-slate-800'
          }`}
        >
          {toast.kind === 'error' && <AlertCircle className="h-4 w-4 shrink-0" />}
          <span>{toast.message}</span>
        </div>
      )}

      {/* MAIN WORKSPACE CONTENT */}
      {workspaceView === 'build' ? (
        <BuildView
          key={activeBuildWorkspaceId}
          workspaceId={activeBuildWorkspaceId}
          initialCode={buildCode}
          hasInitialBuild={hasInitialBuild}
          initialPreviewTab={buildInitialTab}
          activeModel={activeModel}
          models={catalogModels}
          onSelectModel={(id) => {
            updateSettings({ modelPreset: id });
            const selected = catalogModels.find((m) => m.id === id);
            if (selected) showToast(`Switched to ${selected.label}`);
          }}
          thinkingOverride={settings.thinkingOverride}
          onSelectTier={(tier) => {
            updateSettings({ thinkingOverride: tier.thinkingOverride });
          }}
          enableSearch={settings.enableSearch}
          customSystemInstruction={settings.customSystemInstruction}
          speechLang={settings.speechLang}
          strictTypeCheck={settings.strictTypeCheck}
          defaultGenerateHostingConfigs={settings.generateHostingConfigs}
          projectFiles={projectFiles}
          onRefreshProjectFiles={refreshProjectFiles}
          onOpenDrawer={() => setDrawerOpen(true)}
          onOpenModelSheet={() => setModelSheetOpen(true)}
          onNewWorkspace={() => {
            createFreshWorkspaceId();
            setHasInitialBuild(false);
            setBuildCode('');
            setBuildInitialTab('preview');
          }}
          onExitBuild={() => setWorkspaceView('home')}
          onOpenApiKeys={() => openSettingsSubpage('api-keys')}
          onNotify={pushNotification}
          onSaveApp={(name, code) => {
            const updated = saveAppSnapshot({
              id: `app-${Date.now()}`,
              name,
              description: 'Saved from Build workspace',
              code,
              updatedAt: Date.now(),
            });
            setSavedApps(updated);
            pushNotification('App saved', `"${name}" added to My apps`, 'success');
            showToast(`Saved "${name}" to My apps`);
          }}
        />
      ) : workspaceView === 'history' ? (
        <HistoryPage
          chats={chats}
          activeChatId={activeChat?.id || ''}
          onSelectChat={selectChat}
          onNewChat={() => void handleNewChat()}
          onDeleteChat={(id) => void handleDeleteChat(id)}
          onToggleBookmark={(id) => void handleToggleBookmark(id)}
          onBack={() => setWorkspaceView('home')}
        />
      ) : workspaceView === 'my-apps' ? (
        <MyAppsPage
          savedApps={savedApps}
          projectFiles={projectFiles}
          onOpenDrawer={() => setDrawerOpen(true)}
          onOpenWorkspace={(wsId, tab = 'preview') => {
            try {
              localStorage.setItem('sujith_active_build_workspace_id', wsId);
            } catch {
              // ignore
            }
            setActiveBuildWorkspaceId(wsId);
            setBuildCode('');
            setHasInitialBuild(true);
            setBuildInitialTab(tab);
            setWorkspaceView('build');
          }}
          onOpenBuildWithCode={(code) => {
            createFreshWorkspaceId();
            setBuildCode(code);
            setHasInitialBuild(true);
            setBuildInitialTab('preview');
            setWorkspaceView('build');
          }}
          onDeleteSavedApp={(id) => {
            setSavedApps(removeAppSnapshot(id));
            showToast('Deleted saved app');
          }}
          onNavigate={(v) => {
            if (v === 'build') {
              createFreshWorkspaceId();
              setHasInitialBuild(false);
              setBuildCode('');
              setBuildInitialTab('preview');
            }
            setWorkspaceView(v);
          }}
          onOpenImporter={() => setGithubModalOpen(true)}
          onBack={() => setWorkspaceView('home')}
        />
      ) : workspaceView === 'gallery' ? (
        <GalleryPage
          onLaunchInBuild={(code) => {
            createFreshWorkspaceId();
            setBuildCode(code);
            setHasInitialBuild(true);
            setBuildInitialTab('preview');
            setWorkspaceView('build');
          }}
          onLaunchInPlayground={(prompt) => {
            setWorkspaceView('home');
            setInputText(prompt);
            setTimeout(() => textareaRef.current?.focus(), 60);
          }}
          onBack={() => setWorkspaceView('home')}
        />
      ) : workspaceView === 'dashboard' ? (
        <DashboardPage
          chats={chats}
          savedApps={savedApps}
          projectFiles={projectFiles}
          activeModelId={activeModel.label}
          onBack={() => setWorkspaceView('home')}
        />
      ) : workspaceView === 'docs' ? (
        <DocumentationPage onBack={() => setWorkspaceView('home')} />
      ) : workspaceView === 'notifications' ? (
        <NotificationsPage
          items={notifications}
          onMarkAllRead={() => {
            setNotifications((prev) => {
              const next = prev.map((n) => ({ ...n, read: true }));
              persistNotifications(next);
              return next;
            });
          }}
          onClearAll={() => {
            setNotifications([]);
            persistNotifications([]);
          }}
          onBack={() => setWorkspaceView('home')}
        />
      ) : workspaceView === 'api-keys' ? (
        <ApiKeysPage
          onOpenDrawer={() => setDrawerOpen(true)}
          onBack={() => setWorkspaceView('home')}
        />
      ) : workspaceView === 'prompts' ? (
        <PromptLibraryView
          models={catalogModels}
          onUseInChat={(promptText, recommendedModelId) => {
            if (recommendedModelId && catalogModels.some((m) => m.id === recommendedModelId)) {
              updateSettings({ modelPreset: recommendedModelId });
            }
            setInputText(promptText);
            setWorkspaceView('home');
            setTimeout(() => textareaRef.current?.focus(), 60);
          }}
          onCompareInArena={(promptText) => {
            setArenaInitialPrompt(promptText);
            setWorkspaceView('arena');
          }}
          onBack={() => setWorkspaceView('home')}
        />
      ) : workspaceView === 'arena' ? (
        <ArenaView
          models={catalogModels}
          initialPrompt={arenaInitialPrompt}
          customSystemInstruction={settings.customSystemInstruction}
          onSelectWinnerForChat={(modelId) => {
            updateSettings({ modelPreset: modelId });
            const chosen = catalogModels.find((m) => m.id === modelId);
            if (chosen) showToast(`Switched chat model to ${chosen.label}`);
            setWorkspaceView('home');
          }}
          onBack={() => setWorkspaceView('home')}
        />
      ) : workspaceView === 'model-studio' ? (
        <ModelStudioView
          models={catalogModels}
          activeModelId={settings.modelPreset}
          onSelectForChat={(modelId) => {
            updateSettings({ modelPreset: modelId });
            const chosen = catalogModels.find((m) => m.id === modelId);
            if (chosen) showToast(`Switched chat model to ${chosen.label}`);
            setWorkspaceView('home');
          }}
          onModelsUpdated={refreshCatalogModels}
          onBack={() => setWorkspaceView('home')}
          onNotify={pushNotification}
        />
      ) : workspaceView === 'api-playground' ? (
        <ApiPlaygroundView
          models={catalogModels}
          onOpenApiKeysSettings={() => openSettingsSubpage('api-keys')}
          onBack={() => setWorkspaceView('home')}
        />
      ) : workspaceView === 'settings' ? (
        <SettingsPage
          settings={settings}
          models={catalogModels}
          initialSubpage={settingsInitialSubpage}
          chatCount={chats.length}
          savedAppsCount={savedApps.length}
          projectFilesCount={projectFiles.length}
          userEmail={currentUser?.email}
          userName={currentUser?.name}
          onUpdateSettings={updateSettings}
          onModelsUpdated={() => {
            void refreshCatalogModels();
            void refreshSujithKeyStatus();
          }}
          onBack={() => {
            setSettingsInitialSubpage('home');
            setWorkspaceView('home');
            void refreshSujithKeyStatus();
          }}
          onExportWorkspace={handleExportWorkspace}
          onClearChats={async () => {
            await clearAllChats();
            const fresh = createNewChatSession(1);
            await saveChat(fresh);
            setChats([fresh]);
            setActiveChatIdState(fresh.id);
            setActiveChatId(fresh.id);
            showToast('All chat sessions cleared');
          }}
          onClearFiles={async () => {
            await clearAllProjectFiles();
            await refreshProjectFiles();
            showToast('Workspace files cleared');
          }}
          onLogout={handleLogout}
          onNotify={pushNotification}
        />
      ) : workspaceView === 'upgrade' ? (
        <UpgradePage
          activeModelId={settings.modelPreset}
          models={catalogModels}
          onSelectModel={(id) => {
            updateSettings({ modelPreset: id });
            const selected = catalogModels.find((m) => m.id === id);
            if (selected) showToast(`Switched to ${selected.label}`);
            setWorkspaceView('home');
          }}
          onBack={() => setWorkspaceView('home')}
        />
      ) : workspaceView === 'termux' ? (
        <TermuxView
          projectFiles={projectFiles}
          onRefreshFiles={refreshProjectFiles}
          onAskAi={(prompt) => {
            setWorkspaceView('home');
            void sendMessage(prompt);
          }}
        />
      ) : workspaceView === 'github' ? (
        <GitHubFilesView
          files={projectFiles}
          onOpenImporter={() => setGithubModalOpen(true)}
          onAttachFileToChat={(file) => {
            setAttachments((prev) => [
              ...prev,
              {
                id: `gh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name: file.path,
                mimeType: 'text/plain',
                size: file.size,
                kind: 'text',
                data: file.content.slice(0, 120_000),
              },
            ]);
            setWorkspaceView('home');
            showToast(`Attached ${file.path} to prompt`);
          }}
          onDeleteFile={async (id) => {
            await deleteProjectFile(id);
            await refreshProjectFiles();
            showToast('Removed file from workspace');
          }}
        />
      ) : (
        <>
          {/* 3. CHAT AREA */}
          <main className="min-h-0 flex-1 overflow-y-auto">
            {!activeChat || activeChat.messages.length === 0 ? (
              <div className="flex min-h-full flex-col items-center justify-center px-5 py-8">
                <h1 className="max-w-[340px] text-balance text-center text-[32px] font-extrabold leading-[1.18] tracking-[-0.025em] text-[#0F172A] sm:max-w-lg sm:text-[38px] dark:text-white">
                  What can I help you with today?
                </h1>
              </div>
            ) : (
              <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-5">
                {activeChat.messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                    >
                      {isUser ? (
                        <div className="max-w-[88%] space-y-2 rounded-3xl rounded-br-lg bg-[#1D6FE8] px-4 py-3 text-[15px] leading-relaxed text-white shadow-xs">
                          {msg.attachments && msg.attachments.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                              {msg.attachments.map((att) =>
                                att.kind === 'image' && att.previewUrl ? (
                                  <img
                                    key={att.id}
                                    src={att.previewUrl}
                                    alt={att.name}
                                    referrerPolicy="no-referrer"
                                    className="h-24 w-24 rounded-2xl object-cover ring-1 ring-white/30"
                                  />
                                ) : (
                                  <span
                                    key={att.id}
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-2.5 py-1 text-xs font-medium text-white"
                                  >
                                    <FileText className="h-3.5 w-3.5" />
                                    <span className="max-w-[160px] truncate">{att.name}</span>
                                  </span>
                                )
                              )}
                            </div>
                          )}
                          {msg.content && (
                            <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                          )}
                        </div>
                      ) : (
                        <div className="w-full space-y-2.5 rounded-3xl border border-slate-200/80 bg-white px-4 py-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                            <span className="inline-flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
                              <ModelBrandLogo className="h-5 w-5" />
                              <span>{msg.modelLabel || 'SUJITH AI'}</span>
                            </span>
                            <div className="flex items-center gap-1">
                              {msg.content && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleSpeakText(msg.content)}
                                    aria-label="Read response aloud"
                                    className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                                  >
                                    <Volume2 className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await navigator.clipboard.writeText(msg.content);
                                      showToast('Response copied');
                                    }}
                                    aria-label="Copy response"
                                    className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                                  >
                                    <Copy className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          {msg.media && msg.media.length > 0 && (
                            <div className="space-y-2.5">
                              {msg.media.map((item, idx) => {
                                const ext =
                                  item.mimeType.split('/')[1]?.split(';')[0] ||
                                  (item.kind === 'video' ? 'mp4' : item.kind === 'image' ? 'png' : 'wav');
                                return (
                                  <div
                                    key={`${msg.id}-media-${idx}`}
                                    className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-800/60"
                                  >
                                    {item.kind === 'image' && (
                                      <img
                                        src={item.dataUrl}
                                        alt={item.caption || 'Generated image'}
                                        referrerPolicy="no-referrer"
                                        className="max-h-[420px] w-full rounded-xl object-contain"
                                      />
                                    )}
                                    {item.kind === 'video' && (
                                      <video
                                        src={item.dataUrl}
                                        controls
                                        playsInline
                                        className="max-h-[420px] w-full rounded-xl bg-black"
                                      />
                                    )}
                                    {(item.kind === 'audio' || item.kind === 'voice') && (
                                      <audio
                                        src={item.dataUrl}
                                        controls
                                        className="w-full"
                                      />
                                    )}
                                    <div className="mt-2 flex items-center justify-between gap-2 px-1 text-[11px] text-slate-500 dark:text-slate-400">
                                      <span className="truncate">{item.caption || item.mimeType}</span>
                                      <a
                                        href={item.dataUrl}
                                        download={`sujith-${item.kind}-${Date.now()}.${ext}`}
                                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                                      >
                                        <Download className="h-3 w-3" />
                                        Download
                                      </a>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {msg.content || (msg.media && msg.media.length > 0) ? (
                            msg.content ? (
                              <div className={msg.isError ? 'space-y-2.5 text-red-600 dark:text-red-400' : ''}>
                                <MarkdownRenderer
                                  content={msg.content}
                                  onRunInBuild={handleRunInBuild}
                                />
                                {msg.isError && !isStreaming && (
                                  <div className="flex flex-wrap items-center gap-2 pt-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (!activeChat || isStreaming) return;
                                        const msgIndex = activeChat.messages.findIndex(
                                          (m) => m.id === msg.id
                                        );
                                        const prevUser = [...activeChat.messages]
                                          .slice(0, msgIndex)
                                          .reverse()
                                          .find((m) => m.role === 'user');
                                        const meta = msg.failedRequestMeta;
                                        const retryPrompt = prevUser?.content ?? meta?.prompt;
                                        if (retryPrompt === undefined) return;
                                        const retryAtts =
                                          prevUser?.attachments || meta?.attachments || [];
                                        const trimmedMessages = activeChat.messages.filter(
                                          (m) => m.id !== msg.id && (!prevUser || m.id !== prevUser.id)
                                        );
                                        const cleanedChat: ChatSession = {
                                          ...activeChat,
                                          messages: trimmedMessages,
                                          updatedAt: Date.now(),
                                        };
                                        setChats((prev) =>
                                          prev.map((c) => (c.id === activeChat.id ? cleanedChat : c))
                                        );
                                        void saveChat(cleanedChat);
                                        void sendMessage(retryPrompt, retryAtts, {
                                          baseMessages: trimmedMessages,
                                          modelPreset: meta?.modelPreset,
                                          thinkingOverride: meta?.thinkingOverride,
                                          enableSearch: meta?.enableSearch,
                                        });
                                      }}
                                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300"
                                    >
                                      <RefreshCw className="h-3.5 w-3.5" />
                                      Retry
                                    </button>
                                    {(msg.errorCode === 401 ||
                                      msg.errorCode === 403 ||
                                      msg.errorCode === 503 ||
                                      /api key|integration|sk-sujith/i.test(msg.content)) && (
                                      <button
                                        type="button"
                                        onClick={() => openSettingsSubpage('api-keys')}
                                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100"
                                      >
                                        Open SUJITH API Keys
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            ) : null
                          ) : (
                            <div className="flex items-center gap-2 py-1 text-sm font-medium text-black dark:text-white">
                              <span className="h-2 w-2 animate-pulse rounded-full bg-black dark:bg-white" />
                              Thinking...
                            </div>
                          )}

                          {msg.sources && msg.sources.length > 0 && (
                            <div className="border-t border-slate-100 pt-2.5 dark:border-slate-800">
                              <p className="mb-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                Sources
                              </p>
                              <div className="flex flex-wrap gap-1.5">
                                {msg.sources.map((src) => (
                                  <a
                                    key={src.uri}
                                    href={src.uri}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex max-w-[220px] items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-blue-600 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-400"
                                  >
                                    <ExternalLink className="h-3 w-3 shrink-0" />
                                    <span className="truncate">{src.title}</span>
                                  </a>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
                <div ref={chatBottomRef} />
              </div>
            )}
          </main>

          {/* 4. BOTTOM COMPOSER CARD */}
          <div className="relative mx-auto w-full max-w-3xl shrink-0 px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-1">
            <AttachMenu
              open={attachMenuOpen}
              onClose={() => setAttachMenuOpen(false)}
              onSelect={handleAttachAction}
            />

            {sujithKeyStatus !== null &&
              (!sujithKeyStatus.keyConfigured || sujithKeyStatus.authStatus !== 'active') && (
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/95 px-3.5 py-2.5 text-xs shadow-2xs">
                  <div className="flex min-w-0 items-center gap-2 text-amber-950">
                    <Key className="h-4 w-4 shrink-0 text-amber-600" />
                    <span className="font-medium leading-snug">
                      Enter a SUJITH API key to chat & run Text, Coding, Image, and Voice models (Built-in Lifetime Free Gateway ready).
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openSettingsSubpage('api-keys')}
                    className="shrink-0 rounded-xl bg-amber-600 px-3 py-1.5 text-[11px] font-bold text-white transition-colors hover:bg-amber-700"
                  >
                    Enter SUJITH API Key
                  </button>
                </div>
              )}

            {liveVoiceOpen && (
              <div className="mb-3 flex items-center justify-between gap-2.5 rounded-[34px] border border-[#E2E8F0] bg-white px-3.5 py-2.5 shadow-[0_10px_30px_rgba(15,23,42,0.08)] dark:border-slate-700 dark:bg-slate-900">
                <div className="flex min-w-0 items-center gap-3">
                  {/* Continuously Spinning SUJITH AI Logo Orb */}
                  <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full shadow-[0_0_18px_rgba(161,0,214,0.28)]">
                    <div className="animate-[spin_4s_linear_infinite] flex items-center justify-center rounded-full">
                      <SujithBadgeLogo size={48} />
                    </div>
                  </div>

                  {/* Status + Subtext */}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          liveVoicePhase === 'PAUSED'
                            ? 'bg-slate-400'
                            : liveVoicePhase === 'THINKING'
                            ? 'animate-pulse bg-amber-500'
                            : liveVoicePhase === 'SPEAKING'
                            ? 'animate-pulse bg-blue-500'
                            : 'animate-pulse bg-[#059669]'
                        }`}
                      />
                      <span
                        className={`text-[12.5px] font-extrabold leading-none tracking-[0.04em] ${
                          liveVoicePhase === 'PAUSED'
                            ? 'text-slate-500'
                            : liveVoicePhase === 'THINKING'
                            ? 'text-amber-600'
                            : liveVoicePhase === 'SPEAKING'
                            ? 'text-blue-600'
                            : 'text-[#059669]'
                        }`}
                      >
                        {liveVoicePhase}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-[12.5px] font-medium text-[#475569] dark:text-slate-400">
                      {liveVoiceTranscript
                        ? liveVoiceTranscript
                        : liveVoicePhase === 'THINKING'
                        ? 'Thinking of a response...'
                        : liveVoicePhase === 'SPEAKING'
                        ? 'Speaking response...'
                        : liveVoicePhase === 'PAUSED'
                        ? 'Microphone paused'
                        : 'Listening for your voice...'}
                    </p>
                  </div>
                </div>

                {/* Right Action Buttons: Mic, Expand, Disconnect */}
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={toggleInlineLiveVoiceMic}
                    aria-label={liveVoicePhase === 'PAUSED' ? 'Resume listening' : 'Pause microphone'}
                    className={`flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
                      liveVoicePhase === 'PAUSED'
                        ? 'border-slate-200 bg-slate-100 text-slate-500 hover:bg-slate-200'
                        : 'border-[#DCE3F0] bg-white text-[#2563EB] shadow-2xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-400'
                    }`}
                  >
                    {liveVoicePhase === 'PAUSED' ? (
                      <MicOff className="h-[18px] w-[18px]" strokeWidth={2} />
                    ) : (
                      <Mic className="h-[18px] w-[18px]" strokeWidth={2} />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLiveVoiceExpanded(true)}
                    aria-label="Expand live voice assistant"
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-[#DCE3F0] bg-white text-[#334155] shadow-2xs transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Maximize2 className="h-[17px] w-[17px]" strokeWidth={2} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      stopInlineLiveVoice();
                      setLiveVoiceOpen(false);
                    }}
                    aria-label="Disconnect live voice"
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-[#FECACA] bg-[#FEE2E2] text-[#DC2626] transition-colors hover:bg-[#FCA5A5]/40"
                  >
                    <PhoneOff className="h-[17px] w-[17px]" strokeWidth={2} />
                  </button>
                </div>
              </div>
            )}

            <div className="rounded-[34px] border border-[#DCE3F0] bg-white px-3.5 py-3 shadow-[0_8px_28px_rgba(15,23,42,0.06)] dark:border-slate-700/80 dark:bg-slate-900 dark:shadow-[0_8px_30px_rgba(0,0,0,0.45)]">
              {/* Removable attachment chips */}
              {attachments.length > 0 && (
                <div className="mb-2.5 flex flex-wrap gap-2 px-1">
                  {attachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 py-1 pl-2 pr-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    >
                      {att.kind === 'image' && att.previewUrl ? (
                        <img
                          src={att.previewUrl}
                          alt={att.name}
                          referrerPolicy="no-referrer"
                          className="h-7 w-7 rounded-lg object-cover"
                        />
                      ) : (
                        <FileText className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      )}
                      <div className="max-w-[130px]">
                        <p className="truncate font-semibold text-slate-800 dark:text-slate-100">
                          {att.name}
                        </p>
                        <p className="text-[10px] tabular-nums text-slate-400">
                          {formatBytes(att.size)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                        }
                        aria-label={`Remove ${att.name}`}
                        className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Row 1: (+) | Textarea "Ask anything, create images or videos..." | Blue Mic */}
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  onClick={() => setAttachMenuOpen((o) => !o)}
                  aria-label="Attach files or import from GitHub"
                  aria-expanded={attachMenuOpen}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#EFF4FF] text-[#2563EB] transition-colors hover:bg-[#E0EAFF] active:scale-95 dark:bg-blue-950/60 dark:text-blue-400 dark:hover:bg-blue-900/60"
                >
                  <Plus
                    className={`h-5 w-5 transition-transform duration-150 ${
                      attachMenuOpen ? 'rotate-45' : ''
                    }`}
                    strokeWidth={2.2}
                  />
                </button>

                <div className="min-w-0 flex-1 pt-2">
                  <textarea
                    ref={textareaRef}
                    rows={2}
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void sendMessage();
                      }
                    }}
                    placeholder="Ask anything, create images or videos..."
                    aria-label="Message prompt"
                    className="w-full resize-none bg-transparent text-[17px] leading-[1.35] text-[#0F172A] placeholder:text-[#64748B] focus:outline-none sm:text-[18px] dark:text-white dark:placeholder:text-slate-400"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleMicClick}
                  title="Open Live Voice Assistant"
                  aria-label={liveVoiceOpen ? 'Close Live Voice Assistant' : 'Open Live Voice Assistant'}
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-transform active:scale-95 ${
                    liveVoiceOpen
                      ? 'bg-red-600 text-white shadow-md'
                      : 'bg-[#1D6FE8] text-white shadow-[0_4px_14px_rgba(29,111,232,0.32)] hover:bg-blue-600'
                  }`}
                >
                  {liveVoiceOpen ? (
                    <MicOff className="h-5 w-5" strokeWidth={2.1} />
                  ) : (
                    <Mic className="h-5 w-5" strokeWidth={2.1} />
                  )}
                </button>
              </div>

              {/* Row 2: Model Pill Selector (left) | Send / Stop Circle (right) */}
              <div className="mt-2.5 flex items-center justify-between gap-2">
                <ModelSelectorPopup
                  modelLabel={activeModel.label}
                  iconStyle={activeModel.iconStyle}
                  thinkingOverride={settings.thinkingOverride}
                  onSelectTier={(tier) => {
                    updateSettings({ thinkingOverride: tier.thinkingOverride });
                  }}
                  onOpenModelSheet={() => setModelSheetOpen(true)}
                  className="min-w-0 max-w-[calc(100%-56px)]"
                />

                {isStreaming ? (
                  <button
                    type="button"
                    onClick={handleStopStreaming}
                    aria-label="Stop generating"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white shadow-sm transition-transform hover:bg-slate-800 active:scale-95 dark:bg-white dark:text-slate-900"
                  >
                    <Square className="h-4 w-4 fill-current" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void sendMessage()}
                    disabled={!hasComposerContent}
                    aria-label="Send message"
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-all active:scale-95 ${
                      hasComposerContent
                        ? 'bg-[#1D6FE8] text-white shadow-[0_4px_14px_rgba(29,111,232,0.35)] hover:bg-blue-600'
                        : 'bg-[#EEF2F7] text-[#64748B] dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    <ChevronRight className="h-5 w-5" strokeWidth={2.2} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Drawers & Modals */}
      <SideDrawer
        open={drawerOpen}
        activeView={workspaceView}
        unreadNotifications={notifications.filter((n) => !n.read).length}
        modelsCount={catalogModels.length}
        userEmail={currentUser?.email || 'sujimass162@gmail.com'}
        onSelectView={(v) => {
          if (v === 'build' && workspaceView !== 'build') {
            createFreshWorkspaceId();
            setHasInitialBuild(false);
            setBuildCode('');
            setBuildInitialTab('preview');
          }
          setWorkspaceView(v);
        }}
        onOpenSettings={() => openSettingsSubpage('home')}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenProfile={() => setProfileOpen(true)}
        onClose={() => setDrawerOpen(false)}
      />

      <ModelSheet
        open={modelSheetOpen}
        selectedId={settings.modelPreset}
        models={catalogModels}
        onSelect={(id: ModelOption['id']) => {
          updateSettings({ modelPreset: id });
          const selected = catalogModels.find((m) => m.id === id);
          if (selected) showToast(`Switched to ${selected.label}`);
        }}
        onClose={() => setModelSheetOpen(false)}
      />

      <GitHubModal
        open={githubModalOpen}
        onClose={() => setGithubModalOpen(false)}
        onImported={(imported, attachToChat) => {
          void refreshProjectFiles();
          if (attachToChat && imported.length > 0) {
            const newAtts: Attachment[] = imported.slice(0, 12).map((f) => ({
              id: `gh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: f.path,
              mimeType: 'text/plain',
              size: f.size,
              kind: 'text',
              data: f.content.slice(0, 100_000),
            }));
            setAttachments((prev) => [...prev, ...newAtts]);
          }
          pushNotification(
            'GitHub Import',
            `Imported ${imported.length} file${imported.length === 1 ? '' : 's'} into IndexedDB`,
            'success'
          );
          showToast(`Imported ${imported.length} GitHub file${imported.length === 1 ? '' : 's'} to IndexedDB`);
        }}
      />

      <LiveVoiceModal
        open={liveVoiceExpanded}
        speechLang={settings.speechLang}
        onClose={() => setLiveVoiceExpanded(false)}
        onVoiceTurn={async (transcript) => {
          const text = await sendMessage(transcript, []);
          return {
            text,
            audioUrl: lastVoiceAudioUrlRef.current || undefined,
          };
        }}
      />

      <ChatHistorySheet
        open={historyOpen}
        chats={chats}
        activeChatId={activeChat?.id || ''}
        onSelectChat={selectChat}
        onNewChat={() => void handleNewChat()}
        onDeleteChat={(id) => void handleDeleteChat(id)}
        onToggleBookmark={(id) => void handleToggleBookmark(id)}
        onClose={() => setHistoryOpen(false)}
      />

      <SearchChatsModal
        open={searchOpen}
        chats={chats}
        onSelectChat={selectChat}
        onClose={() => setSearchOpen(false)}
      />

      <ToolsSettingsModal
        open={toolsOpen}
        settings={settings}
        onUpdateSettings={updateSettings}
        onExportWorkspace={handleExportWorkspace}
        onClearChats={async () => {
          await clearAllChats();
          const fresh = createNewChatSession(1);
          await saveChat(fresh);
          setChats([fresh]);
          setActiveChatIdState(fresh.id);
          setActiveChatId(fresh.id);
          showToast('All chats cleared');
        }}
        onClearFiles={async () => {
          await clearAllProjectFiles();
          await refreshProjectFiles();
          showToast('Cleared imported GitHub files');
        }}
        onClose={() => setToolsOpen(false)}
      />

      <ProfileModal
        open={profileOpen}
        settings={settings}
        chatCount={chats.length}
        fileCount={projectFiles.length}
        onUpdateSettings={updateSettings}
        onUpgrade={() => {
          setProfileOpen(false);
          setDrawerOpen(false);
          setWorkspaceView('upgrade');
        }}
        onLogout={handleLogout}
        onClose={() => setProfileOpen(false)}
        userName={currentUser?.name}
        userEmail={currentUser?.email}
      />

      <StatusModal
        open={statusOpen}
        status={status}
        lastError={lastError}
        modelId={settings.modelPreset}
        enableSearch={settings.enableSearch}
        onClose={() => setStatusOpen(false)}
      />
    </div>
  );
}
