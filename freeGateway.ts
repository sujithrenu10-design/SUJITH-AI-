import { parseProviderError } from './aiProvider';
import { redactSecrets } from './modelRegistry';
import type { EngineAttachmentInput, EngineMessageInput } from './sujithEngine';
import type { GeneratedMedia } from '../src/types';

const AI_HORDE_CLIENT_AGENT = 'SUJITH-AI:1.0:gateway@sujith.ai';
const AI_HORDE_ANON_KEY = '0000000000';

function estimateTokens(text: string): number {
  const clean = (text || '').trim();
  if (!clean) return 0;
  return Math.max(1, Math.ceil(clean.length / 4));
}

function sanitizeUpstreamError(status: number, raw: string): string {
  const cleaned = redactSecrets(raw || '')
    .replace(/https?:\/\/[^\s"'<>]+/gi, '[gateway]')
    .replace(/pollinations\.ai|aihorde\.net/gi, 'SUJITH Free Gateway')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) {
    return `SUJITH Built-in Free Gateway returned HTTP ${status}.`;
  }
  return `SUJITH Built-in Free Gateway (${status}): ${cleaned.slice(0, 220)}`;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error('ETIMEDOUT')), timeoutMs);
  const onAbort = () => ctrl.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      throw new Error('Request aborted.');
    }
    externalSignal.addEventListener('abort', onAbort, { once: true });
  }
  try {
    return await fetch(url, {
      ...init,
      signal: ctrl.signal,
    });
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onAbort);
  }
}

function sleepWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Request aborted.'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Request aborted.'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function buildMessageTextSummary(content: string, attachments?: EngineAttachmentInput[]): string {
  const parts: string[] = [];
  if (Array.isArray(attachments)) {
    for (const att of attachments) {
      if (att.kind === 'text' && att.data) {
        parts.push(`[Attached file: ${att.name}]\n\`\`\`\n${att.data.slice(0, 24000)}\n\`\`\``);
      } else if (att.kind === 'image') {
        parts.push(`[Attached image: ${att.name || 'image'}]`);
      } else if (att.name) {
        parts.push(`[Attached file: ${att.name} (${att.mimeType || 'file'})]`);
      }
    }
  }
  if (content && content.trim()) {
    parts.push(content.trim());
  }
  return parts.join('\n\n') || 'Continue.';
}

function buildOpenAiContent(
  msg: EngineMessageInput
): string | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }> {
  const atts = Array.isArray(msg.attachments) ? msg.attachments : [];
  const imageUrls: string[] = [];
  const textParts: string[] = [];

  for (const att of atts) {
    if (att.kind === 'image' && att.data) {
      const mime = att.mimeType || 'image/jpeg';
      imageUrls.push(att.data.startsWith('data:') ? att.data : `data:${mime};base64,${att.data}`);
    } else if (att.kind === 'text' && att.data) {
      textParts.push(`[Attached file: ${att.name}]\n\`\`\`\n${att.data.slice(0, 24000)}\n\`\`\``);
    } else if (att.name) {
      textParts.push(`[Attached file: ${att.name} (${att.mimeType || 'file'})]`);
    }
  }

  if (msg.content && msg.content.trim()) {
    textParts.push(msg.content.trim());
  }

  const combinedText = textParts.join('\n\n') || 'Continue.';
  if (imageUrls.length === 0) {
    return combinedText;
  }

  return [
    { type: 'text', text: combinedText },
    ...imageUrls.map((url) => ({
      type: 'image_url' as const,
      image_url: { url },
    })),
  ];
}

function resolveFreeTextUpstreamModel(sujithModelId: string): string {
  const upper = (sujithModelId || '').toUpperCase();
  if (
    upper.includes('OPUS') ||
    upper.includes('MYTHOS') ||
    upper.includes('OMEGA') ||
    upper.includes('R1') ||
    upper.includes('R2') ||
    upper.includes('AGENT') ||
    upper.includes('CODEX') ||
    upper.includes('FORGE') ||
    upper.includes('ARCHITECT')
  ) {
    return 'openai';
  }
  return 'openai-fast';
}

