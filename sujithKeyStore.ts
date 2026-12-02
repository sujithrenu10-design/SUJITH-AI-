import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  KeyAuthStatus,
  KeyConnectionStatus,
  KeyTestDiagnostics,
  SujithKeyPublicStatus,
} from '../src/types';

function getDataDir(): string {
  const custom = (process.env.SUJITH_DATA_DIR || '').trim();
  return custom ? path.resolve(custom) : path.resolve(process.cwd(), '.sujith-data');
}

function getMasterKeyFile(): string {
  return path.join(getDataDir(), '.master.key');
}

function getSecretFile(): string {
  return path.join(getDataDir(), 'sujith-key.enc.json');
}

export interface KeyTestDetails {
  keyValid: boolean;
  backendOk: boolean;
  integrationConfigured: boolean;
  operationalModels: number;
  totalModels: number;
  latencyMs: number;
  diagnostics?: KeyTestDiagnostics;
}

interface EncryptedSecretRecord {
  version: 3;
  iv: string;
  tag: string;
  ciphertext: string;
  maskedPreview: string;
  updatedAt: number;
  gatewayUrl?: string;
  gatewayTokenIv?: string;
  gatewayTokenTag?: string;
  gatewayTokenCiphertext?: string;
  gatewayUpdatedAt?: number | null;
  connectionStatus: KeyConnectionStatus;
  lastTestedAt: number | null;
  lastTestOk: boolean | null;
  lastTestError: string | null;
  lastTestDetails: KeyTestDetails | null;
}

interface LegacyEncryptedSecretRecord {
  version?: number;
  iv?: string;
  tag?: string;
  ciphertext?: string;
  maskedPreview?: string;
  clientIv?: string;
  clientTag?: string;
  clientCiphertext?: string;
  clientMaskedPreview?: string;
  updatedAt?: number;
  gatewayUrl?: string;
  gatewayTokenIv?: string;
  gatewayTokenTag?: string;
  gatewayTokenCiphertext?: string;
  gatewayUpdatedAt?: number | null;
  connectionStatus?: KeyConnectionStatus;
  lastTestedAt?: number | null;
  lastTestOk?: boolean | null;
  lastTestError?: string | null;
  lastTestDetails?: KeyTestDetails | null;
}

export interface ServerIntegrationConfig {
  gatewayUrl: string;
  gatewayApiKey: string;
  customModelApiKey: string;
  gatewaySource: 'settings' | 'env' | 'builtin';
  gatewayTokenConfigured: boolean;
  configured: boolean;
  mode: 'sujith-gateway' | 'custom-gateway' | 'builtin-free';
}

export type OpenAiCompatibleSuffix =
  | '/chat/completions'
  | '/models'
  | '/images/generations'
  | '/videos/generations'
  | '/audio/generations'
  | '/audio/speech'
  | '/audio/transcriptions';

function ensureDataDir(): void {
  const dir = getDataDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
}

function getMasterEncryptionKey(): Buffer {
  const envSecret = (process.env.SUJITH_SECRET_KEY || '').trim();
  if (envSecret.length >= 16) {
    return crypto.createHash('sha256').update(envSecret, 'utf8').digest();
  }

  ensureDataDir();
  const masterFile = getMasterKeyFile();
  if (fs.existsSync(masterFile)) {
    const hex = fs.readFileSync(masterFile, 'utf8').trim();
    if (/^[0-9a-f]{64}$/i.test(hex)) {
      return Buffer.from(hex, 'hex');
    }
  }

  const keyBuf = crypto.randomBytes(32);
  const tmpFile = `${masterFile}.${process.pid}.tmp`;
  fs.writeFileSync(tmpFile, keyBuf.toString('hex'), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpFile, masterFile);
  return keyBuf;
}

function encryptSecret(plaintext: string): { iv: string; tag: string; ciphertext: string } {
  const key = getMasterEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
}

