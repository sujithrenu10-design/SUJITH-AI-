import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  KeyRound,
  Play,
  Terminal,
} from 'lucide-react';
import type { GeneratedMedia, ModelOption } from '../types';

interface ApiPlaygroundViewProps {
  models: ModelOption[];
  onOpenApiKeysSettings: () => void;
  onBack: () => void;
}

type PlaygroundEndpoint = 'chat' | 'images' | 'models' | 'health';
type SnippetLang = 'curl' | 'typescript' | 'python';

export function ApiPlaygroundView({
  models,
  onOpenApiKeysSettings,
  onBack,
}: ApiPlaygroundViewProps) {
  const [endpoint, setEndpoint] = useState<PlaygroundEndpoint>('chat');
  const [modelLabel, setModelLabel] = useState<string>(
    models[0]?.actualModelId || 'SUJITH-1-ASTRA'
  );
  const [bearerKey, setBearerKey] = useState('');
  const [systemPrompt, setSystemPrompt] = useState('You are a concise SUJITH AI assistant.');
  const [prompt, setPrompt] = useState('Explain zero-trust API key verification in 3 bullet points.');
  const [stream, setStream] = useState(false);
  const [snippetLang, setSnippetLang] = useState<SnippetLang>('curl');
  const [copiedCode, setCopiedCode] = useState(false);

  const [running, setRunning] = useState(false);
  const [responseState, setResponseState] = useState<{
    status: number;
    latencyMs: number;
    body: string;
    media?: GeneratedMedia[];
  } | null>(null);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

  const handleEndpointChange = (next: PlaygroundEndpoint) => {
    setEndpoint(next);
    if (next === 'images') {
      const imgModel = models.find((m) => m.modality === 'image');
      if (imgModel) setModelLabel(imgModel.actualModelId);
    } else if (next === 'chat') {
      const textModel = models.find((m) => (m.modality || 'text') === 'text');
      if (textModel) setModelLabel(textModel.actualModelId);
    }
  };

  const snippets = useMemo(() => {
    const tokenDisplay = bearerKey.trim() || 'sk-sujith-YOUR_KEY';
    if (endpoint === 'health') {
      return {
        curl: `curl -sS "${origin}/api/health?probe=true"`,
        typescript: `const resp = await fetch("${origin}/api/health?probe=true");\nconst data = await resp.json();\nconsole.log(data);`,
        python: `import requests\n\nresp = requests.get("${origin}/api/health?probe=true")\nprint(resp.json())`,
      };
    }

    if (endpoint === 'models') {
      return {
        curl: `curl -sS "${origin}/api/v1/models" \\\n  -H "Authorization: Bearer ${tokenDisplay}"`,
        typescript: `const resp = await fetch("${origin}/api/v1/models", {\n  headers: { Authorization: "Bearer ${tokenDisplay}" },\n});\nconst data = await resp.json();\nconsole.log(data.data);`,
        python: `import requests\n\nresp = requests.get(\n    "${origin}/api/v1/models",\n    headers={"Authorization": "Bearer ${tokenDisplay}"},\n)\nprint(resp.json()["data"])`,
      };
    }

    if (endpoint === 'images') {
      const payload = JSON.stringify({ model: modelLabel, prompt }, null, 2);
      return {
        curl: `curl -X POST "${origin}/api/v1/images/generations" \\\n  -H "Authorization: Bearer ${tokenDisplay}" \\\n  -H "Content-Type: application/json" \\\n  -d '${payload}'`,
        typescript: `const resp = await fetch("${origin}/api/v1/images/generations", {\n  method: "POST",\n  headers: {\n    Authorization: "Bearer ${tokenDisplay}",\n    "Content-Type": "application/json",\n  },\n  body: JSON.stringify(${payload}),\n});\nconst data = await resp.json();\nconsole.log(data);`,
        python: `import requests\n\nresp = requests.post(\n    "${origin}/api/v1/images/generations",\n    headers={"Authorization": "Bearer ${tokenDisplay}"},\n    json=${payload},\n)\nprint(resp.json())`,
      };
    }

    const messages: Array<{ role: string; content: string }> = [];
    if (systemPrompt.trim()) {
      messages.push({ role: 'system', content: systemPrompt.trim() });
    }
    messages.push({ role: 'user', content: prompt });
    const chatPayload = JSON.stringify(
      { model: modelLabel, messages, stream },
      null,
      2
    );

    return {
      curl: `curl -X POST "${origin}/api/v1/chat/completions" \\\n  -H "Authorization: Bearer ${tokenDisplay}" \\\n  -H "Content-Type: application/json" \\\n  -d '${chatPayload}'`,
      typescript: `const resp = await fetch("${origin}/api/v1/chat/completions", {\n  method: "POST",\n  headers: {\n    Authorization: "Bearer ${tokenDisplay}",\n    "Content-Type": "application/json",\n  },\n  body: JSON.stringify(${chatPayload}),\n});\nconst data = await resp.json();\nconsole.log(data);`,
      python: `import requests\n\nresp = requests.post(\n    "${origin}/api/v1/chat/completions",\n    headers={"Authorization": "Bearer ${tokenDisplay}"},\n    json=${chatPayload.replace(/\btrue\b/g, 'True').replace(/\bfalse\b/g, 'False')},\n)\nprint(resp.json())`,
    };
  }, [bearerKey, endpoint, modelLabel, origin, prompt, stream, systemPrompt]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(snippets[snippetLang]);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      // ignore
    }
  };

  const handleRunRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setRunning(true);
    setResponseState(null);
    const startMs = Date.now();

    try {
      const headers: Record<string, string> = {};
      if (bearerKey.trim()) {
        headers.Authorization = `Bearer ${bearerKey.trim()}`;
      }

      let url = `${origin}/api/health?probe=true`;
      let init: RequestInit = { method: 'GET', headers };

      if (endpoint === 'models') {
        url = `${origin}/api/v1/models`;
      } else if (endpoint === 'images') {
        url = `${origin}/api/v1/images/generations`;
        headers['Content-Type'] = 'application/json';
        init = {
          method: 'POST',
          headers,
          body: JSON.stringify({ model: modelLabel, prompt }),
        };
      } else if (endpoint === 'chat') {
        url = `${origin}/api/v1/chat/completions`;
        headers['Content-Type'] = 'application/json';
        const messages: Array<{ role: string; content: string }> = [];
        if (systemPrompt.trim()) {
          messages.push({ role: 'system', content: systemPrompt.trim() });
        }
        messages.push({ role: 'user', content: prompt });
        init = {
          method: 'POST',
          headers,
          body: JSON.stringify({ model: modelLabel, messages, stream }),
        };
      }

      const resp = await fetch(url, init);
      const contentType = resp.headers.get('content-type') || '';

      if (contentType.includes('text/event-stream') && resp.body) {
        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let rawSse = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          rawSse += decoder.decode(value, { stream: true });
          setResponseState({
            status: resp.status,
            latencyMs: Date.now() - startMs,
            body: rawSse,
          });
        }
        return;
      }

      const text = await resp.text();
      let formatted = text;
      let media: GeneratedMedia[] | undefined;

      try {
        const parsed = JSON.parse(text) as {
          data?: Array<{ data_url?: string; mime_type?: string }>;
        };
        formatted = JSON.stringify(parsed, null, 2);
        if (endpoint === 'images' && Array.isArray(parsed.data)) {
          media = parsed.data
            .filter((d) => typeof d.data_url === 'string')
            .map((d) => ({
              kind: 'image' as const,
              mimeType: d.mime_type || 'image/png',
              dataUrl: d.data_url!,
            }));
        }
      } catch {
        // leave plain text
      }

      setResponseState({
        status: resp.status,
        latencyMs: Date.now() - startMs,
        body: formatted,
        media,
      });
    } catch (err: unknown) {
      setResponseState({
        status: 0,
        latencyMs: Date.now() - startMs,
        body: err instanceof Error ? err.message : 'Network request failed.',
      });
    } finally {
      setRunning(false);
    }
  };

  return (
    <main className="min-h-0 flex-1 overflow-y-auto px-4 py-5 pb-12 sm:px-6">
      <div className="mx-auto w-full max-w-5xl space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to Playground"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-2xs transition-colors hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold tracking-tight text-slate-900">
                SUJITH REST API Playground
              </h1>
              <p className="truncate text-xs text-slate-500">
                Inspect live endpoints, test sk-sujith bearer calls, and copy cURL / TypeScript / Python snippets
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenApiKeysSettings}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <KeyRound className="h-3.5 w-3.5 text-blue-600" />
            <span>Keys &amp; Gateway</span>
          </button>
        </div>

        {/* Request Builder + Code Snippet Grid */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <form
            onSubmit={(e) => void handleRunRequest(e)}
            className="space-y-3.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
          >
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <Terminal className="h-4 w-4 text-blue-600" />
              <span>Request Configuration</span>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                Endpoint
              </label>
              <select
                value={endpoint}
                onChange={(e) => handleEndpointChange(e.target.value as PlaygroundEndpoint)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono-code text-xs font-medium text-slate-900"
              >
                <option value="chat">POST /api/v1/chat/completions</option>
                <option value="images">POST /api/v1/images/generations</option>
                <option value="models">GET /api/v1/models</option>
                <option value="health">GET /api/health?probe=true</option>
              </select>
            </div>

            {endpoint !== 'health' && (
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Bearer Token (sk-sujith-...)
                </label>
                <input
                  type="password"
                  value={bearerKey}
                  onChange={(e) => setBearerKey(e.target.value)}
                  placeholder="Paste sk-sujith-... API key"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono-code text-xs text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
            )}

            {(endpoint === 'chat' || endpoint === 'images') && (
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  SUJITH Model
                </label>
                <select
                  value={modelLabel}
                  onChange={(e) => setModelLabel(e.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono-code text-xs font-medium text-slate-900"
                >
                  {models.map((m) => (
                    <option key={m.id} value={m.actualModelId}>
                      {m.actualModelId} ({m.modality || 'text'})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {endpoint === 'chat' && (
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  System Instruction (Optional)
                </label>
                <input
                  type="text"
                  value={systemPrompt}
                  onChange={(e) => setSystemPrompt(e.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900"
                />
              </div>
            )}

            {(endpoint === 'chat' || endpoint === 'images') && (
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Prompt
                </label>
                <textarea
                  rows={3}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-900"
                />
              </div>
            )}

            {endpoint === 'chat' && (
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={stream}
                  onChange={(e) => setStream(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Enable SSE Streaming (stream: true)</span>
              </label>
            )}

            <button
              type="submit"
              disabled={running}
              className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" />
              <span>{running ? 'Executing Request...' : 'Run Live Request'}</span>
            </button>
          </form>

          {/* Synchronized Code Snippet Viewer */}
          <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-1">
                {(['curl', 'typescript', 'python'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setSnippetLang(lang)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                      snippetLang === lang
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {lang === 'curl' ? 'cURL' : lang === 'typescript' ? 'TypeScript' : 'Python'}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => void handleCopyCode()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {copiedCode ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedCode ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <pre className="mt-3 min-h-[260px] flex-1 overflow-auto rounded-xl bg-slate-950 p-3.5 font-mono-code text-[11.5px] leading-relaxed text-slate-100">
              {snippets[snippetLang]}
            </pre>
          </div>
        </div>

        {/* Live Response Inspector */}
        {responseState && (
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <span
                  className={`rounded-md px-2 py-0.5 font-mono-code font-bold ${
                    responseState.status >= 200 && responseState.status < 300
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  HTTP {responseState.status || 'ERR'}
                </span>
                <span className="font-mono-code text-slate-500 tabular-nums">
                  {responseState.latencyMs} ms
                </span>
              </div>
            </div>

            {responseState.media && responseState.media.length > 0 && (
              <div className="flex flex-wrap gap-3">
                {responseState.media.map((m, idx) => (
                  <img
                    key={idx}
                    src={m.dataUrl}
                    alt="Generated media"
                    className="max-h-60 rounded-xl border border-slate-200 object-contain"
                  />
                ))}
              </div>
            )}

            <pre className="max-h-96 overflow-auto rounded-xl border border-slate-100 bg-slate-50 p-3.5 font-mono-code text-[11.5px] leading-relaxed text-slate-800">
              {responseState.body}
            </pre>
          </div>
        )}
      </div>
    </main>
  );
}