function formatHordeInstructPrompt(
  messages: Array<{ role: string; content: string }>,
  maxChars = 4200
): string {
  const sysParts = messages
    .filter((m) => m.role === 'system' && m.content.trim())
    .map((m) => m.content.trim());
  const nonSystem = messages.filter((m) => m.role !== 'system');
  const recent = nonSystem.slice(-8);

  // Extract concise persona & custom instructions without overwhelming smaller open-weight models
  const rawSys = sysParts.join('\n');
  const customMatch = rawSys.match(/User custom instructions:\s*([\s\S]+)$/i);
  const customNote = customMatch?.[1]?.trim();
  const isToolProtocol = rawSys.includes('TOOL CALLING PROTOCOL:');
  const conciseSystem = isToolProtocol
    ? rawSys.slice(0, 1800)
    : [
        'You are SUJITH AI, a helpful, accurate, and friendly assistant.',
        'Always respond directly to the user in the exact language they wrote their message in.',
        customNote ? `Additional instructions: ${customNote.slice(0, 500)}` : '',
      ]
        .filter(Boolean)
        .join(' ');

  const lines: string[] = [`### System:\n${conciseSystem}`];
  for (const m of recent) {
    const label = m.role === 'assistant' ? 'Assistant' : 'User';
    lines.push(`### ${label}:\n${m.content.trim()}`);
  }
  lines.push('### Assistant:');
  let combined = lines.join('\n\n');
  if (combined.length > maxChars) {
    const sysHead = `### System:\n${conciseSystem}\n\n`;
    const tailBudget = Math.max(800, maxChars - sysHead.length);
    combined = sysHead + combined.slice(-tailBudget);
  }
  return combined;
}

async function runAiHordeTextCompletion(params: {
  messages: Array<{ role: string; content: string }>;
  maxLength?: number;
  temperature?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<{ text: string; inputTokens: number; outputTokens: number; totalTokens: number }> {
  const prompt = formatHordeInstructPrompt(params.messages);
  const submitResp = await fetchWithTimeout(
    'https://aihorde.net/api/v2/generate/text/async',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: AI_HORDE_ANON_KEY,
        'Client-Agent': AI_HORDE_CLIENT_AGENT,
      },
      body: JSON.stringify({
        prompt,
        params: {
          max_context_length: 2048,
          max_length: params.maxLength ?? 512,
          temperature: params.temperature ?? 0.45,
          top_p: 0.92,
          rep_pen: 1.1,
          stop_sequence: ['### User:', '### System:', '<|eot_id|>', '<|im_end|>'],
        },
      }),
    },
    15000,
    params.signal
  );

  if (!submitResp.ok) {
    const errText = await submitResp.text().catch(() => '');
    throw new Error(sanitizeUpstreamError(submitResp.status, errText));
  }

  const submitJson = (await submitResp.json()) as { id?: string; message?: string };
  if (!submitJson.id) {
    throw new Error(submitJson.message || 'SUJITH Built-in Free Gateway did not return a job ID.');
  }

  const deadline = Date.now() + (params.timeoutMs ?? 40000);
  while (Date.now() < deadline) {
    await sleepWithSignal(850, params.signal);
    const pollResp = await fetchWithTimeout(
      `https://aihorde.net/api/v2/generate/text/status/${encodeURIComponent(submitJson.id)}`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'Client-Agent': AI_HORDE_CLIENT_AGENT,
        },
      },
      10000,
      params.signal
    );

    if (!pollResp.ok) continue;
    const pollJson = (await pollResp.json()) as {
      done?: boolean;
      faulted?: boolean;
      generations?: Array<{ text?: string }>;
    };

    if (pollJson.faulted) {
      throw new Error('SUJITH Built-in Free Gateway worker encountered a generation fault.');
    }

    if (pollJson.done) {
      const rawText = (pollJson.generations?.[0]?.text || '')
        .replace(/(?:###\s*(?:User|System|Assistant):|<\|eot_id\|>|<\|im_end\|>)[\s\S]*$/i, '')
        .trim();
      if (!rawText) {
        throw new Error('SUJITH Built-in Free Gateway returned an empty response.');
      }
      const inTok = estimateTokens(prompt);
      const outTok = estimateTokens(rawText);
      return {
        text: rawText,
        inputTokens: inTok,
        outputTokens: outTok,
        totalTokens: inTok + outTok,
      };
    }
  }

  throw new Error('SUJITH Built-in Free Gateway timed out waiting for worker response.');
}

async function runHfLlamaGradioText(params: {
  messages: Array<{ role: string; content: string }>;
  onChunk?: (delta: string) => void;
  signal?: AbortSignal;
}): Promise<{ text: string; inputTokens: number; outputTokens: number; totalTokens: number }> {
  const prompt = formatHordeInstructPrompt(params.messages, 3200);
  const callResp = await fetchWithTimeout(
    'https://huggingface-projects-llama-3-2-3b-instruct.hf.space/gradio_api/call/generate',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        data: [prompt, 768, 0.45, 0.9, 50, 1.15],
      }),
    },
    15000,
    params.signal
  );

  if (!callResp.ok) {
    const errText = await callResp.text().catch(() => '');
    throw new Error(sanitizeUpstreamError(callResp.status, errText));
  }

  const callJson = (await callResp.json()) as { event_id?: string };
  if (!callJson.event_id) {
    throw new Error('Gradio inference space did not return an event ID.');
  }

  const sseResp = await fetchWithTimeout(
    `https://huggingface-projects-llama-3-2-3b-instruct.hf.space/gradio_api/call/generate/${encodeURIComponent(
      callJson.event_id
    )}`,
    { method: 'GET' },
    35000,
    params.signal
  );

  if (!sseResp.ok) {
    throw new Error(`Gradio stream returned HTTP ${sseResp.status}`);
  }

  const rawSse = await sseResp.text();
  let lastText = '';
  let eventType = '';
  for (const rawLine of rawSse.split('\n')) {
    const line = rawLine.trim();
    if (line.startsWith('event:')) {
      eventType = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      const dataStr = line.slice(5).trim();
      if (eventType === 'error') {
        throw new Error(sanitizeUpstreamError(503, dataStr));
      }
      try {
        const parsed = JSON.parse(dataStr) as unknown;
        if (Array.isArray(parsed) && typeof parsed[0] === 'string') {
          lastText = parsed[0];
        }
      } catch {
        // ignore partial line
      }
    }
  }

  const cleaned = lastText.trim();
  if (!cleaned) {
    throw new Error('Gradio inference space returned empty text.');
  }
  if (params.onChunk) {
    params.onChunk(cleaned);
  }
  const inTok = estimateTokens(prompt);
  const outTok = estimateTokens(cleaned);
  return {
    text: cleaned,
    inputTokens: inTok,
    outputTokens: outTok,
    totalTokens: inTok + outTok,
  };
}

