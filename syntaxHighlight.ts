import React from 'react';

type TokenKind =
  | 'plain'
  | 'comment'
  | 'string'
  | 'keyword'
  | 'type'
  | 'number'
  | 'tag'
  | 'attr'
  | 'operator';

const COLOR_MAP: Record<TokenKind, string> = {
  plain: 'text-slate-100',
  comment: 'text-slate-500 italic',
  string: 'text-emerald-300',
  keyword: 'text-sky-400',
  type: 'text-amber-300',
  number: 'text-purple-300',
  tag: 'text-rose-400',
  attr: 'text-amber-200',
  operator: 'text-cyan-300',
};

const JS_TS_KEYWORDS = new Set([
  'import',
  'from',
  'export',
  'default',
  'const',
  'let',
  'var',
  'function',
  'return',
  'if',
  'else',
  'for',
  'while',
  'switch',
  'case',
  'break',
  'continue',
  'async',
  'await',
  'try',
  'catch',
  'finally',
  'throw',
  'new',
  'type',
  'interface',
  'extends',
  'implements',
  'true',
  'false',
  'null',
  'undefined',
  'void',
  'as',
  'typeof',
  'in',
  'of',
]);

const KOTLIN_JAVA_KEYWORDS = new Set([
  'package',
  'import',
  'class',
  'data',
  'sealed',
  'object',
  'interface',
  'fun',
  'val',
  'var',
  'override',
  'private',
  'public',
  'protected',
  'internal',
  'open',
  'abstract',
  'companion',
  'return',
  'if',
  'else',
  'when',
  'for',
  'while',
  'try',
  'catch',
  'finally',
  'throw',
  'new',
  'extends',
  'implements',
  'static',
  'final',
  'void',
  'true',
  'false',
  'null',
  'suspend',
  'remember',
  'mutableStateOf',
  'by',
]);

const GRADLE_KEYWORDS = new Set([
  'plugins',
  'id',
  'alias',
  'android',
  'defaultConfig',
  'buildTypes',
  'release',
  'debug',
  'dependencies',
  'implementation',
  'testImplementation',
  'androidTestImplementation',
  'ksp',
  'kapt',
  'pluginManagement',
  'dependencyResolutionManagement',
  'repositories',
  'google',
  'mavenCentral',
  'include',
  'rootProject',
  'namespace',
  'compileSdk',
  'minSdk',
  'targetSdk',
  'versionCode',
  'versionName',
  'true',
  'false',
]);

const BASH_PY_KEYWORDS = new Set([
  'def',
  'class',
  'import',
  'from',
  'return',
  'if',
  'elif',
  'else',
  'for',
  'while',
  'in',
  'with',
  'as',
  'try',
  'except',
  'True',
  'False',
  'None',
  'echo',
  'export',
  'fi',
  'then',
  'do',
  'done',
  'npm',
  'node',
  'gradle',
  'adb',
  'npx',
]);

function getKeywordsForLang(language: string): Set<string> {
  const l = language.toLowerCase();
  if (l === 'kotlin' || l === 'java') return KOTLIN_JAVA_KEYWORDS;
  if (l === 'groovy' || l === 'gradle') return GRADLE_KEYWORDS;
  if (l === 'python' || l === 'bash' || l === 'sh') return BASH_PY_KEYWORDS;
  return JS_TS_KEYWORDS;
}

