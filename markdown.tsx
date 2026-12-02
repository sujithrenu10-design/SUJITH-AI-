import React, { useState } from 'react';
import { Check, Copy, Play } from 'lucide-react';

interface CodeBlockProps {
  language: string;
  code: string;
  onRunInBuild?: (code: string, language: string) => void;
}

function CodeBlock({ language, code, onRunInBuild }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const langLower = language.toLowerCase();
  const canPreview =
    Boolean(onRunInBuild) &&
    ['html', 'htm', 'svg', 'css', 'js', 'javascript'].includes(langLower);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard fallback
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-2xl border border-slate-200 bg-[#0F172A] text-slate-100 dark:border-slate-700">
      <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/90 px-3.5 py-2 text-xs text-slate-300">
        <span className="font-mono-code font-medium tracking-wide text-slate-300">
          {language || 'code'}
        </span>
        <div className="flex items-center gap-1.5">
          {canPreview && onRunInBuild && (
            <button
              type="button"
              onClick={() => onRunInBuild(code, langLower)}
              className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-blue-600/20 px-2.5 py-1 text-xs font-medium text-blue-300 transition-colors hover:bg-blue-600/35"
            >
              <Play className="h-3 w-3" />
              Preview
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy
              </>
            )}
          </button>
        </div>
      </div>
      <pre className="font-mono-code overflow-x-auto p-3.5 text-[13px] leading-[1.55] text-slate-100">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const regex =
    /(\*\*[^*]+\*\*|`[^`]+`|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(
        <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-slate-900 dark:text-white">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(
        <code
          key={`${keyPrefix}-c-${idx}`}
          className="font-mono-code rounded-md bg-slate-100 px-1.5 py-0.5 text-[13px] text-slate-800 dark:bg-slate-800 dark:text-slate-200"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('[') && match[2] && match[3]) {
      tokens.push(
        <a
          key={`${keyPrefix}-a-${idx}`}
          href={match[3]}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-blue-600 underline decoration-blue-600/35 underline-offset-2 hover:text-blue-700 dark:text-blue-400"
        >
          {match[2]}
        </a>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      tokens.push(
        <em key={`${keyPrefix}-i-${idx}`} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = regex.lastIndex;
    idx += 1;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

interface MarkdownRendererProps {
  content: string;
  onRunInBuild?: (code: string, language: string) => void;
}

export function MarkdownRenderer({ content, onRunInBuild }: MarkdownRendererProps) {
  if (!content) return null;

  const segments: Array<
    { type: 'text'; value: string } | { type: 'code'; language: string; value: string }
  > = [];

  const fenceRegex = /```([A-Za-z0-9_+-]*)\n([\s\S]*?)```/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(content)) !== null) {
    if (match.index > lastIdx) {
      segments.push({ type: 'text', value: content.slice(lastIdx, match.index) });
    }
    segments.push({
      type: 'code',
      language: match[1] || 'text',
      value: match[2].replace(/\n$/, ''),
    });
    lastIdx = fenceRegex.lastIndex;
  }

  if (lastIdx < content.length) {
    const remaining = content.slice(lastIdx);
    // Handle an unclosed code fence gracefully during live streaming
    const openFence = remaining.match(/^([\s\S]*?)```([A-Za-z0-9_+-]*)\n([\s\S]*)$/);
    if (openFence) {
      if (openFence[1]) {
        segments.push({ type: 'text', value: openFence[1] });
      }
      segments.push({
        type: 'code',
        language: openFence[2] || 'text',
        value: openFence[3],
      });
    } else {
      segments.push({ type: 'text', value: remaining });
    }
  }

  return (
    <div className="space-y-2.5 text-[15px] leading-[1.65] text-slate-800 dark:text-slate-200">
      {segments.map((seg, segIdx) => {
        if (seg.type === 'code') {
          return (
            <CodeBlock
              key={`seg-${segIdx}`}
              language={seg.language}
              code={seg.value}
              onRunInBuild={onRunInBuild}
            />
          );
        }

        const lines = seg.value.split('\n');
        const blocks: React.ReactNode[] = [];
        let i = 0;

        while (i < lines.length) {
          const line = lines[i];
          const trimmed = line.trim();

          if (!trimmed) {
            i += 1;
            continue;
          }

          if (trimmed.startsWith('### ')) {
            blocks.push(
              <h3
                key={`b-${segIdx}-${i}`}
                className="pt-1 text-[16px] font-bold text-slate-900 dark:text-white"
              >
                {renderInline(trimmed.slice(4), `h3-${segIdx}-${i}`)}
              </h3>
            );
            i += 1;
            continue;
          }

          if (trimmed.startsWith('## ')) {
            blocks.push(
              <h2
                key={`b-${segIdx}-${i}`}
                className="pt-1.5 text-[18px] font-bold text-slate-900 dark:text-white"
              >
                {renderInline(trimmed.slice(3), `h2-${segIdx}-${i}`)}
              </h2>
            );
            i += 1;
            continue;
          }

          if (trimmed.startsWith('# ')) {
            blocks.push(
              <h1
                key={`b-${segIdx}-${i}`}
                className="pt-1.5 text-[20px] font-extrabold text-slate-900 dark:text-white"
              >
                {renderInline(trimmed.slice(2), `h1-${segIdx}-${i}`)}
              </h1>
            );
            i += 1;
            continue;
          }

          if (trimmed.startsWith('> ')) {
            const quoteLines: string[] = [];
            while (i < lines.length && lines[i].trim().startsWith('> ')) {
              quoteLines.push(lines[i].trim().slice(2));
              i += 1;
            }
            blocks.push(
              <blockquote
                key={`b-${segIdx}-${i}`}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[14px] text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300"
              >
                {renderInline(quoteLines.join(' '), `q-${segIdx}-${i}`)}
              </blockquote>
            );
            continue;
          }

          if (/^[-*•]\s+/.test(trimmed)) {
            const items: string[] = [];
            while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
              items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
              i += 1;
            }
            blocks.push(
              <ul key={`b-${segIdx}-${i}`} className="list-disc space-y-1 pl-5">
                {items.map((item, liIdx) => (
                  <li key={liIdx}>{renderInline(item, `ul-${segIdx}-${i}-${liIdx}`)}</li>
                ))}
              </ul>
            );
            continue;
          }

          if (/^\d+\.\s+/.test(trimmed)) {
            const items: string[] = [];
            while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
              items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
              i += 1;
            }
            blocks.push(
              <ol key={`b-${segIdx}-${i}`} className="list-decimal space-y-1 pl-5">
                {items.map((item, liIdx) => (
                  <li key={liIdx}>{renderInline(item, `ol-${segIdx}-${i}-${liIdx}`)}</li>
                ))}
              </ol>
            );
            continue;
          }

          const paraLines: string[] = [line];
          i += 1;
          while (
            i < lines.length &&
            lines[i].trim() !== '' &&
            !lines[i].trim().startsWith('#') &&
            !lines[i].trim().startsWith('> ') &&
            !/^[-*•]\s+/.test(lines[i].trim()) &&
            !/^\d+\.\s+/.test(lines[i].trim())
          ) {
            paraLines.push(lines[i]);
            i += 1;
          }

          blocks.push(
            <p key={`b-${segIdx}-${i}`} className="whitespace-pre-wrap break-words">
              {renderInline(paraLines.join('\n'), `p-${segIdx}-${i}`)}
            </p>
          );
        }

        return <React.Fragment key={`seg-${segIdx}`}>{blocks}</React.Fragment>;
      })}
    </div>
  );
}