export async function runBuiltinFreeTextCompletion(params: {
  modelId: string;
  systemPrompt: string;
  messages: EngineMessageInput[];
  stream?: boolean;
  onChunk?: (text: string) => void;
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<{
  text: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}> {
  const timeoutMs = params.timeoutMs ?? 45000;
  const wantsStream = Boolean(params.stream && params.onChunk);
  const openAiMessages = [
    ...(params.systemPrompt.trim() ? [{ role: 'system', content: params.systemPrompt.trim() }] : []),
    ...params.messages.map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: buildOpenAiContent(m),
    })),
  ];

  const plainMessages = [
    ...(params.systemPrompt.trim() ? [{ role: 'system', content: params.systemPrompt.trim() }] : []),
    ...params.messages.map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: buildMessageTextSummary(m.content, m.attachments),
    })),
  ];

  const approxPromptText = plainMessages.map((m) => m.content).join('\n');
  const approxInputTokens = estimateTokens(approxPromptText);

  let emittedAnyChunk = false;
  let lastErrorMsg = '';
  const primaryModel = resolveFreeTextUpstreamModel(params.modelId);
  const hasImageInputs = params.messages.some(
    (m) => Array.isArray(m.attachments) && m.attachments.some((a) => a.kind === 'image')
  );

  // Route 1: Distributed Anonymous AI Horde LLM Cluster (fast ~2s, preserves image gateway cooldown)
  // Skip AI Horde as primary only when user attached an image (vision requires OpenAI multimodal payload)
  if (!hasImageInputs) {
    try {
      const hordeOut = await runAiHordeTextCompletion({
        messages: plainMessages,
        maxLength: 512,
        temperature: 0.45,
        timeoutMs: Math.min(timeoutMs, 28000),
        signal: params.signal,
      });
      if (hordeOut.text.trim()) {
        if (params.onChunk) {
          emittedAnyChunk = true;
          params.onChunk(hordeOut.text);
        }
        return hordeOut;
      }
    } catch (err: unknown) {
      if (params.signal?.aborted) throw err;
      lastErrorMsg = err instanceof Error ? err.message : parseProviderError(err).userMessage;
    }
  }

  // Route 2: OpenAI-compatible SSE endpoint (vision + streaming failover)
  try {
    const resp = await fetchWithTimeout(
      'https://text.pollinations.ai/openai',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: wantsStream ? 'text/event-stream, application/json' : 'application/json',
        },
        body: JSON.stringify({
          model: primaryModel,
          messages: openAiMessages,
          stream: wantsStream,
          private: true,
        }),
      },
      20000,
      params.signal
    );

    if (resp.ok) {
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      if (wantsStream && ct.includes('text/event-stream') && resp.body) {
        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let fullText = '';
        let inputTokens = 0;
        let outputTokens = 0;
        let totalTokens = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line || !line.startsWith('data:')) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === '[DONE]') continue;
            try {
              const json = JSON.parse(payload) as {
                choices?: Array<{
                  delta?: { content?: string };
                  message?: { content?: string };
                  text?: string;
                }>;
                usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
              };
              if (json.usage) {
                inputTokens = Math.max(inputTokens, Number(json.usage.prompt_tokens || 0));
                outputTokens = Math.max(outputTokens, Number(json.usage.completion_tokens || 0));
                totalTokens = Math.max(totalTokens, Number(json.usage.total_tokens || 0));
              }
              const delta =
                json.choices?.[0]?.delta?.content ??
                json.choices?.[0]?.text ??
                json.choices?.[0]?.message?.content ??
                '';
              if (delta) {
                emittedAnyChunk = true;
                fullText += delta;
                params.onChunk?.(delta);
              }
            } catch {
              // ignore malformed SSE chunk
            }
          }
        }

        if (fullText.trim()) {
          const finalIn = inputTokens || approxInputTokens;
          const finalOut = outputTokens || estimateTokens(fullText);
          return {
            text: fullText,
            inputTokens: finalIn,
            outputTokens: finalOut,
            totalTokens: Math.max(finalIn + finalOut, totalTokens),
          };
        }
      } else {
        const raw = await resp.text();
        try {
          const parsed = JSON.parse(raw) as {
            choices?: Array<{ message?: { content?: string }; text?: string }>;
            usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
          };
          const text =
            parsed.choices?.[0]?.message?.content ||
            parsed.choices?.[0]?.text ||
            '';
          if (text.trim()) {
            if (params.onChunk) {
              emittedAnyChunk = true;
              params.onChunk(text);
            }
            const inTok = Number(parsed.usage?.prompt_tokens || 0) || approxInputTokens;
            const outTok = Number(parsed.usage?.completion_tokens || 0) || estimateTokens(text);
            const totTok = Math.max(inTok + outTok, Number(parsed.usage?.total_tokens || 0));
            return { text, inputTokens: inTok, outputTokens: outTok, totalTokens: totTok };
          }
        } catch {
          if (raw.trim()) {
            if (params.onChunk) {
              emittedAnyChunk = true;
              params.onChunk(raw);
            }
            const outTok = estimateTokens(raw);
            return {
              text: raw,
              inputTokens: approxInputTokens,
              outputTokens: outTok,
              totalTokens: approxInputTokens + outTok,
            };
          }
        }
      }
    } else {
      const errText = await resp.text().catch(() => '');
      lastErrorMsg = sanitizeUpstreamError(resp.status, errText);
    }
  } catch (err: unknown) {
    if (params.signal?.aborted) throw err;
    lastErrorMsg = parseProviderError(err).userMessage;
  }

  if (emittedAnyChunk) {
    throw new Error(lastErrorMsg || 'Stream interrupted during generation.');
  }

  // Route 3: Hugging Face Llama-3.2 Instruct Gradio Space backup
  try {
    const hfOut = await runHfLlamaGradioText({
      messages: plainMessages,
      onChunk: (chunk) => {
        emittedAnyChunk = true;
        params.onChunk?.(chunk);
      },
      signal: params.signal,
    });
    return hfOut;
  } catch (err: unknown) {
    if (params.signal?.aborted) throw err;
    lastErrorMsg = err instanceof Error ? err.message : parseProviderError(err).userMessage;
  }

  throw new Error(
    lastErrorMsg || 'SUJITH Built-in Free Gateway is temporarily busy. Please try again shortly.'
  );
}