function tokenizeLine(line: string, language: string): Array<{ kind: TokenKind; text: string }> {
  const lang = language.toLowerCase();
  const keywords = getKeywordsForLang(lang);
  const tokens: Array<{ kind: TokenKind; text: string }> = [];

  if (lang === 'xml' || lang === 'html' || lang === 'svg') {
    const regex = /(<!--[\s\S]*?-->)|(<\/?[A-Za-z0-9:_-]+)|(\s+[A-Za-z0-9:_-]+(?==))|("[^"]*"|'[^']*')|(\/?>)/g;
    let last = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(line)) !== null) {
      if (match.index > last) {
        tokens.push({ kind: 'plain', text: line.slice(last, match.index) });
      }
      if (match[1]) tokens.push({ kind: 'comment', text: match[1] });
      else if (match[2]) tokens.push({ kind: 'tag', text: match[2] });
      else if (match[3]) tokens.push({ kind: 'attr', text: match[3] });
      else if (match[4]) tokens.push({ kind: 'string', text: match[4] });
      else if (match[5]) tokens.push({ kind: 'tag', text: match[5] });
      last = regex.lastIndex;
    }
    if (last < line.length) tokens.push({ kind: 'plain', text: line.slice(last) });
    return tokens;
  }

  if (lang === 'json') {
    const regex = /("(?:\\.|[^"\\])*")(?=\s*:)|("(?:\\.|[^"\\])*")|\b(true|false|null)\b|\b(-?\d+(?:\.\d+)?)\b/g;
    let last = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(line)) !== null) {
      if (match.index > last) {
        tokens.push({ kind: 'plain', text: line.slice(last, match.index) });
      }
      if (match[1]) tokens.push({ kind: 'attr', text: match[1] });
      else if (match[2]) tokens.push({ kind: 'string', text: match[2] });
      else if (match[3]) tokens.push({ kind: 'keyword', text: match[3] });
      else if (match[4]) tokens.push({ kind: 'number', text: match[4] });
      last = regex.lastIndex;
    }
    if (last < line.length) tokens.push({ kind: 'plain', text: line.slice(last) });
    return tokens;
  }

  // Code languages: TS/JS/TSX/JSX/Kotlin/Java/Groovy/CSS/Python/Bash
  const commentPrefix = lang === 'python' || lang === 'bash' || lang === 'properties' || lang === 'yaml'
    ? '(#.*$)'
    : '(\\/\\/.*$|\\/\\*[\\s\\S]*?\\*\\/)';
  const masterRegex = new RegExp(
    `${commentPrefix}|("(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|\`(?:\\\\.|[^\`\\\\])*\`)|(@[A-Za-z_][A-Za-z0-9_]*)|\\b(\\d+(?:\\.\\d+)?[fFLu]?)\\b|\\b([A-Za-z_][A-Za-z0-9_]*)\\b`,
    'g'
  );

  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = masterRegex.exec(line)) !== null) {
    if (match.index > last) {
      tokens.push({ kind: 'plain', text: line.slice(last, match.index) });
    }
    if (match[1]) {
      tokens.push({ kind: 'comment', text: match[1] });
    } else if (match[2]) {
      tokens.push({ kind: 'string', text: match[2] });
    } else if (match[3]) {
      tokens.push({ kind: 'type', text: match[3] });
    } else if (match[4]) {
      tokens.push({ kind: 'number', text: match[4] });
    } else if (match[5]) {
      const word = match[5];
      if (keywords.has(word)) {
        tokens.push({ kind: 'keyword', text: word });
      } else if (/^[A-Z][A-Za-z0-9_]*$/.test(word)) {
        tokens.push({ kind: 'type', text: word });
      } else {
        tokens.push({ kind: 'plain', text: word });
      }
    }
    last = masterRegex.lastIndex;
  }

  if (last < line.length) {
    tokens.push({ kind: 'plain', text: line.slice(last) });
  }
  return tokens;
}

export function renderHighlightedLines(code: string, language: string): React.ReactNode[] {
  const lines = code.split('\n');
  return lines.map((line, lineIdx) => {
    const tokens = line.length > 0 ? tokenizeLine(line, language) : [{ kind: 'plain' as TokenKind, text: ' ' }];
    return React.createElement(
      'div',
      { key: lineIdx, className: 'min-h-[1.6em]' },
      tokens.map((tok, tokIdx) =>
        React.createElement(
          'span',
          { key: tokIdx, className: COLOR_MAP[tok.kind] },
          tok.text || ' '
        )
      )
    );
  });
}

export function formatCodeByLanguage(code: string, language: string): string {
  const lang = (language || '').toLowerCase();
  if (lang === 'json') {
    try {
      return JSON.stringify(JSON.parse(code), null, 2) + '\n';
    } catch {
      return code;
    }
  }

  if (lang === 'xml' || lang === 'html' || lang === 'svg') {
    const normalized = code.replace(/>\s*</g, '>\n<').trim();
    const rawLines = normalized.split(/\r?\n/);
    let depth = 0;
    const formatted: string[] = [];
    for (const raw of rawLines) {
      const line = raw.trim();
      if (!line) continue;
      if (/^<\/[^>]+>/.test(line)) {
        depth = Math.max(0, depth - 1);
      }
      formatted.push('  '.repeat(depth) + line);
      const opensTag =
        /^<[A-Za-z0-9:_-]+(?:\s[^>]*)?>$/.test(line) &&
        !/\/>$/.test(line) &&
        !/^<(!|meta|link|img|br|hr|input)/i.test(line) &&
        !/<\/[A-Za-z0-9:_-]+>$/.test(line);
      if (opensTag) {
        depth += 1;
      }
    }
    return formatted.join('\n') + '\n';
  }

  // Brace-indentation formatting for TS/JS/Kotlin/Java/Gradle/CSS
  const rawLines = code.split(/\r?\n/);
  let depth = 0;
  const out: string[] = [];
  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (!trimmed) {
      out.push('');
      continue;
    }
    const leadingClose = /^[}\])]/.test(trimmed);
    if (leadingClose) {
      depth = Math.max(0, depth - 1);
    }
    out.push('  '.repeat(depth) + trimmed);
    const openCount = (trimmed.match(/[{(\[]/g) || []).length;
    const closeCount = (trimmed.match(/[})\]]/g) || []).length - (leadingClose ? 1 : 0);
    depth = Math.max(0, depth + openCount - Math.max(0, closeCount));
  }
  return out.join('\n');
}
