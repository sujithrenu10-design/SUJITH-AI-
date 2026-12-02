import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  GitCompare,
  Play,
  Square,
  Trophy,
} from 'lucide-react';
import { ModelBrandLogo } from './BrandLogo';
import { MarkdownRenderer } from '../lib/markdown';
import type { ModelOption } from '../types';

interface ArenaViewProps {
  models: ModelOption[];
  initialPrompt?: string;
  customSystemInstruction?: string;
  onSelectWinnerForChat?: (modelId: string) => void;
  onBack: () => void;
}

interface ArenaPaneState {
  text: string;
  running: boolean;
  error: string | null;
  elapsedMs: number | null;
  totalTokens: number | null;
}

const INITIAL_PANE: ArenaPaneState = {
  text: '',
  running: false,
  error: null,
  elapsedMs: null,
  totalTokens: null,
};

export function ArenaView({
  models,
  initialPrompt = '',
  customSystemInstruction = '',
  onSelectWinnerForChat,
  onBack,
}: ArenaViewProps) {
  const textModels = useMemo(
    () => models.filter((m) => (m.modality || 'text') === 'text'),
    [models]
  );

  const [modelAId, setModelAId] = useState<string>(() => {
    return textModels[0]?.id || 'sujith-1-astra';
  });
  const [modelBId, setModelBId] = useState<string>(() => {
    const preferred = textModels.find((m) => m.id === 'sujith-c1-forge');
    return preferred?.id || textModels[1]?.id || textModels[0]?.id || 'sujith-c1-forge';
  });

  const [prompt, setPrompt] = useState(initialPrompt);
  const [paneA, setPaneA] = useState<ArenaPaneState>(INITIAL_PANE);
  const [paneB, setPaneB] = useState<ArenaPaneState>(INITIAL_PANE);
  const [vote, setVote] = useState<'A' | 'B' | 'tie' | null>(null);
  const [scores, setScores] = useState<{ a: number; b: number; tie: number }>({
    a: 0,
    b: 0,
    tie: 0,
  });
  const [copiedPane, setCopiedPane] = useState<'A' | 'B' | null>(null);

  const abortARef = useRef<AbortController | null>(null);
  const abortBRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (initialPrompt) {
      setPrompt(initialPrompt);
    }
  }, [initialPrompt]);

  useEffect(() => {
    return () => {
      abortARef.current?.abort();
      abortBRef.current?.abort();
    };
  }, []);

  const modelA = textModels.find((m) => m.id === modelAId) || textModels[0];
  const modelB = textModels.find((m) => m.id === modelBId) || textModels[1] || textModels[0];
  const isRunning = paneA.running || paneB.running;

  const streamSinglePane = async (
    targetModelId: string,
    userPrompt: string,
    controller: AbortController,
    setPane: React.Dispatch<React.SetStateAction<ArenaPaneState>>
  ) => {
    const startMs = Date.now();
    setPane({
      text: '',
      running: true,
      error: null,
      elapsedMs: null,
      totalTokens: null,
    });

    try {
      const resp = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          modelPreset: targetModelId,
          stream: true,
          customSystemInstruction,
          messages: [{ role: 'user', content: userPrompt }],
        }),
      });

      const contentType = resp.headers.get('content-type') || '';
      if (!resp.ok) {
        const errJson = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || `HTTP ${resp.status}`);
      }

      if (contentType.includes('application/json') || !resp.body) {
        const jsonRes = (await resp.json()) as {
          ok?: boolean;
          text?: string;
          error?: string;
          usage?: { totalTokens?: number };
        };
        if (jsonRes.ok === false || jsonRes.error) {
          throw new Error(jsonRes.error || 'Model request failed.');
        }
        setPane({
          text: jsonRes.text || '',
          running: false,
          error: null,
          elapsedMs: Date.now() - startMs,
          totalTokens: jsonRes.usage?.totalTokens ?? null,
        });
        return;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';
      let totalTokens: number | null = null;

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
            type: 'chunk' | 'done' | 'error';
            text?: string;
            error?: string;
            usage?: { totalTokens?: number };
          };

          if (payload.type === 'chunk' && payload.text) {
            accumulated += payload.text;
            setPane((prev) => ({
              ...prev,
              text: accumulated,
              elapsedMs: Date.now() - startMs,
            }));
          } else if (payload.type === 'done' && payload.usage?.totalTokens) {
            totalTokens = payload.usage.totalTokens;
          } else if (payload.type === 'error') {
            throw new Error(payload.error || 'Model stream failed.');
          }
        }
      }

      setPane({
        text: accumulated || 'No response returned.',
        running: false,
        error: null,
        elapsedMs: Date.now() - startMs,
        totalTokens,
      });
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') {
        setPane((prev) => ({
          ...prev,
          running: false,
          elapsedMs: Date.now() - startMs,
        }));
        return;
      }
      setPane((prev) => ({
        ...prev,
        running: false,
        error: err instanceof Error ? err.message : 'Request failed.',
        elapsedMs: Date.now() - startMs,
      }));
    }
  };

  const handleRunArena = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || isRunning || !modelA || !modelB) return;

    setVote(null);
    const ctrlA = new AbortController();
    const ctrlB = new AbortController();
    abortARef.current = ctrlA;
    abortBRef.current = ctrlB;

    await Promise.allSettled([
      streamSinglePane(modelA.id, trimmed, ctrlA, setPaneA),
      streamSinglePane(modelB.id, trimmed, ctrlB, setPaneB),
    ]);
  };

  const handleStopArena = () => {
    abortARef.current?.abort();
    abortBRef.current?.abort();
  };

  const handleVote = (choice: 'A' | 'B' | 'tie') => {
    if (vote !== null) return;
    setVote(choice);
    setScores((prev) => ({
      a: prev.a + (choice === 'A' ? 1 : 0),
      b: prev.b + (choice === 'B' ? 1 : 0),
      tie: prev.tie + (choice === 'tie' ? 1 : 0),
    }));
  };

  const handleCopy = async (side: 'A' | 'B', content: string) => {
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      setCopiedPane(side);
      window.setTimeout(() => setCopiedPane(null), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <main className="min-h-0 flex-1 overflow-y-auto px-4 py-5 pb-12 sm:px-6">
      <div className="mx-auto w-full max-w-6xl space-y-5">
        {/* Header Bar */}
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
                SUJITH Model Arena
              </h1>
              <p className="truncate text-xs text-slate-500">
                Side-by-side live comparison with latency &amp; token benchmarking
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 tabular-nums">
            <Trophy className="h-3.5 w-3.5 text-amber-500" />
            <span>
              A: {scores.a} · Ties: {scores.tie} · B: {scores.b}
            </span>
          </div>
        </div>

        {/* Prompt Input & Model Pair Selectors */}
        <form
          onSubmit={(e) => void handleRunArena(e)}
          className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Model A (Left)
              </label>
              <select
                value={modelA?.id || ''}
                onChange={(e) => setModelAId(e.target.value)}
                disabled={isRunning}
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono-code text-xs font-semibold text-slate-900"
              >
                {textModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} · {m.providerBadge}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Model B (Right)
              </label>
              <select
                value={modelB?.id || ''}
                onChange={(e) => setModelBId(e.target.value)}
                disabled={isRunning}
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono-code text-xs font-semibold text-slate-900"
              >
                {textModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} · {m.providerBadge}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Enter a coding, reasoning, or study prompt to benchmark both SUJITH models simultaneously..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-500">
              Both models stream concurrently via your connected SUJITH Gateway.
            </span>

            {isRunning ? (
              <button
                type="button"
                onClick={handleStopArena}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-900 px-5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span>Stop Both</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!prompt.trim()}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-blue-600 px-5 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Run Comparison</span>
              </button>
            )}
          </div>
        </form>

        {/* Side-by-Side Output Panes */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {[
            { side: 'A' as const, model: modelA, pane: paneA },
            { side: 'B' as const, model: modelB, pane: paneB },
          ].map(({ side, model, pane }) => (
            <section
              key={side}
              className={`flex min-h-[280px] flex-col rounded-2xl border bg-white shadow-2xs ${
                vote === side ? 'border-blue-500 ring-2 ring-blue-500/15' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <ModelBrandLogo style="sujith" className="h-5 w-5 shrink-0" />
                  <div className="min-w-0">
                    <p className="truncate font-mono-code text-xs font-bold text-slate-900">
                      {side}: {model?.label || 'SUJITH'}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {pane.running
                        ? 'Streaming...'
                        : pane.elapsedMs !== null
                        ? `${pane.elapsedMs} ms${
                            pane.totalTokens ? ` · ${pane.totalTokens} tokens` : ''
                          }`
                        : model?.providerBadge || 'Ready'}
                    </p>
                  </div>
                </div>

                {pane.text && (
                  <button
                    type="button"
                    onClick={() => void handleCopy(side, pane.text)}
                    aria-label={`Copy Model ${side} response`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    {copiedPane === side ? (
                      <Check className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </button>
                )}
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto p-4 text-sm">
                {pane.error ? (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800">
                    {pane.error}
                  </div>
                ) : pane.text ? (
                  <MarkdownRenderer content={pane.text} />
                ) : pane.running ? (
                  <p className="text-xs font-medium text-slate-500">Generating response...</p>
                ) : (
                  <div className="flex h-full min-h-[180px] flex-col items-center justify-center text-center text-slate-400">
                    <GitCompare className="h-7 w-7 text-slate-300" />
                    <p className="mt-2 text-xs">Run a prompt above to inspect Model {side} output</p>
                  </div>
                )}
              </div>

              {onSelectWinnerForChat && pane.text && !pane.running && model && (
                <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5">
                  <span className="text-[11px] text-slate-500">Switch main chat to {model.label}</span>
                  <button
                    type="button"
                    onClick={() => onSelectWinnerForChat(model.id)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-600 hover:bg-blue-50"
                  >
                    Use in Chat
                  </button>
                </div>
              )}
            </section>
          ))}
        </div>

        {/* Winner Voting Bar */}
        {(paneA.text || paneB.text) && !isRunning && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
            <span className="text-xs font-semibold text-slate-700">
              {vote
                ? `Recorded vote: ${
                    vote === 'tie' ? 'Tie' : vote === 'A' ? modelA?.label : modelB?.label
                  }`
                : 'Which SUJITH engine produced the better response?'}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={vote !== null}
                onClick={() => handleVote('A')}
                className={`h-9 rounded-xl px-3.5 text-xs font-semibold transition-colors ${
                  vote === 'A'
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50'
                }`}
              >
                Model A Better
              </button>
              <button
                type="button"
                disabled={vote !== null}
                onClick={() => handleVote('tie')}
                className={`h-9 rounded-xl px-3.5 text-xs font-semibold transition-colors ${
                  vote === 'tie'
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50'
                }`}
              >
                Tie
              </button>
              <button
                type="button"
                disabled={vote !== null}
                onClick={() => handleVote('B')}
                className={`h-9 rounded-xl px-3.5 text-xs font-semibold transition-colors ${
                  vote === 'B'
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50'
                }`}
              >
                Model B Better
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