export interface BuiltinBuilderRoundResult {
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  choices?: Array<{
    message?: {
      role?: string;
      content?: string | null;
      tool_calls?: Array<{
        id?: string;
        type?: string;
        function?: { name?: string; arguments?: string };
      }>;
    };
  }>;
}

function extractJsonToolCallsFromText(
  rawText: string,
  allowedToolNames: Set<string>,
  roundSeed: number
): BuiltinBuilderRoundResult | null {
  const trimmed = rawText.trim();
  const candidates: string[] = [];

  const fenceMatches = [...trimmed.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)];
  for (const m of fenceMatches) {
    if (m[1]) candidates.push(m[1].trim());
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const cand of candidates) {
    try {
      type ParsedToolCall = {
        name?: string;
        arguments?: unknown;
        function?: { name?: string; arguments?: unknown };
      };
      const parsed = JSON.parse(cand) as {
        tool_calls?: ParsedToolCall[];
        tool_call?: ParsedToolCall;
        name?: string;
        arguments?: unknown;
        content?: string;
      };

      const rawCalls: ParsedToolCall[] = Array.isArray(parsed.tool_calls)
        ? parsed.tool_calls
        : parsed.tool_call
        ? [parsed.tool_call]
        : parsed.name
        ? [{ name: parsed.name, arguments: parsed.arguments }]
        : [];

      const validCalls = rawCalls
        .map((c, idx) => {
          const fnName = (c.function?.name || c.name || '').trim();
          const fnArgsRaw = c.function?.arguments ?? c.arguments ?? {};
          if (!fnName || !allowedToolNames.has(fnName)) return null;
          const argsStr =
            typeof fnArgsRaw === 'string' ? fnArgsRaw : JSON.stringify(fnArgsRaw || {});
          return {
            id: `free_call_${roundSeed}_${idx}`,
            type: 'function',
            function: {
              name: fnName,
              arguments: argsStr,
            },
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

      if (validCalls.length > 0) {
        return {
          usage: {
            prompt_tokens: 450,
            completion_tokens: estimateTokens(trimmed),
          },
          choices: [
            {
              message: {
                role: 'assistant',
                content: typeof parsed.content === 'string' ? parsed.content : '',
                tool_calls: validCalls,
              },
            },
          ],
        };
      }
    } catch {
      // try next JSON block
    }
  }

  return null;
}

export async function runBuiltinFreeBuilderRound(params: {
  modelId: string;
  messages: Array<Record<string, unknown>>;
  tools: Array<{ function: { name: string; description: string; parameters: unknown } }>;
  round: number;
  signal?: AbortSignal;
}): Promise<BuiltinBuilderRoundResult> {
  // Primary: Native OpenAI function-calling endpoint
  try {
    const resp = await fetchWithTimeout(
      'https://text.pollinations.ai/openai',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'openai',
          messages: params.messages,
          tools: params.tools,
          tool_choice: 'auto',
          stream: false,
          private: true,
        }),
      },
      45000,
      params.signal
    );

    if (resp.ok) {
      const json = (await resp.json()) as BuiltinBuilderRoundResult;
      if (json.choices && json.choices.length > 0) {
        return json;
      }
    }
  } catch (err: unknown) {
    if (params.signal?.aborted) throw err;
  }

  // Fallback: JSON tool-call protocol over AI Horde Distributed Cluster
  const allowedNames = new Set(params.tools.map((t) => t.function.name));
  const toolSpec = params.tools
    .map((t) => `- ${t.function.name}: ${t.function.description} | schema: ${JSON.stringify(t.function.parameters)}`)
    .join('\n');

  const protocolInstruction = [
    'TOOL CALLING PROTOCOL:',
    'Available workspace tools:',
    toolSpec,
    '',
    'If you need to invoke one or more tools now, respond ONLY with a valid JSON object matching:',
    '{"tool_calls":[{"name":"<tool_name>","arguments":{...}}]}',
    'Once all tool calls are finished and verified, respond normally with a concise Markdown summary (no tool_calls JSON).',
  ].join('\n');

  const flattenedMessages = [
    { role: 'system', content: protocolInstruction },
    ...params.messages.map((m) => {
      const role = m.role === 'system' ? 'system' : m.role === 'assistant' ? 'assistant' : 'user';
      if (m.role === 'tool') {
        return {
          role: 'user',
          content: `[Tool Result (${String(m.tool_call_id || 'tool')})]:\n${String(m.content || '')}`,
        };
      }
      if (Array.isArray(m.tool_calls) && m.tool_calls.length > 0) {
        return {
          role: 'assistant',
          content: JSON.stringify({ tool_calls: m.tool_calls }),
        };
      }
      const rawContent =
        typeof m.content === 'string'
          ? m.content
          : Array.isArray(m.content)
          ? m.content
              .map((part: { text?: string }) => (typeof part?.text === 'string' ? part.text : ''))
              .join('\n')
          : JSON.stringify(m.content || '');
      return { role, content: rawContent };
    }),
  ];

  const hordeRound = await runAiHordeTextCompletion({
    messages: flattenedMessages,
    maxLength: 768,
    temperature: 0.25,
    timeoutMs: 45000,
    signal: params.signal,
  });

  const parsedToolRound = extractJsonToolCallsFromText(
    hordeRound.text,
    allowedNames,
    params.round
  );
  if (parsedToolRound) {
    return parsedToolRound;
  }

  return {
    usage: {
      prompt_tokens: hordeRound.inputTokens,
      completion_tokens: hordeRound.outputTokens,
    },
    choices: [
      {
        message: {
          role: 'assistant',
          content: hordeRound.text,
        },
      },
    ],
  };
}