function decryptBlob(ivB64?: string, tagB64?: string, ciphertextB64?: string): string {
  if (!ivB64 || !tagB64 || !ciphertextB64) return '';
  const key = getMasterEncryptionKey();
  const iv = Buffer.from(ivB64, 'base64');
  const tag = Buffer.from(tagB64, 'base64');
  const ciphertext = Buffer.from(ciphertextB64, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

function emptyRecord(): EncryptedSecretRecord {
  return {
    version: 3,
    iv: '',
    tag: '',
    ciphertext: '',
    maskedPreview: '',
    updatedAt: 0,
    gatewayUrl: '',
    gatewayUpdatedAt: null,
    connectionStatus: 'not_connected',
    lastTestedAt: null,
    lastTestOk: null,
    lastTestError: null,
    lastTestDetails: null,
  };
}

function readEncryptedRecord(): EncryptedSecretRecord | null {
  const secretFile = getSecretFile();
  if (!fs.existsSync(secretFile)) return null;
  try {
    const raw = fs.readFileSync(secretFile, 'utf8');
    const parsed = JSON.parse(raw) as LegacyEncryptedSecretRecord;
    if (!parsed || typeof parsed !== 'object') return null;

    if (parsed.version === 3) {
      return {
        ...emptyRecord(),
        ...parsed,
        version: 3,
        iv: typeof parsed.iv === 'string' ? parsed.iv : '',
        tag: typeof parsed.tag === 'string' ? parsed.tag : '',
        ciphertext: typeof parsed.ciphertext === 'string' ? parsed.ciphertext : '',
        maskedPreview: typeof parsed.maskedPreview === 'string' ? parsed.maskedPreview : '',
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
        gatewayUrl: typeof parsed.gatewayUrl === 'string' ? parsed.gatewayUrl : '',
      };
    }

    if (
      parsed.version === 2 &&
      typeof parsed.iv === 'string' &&
      typeof parsed.tag === 'string' &&
      typeof parsed.ciphertext === 'string'
    ) {
      const upgraded: EncryptedSecretRecord = {
        ...emptyRecord(),
        version: 3,
        iv: parsed.iv,
        tag: parsed.tag,
        ciphertext: parsed.ciphertext,
        maskedPreview: parsed.maskedPreview || '',
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
        connectionStatus: parsed.connectionStatus || 'not_connected',
        lastTestedAt: parsed.lastTestedAt ?? null,
        lastTestOk: parsed.lastTestOk ?? null,
        lastTestError: parsed.lastTestError ?? null,
        lastTestDetails: parsed.lastTestDetails ?? null,
      };
      writeEncryptedRecord(upgraded);
      return upgraded;
    }

    // Seamless migration from v1 record storing clientCiphertext
    const iv = parsed.clientIv || parsed.iv || '';
    const tag = parsed.clientTag || parsed.tag || '';
    const ciphertext = parsed.clientCiphertext || parsed.ciphertext || '';
    if (!iv || !tag || !ciphertext) return null;

    const decrypted = normalizeKeyString(decryptBlob(iv, tag, ciphertext));
    if (!decrypted.startsWith('sk-sujith-')) {
      return null;
    }

    const migratedEnc = encryptSecret(decrypted);
    const migrated: EncryptedSecretRecord = {
      ...emptyRecord(),
      version: 3,
      iv: migratedEnc.iv,
      tag: migratedEnc.tag,
      ciphertext: migratedEnc.ciphertext,
      maskedPreview: buildMaskedKeyPreview(decrypted),
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      connectionStatus: parsed.connectionStatus || 'not_connected',
      lastTestedAt: parsed.lastTestedAt ?? null,
      lastTestOk: parsed.lastTestOk ?? null,
      lastTestError: parsed.lastTestError ?? null,
      lastTestDetails: parsed.lastTestDetails ?? null,
    };
    writeEncryptedRecord(migrated);
    return migrated;
  } catch {
    return null;
  }
}

function writeEncryptedRecord(record: EncryptedSecretRecord): void {
  ensureDataDir();
  const secretFile = getSecretFile();
  const tmpFile = `${secretFile}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(record, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpFile, secretFile);
}

function normalizeKeyString(raw: string): string {
  const t = raw.trim();
  if (
    (t.startsWith('"') && t.endsWith('"') && t.length >= 2) ||
    (t.startsWith("'") && t.endsWith("'") && t.length >= 2)
  ) {
    return t.slice(1, -1).trim();
  }
  return t;
}

export function isValidSujithUserKeyFormat(rawKey: string): boolean {
  const clean = normalizeKeyString(rawKey);
  return /^sk-sujith-[A-Za-z0-9_-]{16,}$/.test(clean);
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const h = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h === '::1' ||
    h === '0.0.0.0' ||
    /^fc[0-9a-f]{2}:/i.test(h) ||
    /^fd[0-9a-f]{2}:/i.test(h) ||
    /^fe80:/i.test(h)
  ) {
    return true;
  }
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (a === 127 || a === 10 || a === 0) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 169 && b === 254) return true;
  return false;
}

function allowPrivateGateways(): boolean {
  return (
    process.env.SUJITH_ALLOW_PRIVATE_GATEWAYS === 'true' ||
    process.env.SUJITH_ALLOW_PRIVATE_GATEWAYS === '1' ||
    process.env.NODE_ENV === 'test' ||
    process.env.SUJITH_NO_LISTEN === '1'
  );
}

function parseNormalizedApiBaseUrl(rawUrl: string): string {
  const clean = normalizeKeyString(rawUrl);
  if (!clean) return '';
  if (/[\r\n\s]/.test(clean)) {
    throw new Error('SUJITH Gateway URL cannot contain spaces or line breaks.');
  }
  if (/^(javascript|data|vbscript|file|blob|about|mailto):/i.test(clean)) {
    throw new Error('SUJITH Gateway URL must use https:// or http://.');
  }

  const hasExplicitScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(clean);
  if (!hasExplicitScheme) {
    const looksLikeHost =
      /^(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(clean) ||
      /^[^/?#]+:\d+([/?#]|$)/.test(clean) ||
      /^[^/?#]+\.[^/?#]+/.test(clean);
    if (!looksLikeHost) {
      throw new Error('Enter a valid SUJITH Gateway URL (for example https://gateway.example.com/v1).');
    }
  }

  const withScheme = hasExplicitScheme
    ? clean
    : /^(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(clean)
    ? `http://${clean}`
    : `https://${clean}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error('Enter a valid SUJITH Gateway URL (for example https://gateway.example.com/v1).');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('SUJITH Gateway URL must use https:// or http://.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    /^169\.254\./.test(host) ||
    host === 'metadata.google.internal' ||
    host === 'metadata' ||
    host.endsWith('.internal')
  ) {
    throw new Error('This gateway host is blocked for security.');
  }
  if (
    host === 'api.sujithai.com' ||
    host === 'your-api.com' ||
    host === 'your-api-domain.com' ||
    host === 'example.com'
  ) {
    throw new Error(`"${host}" is a placeholder domain and cannot be reached.`);
  }

  if (isPrivateOrLoopbackHost(host) && !allowPrivateGateways()) {
    throw new Error(
      'Private or local gateway hosts are disabled by default. Use a public https:// gateway URL or set SUJITH_ALLOW_PRIVATE_GATEWAYS=true on the server.'
    );
  }

  const appUrlRaw = (process.env.APP_URL || '').trim();
  const appPort = String(process.env.PORT || '3000');
  const parsedPort = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
  let isSelfHost =
    (host === 'localhost' || host === '127.0.0.1' || host === '::1') && parsedPort === appPort;
  if (!isSelfHost && appUrlRaw) {
    try {
      const appParsed = new URL(appUrlRaw);
      const appParsedPort = appParsed.port || (appParsed.protocol === 'https:' ? '443' : '80');
      if (appParsed.hostname.toLowerCase() === host && appParsedPort === parsedPort) {
        isSelfHost = true;
      }
    } catch {
      // ignore invalid APP_URL
    }
  }
  if (isSelfHost) {
    throw new Error('SUJITH Gateway URL cannot point back to this SUJITH AI server port.');
  }

  return parsed.toString().replace(/\/+$/, '');
}

export function isValidApiBaseUrl(rawUrl: string): boolean {
  try {
    return Boolean(parseNormalizedApiBaseUrl(rawUrl));
  } catch {
    return false;
  }
}

export function normalizeApiBaseUrl(rawUrl: string): string {
  return parseNormalizedApiBaseUrl(rawUrl);
}

export function resolveOpenAiCompatibleEndpoint(
  baseOrFullUrl: string,
  suffixPath: OpenAiCompatibleSuffix
): string {
  const clean = normalizeApiBaseUrl(baseOrFullUrl);
  if (!clean) return '';

  const u = new URL(clean);
  const rawPath = u.pathname.replace(/\/+$/, '');

  if (suffixPath === '/chat/completions') {
    if (/\/(chat\/completions|completions|responses)$/i.test(rawPath)) {
      return `${u.origin}${rawPath}${u.search}`;
    }
    if (/\/v\d+(?:alpha|beta)?(?:\/openai)?$/i.test(rawPath) || /\/openai(?:\/v\d+)?$/i.test(rawPath)) {
      return `${u.origin}${rawPath}/chat/completions${u.search}`;
    }
    if (!rawPath || rawPath === '/') {
      return `${u.origin}/v1/chat/completions${u.search}`;
    }
    return `${u.origin}${rawPath}/v1/chat/completions${u.search}`;
  }

  const basePath = rawPath.replace(/\/(chat\/completions|completions|responses)$/i, '');
  if (/\/v\d+(?:alpha|beta)?(?:\/openai)?$/i.test(basePath) || /\/openai(?:\/v\d+)?$/i.test(basePath)) {
    return `${u.origin}${basePath}${suffixPath}${u.search}`;
  }
  if (!basePath || basePath === '/') {
    return `${u.origin}/v1${suffixPath}${u.search}`;
  }
  return `${u.origin}${basePath}/v1${suffixPath}${u.search}`;
}

export function buildMaskedKeyPreview(rawKey: string): string {
  const clean = normalizeKeyString(rawKey);
  if (!clean) return '';
  if (clean.startsWith('sk-sujith-') && clean.length > 14) {
    return `sk-sujith-••••${clean.slice(-4)}`;
  }
  if (clean.length <= 6) return '••••';
  return `••••${clean.slice(-4)}`;
}

function formatGatewayPreview(gatewayUrl: string): string | null {
  if (!gatewayUrl) return null;
  try {
    const u = new URL(gatewayUrl);
    const p = u.pathname.replace(/\/+$/, '');
    return `${u.origin}${p}`;
  } catch {
    return gatewayUrl;
  }
}

/**
 * Reads SUJITH Gateway configuration from encrypted settings or SUJITH_API_URL env.
 * Defaults automatically to Built-in Lifetime Free Gateway when no custom URL is configured.
 */
export function getServerIntegrationConfig(): ServerIntegrationConfig {
  const rec = readEncryptedRecord();
  const storedUrlRaw = rec?.gatewayUrl ? normalizeKeyString(rec.gatewayUrl) : '';
  const storedGatewayUrl =
    storedUrlRaw && isValidApiBaseUrl(storedUrlRaw) ? normalizeApiBaseUrl(storedUrlRaw) : '';
  let storedGatewayToken = '';
  if (rec?.gatewayTokenIv && rec?.gatewayTokenTag && rec?.gatewayTokenCiphertext) {
    try {
      storedGatewayToken = normalizeKeyString(
        decryptBlob(rec.gatewayTokenIv, rec.gatewayTokenTag, rec.gatewayTokenCiphertext)
      );
    } catch {
      storedGatewayToken = '';
    }
  }

  const envUrlRaw = normalizeKeyString(process.env.SUJITH_API_URL || '');
  const envGatewayUrl =
    envUrlRaw && isValidApiBaseUrl(envUrlRaw) ? normalizeApiBaseUrl(envUrlRaw) : '';
  const envGatewayKey = normalizeKeyString(process.env.SUJITH_API_KEY || '');
  const customModelApiKey = normalizeKeyString(process.env.CUSTOM_MODEL_API_KEY || '');

  const gatewayUrl = storedGatewayUrl || envGatewayUrl;
  const gatewaySource: ServerIntegrationConfig['gatewaySource'] = storedGatewayUrl
    ? 'settings'
    : envGatewayUrl
    ? 'env'
    : 'builtin';
  const gatewayApiKey = (
    storedGatewayToken ||
    envGatewayKey ||
    customModelApiKey
  ).trim();

  const configured = true;
  const mode: ServerIntegrationConfig['mode'] = storedGatewayUrl
    ? 'sujith-gateway'
    : envGatewayUrl
    ? 'custom-gateway'
    : 'builtin-free';

  return {
    gatewayUrl,
    gatewayApiKey,
    customModelApiKey,
    gatewaySource,
    gatewayTokenConfigured: Boolean(gatewayApiKey),
    configured,
    mode,
  };
}

/**
 * Returns the active user's stored `sk-sujith-...` access key (decrypted on server only).
 */
export function getActiveClientAccessKey(): string {
  const rec = readEncryptedRecord();
  if (!rec || !rec.iv || !rec.tag || !rec.ciphertext) return '';
  try {
    const decrypted = normalizeKeyString(decryptBlob(rec.iv, rec.tag, rec.ciphertext));
    return decrypted.startsWith('sk-sujith-') ? decrypted : '';
  } catch {
    return '';
  }
}

export function getResolvedSujithKey(): {
  apiKey: string;
  clientAccessKey: string;
  baseUrl: string;
  source: 'settings' | 'env' | 'none';
} {
  const clientAccessKey = getActiveClientAccessKey();
  const integration = getServerIntegrationConfig();
  return {
    apiKey: integration.gatewayApiKey,
    clientAccessKey,
    baseUrl: integration.gatewayUrl,
    source: clientAccessKey ? 'settings' : integration.gatewaySource === 'env' ? 'env' : 'none',
  };
}

export function buildPublicSujithKeyStatus(params?: {
  authStatus?: KeyAuthStatus;
  operationalModels?: number;
  totalModels?: number;
}): SujithKeyPublicStatus {
  const rec = readEncryptedRecord();
  const clientAccessKey = getActiveClientAccessKey();
  const integration = getServerIntegrationConfig();
  const keyConfigured = Boolean(clientAccessKey);
  const maskedPreview = keyConfigured ? buildMaskedKeyPreview(clientAccessKey) : null;

  const computedAuthStatus: KeyAuthStatus =
    params?.authStatus ?? (keyConfigured ? 'active' : 'unconfigured');

  const staleIntegrationError =
    integration.configured &&
    rec?.lastTestOk === false &&
    rec.connectionStatus === 'integration_required';

  const effectiveLastTestedAt = staleIntegrationError ? null : rec?.lastTestedAt ?? null;
  const effectiveLastTestOk = staleIntegrationError ? null : rec?.lastTestOk ?? null;
  const effectiveLastTestError = staleIntegrationError ? null : rec?.lastTestError ?? null;
  const effectiveLastTestDetails = staleIntegrationError ? null : rec?.lastTestDetails ?? null;

  let connectionStatus: KeyConnectionStatus = 'not_connected';
  if (!keyConfigured) {
    connectionStatus = 'not_connected';
  } else if (
    computedAuthStatus === 'revoked' ||
    computedAuthStatus === 'expired' ||
    computedAuthStatus === 'invalid'
  ) {
    connectionStatus = 'invalid_key';
  } else if (!integration.configured) {
    connectionStatus = 'integration_required';
  } else if (effectiveLastTestOk === true) {
    connectionStatus = 'operational';
  } else if (effectiveLastTestOk === false) {
    connectionStatus = rec?.connectionStatus || 'service_unavailable';
  } else {
    connectionStatus = 'not_connected';
  }

  return {
    configured: keyConfigured,
    keyConfigured,
    clientKeyConfigured: keyConfigured,
    clientKeyPreview: maskedPreview,
    source: keyConfigured ? 'settings' : integration.gatewaySource === 'env' ? 'env' : 'none',
    maskedPreview,
    authStatus: computedAuthStatus,
    connectionStatus,
    integrationConfigured: integration.configured,
    integrationMode: integration.mode,
    gatewayUrlPreview:
      integration.gatewaySource === 'builtin'
        ? 'Built-in Lifetime Free Gateway'
        : formatGatewayPreview(integration.gatewayUrl),
    gatewaySource: integration.gatewaySource,
    gatewayTokenConfigured: integration.gatewayTokenConfigured,
    updatedAt: rec?.updatedAt && rec.updatedAt > 0 ? rec.updatedAt : null,
    lastTestedAt: effectiveLastTestedAt,
    lastTestOk: effectiveLastTestOk,
    lastTestError: effectiveLastTestError,
    lastTestDetails: effectiveLastTestDetails,
  };
}

export function saveOrUpdateUserSujithKey(rawKey: string): void {
  const clean = normalizeKeyString(rawKey);
  if (!clean) {
    throw new Error('Enter your SUJITH API key (sk-sujith-...).');
  }
  if (/[\r\n\s]/.test(clean)) {
    throw new Error('SUJITH API key cannot contain spaces or line breaks.');
  }
  if (!isValidSujithUserKeyFormat(clean)) {
    throw new Error('Invalid key format. SUJITH API keys must start with "sk-sujith-".');
  }

  const prev = readEncryptedRecord() || emptyRecord();
  const encrypted = encryptSecret(clean);
  const record: EncryptedSecretRecord = {
    ...prev,
    version: 3,
    iv: encrypted.iv,
    tag: encrypted.tag,
    ciphertext: encrypted.ciphertext,
    maskedPreview: buildMaskedKeyPreview(clean),
    updatedAt: Date.now(),
    connectionStatus: 'not_connected',
    lastTestedAt: null,
    lastTestOk: null,
    lastTestError: null,
    lastTestDetails: null,
  };
  writeEncryptedRecord(record);
}

export function saveOrUpdateGatewayConfig(params: {
  gatewayUrl?: string;
  gatewayApiKey?: string;
  clearGateway?: boolean;
}): void {
  const prev = readEncryptedRecord() || emptyRecord();

  if (params.clearGateway) {
    const hasKey = Boolean(prev.iv && prev.tag && prev.ciphertext);
    if (!hasKey) {
      const secretFile = getSecretFile();
      if (fs.existsSync(secretFile)) fs.unlinkSync(secretFile);
      return;
    }
    writeEncryptedRecord({
      ...prev,
      version: 3,
      gatewayUrl: '',
      gatewayTokenIv: '',
      gatewayTokenTag: '',
      gatewayTokenCiphertext: '',
      gatewayUpdatedAt: null,
      connectionStatus: 'not_connected',
      lastTestedAt: null,
      lastTestOk: null,
      lastTestError: null,
      lastTestDetails: null,
    });
    return;
  }

  const rawUrl = typeof params.gatewayUrl === 'string' ? normalizeKeyString(params.gatewayUrl) : '';
  const nextUrl = rawUrl ? normalizeApiBaseUrl(rawUrl) : prev.gatewayUrl || '';

  let tokenPatch: Partial<EncryptedSecretRecord> = {};
  if (typeof params.gatewayApiKey === 'string') {
    const cleanToken = normalizeKeyString(params.gatewayApiKey);
    if (cleanToken) {
      if (/[\r\n]/.test(cleanToken)) {
        throw new Error('Gateway credential cannot contain line breaks.');
      }
      const enc = encryptSecret(cleanToken);
      tokenPatch = {
        gatewayTokenIv: enc.iv,
        gatewayTokenTag: enc.tag,
        gatewayTokenCiphertext: enc.ciphertext,
      };
    } else if (rawUrl && params.gatewayApiKey === '') {
      // Leave existing stored gateway token intact unless explicitly cleared
    }
  }

  writeEncryptedRecord({
    ...prev,
    version: 3,
    gatewayUrl: nextUrl,
    ...tokenPatch,
    gatewayUpdatedAt: Date.now(),
    connectionStatus: 'not_connected',
    lastTestedAt: null,
    lastTestOk: null,
    lastTestError: null,
    lastTestDetails: null,
  });
}

export function deleteSavedSujithKey(): void {
  const prev = readEncryptedRecord();
  if (!prev) return;

  if (prev.gatewayUrl) {
    writeEncryptedRecord({
      ...prev,
      version: 3,
      iv: '',
      tag: '',
      ciphertext: '',
      maskedPreview: '',
      updatedAt: 0,
      connectionStatus: 'not_connected',
      lastTestedAt: null,
      lastTestOk: null,
      lastTestError: null,
      lastTestDetails: null,
    });
    return;
  }

  const secretFile = getSecretFile();
  if (fs.existsSync(secretFile)) {
    fs.unlinkSync(secretFile);
  }
}

export function recordSujithKeyTestResult(params: {
  ok: boolean;
  connectionStatus: KeyConnectionStatus;
  error: string | null;
  details: KeyTestDetails | null;
}): void {
  const rec = readEncryptedRecord();
  if (!rec) return;
  writeEncryptedRecord({
    ...rec,
    connectionStatus: params.connectionStatus,
    lastTestedAt: Date.now(),
    lastTestOk: params.ok,
    lastTestError: params.error ? params.error.slice(0, 320) : null,
    lastTestDetails: params.details,
  });
}
