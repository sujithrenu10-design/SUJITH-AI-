import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  KeyAuthStatus,
  ModelCapabilityFlags,
  ModelCategory,
  ModelModality,
  ModelOption,
  ModelRuntimeStatus,
  SujithApiKeyPublic,
  SujithKeyPublicStatus,
  SujithModelRuntimeInfo,
  SujithProjectRecord,
  SujithRequestLog,
  SujithUpstreamProvider,
} from '../src/types';
import { SUJITH_PLATFORM_MODELS } from '../src/lib/modelsCatalog';
import { listRegisteredCatalogModels, redactSecrets } from './modelRegistry';
import {
  buildPublicSujithKeyStatus,
  getActiveClientAccessKey,
  getServerIntegrationConfig,
  isValidApiBaseUrl,
  normalizeApiBaseUrl,
} from './sujithKeyStore';

function getDataDir(): string {
  const custom = (process.env.SUJITH_DATA_DIR || '').trim();
  return custom ? path.resolve(custom) : path.resolve(process.cwd(), '.sujith-data');
}

function getDbFile(): string {
  return path.join(getDataDir(), 'platform.json');
}

interface StoredApiKey {
  id: string;
  name: string;
  projectId: string;
  userId?: string;
  keyHash: string; // SHA-256 hex digest ONLY (plaintext never stored)
  keyPrefix: string; // "sk-sujith-"
  keySuffix: string; // last 4 chars
  createdAt: number;
  expiresAt: number | null;
  revoked: boolean;
  permissions?: string[];
  rateLimitPerMin: number;
  monthlyLimit: number; // 0 = unlimited
  usageCount: number;
  errorCount: number;
  inputTokens?: number;
  outputTokens?: number;
  tokensUsed: number;
  lastUsedAt: number | null;
  billingTier: string;
}

export interface StoredModelConfig {
  id: string;
  modelId: string;
  purpose: string;
  description: string;
  modality: ModelModality;
  category?: ModelCategory;
  contextWindow?: string;
  releaseYear?: string;
  providerName?: string;
  isCustom?: boolean;
  enabled: boolean;
  provider: SujithUpstreamProvider;
  upstreamModel: string;
  customEndpointUrl: string;
  systemInstruction: string;
  supportsStreaming: boolean;
  capabilities: ModelCapabilityFlags;
  totalRequests: number;
  successCount: number;
  errorCount: number;
  inputTokens?: number;
  outputTokens?: number;
  tokensUsed?: number;
  totalLatencyMs: number;
  lastLatencyMs?: number | null;
  lastCheckedAt?: number | null;
  lastHealthStatus?: 'operational' | 'authentication_error' | 'unavailable' | null;
  lastUsedAt: number | null;
  lastError: string | null;
}

export interface UsageRecord {
  id: string;
  timestamp: number;
  endpoint: string;
  modelId: string;
  keyId: string | null;
  keySuffix: string | null;
  userId: string | null;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  latencyMs: number;
  statusCode: number;
  ok: boolean;
}

interface StoredUser {
  id: string;
  email: string;
  passwordHash: string;
  name: string;
  createdAt: number;
}

interface StoredSession {
  id: string;
  tokenHash: string;
  userId: string;
  email: string;
  name: string;
  createdAt: number;
  expiresAt: number;
  revoked: boolean;
}

interface PlatformDbData {
  version: number;
  projects: SujithProjectRecord[];
  apiKeys: StoredApiKey[];
  models: Record<string, StoredModelConfig>;
  logs: SujithRequestLog[];
  usageRecords: UsageRecord[];
  users: StoredUser[];
  sessions: StoredSession[];
}