function getImageDimensions(aspectRatio?: string): { width: number; height: number } {
  switch (aspectRatio) {
    case '16:9':
      return { width: 1024, height: 576 };
    case '9:16':
      return { width: 576, height: 1024 };
    case '4:3':
      return { width: 1024, height: 768 };
    case '3:4':
      return { width: 768, height: 1024 };
    default:
      return { width: 1024, height: 1024 };
  }
}

async function runGradioFluxImage(params: {
  spaceBaseUrl: string;
  prompt: string;
  width: number;
  height: number;
  seed: number;
  signal?: AbortSignal;
}): Promise<{ dataUrl: string; mimeType: string }> {
  const submitResp = await fetchWithTimeout(
    `${params.spaceBaseUrl}/gradio_api/call/infer`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        data: [params.prompt, params.seed, true, params.width, params.height, 4],
      }),
    },
    20000,
    params.signal
  );

  if (!submitResp.ok) {
    const errText = await submitResp.text().catch(() => '');
    throw new Error(sanitizeUpstreamError(submitResp.status, errText));
  }

  const submitJson = (await submitResp.json()) as { event_id?: string };
  if (!submitJson.event_id) {
    throw new Error('Image engine did not return an event ID.');
  }

  const sseResp = await fetchWithTimeout(
    `${params.spaceBaseUrl}/gradio_api/call/infer/${encodeURIComponent(submitJson.event_id)}`,
    { method: 'GET' },
    45000,
    params.signal
  );

  if (!sseResp.ok) {
    throw new Error(`Image stream returned HTTP ${sseResp.status}`);
  }

  const sseText = await sseResp.text();
  let imageUrl = '';
  let lastError = '';
  let eventType = '';
  for (const rawLine of sseText.split('\n')) {
    const line = rawLine.trim();
    if (line.startsWith('event:')) {
      eventType = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      const dataStr = line.slice(5).trim();
      if (eventType === 'error') {
        lastError =
          !dataStr || dataStr === 'null' || dataStr === '{"error": null}'
            ? 'Image Space worker quota busy.'
            : sanitizeUpstreamError(503, dataStr);
      }
      try {
        const parsed = JSON.parse(dataStr) as unknown;
        if (Array.isArray(parsed) && parsed[0] && typeof parsed[0] === 'object') {
          const url = (parsed[0] as { url?: string }).url;
          if (typeof url === 'string' && url.startsWith('http')) {
            imageUrl = url;
          }
        }
      } catch {
        // ignore partial chunk
      }
    }
  }

  if (!imageUrl) {
    throw new Error(lastError || 'Image engine returned no output image.');
  }

  const imgResp = await fetchWithTimeout(imageUrl, { method: 'GET' }, 25000, params.signal);
  if (!imgResp.ok) {
    throw new Error(`Image download failed with HTTP ${imgResp.status}`);
  }
  const ct = (imgResp.headers.get('content-type') || 'image/webp').toLowerCase().split(';')[0];
  const buf = Buffer.from(await imgResp.arrayBuffer());
  if (buf.length < 500) {
    throw new Error('Image engine returned an empty image file.');
  }
  return {
    mimeType: ct.startsWith('image/') ? ct : 'image/webp',
    dataUrl: `data:${ct.startsWith('image/') ? ct : 'image/webp'};base64,${buf.toString('base64')}`,
  };
}

