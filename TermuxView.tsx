import React, { useEffect, useRef, useState } from 'react';
import { CornerDownLeft, Square, Terminal as TerminalIcon, Trash2 } from 'lucide-react';
import type { BuildPlatform, EnvironmentCapabilities, ProjectFile } from '../types';

interface TermuxLine {
  id: string;
  kind: 'cmd' | 'out' | 'err' | 'meta';
  text: string;
}

interface TermuxViewProps {
  workspaceId?: string;
  platform?: BuildPlatform;
  capabilities?: EnvironmentCapabilities | null;
  projectFiles?: ProjectFile[];
  onRefreshFiles?: () => Promise<void>;
  onWorkspaceSynced?: () => Promise<void> | void;
  onAskAi?: (prompt: string) => void;
}

export function TermuxView({
  workspaceId = 'default-workspace',
  platform = 'website',
  capabilities = null,
  onRefreshFiles,
  onWorkspaceSynced,
  onAskAi,
}: TermuxViewProps) {
  const [lines, setLines] = useState<TermuxLine[]>([
    {
      id: 'init-1',
      kind: 'meta',
      text: `SUJITH AI Real Linux Shell · Workspace: ${workspaceId} (${platform === 'android' ? 'Android' : 'Website'})`,
    },
    {
      id: 'init-2',
      kind: 'meta',
      text:
        platform === 'android'
          ? 'Executes real bash commands inside your isolated android-app/ directory. Type "help" or run gradle/adb/ls.'
          : 'Executes real bash commands inside your isolated Website workspace directory. Type "help" or run npm/node/python3/git/ls.',
    },
  ]);
  const [cwdRel, setCwdRel] = useState<string>('.');
  const [input, setInput] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [runningSec, setRunningSec] = useState(0);
  const [lastExitCode, setLastExitCode] = useState<number | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const bottomRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setCwdRel('.');
  }, [platform, workspaceId]);

  useEffect(() => {
    if (!isRunning) {
      setRunningSec(0);
      return;
    }
    setRunningSec(0);
    const id = window.setInterval(() => setRunningSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isRunning]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [lines]);

  const append = (kind: TermuxLine['kind'], text: string) => {
    setLines((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, kind, text },
    ]);
  };

  const handleStopCommand = async () => {
    abortRef.current?.abort();
    await fetch(
      `/api/workspace/${encodeURIComponent(workspaceId)}/terminal/kill?platform=${encodeURIComponent(platform)}`,
      {
        method: 'POST',
      }
    ).catch(() => undefined);
    setIsRunning(false);
    append('err', '^C Process terminated');
  };

  const runCommand = async (raw: string) => {
    const cmdLine = raw.trim();
    if (!cmdLine || isRunning) return;

    const rootLabel = platform === 'android' ? '~/android-app' : '~/workspace';
    const promptDir = cwdRel === '.' ? rootLabel : `${rootLabel}/${cwdRel}`;
    append('cmd', `sujith@ide:${promptDir}$ ${cmdLine}`);
    setHistory((prev) => [cmdLine, ...prev.slice(0, 49)]);
    setHistoryIdx(-1);

    if (cmdLine === 'clear') {
      setLines([]);
      return;
    }

    if (cmdLine === 'help') {
      append(
        'out',
        [
          `Real Shell Commands (runs inside isolated ${platform} directory):`,
          '  ls -la / pwd / cd <dir>   Inspect & navigate workspace files',
          '  cat <file> / grep / find  Read & search files on disk',
          platform === 'android'
            ? '  gradle tasks / assembleDebug / adb devices  Android toolchain (when installed)'
            : '  npm install / npm run dev / npm run build   Manage website packages & builds',
          '  node -v / python3 / git   Run installed CLI runtimes',
          '  ai <prompt>               Ask the builder agent in Chat',
          '  clear                     Clear terminal buffer',
        ].join('\n')
      );
      return;
    }

    if (cmdLine.startsWith('ai ')) {
      const prompt = cmdLine.slice(3).trim();
      if (!prompt) {
        append('err', 'usage: ai <your engineering prompt>');
        return;
      }
      onAskAi?.(prompt);
      return;
    }

    setIsRunning(true);
    const controller = new AbortController();
    abortRef.current = controller;

    const streamLineId = `stream-${Date.now()}`;
    let streamedBuf = '';

    try {
      const resp = await fetch(
        `/api/workspace/${encodeURIComponent(workspaceId)}/terminal/stream?platform=${encodeURIComponent(platform)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({ command: cmdLine, platform }),
        }
      );

      if (!resp.ok || !resp.body) {
        const errJson = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || `Terminal HTTP error (${resp.status})`);
      }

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
          const line = evt.split('\n').find((l) => l.startsWith('data: '));
          if (!line) continue;
          const payload = JSON.parse(line.slice(6)) as {
            type: 'chunk' | 'done' | 'error';
            stream?: 'stdout' | 'stderr';
            text?: string;
            error?: string;
            result?: { exitCode: number | null; cwd: string; durationMs: number };
          };

          if (payload.type === 'chunk' && payload.text) {
            streamedBuf += payload.text;
            setLines((prev) => {
              const idx = prev.findIndex((l) => l.id === streamLineId);
              if (idx >= 0) {
                const copy = [...prev];
                copy[idx] = { ...copy[idx], text: streamedBuf };
                return copy;
              }
              return [
                ...prev,
                {
                  id: streamLineId,
                  kind: payload.stream === 'stderr' ? 'err' : 'out',
                  text: streamedBuf,
                },
              ];
            });
          } else if (payload.type === 'done' && payload.result) {
            setLastExitCode(payload.result.exitCode);
            setCwdRel(payload.result.cwd || '.');
            if (payload.result.exitCode !== 0) {
              append('err', `[exit code ${payload.result.exitCode ?? '?'} · ${payload.result.durationMs}ms]`);
            }
          } else if (payload.type === 'error') {
            append('err', payload.error || 'Command failed');
          }
        }
      }

      await Promise.all([onRefreshFiles?.(), onWorkspaceSynced?.()]);
    } catch (err: unknown) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        append('err', err instanceof Error ? err.message : 'Execution failed');
      }
    } finally {
      setIsRunning(false);
      abortRef.current = null;
    }
  };

  const quickCommands =
    platform === 'android'
      ? ['gradle tasks', 'gradle assembleDebug', 'gradle assembleRelease', 'gradle bundleRelease', 'adb devices', 'ls -la']
      : ['npm install', 'npm run dev', 'npm run build', 'npm run start', 'npx tsc --noEmit', 'ls -la'];

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#090D16] text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0F172A] px-3.5 py-2">
        <div className="flex items-center gap-2 text-xs">
          <TerminalIcon className="h-3.5 w-3.5 text-emerald-400" />
          <span className="font-mono-code font-semibold text-emerald-400">bash</span>
          <span className="text-slate-500">·</span>
          <span className="font-mono-code text-slate-400">
            {platform === 'android'
              ? cwdRel === '.'
                ? 'android-app/'
                : `android-app/${cwdRel}`
              : cwdRel === '.'
              ? 'workspace/'
              : `workspace/${cwdRel}`}
          </span>
          {isRunning && (
            <span className="rounded-md bg-blue-950/80 px-1.5 py-0.5 font-mono-code text-[11px] font-semibold text-blue-300 tabular-nums">
              running · {runningSec}s
            </span>
          )}
          {!isRunning && lastExitCode !== null && (
            <span
              className={`rounded-md px-1.5 py-0.5 font-mono-code text-[11px] font-semibold ${
                lastExitCode === 0
                  ? 'bg-emerald-950/80 text-emerald-300'
                  : 'bg-rose-950/80 text-rose-300'
              }`}
            >
              exit {lastExitCode}
            </span>
          )}
          {platform === 'android' && capabilities && (
            <span className="hidden rounded-md bg-slate-800 px-1.5 py-0.5 font-mono-code text-[10.5px] text-slate-300 sm:inline-block">
              SDK: {capabilities.androidSdk ? 'ready' : 'unavailable'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {isRunning && (
            <button
              type="button"
              onClick={() => void handleStopCommand()}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-rose-600/20 px-2.5 text-xs font-medium text-rose-300 hover:bg-rose-600/30"
            >
              <Square className="h-3 w-3 fill-current" />
              Kill
            </button>
          )}
          <button
            type="button"
            onClick={() => setLines([])}
            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
        </div>
      </div>

      {/* Quick real commands bar */}
      <div className="no-scrollbar flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-slate-800/80 bg-[#0B1220] px-3 py-1.5">
        {quickCommands.map((quickCmd) => (
          <button
            key={quickCmd}
            type="button"
            disabled={isRunning}
            onClick={() => void runCommand(quickCmd)}
            className="font-mono-code shrink-0 rounded-md border border-slate-700/80 bg-slate-800/70 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-700 disabled:opacity-50"
          >
            {quickCmd}
          </button>
        ))}
      </div>

      <div className="font-mono-code min-h-0 flex-1 space-y-1.5 overflow-y-auto p-4 text-[12.5px] leading-relaxed">
        {lines.map((line) => (
          <pre
            key={line.id}
            className={`whitespace-pre-wrap break-words ${
              line.kind === 'cmd'
                ? 'font-semibold text-sky-300'
                : line.kind === 'err'
                ? 'text-rose-400'
                : line.kind === 'meta'
                ? 'text-slate-400'
                : 'text-slate-200'
            }`}
          >
            {line.text}
          </pre>
        ))}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const toRun = input;
          setInput('');
          void runCommand(toRun);
        }}
        className="flex items-center gap-2 border-t border-slate-800 bg-[#0F172A] px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-2.5"
      >
        <span className="font-mono-code text-xs font-semibold text-emerald-400">$</span>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={isRunning}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' && history.length > 0) {
              e.preventDefault();
              const nextIdx = Math.min(historyIdx + 1, history.length - 1);
              setHistoryIdx(nextIdx);
              setInput(history[nextIdx]);
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              if (historyIdx <= 0) {
                setHistoryIdx(-1);
                setInput('');
              } else {
                const nextIdx = historyIdx - 1;
                setHistoryIdx(nextIdx);
                setInput(history[nextIdx]);
              }
            }
          }}
          placeholder={
            isRunning
              ? 'Running command...'
              : platform === 'android'
              ? 'Run bash command (gradle tasks, adb devices, ls -la)...'
              : 'Run bash command (ls -la, npm install, npm run build)...'
          }
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="font-mono-code h-11 flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={isRunning || !input.trim()}
          aria-label="Run command"
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40"
        >
          <CornerDownLeft className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}

