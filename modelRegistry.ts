import { SUJITH_PLATFORM_MODELS } from '../src/lib/modelsCatalog';
import type { ModelModality, ModelOption } from '../src/types';

export type SujithReasoningEffort = 'low' | 'medium' | 'high';

export interface InternalExecutionPlan {
  sujithModelId: string;
  internalTarget: string;
  modality: ModelModality;
  reasoningEffort: SujithReasoningEffort;
  supportsStreaming: boolean;
  supportsSearch: boolean;
  supportsUrlContext: boolean;
  forceSearch: boolean;
}

export function redactSecrets(input: string): string {
  if (!input) return '';
  return input
    .replace(/sk-sujith-[A-Za-z0-9_-]{6,}/gi, 'sk-sujith-[REDACTED]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [REDACTED]')
    .replace(/\bsk-[A-Za-z0-9_-]{12,}/g, 'sk-[REDACTED]')
    .replace(/([?&](?:api_?key|key|token|secret)=)[^&\s]+/gi, '$1[REDACTED]');
}

export function listRegisteredCatalogModels(): ModelOption[] {
  return [...SUJITH_PLATFORM_MODELS];
}

export function findCatalogModel(idOrModelId?: string): ModelOption | null {
  if (!idOrModelId || typeof idOrModelId !== 'string') return null;
  const norm = idOrModelId.trim().toLowerCase();
  if (!norm) return null;
  const normHyphen = norm.replace(/\s+/g, '-');

  const exact = SUJITH_PLATFORM_MODELS.find(
    (m) =>
      m.id.toLowerCase() === norm ||
      m.actualModelId.toLowerCase() === norm ||
      m.id.toLowerCase() === normHyphen ||
      m.actualModelId.toLowerCase() === normHyphen ||
      m.actualModelId.toLowerCase().replace(/\s+/g, '-') === normHyphen
  );
  if (exact) return exact;

  if (norm.includes('astra')) {
    const astra = SUJITH_PLATFORM_MODELS.find((m) =>
      m.actualModelId.toLowerCase().includes('astra')
    );
    if (astra) return astra;
    return SUJITH_PLATFORM_MODELS[0] || null;
  }
  return null;
}

export function getRegisteredModelsByModality(modality: ModelModality): ModelOption[] {
  return SUJITH_PLATFORM_MODELS.filter((m) => (m.modality || 'text') === modality);
}

export function getDefaultModelForModality(modality: ModelModality): ModelOption {
  return getRegisteredModelsByModality(modality)[0] || SUJITH_PLATFORM_MODELS[0];
}

export function resolveInternalExecutionPlan(
  modelMeta: ModelOption,
  thinkingOverride?: string
): InternalExecutionPlan {
  const modality: ModelModality = modelMeta.modality || 'text';
  const badgeLower = (modelMeta.providerBadge || '').toLowerCase();
  const caps = modelMeta.capabilities;

  let reasoningEffort: SujithReasoningEffort = 'medium';
  if (modelMeta.category === 'reasoning' || modelMeta.category === 'coding') {
    reasoningEffort = 'high';
  } else if (modelMeta.category === 'lightweight') {
    reasoningEffort = 'low';
  }

  if (thinkingOverride && thinkingOverride !== 'auto') {
    if (thinkingOverride === 'low' || thinkingOverride === 'minimal') reasoningEffort = 'low';
    else if (thinkingOverride === 'medium') reasoningEffort = 'medium';
    else if (thinkingOverride === 'high' || thinkingOverride === 'xhigh') reasoningEffort = 'high';
  }

  const supportsStreaming = Boolean(caps?.streaming ?? modality === 'text');
  const supportsSearch = Boolean(caps?.search ?? modelMeta.supportsSearch);
  const supportsUrlContext = Boolean(caps?.urlContext);
  const forceSearch = Boolean(
    supportsSearch &&
      (badgeLower.includes('search') ||
        badgeLower.includes('research') ||
        badgeLower.includes('agent'))
  );

  return {
    sujithModelId: modelMeta.actualModelId,
    internalTarget: (modelMeta.upstreamModel && modelMeta.upstreamModel.trim()) || modelMeta.actualModelId,
    modality,
    reasoningEffort,
    supportsStreaming,
    supportsSearch,
    supportsUrlContext,
    forceSearch,
  };
}

export function validateModelCapability(
  modelMeta: Pick<ModelOption, 'actualModelId' | 'modality' | 'capabilities'>,
  request: {
    requireImageGen?: boolean;
    requireVideoGen?: boolean;
    requireAudioOrVoice?: boolean;
    requireStreaming?: boolean;
    hasImageAttachments?: boolean;
    hasFileAttachments?: boolean;
  }
): { ok: true } | { ok: false; code: number; status: 'unsupported_capability'; message: string } {
  const caps = modelMeta.capabilities;
  const modality = modelMeta.modality || 'text';

  if (request.requireImageGen && !caps?.imageGen && modality !== 'image') {
    const eligible = getRegisteredModelsByModality('image')
      .map((m) => m.actualModelId)
      .join(', ');
    return {
      ok: false,
      code: 400,
      status: 'unsupported_capability',
      message: `Model ${modelMeta.actualModelId} (${modality}) does not support image generation. Select a SUJITH image model: ${eligible}.`,
    };
  }

  if (request.requireVideoGen && !caps?.videoGen && modality !== 'video') {
    const eligible = getRegisteredModelsByModality('video')
      .map((m) => m.actualModelId)
      .join(', ');
    return {
      ok: false,
      code: 400,
      status: 'unsupported_capability',
      message: `Model ${modelMeta.actualModelId} (${modality}) does not support video generation. Select a SUJITH video model: ${eligible}.`,
    };
  }

  if (
    request.requireAudioOrVoice &&
    !caps?.audioGen &&
    !caps?.voiceTts &&
    modality !== 'audio' &&
    modality !== 'voice'
  ) {
    const eligible = [
      ...getRegisteredModelsByModality('audio'),
      ...getRegisteredModelsByModality('voice'),
    ]
      .map((m) => m.actualModelId)
      .join(', ');
    return {
      ok: false,
      code: 400,
      status: 'unsupported_capability',
      message: `Model ${modelMeta.actualModelId} (${modality}) does not support audio or speech generation. Select: ${eligible}.`,
    };
  }

  if (request.requireStreaming && !(caps?.streaming ?? modality === 'text')) {
    return {
      ok: false,
      code: 400,
      status: 'unsupported_capability',
      message: `Model ${modelMeta.actualModelId} (${modality}) does not support streaming responses. Use non-streaming mode or its dedicated generation endpoint.`,
    };
  }

  if (request.hasImageAttachments && caps && !caps.vision && modality === 'text') {
    return {
      ok: false,
      code: 400,
      status: 'unsupported_capability',
      message: `Model ${modelMeta.actualModelId} does not support image attachments.`,
    };
  }

  return { ok: true };
}

export function getHealthProbeInternalTarget(): string {
  return SUJITH_PLATFORM_MODELS[0]?.actualModelId || 'SUJITH-1-ASTRA';
}