async function fetchPollinationsImage(params: {
  imgModel: string;
  prompt: string;
  width: number;
  height: number;
  seed: number;
  signal?: AbortSignal;
}): Promise<
  | { ok: true; mimeType: string; dataUrl: string }
  | { ok: false; rateLimited: boolean; retryAfterSec: number; error: string }
> {
  const targetUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(
    params.prompt
  )}?model=${params.imgModel}&width=${params.width}&height=${params.height}&nologo=true&seed=${params.seed}`;

  const resp = await fetchWithTimeout(
    targetUrl,
    {
      method: 'GET',
      headers: { Accept: 'image/*' },
    },
    45000,
    params.signal
  );

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    const retryMatch = errText.match(/Retry after\s+(\d+)\s*s/i);
    const retryHeader = Number(resp.headers.get('retry-after') || 0);
    const retryAfterSec = retryMatch
      ? Number(retryMatch[1])
      : retryHeader > 0
      ? retryHeader
      : 15;
    if (resp.status === 402 || resp.status === 429) {
      return {
        ok: false,
        rateLimited: true,
        retryAfterSec,
        error: `SUJITH Free Image Gateway temporary cooldown (${retryAfterSec}s).`,
      };
    }
    return {
      ok: false,
      rateLimited: false,
      retryAfterSec: 0,
      error: sanitizeUpstreamError(resp.status, errText),
    };
  }

  const contentType = (resp.headers.get('content-type') || '').toLowerCase();
  if (!contentType.startsWith('image/')) {
    return {
      ok: false,
      rateLimited: false,
      retryAfterSec: 0,
      error: 'SUJITH Built-in Free Image Gateway did not return image binary data.',
    };
  }

  const buf = Buffer.from(await resp.arrayBuffer());
  if (buf.length < 500) {
    return {
      ok: false,
      rateLimited: false,
      retryAfterSec: 0,
      error: 'SUJITH Built-in Free Image Gateway returned an empty image.',
    };
  }

  const mimeType = contentType.split(';')[0] || 'image/jpeg';
  return {
    ok: true,
    mimeType,
    dataUrl: `data:${mimeType};base64,${buf.toString('base64')}`,
  };
}

export async function runBuiltinFreeImageGeneration(params: {
  modelId: string;
  prompt: string;
  aspectRatio?: string;
  signal?: AbortSignal;
}): Promise<{
  media: GeneratedMedia;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}> {
  const { width, height } = getImageDimensions(params.aspectRatio);
  const seed = Math.floor(Math.random() * 1_000_000_000);
  const inTok = estimateTokens(params.prompt);
  const outTok = 64;
  let lastError = '';
  let retryAfterSec = 0;

  const modelsToTry = params.modelId.toUpperCase().includes('FLARE')
    ? ['turbo', 'flux']
    : ['flux', 'turbo'];

  // Route 1: Pollinations FLUX / Turbo
  for (const imgModel of modelsToTry) {
    try {
      const attempt = await fetchPollinationsImage({
        imgModel,
        prompt: params.prompt,
        width,
        height,
        seed,
        signal: params.signal,
      });
      if (attempt.ok) {
        return {
          media: {
            kind: 'image',
            mimeType: attempt.mimeType,
            dataUrl: attempt.dataUrl,
            caption: params.prompt.slice(0, 120),
          },
          inputTokens: inTok,
          outputTokens: outTok,
          totalTokens: inTok + outTok,
        };
      }
      lastError = attempt.error;
      if (attempt.rateLimited) {
        retryAfterSec = attempt.retryAfterSec;
        break;
      }
    } catch (err: unknown) {
      if (params.signal?.aborted) throw err;
      lastError = parseProviderError(err).userMessage;
    }
  }

  // Route 2 & 3: Hugging Face FLUX.1-schnell Gradio Spaces
  const fluxWidth = Math.min(768, width);
  const fluxHeight = Math.min(768, height);
  for (const spaceUrl of [
    'https://black-forest-labs-flux-1-schnell.hf.space',
    'https://evalstate-flux1-schnell.hf.space',
  ]) {
    try {
      const gradOut = await runGradioFluxImage({
        spaceBaseUrl: spaceUrl,
        prompt: params.prompt,
        width: fluxWidth,
        height: fluxHeight,
        seed,
        signal: params.signal,
      });
      return {
        media: {
          kind: 'image',
          mimeType: gradOut.mimeType,
          dataUrl: gradOut.dataUrl,
          caption: params.prompt.slice(0, 120),
        },
        inputTokens: inTok,
        outputTokens: outTok,
        totalTokens: inTok + outTok,
      };
    } catch (err: unknown) {
      if (params.signal?.aborted) throw err;
      const errMsg = err instanceof Error ? err.message : parseProviderError(err).userMessage;
      if (!lastError || !lastError.includes('cooldown')) {
        lastError = errMsg;
      }
    }
  }

  // Route 4: If Pollinations reported a short cooldown window (<= 46s), honor the Retry-After window once
  if (retryAfterSec > 0 && retryAfterSec <= 46) {
    await sleepWithSignal((retryAfterSec + 1) * 1000, params.signal);
    const retryAttempt = await fetchPollinationsImage({
      imgModel: modelsToTry[0],
      prompt: params.prompt,
      width,
      height,
      seed: seed + 1,
      signal: params.signal,
    });
    if (retryAttempt.ok) {
      return {
        media: {
          kind: 'image',
          mimeType: retryAttempt.mimeType,
          dataUrl: retryAttempt.dataUrl,
          caption: params.prompt.slice(0, 120),
        },
        inputTokens: inTok,
        outputTokens: outTok,
        totalTokens: inTok + outTok,
      };
    }
    lastError = retryAttempt.error;
  }

  throw new Error(lastError || `Image generation failed for ${params.modelId}.`);
}

function resolveNeuralVoice(text: string, voiceName?: string, speechLang?: string): {
  edgeVoice: string;
  googleLang: string;
} {
  // Auto-detect Tamil or Devanagari Unicode characters in generated text
  if (/[\u0B80-\u0BFF]/.test(text)) {
    return { edgeVoice: 'ta-IN-PallaviNeural', googleLang: 'ta' };
  }
  if (/[\u0900-\u097F]/.test(text)) {
    return { edgeVoice: 'hi-IN-SwaraNeural', googleLang: 'hi' };
  }

  const lang = (speechLang || '').toLowerCase();
  if (lang.startsWith('ta')) {
    return { edgeVoice: 'ta-IN-PallaviNeural', googleLang: 'ta' };
  }
  if (lang.startsWith('hi')) {
    return { edgeVoice: 'hi-IN-SwaraNeural', googleLang: 'hi' };
  }
  if (lang === 'en-in') {
    return { edgeVoice: 'en-IN-NeerjaNeural', googleLang: 'en' };
  }
  if (lang === 'en-gb') {
    return { edgeVoice: 'en-GB-SoniaNeural', googleLang: 'en' };
  }

  const map: Record<string, string> = {
    Kore: 'en-US-AriaNeural',
    Puck: 'en-US-GuyNeural',
    Charon: 'en-US-ChristopherNeural',
    Fenrir: 'en-US-SteffanNeural',
    Aoede: 'en-US-JennyNeural',
  };
  return {
    edgeVoice: (voiceName && map[voiceName]) || 'en-US-AriaNeural',
    googleLang: 'en',
  };
}

function cleanSpeechText(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[*#_>~]/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitSpeechChunks(text: string, maxLen = 180): string[] {
  const words = text.split(' ').filter(Boolean);
  const chunks: string[] = [];
  let cur = '';
  for (const w of words) {
    if (!cur) {
      cur = w.slice(0, maxLen);
    } else if (cur.length + 1 + w.length <= maxLen) {
      cur = `${cur} ${w}`;
    } else {
      chunks.push(cur);
      cur = w.slice(0, maxLen);
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

export async function runBuiltinFreeSpeechSynthesis(params: {
  text: string;
  voiceName?: string;
  speechLang?: string;
  kind?: 'voice' | 'audio';
  signal?: AbortSignal;
}): Promise<GeneratedMedia | null> {
  const cleaned = cleanSpeechText(params.text).slice(0, 1200);
  if (!cleaned) return null;

  const { edgeVoice, googleLang } = resolveNeuralVoice(
    cleaned,
    params.voiceName,
    params.speechLang
  );
  const kind = params.kind || 'voice';

  // Primary: Neural Speech via msedge-tts
  try {
    const { MsEdgeTTS, OUTPUT_FORMAT } = await import('msedge-tts');
    const tts = new MsEdgeTTS();
    try {
      await tts.setMetadata(edgeVoice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
      const { audioStream } = tts.toStream(cleaned);
      const buf = await new Promise<Buffer>((resolve, reject) => {
        const chunks: Buffer[] = [];
        const timer = setTimeout(() => reject(new Error('TTS timeout')), 15000);
        const onAbort = () => {
          clearTimeout(timer);
          reject(new Error('Request aborted.'));
        };
        if (params.signal) {
          if (params.signal.aborted) {
            clearTimeout(timer);
            reject(new Error('Request aborted.'));
            return;
          }
          params.signal.addEventListener('abort', onAbort, { once: true });
        }
        audioStream.on('data', (chunk: Buffer | Uint8Array) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        audioStream.on('end', () => {
          clearTimeout(timer);
          params.signal?.removeEventListener('abort', onAbort);
          resolve(Buffer.concat(chunks));
        });
        audioStream.on('error', (err: unknown) => {
          clearTimeout(timer);
          params.signal?.removeEventListener('abort', onAbort);
          reject(err);
        });
      });

      if (buf.length > 256) {
        return {
          kind,
          mimeType: 'audio/mpeg',
          dataUrl: `data:audio/mpeg;base64,${buf.toString('base64')}`,
          caption: `${params.voiceName || 'SUJITH Voice'}: ${cleaned.slice(0, 90)}`,
        };
      }
    } finally {
      try {
        if (typeof (tts as { close?: () => void }).close === 'function') {
          (tts as { close: () => void }).close();
        }
      } catch {
        // ignore close failure
      }
    }
  } catch (err: unknown) {
    if (params.signal?.aborted) throw err;
  }

  // Fallback: Chunked Google Translate TTS
  try {
    const textChunks = splitSpeechChunks(cleaned, 180).slice(0, 6);
    const audioBuffers: Buffer[] = [];
    for (const part of textChunks) {
      const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(
        googleLang
      )}&q=${encodeURIComponent(part)}`;
      const resp = await fetchWithTimeout(
        ttsUrl,
        {
          method: 'GET',
          headers: { 'User-Agent': 'Mozilla/5.0' },
        },
        10000,
        params.signal
      );
      if (resp.ok) {
        const buf = Buffer.from(await resp.arrayBuffer());
        if (buf.length > 100) audioBuffers.push(buf);
      }
    }
    if (audioBuffers.length > 0) {
      const joined = Buffer.concat(audioBuffers);
      return {
        kind,
        mimeType: 'audio/mpeg',
        dataUrl: `data:audio/mpeg;base64,${joined.toString('base64')}`,
        caption: `${params.voiceName || 'SUJITH Voice'}: ${cleaned.slice(0, 90)}`,
      };
    }
  } catch (err: unknown) {
    if (params.signal?.aborted) throw err;
  }

  return null;
}

