import {
  findCatalogModel,
  listRegisteredCatalogModels,
  redactSecrets,
  resolveInternalExecutionPlan,
} from './modelRegistry';
import type { SujithReasoningEffort } from './modelRegistry';
import { getServerIntegrationConfig } from './sujithKeyStore';

export interface ResolvedModelConfig {
  presetId: string;
  sujithModelId: string;
  model: string;
  provider: string;
  reasoningEffort: SujithReasoningEffort;
  supportsSearch: boolean;
}

export function getSujithApiKey(): string {
  return getServerIntegrationConfig().gatewayApiKey;
}

export function resolveModelConfig(
  preset?: string,
  thinkingOverride?: string
): ResolvedModelConfig {
  const all = listRegisteredCatalogModels();
  const selected = findCatalogModel(preset) || all[0];
  const plan = resolveInternalExecutionPlan(selected, thinkingOverride);

  return {
    presetId: selected.id,
    sujithModelId: selected.actualModelId,
    model: plan.internalTarget,
    provider: selected.providerName || 'SUJITH AI',
    reasoningEffort: plan.reasoningEffort,
    supportsSearch: plan.supportsSearch,
  };
}

export function parseProviderError(err: unknown): {
  code: number;
  status: string;
  userMessage: string;
  isQuota: boolean;
  isTransient: boolean;
} {
  const errObj = err as {
    message?: string;
    status?: number;
    statusCode?: number;
    code?: number;
    cause?: { code?: string; message?: string; hostname?: string; address?: string; port?: number };
  };
  const causeObj = errObj?.cause;
  const causeCode = causeObj?.code || '';
  const causeMsg = causeObj?.message || '';
  const rawMsg =
    errObj?.message || 'An unexpected error occurred while processing the SUJITH gateway request.';
  const combinedRaw = `${rawMsg} ${causeCode} ${causeMsg}`.trim();

  let code = Number(errObj?.statusCode || errObj?.status || errObj?.code || 0);
  let status = '';
  let cleanMsg = rawMsg;

  const tryExtract = (text: string) => {
    try {
      const parsed = JSON.parse(text) as {
        error?: { code?: number; status?: string; message?: string } | string;
        message?: string;
        detail?: string;
      };
      if (parsed?.error && typeof parsed.error === 'object') {
        if (parsed.error.code) code = Number(parsed.error.code);
        if (parsed.error.status) status = String(parsed.error.status);
        if (parsed.error.message) {
          cleanMsg = String(parsed.error.message);
          if (cleanMsg.trim().startsWith('{')) {
            tryExtract(cleanMsg);
          }
        }
      } else if (typeof parsed?.error === 'string') {
        cleanMsg = parsed.error;
      } else if (typeof parsed?.message === 'string') {
        cleanMsg = parsed.message;
      } else if (typeof parsed?.detail === 'string') {
        cleanMsg = parsed.detail;
      }
    } catch {
      // plain text error
    }
  };

  if (rawMsg.trim().startsWith('{')) {
    tryExtract(rawMsg);
  }

  const isQuota =
    code === 429 ||
    status === 'RESOURCE_EXHAUSTED' ||
    /RESOURCE_EXHAUSTED|quota|429|Too Many Requests/i.test(combinedRaw);
  const is503 =
    code === 503 ||
    code === 502 ||
    /UNAVAILABLE|high demand|503|502|Bad Gateway/i.test(combinedRaw);
  const isNotConfigured = /not configured|integration_required/i.test(combinedRaw);
  const isNetworkFail =
    /fetch failed|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|ECONNRESET|EAI_AGAIN|UND_ERR_|CERT_|SSL|TLS/i.test(
      combinedRaw
    );
  const isAuth =
    !isNotConfigured &&
    (code === 401 ||
      code === 403 ||
      /API_KEY|PERMISSION_DENIED|UNAUTHENTICATED|Unauthorized|Invalid.*(?:key|credential|token)/i.test(
        combinedRaw
      ));

  let networkDetail = cleanMsg;
  if (isNetworkFail) {
    if (causeCode === 'ENOTFOUND' || /ENOTFOUND/i.test(combinedRaw)) {
      const host = causeObj?.hostname || 'the configured SUJITH gateway';
      networkDetail = `DNS lookup failed for "${host}"`;
    } else if (causeCode === 'ECONNREFUSED' || /ECONNREFUSED/i.test(combinedRaw)) {
      networkDetail = 'Connection refused by the configured SUJITH gateway';
    } else if (
      causeCode === 'ETIMEDOUT' ||
      causeCode === 'UND_ERR_CONNECT_TIMEOUT' ||
      /ETIMEDOUT|TimeoutError|timed out/i.test(combinedRaw)
    ) {
      networkDetail = 'SUJITH gateway connection timed out';
    } else if (/CERT_|SSL|TLS|UNABLE_TO_VERIFY/i.test(combinedRaw)) {
      networkDetail = 'SUJITH gateway TLS/SSL verification failed';
    } else if (causeMsg) {
      networkDetail = causeMsg;
    }
  }

  const sanitized = redactSecrets((networkDetail || cleanMsg).replace(/\s+/g, ' ').trim()).slice(
    0,
    240
  );

  const userMessage = isQuota
    ? 'SUJITH Gateway rate limit or quota reached (429). Wait a moment and retry.'
    : isNotConfigured
    ? 'SUJITH Backend Gateway URL is not configured yet. Add your Gateway URL in SUJITH API Keys or set SUJITH_API_URL on the server.'
    : isNetworkFail
    ? `SUJITH Gateway temporarily unreachable (${sanitized}). Check your Gateway URL and retry.`
    : isAuth
    ? `Gateway authentication failed (${sanitized}). Verify your SUJITH API key and gateway credential.`
    : sanitized;

  return {
    code:
      code ||
      (isQuota
        ? 429
        : is503 || isNotConfigured || isNetworkFail
        ? 503
        : isAuth
        ? 401
        : 500),
    status,
    userMessage,
    isQuota,
    isTransient: isQuota || is503 || isNetworkFail,
  };
}

export function getProviderCatalog() {
  const integration = getServerIntegrationConfig();
  return {
    provider: 'SUJITH Gateway',
    configured: integration.configured,
    models: listRegisteredCatalogModels().map((m) => ({
      ...m,
      available: integration.configured,
    })),
  };
}
