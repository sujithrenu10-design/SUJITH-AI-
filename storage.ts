import { MODEL_OPTIONS } from '../types';
import type { AppSettings, ChatSession, ProjectFile } from '../types';

const DB_NAME = 'sujith_ide_db';
const DB_VERSION = 1;
const CHATS_STORE = 'chats';
const FILES_STORE = 'project_files';

const SETTINGS_KEY = 'sujith_ide_settings';
const THEME_KEY = 'sujith_ide_theme';
const ACTIVE_CHAT_KEY = 'sujith_ide_active_chat';
const LOCAL_CHATS_FALLBACK_KEY = 'sujith_ide_chats_fallback';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  themePreference: 'light',
  modelPreset: 'sujith-1-astra',
  enableSearch: true,
  autoSpeak: false,
  thinkingOverride: 'medium',
  customSystemInstruction: '',
  speechLang: 'en-US',
  autoInstallDeps: true,
  strictTypeCheck: true,
  generateHostingConfigs: true,
  autoAndroidPermissions: true,
  adbAutoDiscovery: true,
  targetJavaVersion: '17',
  appLanguage: 'en-US',
  startupView: 'new-chat',
  sendWithEnter: true,
  streamResponses: true,
  pushNotifications: true,
  responseNotifications: true,
  soundEffects: false,
  voiceName: 'Kore',
  speechSpeed: 1.0,
  microphoneGain: 'normal',
  liveVoiceAutoSend: true,
  chatDensity: 'comfortable',
  fontSize: 'medium',
  accentColor: 'blue',
  memoryEnabled: true,
  rememberPreferences: true,
  personalizationNotes: '',
  responseTone: 'balanced',
  improveModelOptIn: false,
  contentSafetyFilter: 'standard',
  redactSensitiveLogs: true,
  saveChatHistory: true,
  sessionPersistence: true,
  requireKeyVerification: true,
  imageQuality: 'hd',
  imageAspectRatio: '1:1',
  imageStyle: 'natural',
  videoQuality: 'high',
  videoDurationSec: 5,
  videoResolution: '1080p',
  videoAspectRatio: '16:9',
  deepResearchMode: true,
  citeSourcesInline: true,
  searchFreshness: 'any',
  agentAutoVerify: true,
  agentShellTool: true,
  agentFileWriteTool: true,
  agentWebFetchTool: true,
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(CHATS_STORE)) {
        db.createObjectStore(CHATS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(FILES_STORE)) {
        db.createObjectStore(FILES_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open IndexedDB'));
  });

  return dbPromise;
}

export async function getAllChats(): Promise<ChatSession[]> {
  try {
    const db = await openDatabase();
    return await new Promise<ChatSession[]>((resolve, reject) => {
      const tx = db.transaction(CHATS_STORE, 'readonly');
      const store = tx.objectStore(CHATS_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = (req.result as ChatSession[]) || [];
        list.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    try {
      const raw = localStorage.getItem(LOCAL_CHATS_FALLBACK_KEY);
      if (!raw) return [];
      const list = JSON.parse(raw) as ChatSession[];
      return list.sort((a, b) => b.updatedAt - a.updatedAt);
    } catch {
      return [];
    }
  }
}

export async function saveChat(chat: ChatSession): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CHATS_STORE, 'readwrite');
      tx.objectStore(CHATS_STORE).put(chat);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    try {
      const sanitizedChat: ChatSession = {
        ...chat,
        messages: chat.messages.map((m) =>
          m.media && m.media.some((item) => item.dataUrl.length > 64_000)
            ? {
                ...m,
                media: m.media.filter((item) => item.dataUrl.length <= 64_000),
              }
            : m
        ),
      };
      const list = await getAllChats();
      const idx = list.findIndex((c) => c.id === chat.id);
      if (idx >= 0) list[idx] = sanitizedChat;
      else list.unshift(sanitizedChat);
      localStorage.setItem(LOCAL_CHATS_FALLBACK_KEY, JSON.stringify(list));
    } catch {
      // Ignore storage quota fallback errors
    }
  }
}

