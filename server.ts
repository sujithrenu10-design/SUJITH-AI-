import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  getProviderCatalog,
  getSujithApiKey,
  parseProviderError,
} from './server/aiProvider';
import { handleAgentBuildStream } from './server/builderAgent';
import {
  findCatalogModel,
  getDefaultModelForModality,
  redactSecrets,
  validateModelCapability,
} from './server/modelRegistry';
import {
  authenticateBearerApiKey,
  authenticateUser,
  checkSlidingRateLimit,
  createApiKeyRecord,
  createCustomSujithModel,
  createProject,
  createUserSession,
  deleteApiKeyRecord,
  deleteCustomSujithModel,
  findSujithModelConfig,
  getPlatformStats,
  getPublicSujithKeyStatusWithAuth,
  listAllCatalogModelsIncludingCustom,
  listApiKeys,
  listProjects,
  listRequestLogs,
  listSujithModelsRuntime,
  listUsageRecords,
  loginOrRegisterGoogleUser,
  markModelsProbeStatus,
  regenerateApiKeyRecord,
  registerUserAccount,
  renameApiKeyRecord,
  revokeUserSession,
  setApiKeyRevoked,
  setModelInstalledStatus,
  setModelLoadedStatus,
  storedModelToCatalogOption,
  updateApiKeyLimits,
  updateSujithModelConfig,
  validateUserSession,
} from './server/platformDb';
import { invokeSujithEngine, PlatformHttpError, testSujithKeyConnection } from './server/sujithEngine';
import {
  deleteSavedSujithKey,
  getServerIntegrationConfig,
  saveOrUpdateGatewayConfig,
  saveOrUpdateUserSujithKey,
} from './server/sujithKeyStore';
import {
  createWorkspaceFolder,
  deleteWorkspace,
  deleteWorkspaceEntry,
  executeWorkspaceCommand,
  exportWorkspaceBundle,
  exportWorkspaceZipBuffer,
  getEnvironmentCapabilities,
  getWorkspaceServerStatus,
  getWorkspaceState,
  killWorkspaceTerminalCommand,
  listAllWorkspaces,
  normalizePlatform,
  proxyWorkspacePreviewRequest,
  publishWorkspace,
  readArtifactFile,
  readWorkspaceFile,
  renameWorkspaceEntry,
  resetWorkspace,
  searchWorkspaceFiles,
  startWorkspaceServer,
  stopWorkspaceServer,
  undoWorkspaceBuild,
  updateWorkspaceMetaFields,
  verifyWorkspace,
  writeWorkspaceFile,
} from './server/workspaceEngine';
import type {
  BuildPlatform,
  ModelCapabilityFlags,
  ModelCategory,
  ModelModality,
  SujithUpstreamProvider,
} from './src/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

interface IncomingAttachment {
  name: string;
  mimeType: string;
  kind: 'image' | 'text' | 'binary';
  data: string; // base64 for image/binary, UTF-8 text for text
}

interface IncomingMessage {
  role: 'user' | 'assistant';
  content: string;
  attachments?: IncomingAttachment[];
}

interface ChatStreamBody {
  modelPreset?: string;
  thinkingOverride?: string;
  enableSearch?: boolean;
  customSystemInstruction?: string;
  voiceName?: string;
  speechLang?: string;
  stream?: boolean;
  messages: IncomingMessage[];
}