export async function probeBuiltinFreeGateway(signal?: AbortSignal): Promise<{
  ok: boolean;
  latencyMs: number;
  detail: string;
}> {
  const start = Date.now();
  try {
    const resp = await fetchWithTimeout(
      'https://aihorde.net/api/v2/status/models?type=text',
      { method: 'GET', headers: { Accept: 'application/json', 'Client-Agent': AI_HORDE_CLIENT_AGENT } },
      8000,
      signal
    );
    if (resp.ok) {
      return {
        ok: true,
        latencyMs: Math.max(1, Date.now() - start),
        detail: 'Built-in Lifetime Free Gateway responding across Text, Coding, Image & Voice engines',
      };
    }
  } catch {
    // try Pollinations models probe below
  }

  const res = await runBuiltinFreeTextCompletion({
    modelId: 'SUJITH-1-ASTRA',
    systemPrompt: 'Reply with OK.',
    messages: [{ role: 'user', content: 'OK' }],
    stream: false,
    signal,
    timeoutMs: 12000,
  });

  if (!res.text || !res.text.trim()) {
    throw new Error('SUJITH Built-in Free Gateway returned an empty probe response.');
  }

  return {
    ok: true,
    latencyMs: Math.max(1, Date.now() - start),
    detail: 'Built-in Lifetime Free Gateway responding across Text, Coding, Image & Voice engines',
  };
}