export async function deleteChatById(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CHATS_STORE, 'readwrite');
      tx.objectStore(CHATS_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    try {
      const list = (await getAllChats()).filter((c) => c.id !== id);
      localStorage.setItem(LOCAL_CHATS_FALLBACK_KEY, JSON.stringify(list));
    } catch {
      // Ignore
    }
  }
}

export async function clearAllChats(): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CHATS_STORE, 'readwrite');
      tx.objectStore(CHATS_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    localStorage.removeItem(LOCAL_CHATS_FALLBACK_KEY);
  }
}

export async function getAllProjectFiles(): Promise<ProjectFile[]> {
  try {
    const db = await openDatabase();
    return await new Promise<ProjectFile[]>((resolve, reject) => {
      const tx = db.transaction(FILES_STORE, 'readonly');
      const req = tx.objectStore(FILES_STORE).getAll();
      req.onsuccess = () => {
        const list = (req.result as ProjectFile[]) || [];
        list.sort((a, b) => a.path.localeCompare(b.path));
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveProjectFiles(files: ProjectFile[]): Promise<void> {
  if (files.length === 0) return;
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(FILES_STORE, 'readwrite');
    const store = tx.objectStore(FILES_STORE);
    for (const file of files) {
      store.put(file);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteProjectFile(id: string): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(FILES_STORE, 'readwrite');
    tx.objectStore(FILES_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearAllProjectFiles(): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(FILES_STORE, 'readwrite');
    tx.objectStore(FILES_STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<AppSettings>) : {};
    const validPreset =
      parsed.modelPreset &&
      (MODEL_OPTIONS.some((m) => m.id === parsed.modelPreset) ||
        /^sujith-custom-/i.test(parsed.modelPreset))
        ? parsed.modelPreset
        : DEFAULT_SETTINGS.modelPreset;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      modelPreset: validPreset,
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    const clean: AppSettings = {
      ...DEFAULT_SETTINGS,
      ...settings,
      theme: settings.theme === 'dark' ? 'dark' : 'light',
    };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(clean));
    localStorage.setItem(THEME_KEY, clean.theme);
  } catch {
    // Ignore storage errors
  }
}

export function getActiveChatId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_CHAT_KEY);
  } catch {
    return null;
  }
}

export function setActiveChatId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_CHAT_KEY, id);
  } catch {
    // Ignore
  }
}

export function createNewChatSession(number: number): ChatSession {
  const now = Date.now();
  return {
    id: `chat-${now}-${Math.random().toString(36).slice(2, 7)}`,
    number,
    title: `Chat #${number}`,
    createdAt: now,
    updatedAt: now,
    bookmarked: false,
    messages: [],
  };
}

const SAVED_APPS_KEY = 'sujith_ide_saved_apps';
const NOTIFICATIONS_KEY = 'sujith_ide_notifications';

export function loadSavedApps(): import('../types').SavedApp[] {
  try {
    const raw = localStorage.getItem(SAVED_APPS_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as import('../types').SavedApp[];
    return list.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function saveAppSnapshot(app: import('../types').SavedApp): import('../types').SavedApp[] {
  const current = loadSavedApps();
  const idx = current.findIndex((a) => a.id === app.id);
  if (idx >= 0) current[idx] = app;
  else current.unshift(app);
  try {
    localStorage.setItem(SAVED_APPS_KEY, JSON.stringify(current));
  } catch {
    // Ignore quota
  }
  return current;
}

export function removeAppSnapshot(id: string): import('../types').SavedApp[] {
  const next = loadSavedApps().filter((a) => a.id !== id);
  try {
    localStorage.setItem(SAVED_APPS_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function loadNotifications(): import('../types').AppNotification[] {
  try {
    const raw = localStorage.getItem(NOTIFICATIONS_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as import('../types').AppNotification[];
  } catch {
    return [];
  }
}

export function persistNotifications(items: import('../types').AppNotification[]): void {
  try {
    localStorage.setItem(NOTIFICATIONS_KEY, JSON.stringify(items.slice(0, 50)));
  } catch {
    // Ignore
  }
}