function hashPasswordScrypt(passwordPlain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passwordPlain, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPasswordHash(passwordPlain: string, storedHash: string): {
  valid: boolean;
  needsUpgrade: boolean;
} {
  if (storedHash.startsWith('scrypt:')) {
    const parts = storedHash.split(':');
    if (parts.length !== 3) return { valid: false, needsUpgrade: false };
    const [, salt, hexHash] = parts;
    try {
      const derived = crypto.scryptSync(passwordPlain, salt, 64);
      const storedBuf = Buffer.from(hexHash, 'hex');
      if (derived.length !== storedBuf.length) return { valid: false, needsUpgrade: false };
      return { valid: crypto.timingSafeEqual(derived, storedBuf), needsUpgrade: false };
    } catch {
      return { valid: false, needsUpgrade: false };
    }
  }

  // Legacy SHA-256 verification with automatic scrypt upgrade
  const legacyHash = crypto.createHash('sha256').update(passwordPlain, 'utf8').digest('hex');
  const a = Buffer.from(legacyHash, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
    return { valid: true, needsUpgrade: true };
  }
  return { valid: false, needsUpgrade: false };
}

function buildDefaultModelsMap(): Record<string, StoredModelConfig> {
  const map: Record<string, StoredModelConfig> = {};
  for (const m of listRegisteredCatalogModels()) {
    const modelId = m.actualModelId;
    const modality = m.modality || 'text';
    const supportsStreaming = m.capabilities?.streaming ?? modality === 'text';
    map[modelId] = {
      id: m.id,
      modelId,
      purpose: m.providerBadge,
      description: m.description,
      modality,
      category: m.category || 'flagship',
      contextWindow: m.contextWindow || '2M tokens',
      releaseYear: m.releaseYear || '2026',
      providerName: m.providerName || 'SUJITH AI',
      isCustom: false,
      enabled: true,
      provider: 'sujith',
      upstreamModel: modelId,
      customEndpointUrl: '',
      systemInstruction: `You are ${modelId} (${m.providerBadge}) by SUJITH AI. ${m.description}`,
      supportsStreaming,
      capabilities: m.capabilities!,
      totalRequests: 0,
      successCount: 0,
      errorCount: 0,
      inputTokens: 0,
      outputTokens: 0,
      tokensUsed: 0,
      totalLatencyMs: 0,
      lastLatencyMs: null,
      lastCheckedAt: null,
      lastHealthStatus: null,
      lastUsedAt: null,
      lastError: null,
    };
  }
  return map;
}

function createInitialDb(): PlatformDbData {
  const now = Date.now();
  return {
    version: 2,
    projects: [
      {
        id: 'sujith-proj-default',
        name: 'Default SUJITH Project',
        projectNumber: 'sujith-cloud-087042',
        billingTier: 'SUJITH Platform Tier',
        createdAt: now,
      },
    ],
    apiKeys: [],
    models: buildDefaultModelsMap(),
    logs: [],
    usageRecords: [],
    users: [
      {
        id: 'user-default-sujith',
        email: 'sujimass162@gmail.com',
        passwordHash: hashPasswordScrypt('sujith2026'),
        name: 'Sujith Workspace',
        createdAt: now,
      },
    ],
    sessions: [],
  };
}

let cachedDb: PlatformDbData | null = null;
let loadedDbPath: string | null = null;
let apiKeyByHashIndex = new Map<string, StoredApiKey>();
let sessionByHashIndex = new Map<string, StoredSession>();
let userByEmailIndex = new Map<string, StoredUser>();
const rateBuckets = new Map<string, number[]>();

function rebuildIndexes(db: PlatformDbData): void {
  apiKeyByHashIndex = new Map();
  for (const k of db.apiKeys) {
    if (k.keyHash) apiKeyByHashIndex.set(k.keyHash, k);
  }
  sessionByHashIndex = new Map();
  for (const s of db.sessions) {
    if (s.tokenHash) sessionByHashIndex.set(s.tokenHash, s);
  }
  userByEmailIndex = new Map();
  for (const u of db.users) {
    if (u.email) userByEmailIndex.set(u.email.toLowerCase(), u);
  }
}

export function resetPlatformDbForTesting(): void {
  cachedDb = null;
  loadedDbPath = null;
  apiKeyByHashIndex.clear();
  sessionByHashIndex.clear();
  userByEmailIndex.clear();
  rateBuckets.clear();
}

function ensureDataDir(): void {
  const dir = getDataDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
}

function sanitizeLegacyLogs(
  rawLogs: unknown[],
  extraAllowedIds: string[] = []
): { logs: SujithRequestLog[]; changed: boolean } {
  const allowedIds = new Set([
    ...SUJITH_PLATFORM_MODELS.map((m) => m.actualModelId.toLowerCase()),
    ...extraAllowedIds.map((id) => id.toLowerCase()),
  ]);
  let changed = false;
  const cleaned: SujithRequestLog[] = [];

  for (const item of rawLogs) {
    if (!item || typeof item !== 'object') {
      changed = true;
      continue;
    }
    const l = item as SujithRequestLog;
    const modelIdStr = String(l.modelId || '');
    if (
      !allowedIds.has(modelIdStr.toLowerCase()) ||
      /^(gemini-|lyria-|genie-|gpt-|claude-|deepseek-|grok-|llama-)/i.test(modelIdStr)
    ) {
      changed = true;
      continue;
    }
    const sanitizedError = l.error ? redactSecrets(String(l.error)) : null;
    const sanitizedSummary = redactSecrets(String(l.summary || ''));
    if (
      sanitizedError !== l.error ||
      sanitizedSummary !== l.summary ||
      l.upstreamModel !== undefined
    ) {
      changed = true;
    }
    cleaned.push({
      id: l.id,
      timestamp: l.timestamp,
      endpoint: l.endpoint,
      modelId: l.modelId,
      keyId: l.keyId ?? null,
      keySuffix: l.keySuffix ?? null,
      statusCode: l.statusCode,
      ok: Boolean(l.ok),
      latencyMs: Number(l.latencyMs || 0),
      modality: l.modality || 'text',
      inputTokens: Number(l.inputTokens || 0),
      outputTokens: Number(l.outputTokens || 0),
      totalTokens: Number(l.totalTokens || 0),
      summary: sanitizedSummary.slice(0, 140),
      error: sanitizedError ? sanitizedError.slice(0, 300) : null,
    });
    if (cleaned.length >= 300) break;
  }

  return { logs: cleaned, changed };
}

function loadDb(): PlatformDbData {
  const currentDbFile = getDbFile();
  if (cachedDb && loadedDbPath === currentDbFile) return cachedDb;
  ensureDataDir();

  if (fs.existsSync(currentDbFile)) {
    try {
      const raw = fs.readFileSync(currentDbFile, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PlatformDbData>;
      const defaults = createInitialDb();
      const mergedModels: Record<string, StoredModelConfig> = { ...defaults.models };
      let migrated = parsed.version !== 2;

      if (parsed.models) {
        if (Object.keys(mergedModels).length !== Object.keys(parsed.models).length) {
          migrated = true;
        }
        for (const [rawKey, val] of Object.entries(parsed.models)) {
          const key = mergedModels[rawKey] ? rawKey : rawKey.replace(/\s+/g, '-');
          if (mergedModels[key] && val) {
            const rawProvider = String(val.provider || '');
            const normalizedProvider: SujithUpstreamProvider =
              rawProvider === 'custom-http' ? 'custom-http' : 'sujith';
            const rawUpstream = String(val.upstreamModel || '');
            const isLegacyInternal =
              !rawUpstream ||
              /^(gemini-|lyria-|genie-|gpt-|claude-|deepseek-|grok-|llama-)/i.test(rawUpstream);

            if (rawProvider !== normalizedProvider || (normalizedProvider === 'sujith' && isLegacyInternal)) {
              migrated = true;
            }

            mergedModels[key] = {
              ...mergedModels[key],
              ...val,
              isCustom: false,
              category: mergedModels[key].category,
              contextWindow: mergedModels[key].contextWindow,
              releaseYear: mergedModels[key].releaseYear,
              providerName: mergedModels[key].providerName,
              provider: normalizedProvider,
              upstreamModel:
                normalizedProvider === 'sujith'
                  ? mergedModels[key].modelId
                  : rawUpstream || mergedModels[key].modelId,
              modality: mergedModels[key].modality,
              supportsStreaming: mergedModels[key].supportsStreaming,
              capabilities: mergedModels[key].capabilities,
              inputTokens: Number(val.inputTokens || 0),
              outputTokens: Number(val.outputTokens || 0),
              tokensUsed: Number(val.tokensUsed || 0),
              lastLatencyMs: val.lastLatencyMs ?? null,
              lastCheckedAt: val.lastCheckedAt ?? null,
              lastHealthStatus: val.lastHealthStatus ?? null,
            };
          } else if (val && val.isCustom === true) {
            const rawProvider = String(val.provider || '');
            const normalizedProvider: SujithUpstreamProvider =
              rawProvider === 'custom-http' ? 'custom-http' : 'sujith';
            mergedModels[key] = {
              ...val,
              isCustom: true,
              provider: normalizedProvider,
              providerName: val.providerName || 'SUJITH Custom',
              releaseYear: val.releaseYear || '2026',
              category: val.category || 'flagship',
              contextWindow: val.contextWindow || 'Custom Gateway',
              inputTokens: Number(val.inputTokens || 0),
              outputTokens: Number(val.outputTokens || 0),
              tokensUsed: Number(val.tokensUsed || 0),
              lastLatencyMs: val.lastLatencyMs ?? null,
              lastCheckedAt: val.lastCheckedAt ?? null,
              lastHealthStatus: val.lastHealthStatus ?? null,
            };
          } else if (val) {
            migrated = true;
          }
        }
      }

      const customModelIds = Object.values(mergedModels)
        .filter((m) => m.isCustom)
        .map((m) => m.modelId);
      const rawLogs = Array.isArray(parsed.logs) ? parsed.logs : [];
      const sanitizedLogs = sanitizeLegacyLogs(rawLogs, customModelIds);
      if (sanitizedLogs.changed) migrated = true;

      const users = Array.isArray(parsed.users) && parsed.users.length > 0
        ? parsed.users
        : defaults.users;

      const apiKeys: StoredApiKey[] = Array.isArray(parsed.apiKeys)
        ? parsed.apiKeys.map((k) => ({
            ...k,
            inputTokens: Number(k.inputTokens || 0),
            outputTokens: Number(k.outputTokens || 0),
            tokensUsed: Number(k.tokensUsed || 0),
            permissions: Array.isArray(k.permissions) ? k.permissions : ['models:read', 'inference:run'],
          }))
        : [];

      const usageRecords: UsageRecord[] = Array.isArray(parsed.usageRecords)
        ? parsed.usageRecords.slice(0, 500)
        : [];

      const now = Date.now();
      const sessions: StoredSession[] = Array.isArray(parsed.sessions)
        ? parsed.sessions.filter((s) => s && !s.revoked && s.expiresAt > now).slice(0, 200)
        : [];

      cachedDb = {
        version: 2,
        projects:
          Array.isArray(parsed.projects) && parsed.projects.length > 0
            ? parsed.projects
            : defaults.projects,
        apiKeys,
        models: mergedModels,
        logs: sanitizedLogs.logs,
        usageRecords,
        users,
        sessions,
      };
      loadedDbPath = currentDbFile;
      rebuildIndexes(cachedDb);
      if (migrated) {
        persistDb(cachedDb);
      }
      return cachedDb;
    } catch {
      // fall through to fresh DB if file corrupted
    }
  }

  cachedDb = createInitialDb();
  loadedDbPath = currentDbFile;
  rebuildIndexes(cachedDb);
  persistDb(cachedDb);
  return cachedDb;
}

function persistDb(db: PlatformDbData): void {
  ensureDataDir();
  const dbFile = getDbFile();
  const tmpFile = `${dbFile}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpFile, dbFile);
  rebuildIndexes(db);
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey, 'utf8').digest('hex');
}

export function generateSujithApiKey(): {
  plaintextKey: string;
  keyHash: string;
  keyPrefix: string;
  keySuffix: string;
} {
  const randomPart = crypto.randomBytes(24).toString('hex');
  const plaintextKey = `sk-sujith-${randomPart}`;
  return {
    plaintextKey,
    keyHash: hashApiKey(plaintextKey),
    keyPrefix: 'sk-sujith-',
    keySuffix: plaintextKey.slice(-4),
  };
}

export function getProviderCredentialStatus(provider: SujithUpstreamProvider): {
  configured: boolean;
  reason: string | null;
  integrationMode: 'sujith-gateway' | 'custom-gateway' | 'builtin-free' | 'unconfigured';
} {
  if (provider === 'custom-http') {
    return { configured: true, reason: null, integrationMode: 'custom-gateway' };
  }

  const integration = getServerIntegrationConfig();
  return {
    configured: integration.configured,
    reason: integration.configured
      ? null
      : 'SUJITH Backend Gateway URL is not configured yet. Add your Gateway URL in SUJITH API Keys or set SUJITH_API_URL on the server.',
    integrationMode: integration.mode,
  };
}

export function getModelRuntimeInfo(cfg: StoredModelConfig): SujithModelRuntimeInfo {
  const avgLatencyMs =
    cfg.totalRequests > 0 ? Math.round(cfg.totalLatencyMs / cfg.totalRequests) : 0;

  if (!cfg.enabled) {
    return {
      ...cfg,
      available: false,
      status: 'disabled',
      integrationType: 'unconfigured',
      unavailableReason: `${cfg.modelId} is disabled in Model Management.`,
      avgLatencyMs,
    };
  }

  if (cfg.provider === 'custom-http') {
    if (!isValidApiBaseUrl(cfg.customEndpointUrl)) {
      return {
        ...cfg,
        available: false,
        status: 'unavailable',
        integrationType: 'unconfigured',
        unavailableReason: 'Model gateway URL is missing or invalid.',
        avgLatencyMs,
      };
    }

    let status: ModelRuntimeStatus = 'operational';
    let available = true;
    let unavailableReason: string | null = null;
    if (cfg.lastHealthStatus === 'operational') {
      status = 'operational';
    } else if (cfg.lastHealthStatus === 'authentication_error') {
      status = 'authentication_error';
      available = false;
      unavailableReason = cfg.lastError || 'Gateway authentication failed for this model.';
    } else if (cfg.lastHealthStatus === 'unavailable') {
      status = 'unavailable';
      available = false;
      unavailableReason = cfg.lastError || 'Model gateway is currently unreachable.';
    }

    return {
      ...cfg,
      available,
      status,
      integrationType: 'custom-gateway',
      unavailableReason,
      avgLatencyMs,
    };
  }

  const cred = getProviderCredentialStatus(cfg.provider);
  if (!cred.configured) {
    return {
      ...cfg,
      available: false,
      status: 'integration_required',
      integrationType: cred.integrationMode,
      unavailableReason: cred.reason,
      avgLatencyMs,
    };
  }

  let status: ModelRuntimeStatus = 'operational';
  let available = true;
  let unavailableReason: string | null = null;

  if (cfg.lastHealthStatus === 'authentication_error') {
    status = 'authentication_error';
    available = false;
    unavailableReason = cfg.lastError || 'Server model integration authentication failed.';
  } else if (cfg.lastHealthStatus === 'unavailable') {
    status = 'unavailable';
    available = false;
    unavailableReason = cfg.lastError || 'Model endpoint is currently unreachable.';
  } else {
    status = 'operational';
  }

  return {
    ...cfg,
    available,
    status,
    integrationType: cred.integrationMode,
    unavailableReason,
    avgLatencyMs,
  };
}

export function markModelsProbeStatus(
  targetModelIdOrAll: string | '*',
  healthStatus: 'operational' | 'authentication_error' | 'unavailable' | null,
  latencyMs: number | null,
  error: string | null
): void {
  const db = loadDb();
  const now = Date.now();
  const cleanError = error ? redactSecrets(error).slice(0, 300) : null;

  for (const cfg of Object.values(db.models)) {
    if (targetModelIdOrAll !== '*' && cfg.modelId !== targetModelIdOrAll) {
      continue;
    }
    if (cfg.provider === 'custom-http' && targetModelIdOrAll === '*') {
      continue;
    }
    cfg.lastHealthStatus = healthStatus;
    cfg.lastCheckedAt = now;
    if (latencyMs !== null) {
      cfg.lastLatencyMs = Math.max(0, Math.round(latencyMs));
    }
    cfg.lastError = healthStatus === 'operational' ? null : cleanError;
  }
  persistDb(db);
}

export function getStoredUserKeyAuthStatus(rawKey?: string): KeyAuthStatus {
  const candidate = (rawKey ?? getActiveClientAccessKey()).trim();
  if (!candidate) return 'unconfigured';
  if (!candidate.startsWith('sk-sujith-') || candidate.length < 24) {
    return 'invalid';
  }
  loadDb();
  const hashed = hashApiKey(candidate);
  const matched = apiKeyByHashIndex.get(hashed);
  if (!matched) return 'invalid';
  if (matched.revoked) return 'revoked';
  if (matched.expiresAt !== null && Date.now() > matched.expiresAt) return 'expired';
  return 'active';
}

export function getPublicSujithKeyStatusWithAuth(): SujithKeyPublicStatus {
  const authStatus = getStoredUserKeyAuthStatus();
  return buildPublicSujithKeyStatus({ authStatus });
}

export function listProjects(): SujithProjectRecord[] {
  return loadDb().projects;
}

export function createProject(name: string, billingTier = 'SUJITH Platform Tier'): SujithProjectRecord {
  const db = loadDb();
  const cleanName = name.trim().slice(0, 64);
  if (!cleanName) throw new Error('Project name is required.');

  const slug = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 20);
  const randNum = Math.floor(100000 + Math.random() * 900000);
  const proj: SujithProjectRecord = {
    id: `sujith-proj-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
    name: cleanName,
    projectNumber: `sujith-${slug || 'app'}-${randNum}`,
    billingTier: billingTier.trim().slice(0, 48) || 'SUJITH Platform Tier',
    createdAt: Date.now(),
  };
  db.projects.push(proj);
  persistDb(db);
  return proj;
}

function toPublicKey(k: StoredApiKey, projects: SujithProjectRecord[]): SujithApiKeyPublic {
  const proj = projects.find((p) => p.id === k.projectId) || projects[0];
  return {
    id: k.id,
    name: k.name,
    projectId: k.projectId,
    projectName: proj?.name || 'Default SUJITH Project',
    projectNumber: proj?.projectNumber || 'sujith-cloud-087042',
    userId: k.userId,
    keyPrefix: k.keyPrefix,
    keySuffix: k.keySuffix,
    createdAt: k.createdAt,
    expiresAt: k.expiresAt,
    revoked: k.revoked,
    permissions: k.permissions || ['models:read', 'inference:run'],
    rateLimitPerMin: k.rateLimitPerMin,
    monthlyLimit: k.monthlyLimit,
    usageCount: k.usageCount,
    errorCount: k.errorCount,
    inputTokens: Number(k.inputTokens || 0),
    outputTokens: Number(k.outputTokens || 0),
    tokensUsed: Number(k.tokensUsed || 0),
    lastUsedAt: k.lastUsedAt,
    billingTier: k.billingTier,
  };
}

export function listApiKeys(projectId?: string): SujithApiKeyPublic[] {
  const db = loadDb();
  const list =
    projectId && projectId !== 'all'
      ? db.apiKeys.filter((k) => k.projectId === projectId)
      : db.apiKeys;
  return [...list]
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((k) => toPublicKey(k, db.projects));
}

export function createApiKeyRecord(input: {
  name?: string;
  projectId?: string;
  userId?: string;
  permissions?: string[];
  rateLimitPerMin?: number;
  monthlyLimit?: number;
  expiresInDays?: number | null;
  billingTier?: string;
}): { key: SujithApiKeyPublic; plaintextKey: string } {
  const db = loadDb();
  const project = db.projects.find((p) => p.id === input.projectId) || db.projects[0];
  if (!project) throw new Error('No project found.');

  const keyNumber = db.apiKeys.length + 1;
  const cleanName =
    typeof input.name === 'string' && input.name.trim()
      ? input.name.trim().slice(0, 64)
      : `SUJITH API Key ${keyNumber}`;

  const rateLimitPerMin =
    typeof input.rateLimitPerMin === 'number' && Number.isFinite(input.rateLimitPerMin)
      ? Math.max(1, Math.min(5000, Math.floor(input.rateLimitPerMin)))
      : 60;

  const monthlyLimit =
    typeof input.monthlyLimit === 'number' && Number.isFinite(input.monthlyLimit)
      ? Math.max(0, Math.min(10_000_000, Math.floor(input.monthlyLimit)))
      : 0;

  const expiresAt =
    typeof input.expiresInDays === 'number' &&
    Number.isFinite(input.expiresInDays) &&
    input.expiresInDays > 0
      ? Date.now() + Math.floor(input.expiresInDays) * 86_400_000
      : null;

  const generated = generateSujithApiKey();
  const record: StoredApiKey = {
    id: `key-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
    name: cleanName,
    projectId: project.id,
    userId: input.userId || db.users[0]?.id || 'user-default-sujith',
    keyHash: generated.keyHash,
    keyPrefix: generated.keyPrefix,
    keySuffix: generated.keySuffix,
    createdAt: Date.now(),
    expiresAt,
    revoked: false,
    permissions:
      Array.isArray(input.permissions) && input.permissions.length > 0
        ? input.permissions
        : ['models:read', 'inference:run'],
    rateLimitPerMin,
    monthlyLimit,
    usageCount: 0,
    errorCount: 0,
    inputTokens: 0,
    outputTokens: 0,
    tokensUsed: 0,
    lastUsedAt: null,
    billingTier:
      typeof input.billingTier === 'string' && input.billingTier.trim()
        ? input.billingTier.trim().slice(0, 48)
        : expiresAt === null
        ? 'Standard · Non-expiring'
        : 'Standard Tier',
  };

  db.apiKeys.unshift(record);
  persistDb(db);
  return {
    key: toPublicKey(record, db.projects),
    plaintextKey: generated.plaintextKey,
  };
}

export function renameApiKeyRecord(id: string, newName: string): SujithApiKeyPublic {
  const db = loadDb();
  const item = db.apiKeys.find((k) => k.id === id);
  if (!item) throw new Error('API key not found.');
  const clean = newName.trim().slice(0, 64);
  if (!clean) throw new Error('Key name cannot be empty.');
  item.name = clean;
  persistDb(db);
  return toPublicKey(item, db.projects);
}

export function updateApiKeyLimits(
  id: string,
  patch: {
    rateLimitPerMin?: number;
    monthlyLimit?: number;
    expiresInDays?: number | null;
    expiresAt?: number | null;
    billingTier?: string;
  }
): SujithApiKeyPublic {
  const db = loadDb();
  const item = db.apiKeys.find((k) => k.id === id);
  if (!item) throw new Error('API key not found.');

  if (typeof patch.rateLimitPerMin === 'number' && Number.isFinite(patch.rateLimitPerMin)) {
    item.rateLimitPerMin = Math.max(1, Math.min(5000, Math.floor(patch.rateLimitPerMin)));
  }
  if (typeof patch.monthlyLimit === 'number' && Number.isFinite(patch.monthlyLimit)) {
    item.monthlyLimit = Math.max(0, Math.min(10_000_000, Math.floor(patch.monthlyLimit)));
  }
  if (patch.expiresAt !== undefined) {
    item.expiresAt = patch.expiresAt;
  } else if (patch.expiresInDays === null) {
    item.expiresAt = null;
  } else if (typeof patch.expiresInDays === 'number' && patch.expiresInDays > 0) {
    item.expiresAt = Date.now() + Math.floor(patch.expiresInDays) * 86_400_000;
  }
  if (typeof patch.billingTier === 'string' && patch.billingTier.trim()) {
    item.billingTier = patch.billingTier.trim().slice(0, 48);
  }
  persistDb(db);
  return toPublicKey(item, db.projects);
}

export function setApiKeyRevoked(id: string, revoked: boolean): SujithApiKeyPublic {
  const db = loadDb();
  const item = db.apiKeys.find((k) => k.id === id);
  if (!item) throw new Error('API key not found.');
  item.revoked = Boolean(revoked);
  persistDb(db);
  return toPublicKey(item, db.projects);
}

export function regenerateApiKeyRecord(id: string): {
  key: SujithApiKeyPublic;
  plaintextKey: string;
} {
  const db = loadDb();
  const item = db.apiKeys.find((k) => k.id === id);
  if (!item) throw new Error('API key not found.');
  const generated = generateSujithApiKey();
  item.keyHash = generated.keyHash;
  item.keyPrefix = generated.keyPrefix;
  item.keySuffix = generated.keySuffix;
  item.revoked = false;
  persistDb(db);
  return {
    key: toPublicKey(item, db.projects),
    plaintextKey: generated.plaintextKey,
  };
}

export function deleteApiKeyRecord(id: string): boolean {
  const db = loadDb();
  const prevLen = db.apiKeys.length;
  db.apiKeys = db.apiKeys.filter((k) => k.id !== id);
  if (db.apiKeys.length === prevLen) return false;
  persistDb(db);
  return true;
}

export function checkSlidingRateLimit(
  bucketKey: string,
  limitPerMinute: number
): { allowed: boolean; remaining: number; retryAfterSec: number } {
  const now = Date.now();
  const windowStart = now - 60_000;
  const timestamps = (rateBuckets.get(bucketKey) || []).filter((t) => t > windowStart);

  if (timestamps.length >= limitPerMinute) {
    const oldest = timestamps[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + 60_000 - now) / 1000));
    rateBuckets.set(bucketKey, timestamps);
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  timestamps.push(now);
  rateBuckets.set(bucketKey, timestamps);
  return {
    allowed: true,
    remaining: Math.max(0, limitPerMinute - timestamps.length),
    retryAfterSec: 0,
  };
}

/**
 * Strictly validates genuine issued `sk-sujith-...` keys against stored SHA-256 hashes.
 * Never auto-provisions or accepts arbitrary strings.
 */
export function authenticateBearerApiKey(
  rawKey: string | undefined,
  options?: { consumeRateLimit?: boolean }
):
  | { ok: true; key: SujithApiKeyPublic; rateRemaining: number }
  | { ok: false; statusCode: number; error: string; retryAfterSec?: number } {
  if (!rawKey || typeof rawKey !== 'string' || !rawKey.trim()) {
    return {
      ok: false,
      statusCode: 401,
      error: 'Missing SUJITH API key. Provide a valid sk-sujith-... key.',
    };
  }

  const trimmed = rawKey.trim();
  if (!trimmed.startsWith('sk-sujith-') || trimmed.length < 24) {
    return {
      ok: false,
      statusCode: 401,
      error: 'Invalid SUJITH API key format. Expected sk-sujith-....',
    };
  }

  const candidateHash = hashApiKey(trimmed);
  const candidateHashBuf = Buffer.from(candidateHash, 'hex');
  const db = loadDb();

  let matched: StoredApiKey | null = null;
  const indexed = apiKeyByHashIndex.get(candidateHash);
  if (indexed) {
    const storedBuf = Buffer.from(indexed.keyHash, 'hex');
    if (
      storedBuf.length === candidateHashBuf.length &&
      crypto.timingSafeEqual(storedBuf, candidateHashBuf)
    ) {
      matched = indexed;
    }
  }

  if (!matched) {
    return { ok: false, statusCode: 401, error: 'Invalid or unknown SUJITH API key.' };
  }

  if (matched.revoked) {
    return { ok: false, statusCode: 403, error: 'This SUJITH API key has been revoked.' };
  }

  if (matched.expiresAt !== null && Date.now() > matched.expiresAt) {
    return { ok: false, statusCode: 401, error: 'This SUJITH API key has expired.' };
  }

  if (matched.monthlyLimit > 0 && matched.usageCount >= matched.monthlyLimit) {
    return {
      ok: false,
      statusCode: 429,
      error: `Request quota exceeded (${matched.usageCount}/${matched.monthlyLimit} requests).`,
    };
  }

  let rateRemaining = matched.rateLimitPerMin;
  if (options?.consumeRateLimit !== false) {
    const rate = checkSlidingRateLimit(`key:${matched.id}`, matched.rateLimitPerMin);
    if (!rate.allowed) {
      return {
        ok: false,
        statusCode: 429,
        error: `Rate limit exceeded (${matched.rateLimitPerMin} req/min). Retry in ${rate.retryAfterSec}s.`,
        retryAfterSec: rate.retryAfterSec,
      };
    }
    rateRemaining = rate.remaining;
  }

  return {
    ok: true,
    key: toPublicKey(matched, db.projects),
    rateRemaining,
  };
}

export function storedModelToCatalogOption(cfg: StoredModelConfig): ModelOption {
  return {
    id: cfg.id,
    label: cfg.modelId,
    actualModelId: cfg.modelId,
    providerName: cfg.providerName || (cfg.isCustom ? 'SUJITH Custom' : 'SUJITH AI'),
    requiresKey: cfg.modality === 'image' || cfg.modality === 'video' || cfg.modality === 'audio',
    providerBadge: cfg.purpose,
    description: cfg.description,
    iconStyle: 'sujith',
    supportsSearch: Boolean(cfg.capabilities?.search),
    category: cfg.category || 'flagship',
    contextWindow: cfg.contextWindow || '2M tokens',
    releaseYear: cfg.releaseYear || '2026',
    modality: cfg.modality || 'text',
    capabilities: cfg.capabilities,
    isSujithCore: !cfg.isCustom,
    isCustom: Boolean(cfg.isCustom),
    upstreamModel: cfg.upstreamModel,
    customEndpointUrl: cfg.customEndpointUrl,
    systemInstruction: cfg.systemInstruction,
  };
}

export function listSujithModelsRuntime(): SujithModelRuntimeInfo[] {
  const db = loadDb();
  const coreIds = new Set(listRegisteredCatalogModels().map((m) => m.actualModelId));
  const coreModels = listRegisteredCatalogModels()
    .map((m) => db.models[m.actualModelId])
    .filter((cfg): cfg is StoredModelConfig => Boolean(cfg))
    .map((cfg) => getModelRuntimeInfo(cfg));

  const customModels = Object.values(db.models)
    .filter((cfg) => cfg.isCustom && !coreIds.has(cfg.modelId))
    .map((cfg) => getModelRuntimeInfo(cfg));

  return [...coreModels, ...customModels];
}

export function listAllCatalogModelsIncludingCustom(): ModelOption[] {
  const db = loadDb();
  const coreIds = new Set(listRegisteredCatalogModels().map((m) => m.actualModelId));
  const customs = Object.values(db.models)
    .filter((cfg) => cfg.isCustom && !coreIds.has(cfg.modelId))
    .map((cfg) => storedModelToCatalogOption(cfg));
  return [...listRegisteredCatalogModels(), ...customs];
}

export function findSujithModelConfig(idOrModelId: string | undefined): StoredModelConfig | null {
  if (!idOrModelId) return null;
  const db = loadDb();
  const norm = idOrModelId.trim().toLowerCase();
  const normHyphen = norm.replace(/\s+/g, '-');
  for (const cfg of Object.values(db.models)) {
    const mId = cfg.modelId.toLowerCase();
    const cId = cfg.id.toLowerCase();
    if (
      mId === norm ||
      cId === norm ||
      mId === normHyphen ||
      cId === normHyphen ||
      mId.replace(/\s+/g, '-') === normHyphen ||
      cId.replace(/\s+/g, '-') === normHyphen
    ) {
      return cfg;
    }
  }
  if (norm.includes('astra')) {
    const astra = Object.values(db.models).find(
      (m) => m.modelId.toLowerCase().includes('astra') || m.id.toLowerCase().includes('astra')
    );
    if (astra) return astra;
    const first = listRegisteredCatalogModels()[0];
    return (first && db.models[first.actualModelId]) || Object.values(db.models)[0] || null;
  }
  return Object.values(db.models)[0] || null;
}

export function createCustomSujithModel(input: {
  modelId: string;
  purpose?: string;
  description?: string;
  modality?: ModelModality;
  category?: ModelCategory;
  contextWindow?: string;
  provider?: SujithUpstreamProvider;
  upstreamModel?: string;
  customEndpointUrl?: string;
  systemInstruction?: string;
  capabilities?: Partial<ModelCapabilityFlags>;
}): SujithModelRuntimeInfo {
  const db = loadDb();
  const rawModelId = (input.modelId || '').trim().toUpperCase().replace(/\s+/g, '-');
  if (!rawModelId || !/^[A-Z0-9][A-Z0-9._-]{2,63}$/.test(rawModelId)) {
    throw new Error('Model ID must be 3-64 characters using letters, numbers, dots, underscores, or hyphens (e.g. SUJITH-MY-CODER).');
  }
  if (/^(GEMINI|LYRIA|GENIE|GPT|CLAUDE|LLAMA|GROK|DEEPSEEK)\b/i.test(rawModelId)) {
    throw new Error('Custom models must use original SUJITH naming (e.g. SUJITH-CUSTOM-1).');
  }

  for (const existing of Object.values(db.models)) {
    if (existing.modelId.toLowerCase() === rawModelId.toLowerCase()) {
      throw new Error(`Model "${rawModelId}" already exists.`);
    }
  }

  const modality: ModelModality = (['text', 'image', 'video', 'audio', 'voice'] as const).includes(
    input.modality || 'text'
  )
    ? (input.modality || 'text')
    : 'text';

  const provider: SujithUpstreamProvider =
    input.provider === 'custom-http' ? 'custom-http' : 'sujith';
  const trimmedUrl = (input.customEndpointUrl || '').trim();
  if (trimmedUrl && !isValidApiBaseUrl(trimmedUrl)) {
    throw new Error('Custom endpoint URL must be a valid HTTP or HTTPS gateway URL.');
  }
  if (provider === 'custom-http' && !trimmedUrl) {
    throw new Error('Custom endpoint URL is required when provider is Custom Gateway.');
  }

  const slug = rawModelId.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  const id = `sujith-custom-${slug}-${crypto.randomBytes(2).toString('hex')}`;
  const defaultCaps: ModelCapabilityFlags = {
    text: modality === 'text',
    reasoning: Boolean(input.capabilities?.reasoning ?? modality === 'text'),
    coding: Boolean(input.capabilities?.coding ?? (modality === 'text' && input.category === 'coding')),
    vision: Boolean(input.capabilities?.vision ?? (modality === 'text' || modality === 'image')),
    imageGen: Boolean(input.capabilities?.imageGen ?? modality === 'image'),
    videoGen: Boolean(input.capabilities?.videoGen ?? modality === 'video'),
    audioGen: Boolean(input.capabilities?.audioGen ?? modality === 'audio'),
    voiceTts: Boolean(input.capabilities?.voiceTts ?? modality === 'voice'),
    search: Boolean(input.capabilities?.search ?? false),
    urlContext: Boolean(input.capabilities?.urlContext ?? false),
    streaming: Boolean(input.capabilities?.streaming ?? modality === 'text'),
    fileUpload: Boolean(input.capabilities?.fileUpload ?? true),
    agentTools: Boolean(input.capabilities?.agentTools ?? false),
  };

  const created: StoredModelConfig = {
    id,
    modelId: rawModelId,
    purpose: (input.purpose || 'Custom Studio Model').trim().slice(0, 48) || 'Custom Model',
    description:
      (input.description || '').trim().slice(0, 280) ||
      `Custom SUJITH Studio model configured for ${modality} workflows.`,
    modality,
    category: input.category || 'flagship',
    contextWindow: (input.contextWindow || '').trim().slice(0, 32) || (modality === 'text' ? '1M tokens' : `${modality.toUpperCase()} Studio`),
    releaseYear: '2026',
    providerName: 'SUJITH Custom',
    isCustom: true,
    enabled: true,
    provider,
    upstreamModel: (input.upstreamModel || rawModelId).trim().slice(0, 120),
    customEndpointUrl: trimmedUrl ? normalizeApiBaseUrl(trimmedUrl) : '',
    systemInstruction:
      (input.systemInstruction || '').trim().slice(0, 4000) ||
      `You are ${rawModelId}, a custom SUJITH AI assistant built by the workspace owner.`,
    supportsStreaming: defaultCaps.streaming,
    capabilities: defaultCaps,
    totalRequests: 0,
    successCount: 0,
    errorCount: 0,
    inputTokens: 0,
    outputTokens: 0,
    tokensUsed: 0,
    totalLatencyMs: 0,
    lastLatencyMs: null,
    lastCheckedAt: null,
    lastHealthStatus: null,
    lastUsedAt: null,
    lastError: null,
  };

  db.models[rawModelId] = created;
  persistDb(db);
  return getModelRuntimeInfo(created);
}

export function deleteCustomSujithModel(idOrModelId: string): boolean {
  const db = loadDb();
  const target = findSujithModelConfig(idOrModelId);
  if (!target) {
    throw new Error(`Unknown SUJITH model: ${idOrModelId}`);
  }
  if (!target.isCustom) {
    throw new Error('Core SUJITH catalog models cannot be deleted; disable them instead.');
  }
  delete db.models[target.modelId];
  persistDb(db);
  return true;
}

export function updateSujithModelConfig(
  idOrModelId: string,
  patch: {
    enabled?: boolean;
    provider?: SujithUpstreamProvider;
    upstreamModel?: string;
    customEndpointUrl?: string;
    systemInstruction?: string;
    purpose?: string;
    description?: string;
    category?: ModelCategory;
    contextWindow?: string;
    modality?: ModelModality;
    capabilities?: Partial<ModelCapabilityFlags>;
  }
): SujithModelRuntimeInfo {
  const db = loadDb();
  const target = findSujithModelConfig(idOrModelId);
  if (!target) throw new Error(`Unknown SUJITH model: ${idOrModelId}`);

  const next: StoredModelConfig = { ...target };

  if (typeof patch.enabled === 'boolean') {
    next.enabled = patch.enabled;
  }
  if (patch.provider) {
    const allowed: SujithUpstreamProvider[] = ['sujith', 'custom-http'];
    if (!allowed.includes(patch.provider)) {
      throw new Error('Invalid engine provider type.');
    }
    next.provider = patch.provider;
  }
  if (typeof patch.upstreamModel === 'string' && patch.upstreamModel.trim()) {
    next.upstreamModel = patch.upstreamModel.trim().slice(0, 120);
  }
  if (typeof patch.customEndpointUrl === 'string') {
    const trimmed = patch.customEndpointUrl.trim();
    if (trimmed && !isValidApiBaseUrl(trimmed)) {
      throw new Error('Model endpoint URL must be a valid HTTP or HTTPS URL.');
    }
    next.customEndpointUrl = trimmed ? normalizeApiBaseUrl(trimmed) : '';
  }
  if (next.provider === 'custom-http' && !isValidApiBaseUrl(next.customEndpointUrl)) {
    throw new Error('Custom gateway provider requires a valid endpoint URL.');
  }
  if (typeof patch.systemInstruction === 'string') {
    next.systemInstruction = patch.systemInstruction.trim().slice(0, 4000);
  }
  if (target.isCustom) {
    if (typeof patch.purpose === 'string' && patch.purpose.trim()) {
      next.purpose = patch.purpose.trim().slice(0, 48);
    }
    if (typeof patch.description === 'string' && patch.description.trim()) {
      next.description = patch.description.trim().slice(0, 280);
    }
    if (patch.category) {
      next.category = patch.category;
    }
    if (typeof patch.contextWindow === 'string' && patch.contextWindow.trim()) {
      next.contextWindow = patch.contextWindow.trim().slice(0, 32);
    }
    if (patch.modality) {
      next.modality = patch.modality;
    }
    if (patch.capabilities) {
      next.capabilities = { ...next.capabilities, ...patch.capabilities };
      next.supportsStreaming = Boolean(next.capabilities.streaming ?? next.modality === 'text');
    }
  }

  next.lastHealthStatus = null;
  db.models[target.modelId] = next;
  persistDb(db);
  return getModelRuntimeInfo(next);
}

export function setModelLoadedStatus(idOrModelId: string, loaded: boolean): SujithModelRuntimeInfo {
  const db = loadDb();
  const target = findSujithModelConfig(idOrModelId);
  if (!target) throw new Error(`Unknown model: ${idOrModelId}`);
  target.enabled = loaded;
  db.models[target.modelId] = target;
  persistDb(db);
  return getModelRuntimeInfo(target);
}

export function setModelInstalledStatus(idOrModelId: string, _installed: boolean): SujithModelRuntimeInfo {
  const db = loadDb();
  const target = findSujithModelConfig(idOrModelId);
  if (!target) throw new Error(`Unknown model: ${idOrModelId}`);
  db.models[target.modelId] = target;
  persistDb(db);
  return getModelRuntimeInfo(target);
}

export function recordPlatformExecution(entry: {
  endpoint: string;
  modelId: string;
  keyId?: string | null;
  keySuffix?: string | null;
  userId?: string | null;
  statusCode: number;
  ok: boolean;
  isModelHealthFailure?: boolean;
  latencyMs: number;
  modality: ModelModality;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  summary: string;
  error?: string | null;
}): void {
  const db = loadDb();
  const now = Date.now();
  const inTok = Math.max(0, Math.round(entry.inputTokens || 0));
  const outTok = Math.max(0, Math.round(entry.outputTokens || 0));
  const totTok = Math.max(inTok + outTok, Math.round(entry.totalTokens || 0));
  const safeSummary = redactSecrets(entry.summary || '').slice(0, 140);
  const safeError = entry.error ? redactSecrets(entry.error).slice(0, 300) : null;

  if (entry.keyId) {
    const k = db.apiKeys.find((item) => item.id === entry.keyId);
    if (k) {
      k.usageCount += 1;
      if (!entry.ok) k.errorCount += 1;
      if (inTok > 0) k.inputTokens = Number(k.inputTokens || 0) + inTok;
      if (outTok > 0) k.outputTokens = Number(k.outputTokens || 0) + outTok;
      if (totTok > 0) k.tokensUsed = Number(k.tokensUsed || 0) + totTok;
      k.lastUsedAt = now;
    }
  }

  const m = findSujithModelConfig(entry.modelId);
  if (m) {
    m.totalRequests += 1;
    m.totalLatencyMs += Math.max(0, Math.round(entry.latencyMs));
    m.lastLatencyMs = Math.max(0, Math.round(entry.latencyMs));
    m.lastUsedAt = now;
    if (inTok > 0) m.inputTokens = Number(m.inputTokens || 0) + inTok;
    if (outTok > 0) m.outputTokens = Number(m.outputTokens || 0) + outTok;
    if (totTok > 0) m.tokensUsed = Number(m.tokensUsed || 0) + totTok;

    if (entry.ok) {
      m.successCount += 1;
      m.lastError = null;
      m.lastHealthStatus = 'operational';
      m.lastCheckedAt = now;
    } else {
      m.errorCount += 1;
      m.lastError = safeError || 'Request failed';
      if (entry.isModelHealthFailure !== false) {
        if (entry.statusCode === 401 || entry.statusCode === 403) {
          m.lastHealthStatus = 'authentication_error';
          m.lastCheckedAt = now;
        } else if (entry.statusCode === 503 || entry.statusCode === 502) {
          m.lastHealthStatus = 'unavailable';
          m.lastCheckedAt = now;
        }
      }
    }
  }

  const log: SujithRequestLog = {
    id: `log-${now.toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
    timestamp: now,
    endpoint: entry.endpoint,
    modelId: entry.modelId,
    keyId: entry.keyId || null,
    keySuffix: entry.keySuffix || null,
    statusCode: entry.statusCode,
    ok: entry.ok,
    latencyMs: Math.round(entry.latencyMs),
    modality: entry.modality,
    inputTokens: inTok,
    outputTokens: outTok,
    totalTokens: totTok,
    summary: safeSummary,
    error: safeError,
  };

  db.logs.unshift(log);
  if (db.logs.length > 300) {
    db.logs = db.logs.slice(0, 300);
  }

  const usageRec: UsageRecord = {
    id: `usg-${now.toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
    timestamp: now,
    endpoint: entry.endpoint,
    modelId: entry.modelId,
    keyId: entry.keyId || null,
    keySuffix: entry.keySuffix || null,
    userId: entry.userId || null,
    inputTokens: inTok,
    outputTokens: outTok,
    totalTokens: totTok,
    latencyMs: Math.round(entry.latencyMs),
    statusCode: entry.statusCode,
    ok: entry.ok,
  };

  db.usageRecords.unshift(usageRec);
  if (db.usageRecords.length > 500) {
    db.usageRecords = db.usageRecords.slice(0, 500);
  }

  persistDb(db);
}

export function listRequestLogs(limit = 100, keyId?: string): SujithRequestLog[] {
  const db = loadDb();
  const filtered = keyId ? db.logs.filter((l) => l.keyId === keyId) : db.logs;
  return filtered.slice(0, Math.max(1, Math.min(300, limit)));
}

export function listUsageRecords(limit = 100, keyId?: string): UsageRecord[] {
  const db = loadDb();
  const filtered = keyId ? db.usageRecords.filter((r) => r.keyId === keyId) : db.usageRecords;
  return filtered.slice(0, Math.max(1, Math.min(500, limit)));
}

export function getPlatformStats() {
  const db = loadDb();
  const models = listSujithModelsRuntime();
  const totalKeyRequests = db.apiKeys.reduce((acc, k) => acc + k.usageCount, 0);
  const totalModelRequests = models.reduce((acc, m) => acc + m.totalRequests, 0);
  const totalErrors = models.reduce((acc, m) => acc + m.errorCount, 0);
  const totalInputTokens = db.usageRecords.reduce((acc, r) => acc + r.inputTokens, 0);
  const totalOutputTokens = db.usageRecords.reduce((acc, r) => acc + r.outputTokens, 0);
  const totalTokens = db.usageRecords.reduce((acc, r) => acc + r.totalTokens, 0);

  return {
    totalProjects: db.projects.length,
    totalKeys: db.apiKeys.length,
    activeKeys: db.apiKeys.filter((k) => !k.revoked && (k.expiresAt === null || k.expiresAt > Date.now())).length,
    totalModels: models.length,
    operationalModels: models.filter((m) => m.status === 'operational' || m.status === 'available').length,
    totalRequests: Math.max(totalKeyRequests, totalModelRequests),
    totalErrors,
    totalInputTokens,
    totalOutputTokens,
    totalTokens,
    usageHistory: db.usageRecords.slice(0, 50),
    models,
  };
}

export function authenticateUser(
  email: string,
  passwordPlain: string
): { id: string; email: string; name: string } {
  const db = loadDb();
  const cleanEmail = email.trim().toLowerCase();
  const user = userByEmailIndex.get(cleanEmail) || db.users.find((u) => u.email.toLowerCase() === cleanEmail);
  if (!user) {
    throw new Error('Invalid email or password.');
  }
  const check = verifyPasswordHash(passwordPlain, user.passwordHash);
  if (!check.valid) {
    throw new Error('Invalid email or password.');
  }
  if (check.needsUpgrade) {
    user.passwordHash = hashPasswordScrypt(passwordPlain);
    persistDb(db);
  }
  return { id: user.id, email: user.email, name: user.name };
}

export function registerUserAccount(
  email: string,
  passwordPlain: string,
  name?: string
): { id: string; email: string; name: string } {
  const db = loadDb();
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Enter a valid email address.');
  }
  if (!passwordPlain || passwordPlain.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }
  const existing = userByEmailIndex.get(cleanEmail) || db.users.find((u) => u.email.toLowerCase() === cleanEmail);
  if (existing) {
    throw new Error('An account with this email already exists.');
  }
  const now = Date.now();
  const newUser: StoredUser = {
    id: `user-${now.toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
    email: cleanEmail,
    passwordHash: hashPasswordScrypt(passwordPlain),
    name: name && name.trim() ? name.trim().slice(0, 64) : cleanEmail.split('@')[0],
    createdAt: now,
  };
  db.users.push(newUser);
  persistDb(db);
  return { id: newUser.id, email: newUser.email, name: newUser.name };
}

export function loginOrRegisterGoogleUser(
  email: string,
  name?: string,
  googleUid?: string
): { id: string; email: string; name: string } {
  const db = loadDb();
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Enter a valid email address.');
  }
  const existing = userByEmailIndex.get(cleanEmail) || db.users.find((u) => u.email.toLowerCase() === cleanEmail);
  const now = Date.now();
  if (existing) {
    if (name && name.trim() && existing.name !== name.trim()) {
      existing.name = name.trim().slice(0, 64);
      persistDb(db);
    }
    return { id: existing.id, email: existing.email, name: existing.name };
  }
  const newUser: StoredUser = {
    id: googleUid ? `google-${googleUid}` : `user-${now.toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
    email: cleanEmail,
    passwordHash: hashPasswordScrypt(crypto.randomBytes(32).toString('hex')),
    name: name && name.trim() ? name.trim().slice(0, 64) : cleanEmail.split('@')[0],
    createdAt: now,
  };
  db.users.push(newUser);
  persistDb(db);
  return { id: newUser.id, email: newUser.email, name: newUser.name };
}

export function createUserSession(
  user: { id: string; email: string; name: string },
  ttlMs = 7 * 86_400_000
): { token: string; expiresAt: number } {
  const db = loadDb();
  const now = Date.now();
  const rawToken = `sujith_sess_${crypto.randomBytes(32).toString('hex')}`;
  const tokenHash = hashApiKey(rawToken);
  const expiresAt = now + ttlMs;

  db.sessions = db.sessions.filter((s) => !s.revoked && s.expiresAt > now).slice(0, 199);
  db.sessions.unshift({
    id: `sess-${now.toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
    tokenHash,
    userId: user.id,
    email: user.email,
    name: user.name,
    createdAt: now,
    expiresAt,
    revoked: false,
  });
  persistDb(db);
  return { token: rawToken, expiresAt };
}

export function validateUserSession(
  rawToken: string | undefined
): { id: string; email: string; name: string } | null {
  if (!rawToken || typeof rawToken !== 'string' || !rawToken.trim()) return null;
  loadDb();
  const hashed = hashApiKey(rawToken.trim());
  const sess = sessionByHashIndex.get(hashed);
  if (!sess || sess.revoked || Date.now() > sess.expiresAt) return null;
  return { id: sess.userId, email: sess.email, name: sess.name };
}

export function revokeUserSession(rawToken: string | undefined): void {
  if (!rawToken || typeof rawToken !== 'string' || !rawToken.trim()) return;
  const db = loadDb();
  const hashed = hashApiKey(rawToken.trim());
  const sess = db.sessions.find((s) => s.tokenHash === hashed);
  if (sess) {
    sess.revoked = true;
    persistDb(db);
  }
}