const SESSION_COOKIE_NAME = 'sujith_session';

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function setSessionCookie(req: Request, res: Response, token: string, expiresAt: number): void {
  const maxAgeSec = Math.max(60, Math.floor((expiresAt - Date.now()) / 1000));
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https' || !req.hostname.includes('localhost');
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
    ...(isHttps ? ['Secure'] : []),
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https' || !req.hostname.includes('localhost');
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    'Max-Age=0',
    ...(isHttps ? ['Secure'] : []),
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function getRequestPlatform(req: Request): BuildPlatform {
  const fromQuery = typeof req.query.platform === 'string' ? req.query.platform : undefined;
  const fromBody =
    req.body && typeof (req.body as { platform?: unknown }).platform === 'string'
      ? String((req.body as { platform?: string }).platform)
      : undefined;
  return normalizePlatform(fromQuery || fromBody);
}

function extractBearerToken(req: Request): string | undefined {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  const xKey = req.headers['x-api-key'];
  if (typeof xKey === 'string' && xKey.trim()) {
    return xKey.trim();
  }
  return undefined;
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function parseGitHubRepo(input: string): { owner: string; repo: string } | null {
  const trimmed = input.trim().replace(/\.git$/i, '').replace(/\/+$/, '');
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/github\.com[:/]([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i);
  if (urlMatch) {
    return { owner: urlMatch[1], repo: urlMatch[2] };
  }

  const shortMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (shortMatch) {
    return { owner: shortMatch[1], repo: shortMatch[2] };
  }

  return null;
}

function createGitHubHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Accept': 'application/vnd.github+json',
    'User-Agent': 'sujith-ide-app',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token && token.trim()) {
    headers['Authorization'] = `Bearer ${token.trim()}`;
  }
  return headers;
}

export async function createApp(options?: { disableVite?: boolean }): Promise<express.Express> {
  const app = express();
  app.use(express.json({ limit: '25mb' }));
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.get('/api/health', async (req: Request, res: Response) => {
    const capabilities = await getEnvironmentCapabilities(true).catch(() => null);
    const integration = getServerIntegrationConfig();
    const liveProbeRequested = req.query.probe === '1' || req.query.probe === 'true';
    const probeResult = liveProbeRequested ? await testSujithKeyConnection() : null;
    const sujithKey = getPublicSujithKeyStatusWithAuth();
    const liveOrigin = `${req.protocol}://${req.get('host') || `localhost:${PORT}`}`;
    const connected = Boolean(
      sujithKey.authStatus === 'active' &&
        sujithKey.connectionStatus === 'operational' &&
        integration.configured
    );
    const httpStatus = liveProbeRequested && !probeResult?.ok ? 503 : 200;

    res.status(httpStatus).json({
      ok: liveProbeRequested ? Boolean(probeResult?.ok) : true,
      connected,
      connectionState:
        sujithKey.connectionStatus === 'operational'
          ? 'Connected'
          : sujithKey.connectionStatus === 'integration_required'
          ? 'Integration Required'
          : sujithKey.lastTestOk === false ||
            sujithKey.connectionStatus === 'invalid_key' ||
            sujithKey.connectionStatus === 'authentication_error' ||
            sujithKey.connectionStatus === 'backend_error' ||
            sujithKey.connectionStatus === 'service_unavailable'
          ? 'Connection Failed'
          : 'Not Connected',
      api_url: liveOrigin,
      v1_base_url: `${liveOrigin}/v1`,
      date: new Date().toISOString(),
      hasKey: Boolean(getSujithApiKey() || integration.configured),
      sujithKey,
      ...(probeResult ? { probe: probeResult } : {}),
      providers: {
        sujith: integration.configured,
        integrationMode: integration.mode,
      },
      capabilities,
      providerCatalog: getProviderCatalog(),
      sujithModels: listSujithModelsRuntime(),
    });
  });

  app.get('/v1/health', async (req: Request, res: Response) => {
    const capabilities = await getEnvironmentCapabilities(true).catch(() => null);
    const integration = getServerIntegrationConfig();
    const liveProbeRequested = req.query.probe === '1' || req.query.probe === 'true';
    const probeResult = liveProbeRequested ? await testSujithKeyConnection() : null;
    const sujithKey = getPublicSujithKeyStatusWithAuth();
    const liveOrigin = `${req.protocol}://${req.get('host') || `localhost:${PORT}`}`;
    const httpStatus = liveProbeRequested && !probeResult?.ok ? 503 : 200;
    res.status(httpStatus).json({
      ok: liveProbeRequested ? Boolean(probeResult?.ok) : true,
      connected: Boolean(
        sujithKey.authStatus === 'active' &&
          sujithKey.connectionStatus === 'operational' &&
          integration.configured
      ),
      api_url: liveOrigin,
      v1_base_url: `${liveOrigin}/v1`,
      date: new Date().toISOString(),
      sujithKey,
      ...(probeResult ? { probe: probeResult } : {}),
      capabilities,
      sujithModels: listSujithModelsRuntime(),
    });
  });

  // =========================================================================
  // SINGLE SUJITH API KEY MANAGEMENT (Encrypted at rest, zero secret leak)
  // =========================================================================
  app.get('/api/settings/sujith-key', (_req: Request, res: Response) => {
    res.json({ status: getPublicSujithKeyStatusWithAuth() });
  });

  const handleSaveOrUpdateSujithKey = (req: Request, res: Response) => {
    const ipLimit = checkSlidingRateLimit(`sujith-key-write:${getClientIp(req)}`, 30);
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSec));
      res.status(429).json({ error: 'Too many requests. Wait a moment and retry.' });
      return;
    }
    try {
      const {
        apiKey,
        clientAccessKey,
        clearApiKey,
        clearClientKey,
        gatewayUrl,
        gatewayApiKey,
        clearGateway,
      } = (req.body || {}) as {
        apiKey?: unknown;
        clientAccessKey?: unknown;
        clearApiKey?: unknown;
        clearClientKey?: unknown;
        gatewayUrl?: unknown;
        gatewayApiKey?: unknown;
        clearGateway?: unknown;
      };

      if (clearApiKey === true || clearClientKey === true) {
        deleteSavedSujithKey();
        markModelsProbeStatus('*', null, null, null);
        res.json({ ok: true, status: getPublicSujithKeyStatusWithAuth() });
        return;
      }

      const rawKey =
        (typeof clientAccessKey === 'string' && clientAccessKey.trim()) ||
        (typeof apiKey === 'string' && apiKey.trim()) ||
        '';
      const hasGatewayUrlPayload = typeof gatewayUrl === 'string' && gatewayUrl.trim().length > 0;
      const hasGatewayTokenPayload = typeof gatewayApiKey === 'string' && gatewayApiKey.trim().length > 0;
      const wantsClearGateway = clearGateway === true;

      if (!rawKey && !hasGatewayUrlPayload && !hasGatewayTokenPayload && !wantsClearGateway) {
        res.status(400).json({ error: 'Enter your SUJITH API key (sk-sujith-...) or SUJITH Gateway URL.' });
        return;
      }

      if (rawKey) {
        const auth = authenticateBearerApiKey(rawKey, { consumeRateLimit: false });
        if (!auth.ok) {
          res.status(auth.statusCode).json({ error: auth.error });
          return;
        }
        saveOrUpdateUserSujithKey(rawKey);
      }

      if (wantsClearGateway || hasGatewayUrlPayload || hasGatewayTokenPayload) {
        saveOrUpdateGatewayConfig({
          gatewayUrl: typeof gatewayUrl === 'string' ? gatewayUrl : undefined,
          gatewayApiKey: typeof gatewayApiKey === 'string' ? gatewayApiKey : undefined,
          clearGateway: wantsClearGateway,
        });
      }

      markModelsProbeStatus('*', null, null, null);
      const status = getPublicSujithKeyStatusWithAuth();
      const notice = wantsClearGateway
        ? 'Custom gateway cleared. Built-in Lifetime Free Gateway is now active.'
        : status.integrationMode === 'builtin-free'
        ? 'Your SUJITH API key is saved and verified. Built-in Lifetime Free Gateway is ready across text, coding, image & voice.'
        : 'Configuration saved. Run Test Connection to confirm live SUJITH Gateway connectivity.';

      res.json({ ok: true, status, notice });
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to save SUJITH credentials.',
      });
    }
  };

  app.post('/api/settings/sujith-key', handleSaveOrUpdateSujithKey);
  app.put('/api/settings/sujith-key', handleSaveOrUpdateSujithKey);

  app.delete('/api/settings/sujith-key', (_req: Request, res: Response) => {
    try {
      deleteSavedSujithKey();
      markModelsProbeStatus('*', null, null, null);
      res.json({ ok: true, status: getPublicSujithKeyStatusWithAuth() });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to remove SUJITH API key.',
      });
    }
  });

  app.post('/api/settings/sujith-key/test', async (req: Request, res: Response) => {
    const ipLimit = checkSlidingRateLimit(`sujith-key-test:${getClientIp(req)}`, 20);
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSec));
      res.status(429).json({ ok: false, error: 'Too many test requests. Wait a moment.' });
      return;
    }
    const { apiKey, clientAccessKey } = (req.body || {}) as {
      apiKey?: unknown;
      clientAccessKey?: unknown;
    };
    const result = await testSujithKeyConnection({
      ...(typeof apiKey === 'string' && apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
      ...(typeof clientAccessKey === 'string' && clientAccessKey.trim()
        ? { clientAccessKey: clientAccessKey.trim() }
        : {}),
    });
    const httpCode = result.ok
      ? 200
      : !result.keyValid
      ? 401
      : result.connectionStatus === 'authentication_error'
      ? 401
      : result.connectionStatus === 'integration_required' ||
        result.connectionStatus === 'service_unavailable'
      ? 503
      : 400;
    res.status(httpCode).json({
      ...result,
      status: getPublicSujithKeyStatusWithAuth(),
    });
  });

  // =========================================================================
  // USER AUTHENTICATION (HttpOnly Cookie Session)
  // =========================================================================
  app.get('/api/auth/session', (req: Request, res: Response) => {
    const cookies = parseCookies(req);
    const user = validateUserSession(cookies[SESSION_COOKIE_NAME]);
    if (!user) {
      res.json({ authenticated: false, user: null });
      return;
    }
    res.json({ authenticated: true, user });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    try {
      const { email, password } = (req.body || {}) as { email?: unknown; password?: unknown };
      if (typeof email !== 'string' || typeof password !== 'string') {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }
      const user = authenticateUser(email, password);
      const session = createUserSession(user);
      setSessionCookie(req, res, session.token, session.expiresAt);
      res.json({ ok: true, user });
    } catch (err: unknown) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Authentication failed.',
      });
    }
  });

  app.post('/api/auth/signup', (req: Request, res: Response) => {
    try {
      const { email, password, name } = (req.body || {}) as {
        email?: unknown;
        password?: unknown;
        name?: unknown;
      };
      if (typeof email !== 'string' || typeof password !== 'string') {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }
      const user = registerUserAccount(email, password, typeof name === 'string' ? name : undefined);
      const session = createUserSession(user);
      setSessionCookie(req, res, session.token, session.expiresAt);
      res.status(201).json({ ok: true, user });
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Registration failed.',
      });
    }
  });

  app.post('/api/auth/google', (req: Request, res: Response) => {
    try {
      const { email, name, googleUid } = (req.body || {}) as {
        email?: unknown;
        name?: unknown;
        googleUid?: unknown;
      };
      if (typeof email !== 'string' || !email.trim()) {
        res.status(400).json({ error: 'Valid Google email is required.' });
        return;
      }
      const user = loginOrRegisterGoogleUser(
        email,
        typeof name === 'string' ? name : undefined,
        typeof googleUid === 'string' ? googleUid : undefined
      );
      const session = createUserSession(user);
      setSessionCookie(req, res, session.token, session.expiresAt);
      res.json({ ok: true, user });
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Google authentication failed.',
      });
    }
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const cookies = parseCookies(req);
    revokeUserSession(cookies[SESSION_COOKIE_NAME]);
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/models', (_req: Request, res: Response) => {
    const base = getProviderCatalog();
    const runtimeList = listSujithModelsRuntime();
    const runtimeById = new Map(runtimeList.map((m) => [m.modelId, m]));
    const catalog = listAllCatalogModelsIncludingCustom().map((m) => ({
      ...m,
      available: runtimeById.get(m.actualModelId)?.available ?? base.configured,
    }));
    res.json({
      ...base,
      models: catalog,
      sujithModels: runtimeList,
    });
  });

  // =========================================================================
  // SUJITH PLATFORM: API KEY GENERATOR, PROJECTS, MODEL MANAGEMENT & LOGS
  // =========================================================================
  app.get('/api/projects', (_req: Request, res: Response) => {
    res.json({ projects: listProjects() });
  });

  app.post('/api/projects', (req: Request, res: Response) => {
    try {
      const { name, billingTier } = req.body as { name?: string; billingTier?: string };
      const project = createProject(name || '', billingTier);
      res.status(201).json({ project });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create project' });
    }
  });

  app.get('/api/keys', (req: Request, res: Response) => {
    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
    res.json({
      keys: listApiKeys(projectId),
      projects: listProjects(),
    });
  });

  app.post('/api/keys', (req: Request, res: Response) => {
    const ipLimit = checkSlidingRateLimit(`create-key:${getClientIp(req)}`, 30);
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSec));
      res.status(429).json({ error: 'Too many key creation requests. Wait a moment.' });
      return;
    }
    try {
      const { name, projectId, rateLimitPerMin, monthlyLimit, expiresInDays, billingTier } =
        (req.body || {}) as {
          name?: string;
          projectId?: string;
          rateLimitPerMin?: number;
          monthlyLimit?: number;
          expiresInDays?: number | null;
          billingTier?: string;
        };
      const created = createApiKeyRecord({
        name,
        projectId,
        rateLimitPerMin,
        monthlyLimit,
        expiresInDays,
        billingTier,
      });
      res.status(201).json(created);
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create API key' });
    }
  });

  app.post('/api/keys/verify', (req: Request, res: Response) => {
    const ipLimit = checkSlidingRateLimit(`verify-key:${getClientIp(req)}`, 60);
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSec));
      res.status(429).json({ error: 'Rate limit exceeded.' });
      return;
    }
    const bodyKey = typeof (req.body as { apiKey?: unknown })?.apiKey === 'string'
      ? String((req.body as { apiKey: string }).apiKey)
      : undefined;
    const rawKey = extractBearerToken(req) || bodyKey;
    const auth = authenticateBearerApiKey(rawKey);
    if (!auth.ok) {
      if (auth.retryAfterSec) res.setHeader('Retry-After', String(auth.retryAfterSec));
      res.status(auth.statusCode).json({ valid: false, error: auth.error });
      return;
    }
    res.json({ valid: true, key: auth.key, rateRemaining: auth.rateRemaining });
  });

  app.patch('/api/keys/:id', (req: Request, res: Response) => {
    try {
      const { name, rateLimitPerMin, monthlyLimit, expiresInDays, billingTier } =
        (req.body || {}) as {
          name?: string;
          rateLimitPerMin?: number;
          monthlyLimit?: number;
          expiresInDays?: number | null;
          billingTier?: string;
        };
      let updated = null;
      if (typeof name === 'string') {
        updated = renameApiKeyRecord(req.params.id, name);
      }
      if (
        rateLimitPerMin !== undefined ||
        monthlyLimit !== undefined ||
        expiresInDays !== undefined ||
        billingTier !== undefined
      ) {
        updated = updateApiKeyLimits(req.params.id, {
          rateLimitPerMin,
          monthlyLimit,
          expiresInDays,
          billingTier,
        });
      }
      if (!updated) {
        res.status(400).json({ error: 'No valid update fields supplied.' });
        return;
      }
      res.json({ key: updated });
    } catch (err: unknown) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Key update failed' });
    }
  });

  app.post('/api/keys/:id/revoke', (req: Request, res: Response) => {
    try {
      const { revoked } = (req.body || {}) as { revoked?: boolean };
      const key = setApiKeyRevoked(req.params.id, revoked !== false);
      res.json({ key });
    } catch (err: unknown) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Revoke failed' });
    }
  });

  app.post('/api/keys/:id/regenerate', (req: Request, res: Response) => {
    try {
      const regenerated = regenerateApiKeyRecord(req.params.id);
      res.json(regenerated);
    } catch (err: unknown) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Regenerate failed' });
    }
  });

  app.delete('/api/keys/:id', (req: Request, res: Response) => {
    const deleted = deleteApiKeyRecord(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'API key not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  app.get('/api/platform/stats', (_req: Request, res: Response) => {
    res.json(getPlatformStats());
  });

  app.get('/api/platform/models', (_req: Request, res: Response) => {
    res.json({ models: listSujithModelsRuntime() });
  });

  app.post('/api/platform/models', (req: Request, res: Response) => {
    try {
      const {
        modelId,
        purpose,
        description,
        modality,
        category,
        contextWindow,
        provider,
        upstreamModel,
        customEndpointUrl,
        systemInstruction,
        capabilities,
      } = (req.body || {}) as {
        modelId?: string;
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
      };
      const created = createCustomSujithModel({
        modelId: modelId || '',
        purpose,
        description,
        modality,
        category,
        contextWindow,
        provider,
        upstreamModel,
        customEndpointUrl,
        systemInstruction,
        capabilities,
      });
      res.status(201).json({ model: created });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create model' });
    }
  });

  app.patch('/api/platform/models/:modelId', (req: Request, res: Response) => {
    try {
      const {
        enabled,
        provider,
        upstreamModel,
        customEndpointUrl,
        systemInstruction,
        purpose,
        description,
        category,
        contextWindow,
        modality,
        capabilities,
      } = (req.body || {}) as {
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
      };
      const updated = updateSujithModelConfig(req.params.modelId, {
        enabled,
        provider,
        upstreamModel,
        customEndpointUrl,
        systemInstruction,
        purpose,
        description,
        category,
        contextWindow,
        modality,
        capabilities,
      });
      res.json({ model: updated });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Model update failed' });
    }
  });

  app.delete('/api/platform/models/:modelId', (req: Request, res: Response) => {
    try {
      const deleted = deleteCustomSujithModel(req.params.modelId);
      res.json({ deleted });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to delete model' });
    }
  });

  app.post('/api/platform/models/:modelId/load', (req: Request, res: Response) => {
    try {
      const updated = setModelLoadedStatus(req.params.modelId, true);
      res.json({ ok: true, model: updated });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Model load failed' });
    }
  });

  app.post('/api/platform/models/:modelId/unload', (req: Request, res: Response) => {
    try {
      const updated = setModelLoadedStatus(req.params.modelId, false);
      res.json({ ok: true, model: updated });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Model unload failed' });
    }
  });

  app.post('/api/platform/models/:modelId/install', (req: Request, res: Response) => {
    try {
      const updated = setModelInstalledStatus(req.params.modelId, true);
      res.json({ ok: true, model: updated });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Model install failed' });
    }
  });

  app.post('/api/platform/models/:modelId/test', async (req: Request, res: Response) => {
    const cfg = findSujithModelConfig(req.params.modelId);
    if (!cfg) {
      res.status(404).json({ error: `Unknown SUJITH model: ${req.params.modelId}` });
      return;
    }
    const { prompt } = (req.body || {}) as { prompt?: string };
    const defaultPromptByModality: Record<string, string> = {
      image: 'A minimal geometric cobalt blue icon on crisp white paper',
      video: 'A calm blue ocean wave rolling onto sand at sunrise',
      audio: 'A 10-second calm ambient synth chord progression',
      voice: 'SUJITH AI voice engine check complete.',
      text: 'Reply with a single sentence confirming your model identity and readiness.',
    };
    const testPrompt =
      (typeof prompt === 'string' && prompt.trim()) ||
      defaultPromptByModality[cfg.modality] ||
      defaultPromptByModality.text;

    try {
      const result = await invokeSujithEngine({
        modelIdOrPreset: cfg.modelId,
        messages: [{ role: 'user', content: testPrompt }],
        endpointPath: `/api/platform/models/${cfg.modelId}/test`,
        stream: false,
      });
      res.json({
        ok: true,
        modelId: result.modelId,
        modality: result.modality,
        latencyMs: result.latencyMs,
        usage: {
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          totalTokens: result.totalTokens,
        },
        text: result.text,
        mediaCount: result.media.length,
        media: result.media,
        sources: result.sources,
      });
    } catch (err: unknown) {
      const statusCode = err instanceof PlatformHttpError ? err.statusCode : 500;
      const errorMsg = redactSecrets(err instanceof Error ? err.message : 'Model test failed');
      res.status(statusCode).json({
        ok: false,
        modelId: cfg.modelId,
        error: errorMsg,
      });
    }
  });

  app.get('/api/platform/logs', (req: Request, res: Response) => {
    const limit = Number(req.query.limit || 100);
    const keyId = typeof req.query.keyId === 'string' ? req.query.keyId : undefined;
    res.json({ logs: listRequestLogs(limit, keyId) });
  });

  app.get('/api/platform/usage', (req: Request, res: Response) => {
    const limit = Number(req.query.limit || 100);
    const keyId = typeof req.query.keyId === 'string' ? req.query.keyId : undefined;
    res.json({
      ...getPlatformStats(),
      records: listUsageRecords(limit, keyId),
    });
  });

  // =========================================================================
  // SUJITH PUBLIC API v1 (Bearer sk-sujith-... Authenticated & Rate-Limited)
  // =========================================================================
  app.get(['/api/v1/models', '/v1/models'], (req: Request, res: Response) => {
    const auth = authenticateBearerApiKey(extractBearerToken(req));
    if (!auth.ok) {
      if (auth.retryAfterSec) res.setHeader('Retry-After', String(auth.retryAfterSec));
      res.status(auth.statusCode).json({ error: { message: auth.error, code: auth.statusCode } });
      return;
    }
    const models = listSujithModelsRuntime();
    res.setHeader('X-RateLimit-Remaining', String(auth.rateRemaining));
    res.json({
      object: 'list',
      data: models.map((m) => ({
        id: m.modelId,
        object: 'model',
        owned_by: 'sujith-ai',
        purpose: m.purpose,
        modality: m.modality,
        enabled: m.enabled,
        available: m.available,
        status: m.status,
        unavailable_reason: m.unavailableReason,
        supports_streaming: m.supportsStreaming,
        capabilities: m.capabilities,
      })),
    });
  });

  app.post(['/api/v1/chat/completions', '/v1/chat/completions'], async (req: Request, res: Response) => {
    const auth = authenticateBearerApiKey(extractBearerToken(req));
    if (!auth.ok) {
      if (auth.retryAfterSec) res.setHeader('Retry-After', String(auth.retryAfterSec));
      res.status(auth.statusCode).json({ error: { message: auth.error, code: auth.statusCode } });
      return;
    }

    const body = (req.body || {}) as {
      model?: string;
      messages?: Array<{ role?: string; content?: string }>;
      prompt?: string;
      stream?: boolean;
      enable_search?: boolean;
      system_instruction?: string;
      aspect_ratio?: string;
      voice_name?: string;
    };

    const modelId = body.model || getDefaultModelForModality('text').actualModelId;
    const cfg = findSujithModelConfig(modelId);
    if (!cfg) {
      res.status(400).json({
        error: {
          message: `Unknown model "${modelId}". Call GET /api/v1/models for all ${listSujithModelsRuntime().length} supported SUJITH model IDs.`,
          code: 400,
        },
      });
      return;
    }

    const messages = Array.isArray(body.messages) && body.messages.length > 0
      ? body.messages.map((m) => ({
          role: (m.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
          content: typeof m.content === 'string' ? m.content : '',
        }))
      : typeof body.prompt === 'string' && body.prompt.trim()
      ? [{ role: 'user' as const, content: body.prompt.trim() }]
      : [];

    if (messages.length === 0) {
      res.status(400).json({
        error: { message: 'Provide non-empty "messages" array or "prompt" string.', code: 400 },
      });
      return;
    }

    if (body.stream && !cfg.supportsStreaming) {
      res.status(400).json({
        error: {
          status: 'unsupported_capability',
          message: `Model ${cfg.modelId} (${cfg.modality}) does not support SSE streaming. Use stream: false or its dedicated generation endpoint.`,
          code: 400,
        },
      });
      return;
    }

    res.setHeader('X-RateLimit-Remaining', String(auth.rateRemaining));

    if (body.stream) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const completionId = `chatcmpl-sujith-${Date.now().toString(36)}`;
      try {
        const result = await invokeSujithEngine({
          modelIdOrPreset: cfg.modelId,
          messages,
          enableSearch: body.enable_search ?? true,
          customSystemInstruction: body.system_instruction,
          endpointPath: '/api/v1/chat/completions',
          keyId: auth.key.id,
          keySuffix: auth.key.keySuffix,
          userId: auth.key.userId || null,
          stream: true,
          onChunk: (delta) => {
            if (!res.writableEnded) {
              res.write(
                `data: ${JSON.stringify({
                  id: completionId,
                  object: 'chat.completion.chunk',
                  model: cfg.modelId,
                  choices: [{ index: 0, delta: { content: delta }, finish_reason: null }],
                })}\n\n`
              );
            }
          },
        });
        if (!res.writableEnded) {
          res.write(
            `data: ${JSON.stringify({
              id: completionId,
              object: 'chat.completion.chunk',
              model: cfg.modelId,
              choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
              usage: {
                prompt_tokens: result.inputTokens,
                completion_tokens: result.outputTokens,
                total_tokens: result.totalTokens,
              },
            })}\n\n`
          );
          res.write('data: [DONE]\n\n');
          res.end();
        }
      } catch (err: unknown) {
        const msg = redactSecrets(err instanceof Error ? err.message : 'Generation failed');
        const code = err instanceof PlatformHttpError ? err.statusCode : 500;
        if (!res.writableEnded) {
          res.write(`data: ${JSON.stringify({ error: { message: msg, code } })}\n\n`);
          res.end();
        }
      }
      return;
    }

    try {
      const result = await invokeSujithEngine({
        modelIdOrPreset: cfg.modelId,
        messages,
        enableSearch: body.enable_search ?? true,
        customSystemInstruction: body.system_instruction,
        aspectRatio: body.aspect_ratio,
        voiceName: body.voice_name,
        endpointPath: '/api/v1/chat/completions',
        keyId: auth.key.id,
        keySuffix: auth.key.keySuffix,
        userId: auth.key.userId || null,
        stream: false,
      });

      res.json({
        id: `chatcmpl-sujith-${Date.now().toString(36)}`,
        object: 'chat.completion',
        created: Math.floor(Date.now() / 1000),
        model: result.modelId,
        modality: result.modality,
        latency_ms: result.latencyMs,
        usage: {
          prompt_tokens: result.inputTokens,
          completion_tokens: result.outputTokens,
          total_tokens: result.totalTokens,
        },
        choices: [
          {
            index: 0,
            message: {
              role: 'assistant',
              content: result.text,
              ...(result.media.length > 0 ? { media: result.media } : {}),
              ...(result.sources.length > 0 ? { sources: result.sources } : {}),
            },
            finish_reason: 'stop',
          },
        ],
      });
    } catch (err: unknown) {
      const statusCode = err instanceof PlatformHttpError ? err.statusCode : 500;
      const msg = redactSecrets(err instanceof Error ? err.message : 'Request failed');
      res.status(statusCode).json({ error: { message: msg, code: statusCode } });
    }
  });

  app.post(['/api/v1/images/generations', '/v1/images/generations'], async (req: Request, res: Response) => {
    const auth = authenticateBearerApiKey(extractBearerToken(req));
    if (!auth.ok) {
      if (auth.retryAfterSec) res.setHeader('Retry-After', String(auth.retryAfterSec));
      res.status(auth.statusCode).json({ error: { message: auth.error, code: auth.statusCode } });
      return;
    }
    const defaultImgModel = getDefaultModelForModality('image').actualModelId;
    const { model = defaultImgModel, prompt, aspect_ratio } = (req.body || {}) as {
      model?: string;
      prompt?: string;
      aspect_ratio?: string;
    };
    const cfg = findSujithModelConfig(model);
    if (!cfg) {
      res.status(400).json({ error: { message: `Unknown model "${model}".`, code: 400 } });
      return;
    }
    const catalogEntry = findCatalogModel(cfg.modelId) || storedModelToCatalogOption(cfg);
    const capCheck = validateModelCapability(catalogEntry, { requireImageGen: true });
    if (!capCheck.ok) {
      res.status(capCheck.code).json({
        error: { status: capCheck.status, message: capCheck.message, code: capCheck.code },
      });
      return;
    }
    if (!prompt || !prompt.trim()) {
      res.status(400).json({ error: { message: '"prompt" is required.', code: 400 } });
      return;
    }
    try {
      const result = await invokeSujithEngine({
        modelIdOrPreset: cfg.modelId,
        messages: [{ role: 'user', content: prompt.trim() }],
        aspectRatio: aspect_ratio,
        endpointPath: '/api/v1/images/generations',
        keyId: auth.key.id,
        keySuffix: auth.key.keySuffix,
        userId: auth.key.userId || null,
      });
      res.json({
        created: Math.floor(Date.now() / 1000),
        model: result.modelId,
        latency_ms: result.latencyMs,
        usage: {
          prompt_tokens: result.inputTokens,
          completion_tokens: result.outputTokens,
          total_tokens: result.totalTokens,
        },
        data: result.media.map((m) => ({
          mime_type: m.mimeType,
          data_url: m.dataUrl,
        })),
      });
    } catch (err: unknown) {
      const statusCode = err instanceof PlatformHttpError ? err.statusCode : 500;
      res.status(statusCode).json({
        error: {
          message: redactSecrets(err instanceof Error ? err.message : 'Image generation failed'),
          code: statusCode,
        },
      });
    }
  });

  app.post(['/api/v1/videos/generations', '/v1/videos/generations'], async (req: Request, res: Response) => {
    const auth = authenticateBearerApiKey(extractBearerToken(req));
    if (!auth.ok) {
      if (auth.retryAfterSec) res.setHeader('Retry-After', String(auth.retryAfterSec));
      res.status(auth.statusCode).json({ error: { message: auth.error, code: auth.statusCode } });
      return;
    }
    const defaultVideoModel = getDefaultModelForModality('video').actualModelId;
    const { model = defaultVideoModel, prompt, aspect_ratio } = (req.body || {}) as {
      model?: string;
      prompt?: string;
      aspect_ratio?: string;
    };
    const cfg = findSujithModelConfig(model);
    if (!cfg) {
      res.status(400).json({ error: { message: `Unknown model "${model}".`, code: 400 } });
      return;
    }
    const catalogEntry = findCatalogModel(cfg.modelId) || storedModelToCatalogOption(cfg);
    const capCheck = validateModelCapability(catalogEntry, { requireVideoGen: true });
    if (!capCheck.ok) {
      res.status(capCheck.code).json({
        error: { status: capCheck.status, message: capCheck.message, code: capCheck.code },
      });
      return;
    }
    if (!prompt || !prompt.trim()) {
      res.status(400).json({ error: { message: '"prompt" is required.', code: 400 } });
      return;
    }
    try {
      const result = await invokeSujithEngine({
        modelIdOrPreset: cfg.modelId,
        messages: [{ role: 'user', content: prompt.trim() }],
        aspectRatio: aspect_ratio,
        endpointPath: '/api/v1/videos/generations',
        keyId: auth.key.id,
        keySuffix: auth.key.keySuffix,
        userId: auth.key.userId || null,
      });
      res.json({
        created: Math.floor(Date.now() / 1000),
        model: result.modelId,
        latency_ms: result.latencyMs,
        data: result.media.map((m) => ({
          mime_type: m.mimeType,
          data_url: m.dataUrl,
        })),
      });
    } catch (err: unknown) {
      const statusCode = err instanceof PlatformHttpError ? err.statusCode : 500;
      res.status(statusCode).json({
        error: {
          message: redactSecrets(err instanceof Error ? err.message : 'Video generation failed'),
          code: statusCode,
        },
      });
    }
  });

  app.post(['/api/v1/audio/generations', '/v1/audio/generations'], async (req: Request, res: Response) => {
    const auth = authenticateBearerApiKey(extractBearerToken(req));
    if (!auth.ok) {
      if (auth.retryAfterSec) res.setHeader('Retry-After', String(auth.retryAfterSec));
      res.status(auth.statusCode).json({ error: { message: auth.error, code: auth.statusCode } });
      return;
    }
    const defaultAudioModel = getDefaultModelForModality('audio').actualModelId;
    const { model = defaultAudioModel, prompt, voice_name } = (req.body || {}) as {
      model?: string;
      prompt?: string;
      voice_name?: string;
    };
    const cfg = findSujithModelConfig(model);
    if (!cfg) {
      res.status(400).json({ error: { message: `Unknown model "${model}".`, code: 400 } });
      return;
    }
    const catalogEntry = findCatalogModel(cfg.modelId) || storedModelToCatalogOption(cfg);
    const capCheck = validateModelCapability(catalogEntry, { requireAudioOrVoice: true });
    if (!capCheck.ok) {
      res.status(capCheck.code).json({
        error: { status: capCheck.status, message: capCheck.message, code: capCheck.code },
      });
      return;
    }
    if (!prompt || !prompt.trim()) {
      res.status(400).json({ error: { message: '"prompt" is required.', code: 400 } });
      return;
    }
    try {
      const result = await invokeSujithEngine({
        modelIdOrPreset: cfg.modelId,
        messages: [{ role: 'user', content: prompt.trim() }],
        voiceName: voice_name,
        endpointPath: '/api/v1/audio/generations',
        keyId: auth.key.id,
        keySuffix: auth.key.keySuffix,
        userId: auth.key.userId || null,
      });
      res.json({
        created: Math.floor(Date.now() / 1000),
        model: result.modelId,
        modality: result.modality,
        text: result.text,
        latency_ms: result.latencyMs,
        usage: {
          prompt_tokens: result.inputTokens,
          completion_tokens: result.outputTokens,
          total_tokens: result.totalTokens,
        },
        data: result.media.map((m) => ({
          mime_type: m.mimeType,
          data_url: m.dataUrl,
        })),
      });
    } catch (err: unknown) {
      const statusCode = err instanceof PlatformHttpError ? err.statusCode : 500;
      res.status(statusCode).json({
        error: {
          message: redactSecrets(err instanceof Error ? err.message : 'Audio generation failed'),
          code: statusCode,
        },
      });
    }
  });

  // Autonomous Builder Agent & Real Workspace APIs
  app.post('/api/agent/build/stream', (req: Request, res: Response) => {
    void handleAgentBuildStream(req, res);
  });

  app.get('/api/workspaces', (_req: Request, res: Response) => {
    try {
      res.json({ workspaces: listAllWorkspaces() });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list workspaces' });
    }
  });

  app.get('/api/workspace/:projectId', (req: Request, res: Response) => {
    try {
      const requestedPlatform =
        typeof req.query.platform === 'string' && req.query.platform
          ? normalizePlatform(req.query.platform)
          : undefined;
      res.json(getWorkspaceState(req.params.projectId, requestedPlatform));
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Workspace error' });
    }
  });

  app.delete('/api/workspace/:projectId', (req: Request, res: Response) => {
    try {
      const deleted = deleteWorkspace(req.params.projectId);
      res.json({ deleted });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Delete workspace failed' });
    }
  });

  app.post('/api/workspace/:projectId/meta', (req: Request, res: Response) => {
    try {
      const { title, description, source, platform, chatMessages } = req.body as {
        title?: string;
        description?: string;
        source?: 'by-you' | 'github' | 'gallery';
        platform?: BuildPlatform;
        chatMessages?: unknown[];
      };
      const updated = updateWorkspaceMetaFields(req.params.projectId, {
        ...(typeof title === 'string' && title.trim() ? { title: title.trim() } : {}),
        ...(typeof description === 'string' ? { description } : {}),
        ...(source ? { source } : {}),
        ...(platform ? { platform: normalizePlatform(platform) } : {}),
        ...(Array.isArray(chatMessages) ? { chatMessages } : {}),
      });
      res.json({ ok: true, title: updated.title, platform: updated.platform });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Metadata update failed' });
    }
  });

  app.post('/api/workspace/:projectId/reset', (req: Request, res: Response) => {
    try {
      const explicitPlatform =
        typeof req.query.platform === 'string' && req.query.platform
          ? normalizePlatform(req.query.platform)
          : typeof (req.body as { platform?: string } | undefined)?.platform === 'string'
          ? normalizePlatform((req.body as { platform?: string }).platform)
          : undefined;
      resetWorkspace(req.params.projectId, explicitPlatform);
      res.json(getWorkspaceState(req.params.projectId, explicitPlatform));
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Reset failed' });
    }
  });

  app.post('/api/workspace/:projectId/undo', (req: Request, res: Response) => {
    try {
      const platform = getRequestPlatform(req);
      const result = undoWorkspaceBuild(req.params.projectId, platform);
      res.json({ ...result, state: getWorkspaceState(req.params.projectId, platform) });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Undo failed' });
    }
  });

  app.get('/api/workspace/:projectId/file', (req: Request, res: Response) => {
    try {
      const platform = getRequestPlatform(req);
      const filePath = String(req.query.path || '');
      if (!filePath) {
        res.status(400).json({ error: 'Query param "path" is required.' });
        return;
      }
      res.json(readWorkspaceFile(req.params.projectId, filePath, platform));
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Read failed' });
    }
  });

  app.post('/api/workspace/:projectId/file', (req: Request, res: Response) => {
    try {
      const platform = getRequestPlatform(req);
      const { path: filePath, content } = req.body as { path?: string; content?: string };
      if (!filePath || typeof content !== 'string') {
        res.status(400).json({ error: 'Both "path" and string "content" are required.' });
        return;
      }
      const written = writeWorkspaceFile(req.params.projectId, filePath, content, platform);
      res.json({ written, state: getWorkspaceState(req.params.projectId, platform) });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Write failed' });
    }
  });

  app.post('/api/workspace/:projectId/folder', (req: Request, res: Response) => {
    try {
      const platform = getRequestPlatform(req);
      const { path: folderPath } = req.body as { path?: string };
      if (!folderPath) {
        res.status(400).json({ error: '"path" is required.' });
        return;
      }
      const created = createWorkspaceFolder(req.params.projectId, folderPath, platform);
      res.json({ created, state: getWorkspaceState(req.params.projectId, platform) });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Create folder failed' });
    }
  });

  app.post('/api/workspace/:projectId/rename', (req: Request, res: Response) => {
    try {
      const platform = getRequestPlatform(req);
      const { from, to } = req.body as { from?: string; to?: string };
      if (!from || !to) {
        res.status(400).json({ error: 'Both "from" and "to" paths are required.' });
        return;
      }
      const renamed = renameWorkspaceEntry(req.params.projectId, from, to, platform);
      res.json({ renamed, state: getWorkspaceState(req.params.projectId, platform) });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Rename failed' });
    }
  });

  app.delete('/api/workspace/:projectId/file', (req: Request, res: Response) => {
    try {
      const platform = getRequestPlatform(req);
      const filePath = String(req.query.path || '');
      if (!filePath) {
        res.status(400).json({ error: 'Query param "path" is required.' });
        return;
      }
      const deleted = deleteWorkspaceEntry(req.params.projectId, filePath, platform);
      res.json({ deleted, state: getWorkspaceState(req.params.projectId, platform) });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Delete failed' });
    }
  });

  app.get('/api/workspace/:projectId/search', (req: Request, res: Response) => {
    try {
      const platform = getRequestPlatform(req);
      const q = String(req.query.q || '');
      res.json({ matches: searchWorkspaceFiles(req.params.projectId, q, platform) });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Search failed' });
    }
  });

  app.get('/api/workspace/:projectId/export', (req: Request, res: Response) => {
    try {
      const platform = getRequestPlatform(req);
      res.json(exportWorkspaceBundle(req.params.projectId, platform));
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Export failed' });
    }
  });

  app.get('/api/workspace/:projectId/download-zip', async (req: Request, res: Response) => {
    try {
      const platform = getRequestPlatform(req);
      const zipResult = await exportWorkspaceZipBuffer(req.params.projectId, platform);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${zipResult.filename}"`);
      res.send(zipResult.buffer);
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'ZIP export failed' });
    }
  });

  app.get('/api/workspace/:projectId/artifact', (req: Request, res: Response) => {
    try {
      const platform = getRequestPlatform(req);
      const relPath = String(req.query.path || '');
      if (!relPath) {
        res.status(400).json({ error: 'Query param "path" is required.' });
        return;
      }
      const { fullPath, fileName } = readArtifactFile(req.params.projectId, relPath, platform);
      res.download(fullPath, fileName);
    } catch (err: unknown) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Artifact not found' });
    }
  });

  app.post('/api/workspace/:projectId/terminal/exec', async (req: Request, res: Response) => {
    try {
      const platform = getRequestPlatform(req);
      const { command, timeoutMs } = req.body as { command?: string; timeoutMs?: number };
      if (!command || !command.trim()) {
        res.status(400).json({ error: 'Command is required.' });
        return;
      }
      const result = await executeWorkspaceCommand(req.params.projectId, command, {
        platform,
        timeoutMs,
      });
      res.json({ result, state: getWorkspaceState(req.params.projectId, platform) });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Terminal execution failed' });
    }
  });

  app.post('/api/workspace/:projectId/terminal/stream', async (req: Request, res: Response) => {
    const platform = getRequestPlatform(req);
    const { command, timeoutMs } = req.body as { command?: string; timeoutMs?: number };
    if (!command || !command.trim()) {
      res.status(400).json({ error: 'Command is required.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      const result = await executeWorkspaceCommand(req.params.projectId, command, {
        platform,
        timeoutMs,
        onChunk: (stream, text) => sendEvent({ type: 'chunk', stream, text }),
      });
      sendEvent({ type: 'done', result, state: getWorkspaceState(req.params.projectId, platform) });
      res.end();
    } catch (err: unknown) {
      sendEvent({
        type: 'error',
        error: err instanceof Error ? err.message : 'Command failed',
      });
      if (!res.writableEnded) res.end();
    }
  });

  app.post('/api/workspace/:projectId/terminal/kill', (req: Request, res: Response) => {
    const platform = getRequestPlatform(req);
    const killed = killWorkspaceTerminalCommand(req.params.projectId, platform);
    res.json({ killed });
  });

  app.get('/api/workspace/:projectId/server/status', (req: Request, res: Response) => {
    res.json(getWorkspaceServerStatus(req.params.projectId));
  });

  app.post('/api/workspace/:projectId/server/start', async (req: Request, res: Response) => {
    try {
      const status = await startWorkspaceServer(req.params.projectId);
      res.json(status);
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to start server' });
    }
  });

  app.post('/api/workspace/:projectId/server/restart', async (req: Request, res: Response) => {
    try {
      const status = await startWorkspaceServer(req.params.projectId);
      res.json(status);
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to restart server' });
    }
  });

  app.post('/api/workspace/:projectId/server/stop', (req: Request, res: Response) => {
    res.json(stopWorkspaceServer(req.params.projectId));
  });

  app.post('/api/workspace/:projectId/verify', async (req: Request, res: Response) => {
    try {
      const platform = getRequestPlatform(req);
      const { strictTypeCheck } = (req.body || {}) as { strictTypeCheck?: boolean };
      const report = await verifyWorkspace(req.params.projectId, platform, {
        strictTypeCheck: typeof strictTypeCheck === 'boolean' ? strictTypeCheck : true,
      });
      res.json({ report, state: getWorkspaceState(req.params.projectId, platform) });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Verification failed' });
    }
  });

  app.post('/api/workspace/:projectId/publish', async (req: Request, res: Response) => {
    try {
      const platform = getRequestPlatform(req);
      const { androidTarget, generateWebConfigs } = (req.body || {}) as {
        androidTarget?: 'debug-apk' | 'release-apk' | 'release-aab';
        generateWebConfigs?: boolean;
      };
      const result = await publishWorkspace(req.params.projectId, platform, {
        androidTarget,
        generateWebConfigs,
      });
      res.json({ result, state: getWorkspaceState(req.params.projectId, platform) });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Publish failed' });
    }
  });

  // Live workspace preview reverse proxy
  app.all('/workspace-preview/:projectId', (req: Request, res: Response) => {
    void proxyWorkspacePreviewRequest(req, res);
  });
  app.all('/workspace-preview/:projectId/*', (req: Request, res: Response) => {
    void proxyWorkspacePreviewRequest(req, res);
  });

  app.post('/api/chat/stream', async (req: Request, res: Response) => {
    const body = req.body as ChatStreamBody;

    if (!body || !Array.isArray(body.messages) || body.messages.length === 0) {
      res.status(400).json({ error: 'At least one chat message is required.' });
      return;
    }

    const defaultPreset = getDefaultModelForModality('text').id;
    const wantsStream = body.stream !== false;

    if (!wantsStream) {
      try {
        const result = await invokeSujithEngine({
          modelIdOrPreset: body.modelPreset || defaultPreset,
          messages: body.messages,
          thinkingOverride: body.thinkingOverride,
          enableSearch: body.enableSearch,
          customSystemInstruction: body.customSystemInstruction,
          voiceName: body.voiceName,
          speechLang: body.speechLang,
          endpointPath: '/api/chat/stream',
          stream: false,
        });
        res.json({
          ok: true,
          modelId: result.modelId,
          modality: result.modality,
          text: result.text,
          media: result.media,
          sources: result.sources,
          latencyMs: result.latencyMs,
          usage: {
            inputTokens: result.inputTokens,
            outputTokens: result.outputTokens,
            totalTokens: result.totalTokens,
          },
        });
      } catch (err: unknown) {
        const parsed = parseProviderError(err);
        const statusCode = err instanceof PlatformHttpError ? err.statusCode : parsed.code;
        const errorCode = err instanceof PlatformHttpError ? err.errorCode : undefined;
        const errMsg = redactSecrets(err instanceof PlatformHttpError ? err.message : parsed.userMessage);
        res.status(statusCode).json({ ok: false, code: statusCode, errorCode, error: errMsg });
      }
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    try {
      const result = await invokeSujithEngine({
        modelIdOrPreset: body.modelPreset || defaultPreset,
        messages: body.messages,
        thinkingOverride: body.thinkingOverride,
        enableSearch: body.enableSearch,
        customSystemInstruction: body.customSystemInstruction,
        voiceName: body.voiceName,
        speechLang: body.speechLang,
        endpointPath: '/api/chat/stream',
        stream: true,
        signal: abortController.signal,
        onChunk: (text) => sendEvent({ type: 'chunk', text }),
        onMedia: (media) => sendEvent({ type: 'media', media }),
        onGrounding: (sources) => sendEvent({ type: 'grounding', sources }),
      });

      if (!abortController.signal.aborted) {
        sendEvent({
          type: 'done',
          modelId: result.modelId,
          usage: {
            inputTokens: result.inputTokens,
            outputTokens: result.outputTokens,
            totalTokens: result.totalTokens,
          },
        });
        res.end();
      }
    } catch (err: unknown) {
      const parsed = parseProviderError(err);
      const statusCode = err instanceof PlatformHttpError ? err.statusCode : parsed.code;
      const errorCode = err instanceof PlatformHttpError ? err.errorCode : undefined;
      const errMsg = redactSecrets(err instanceof PlatformHttpError ? err.message : parsed.userMessage);
      if (parsed.isQuota) {
        console.warn('Chat stream quota/rate limit (429):', errMsg);
      } else if (
        err instanceof PlatformHttpError ||
        statusCode === 503 ||
        statusCode === 502 ||
        statusCode === 504 ||
        statusCode === 500 ||
        (statusCode >= 520 && statusCode <= 535) ||
        statusCode === 401 ||
        statusCode === 403 ||
        statusCode === 400 ||
        statusCode === 404
      ) {
        console.warn(`Chat stream gateway notice (${statusCode}):`, errMsg);
      } else {
        console.warn('Chat stream notice:', errMsg);
      }
      sendEvent({ type: 'error', code: statusCode, errorCode, error: errMsg });
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  app.post('/api/github/tree', async (req: Request, res: Response) => {
    try {
      const { repoUrl, token } = req.body as { repoUrl?: string; token?: string };
      const parsed = parseGitHubRepo(repoUrl || '');
      if (!parsed) {
        res.status(400).json({
          error: 'Enter a valid GitHub repository URL or owner/repo (e.g. vercel/next.js).',
        });
        return;
      }

      const headers = createGitHubHeaders(token);
      const repoResp = await fetch(
        `https://api.github.com/repos/${parsed.owner}/${parsed.repo}`,
        { headers }
      );

      if (!repoResp.ok) {
        const errData = (await repoResp.json().catch(() => ({}))) as { message?: string };
        res.status(repoResp.status).json({
          error: errData.message || `GitHub returned ${repoResp.status} for repository.`,
        });
        return;
      }

      const repoJson = (await repoResp.json()) as {
        full_name: string;
        default_branch: string;
        description: string | null;
        stargazers_count: number;
        private: boolean;
      };

      const branch = repoJson.default_branch || 'main';
      const treeResp = await fetch(
        `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/git/trees/${encodeURIComponent(
          branch
        )}?recursive=1`,
        { headers }
      );

      if (!treeResp.ok) {
        const errData = (await treeResp.json().catch(() => ({}))) as { message?: string };
        res.status(treeResp.status).json({
          error: errData.message || `Failed to load file tree (${treeResp.status}).`,
        });
        return;
      }

      const treeJson = (await treeResp.json()) as {
        truncated?: boolean;
        tree: Array<{ path: string; type: string; size?: number; sha: string }>;
      };

      const files = (treeJson.tree || [])
        .filter((item) => item.type === 'blob')
        .map((item) => ({
          path: item.path,
          size: item.size || 0,
          sha: item.sha,
        }));

      res.json({
        owner: parsed.owner,
        repo: parsed.repo,
        fullName: repoJson.full_name,
        branch,
        description: repoJson.description,
        stars: repoJson.stargazers_count,
        truncated: Boolean(treeJson.truncated),
        files,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'GitHub request failed.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/github/files', async (req: Request, res: Response) => {
    try {
      const { owner, repo, branch, paths, token } = req.body as {
        owner?: string;
        repo?: string;
        branch?: string;
        paths?: string[];
        token?: string;
      };

      if (!owner || !repo || !Array.isArray(paths) || paths.length === 0) {
        res.status(400).json({ error: 'Repository owner, name, and file paths are required.' });
        return;
      }

      const safePaths = paths.slice(0, 40);
      const headers = {
        ...createGitHubHeaders(token),
        Accept: 'application/vnd.github.raw+json',
      };

      const results = await Promise.all(
        safePaths.map(async (filePath) => {
          const encodedPath = filePath
            .split('/')
            .map((seg) => encodeURIComponent(seg))
            .join('/');
          const ref = branch ? `?ref=${encodeURIComponent(branch)}` : '';
          const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
            repo
          )}/contents/${encodedPath}${ref}`;

          const resp = await fetch(url, { headers });
          if (!resp.ok) {
            throw new Error(`Failed to fetch ${filePath} (${resp.status})`);
          }
          const content = await resp.text();
          return {
            path: filePath,
            content,
            size: content.length,
          };
        })
      );

      res.json({ files: results });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch GitHub files.';
      res.status(500).json({ error: msg });
    }
  });

  if (!options?.disableVite) {
    if (!IS_PRODUCTION) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(__dirname, 'dist');
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  return app;
}

async function startServer(): Promise<void> {
  const app = await createApp();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SUJITH AI server running at http://0.0.0.0:${PORT}`);
  });
}

if (process.env.SUJITH_NO_LISTEN !== '1') {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

