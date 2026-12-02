import { spawn } from 'child_process';
import type { ChildProcess } from 'child_process';
import * as esbuild from 'esbuild';
import fs from 'fs';
import http from 'http';
import JSZip from 'jszip';
import net from 'net';
import path from 'path';
import type { Request, Response } from 'express';
import type {
  BuildPlatform,
  BuildRequirement,
  CheckCriterionScore,
  CompilerErrorMarker,
  EnvironmentCapabilities,
  PublishResult,
  WorkspaceArtifactEntry,
  WorkspaceFileEntry,
  WorkspaceServerStatus,
  WorkspaceSummary,
  WorkspaceVerificationReport,
} from '../src/types';

export const WORKSPACE_ROOT = path.resolve(process.cwd(), '.sujith-workspaces');
const SNAPSHOTS_DIR_NAME = '.snapshots';
const META_FILE_NAME = '.sujith-meta.json';
const ANDROID_SUBDIR_NAME = 'android-app';

interface WorkspaceMeta {
  id: string;
  title: string;
  description?: string;
  source?: 'by-you' | 'github' | 'gallery';
  platform: BuildPlatform;
  cwdRel: string;
  cwdRelAndroid?: string;
  requirements: BuildRequirement[];
  lastVerification: WorkspaceVerificationReport | null;
  lastVerificationAndroid?: WorkspaceVerificationReport | null;
  chatMessages?: unknown[];
  commandHistory: Array<{
    command: string;
    exitCode: number | null;
    cwd: string;
    platform?: BuildPlatform;
    timestamp: number;
  }>;
  errorRepaired?: boolean;
  createdAt: number;
  updatedAt: number;
}

interface ManagedServer {
  mode: 'dev-server' | 'static-http';
  port: number;
  pid: number | null;
  process?: ChildProcess;
  httpServer?: http.Server;
  startedAt: number;
  logs: string[];
  error: string | null;
}

const activeServers = new Map<string, ManagedServer>();
const activeTerminalProcs = new Map<string, ChildProcess>();

let cachedEnvCaps: EnvironmentCapabilities | null = null;
let cachedEnvCheckedAt = 0;

function ensureRootDir(): void {
  if (!fs.existsSync(WORKSPACE_ROOT)) {
    fs.mkdirSync(WORKSPACE_ROOT, { recursive: true });
  }
}

export function normalizePlatform(raw?: string | null): BuildPlatform {
  return raw === 'android' ? 'android' : 'website';
}

export function sanitizeProjectId(rawId: string): string {
  const cleaned = String(rawId || 'default-project')
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 64);
  return cleaned || 'default-project';
}

export function getWorkspaceDir(projectId: string): string {
  ensureRootDir();
  const safeId = sanitizeProjectId(projectId);
  const dir = path.resolve(WORKSPACE_ROOT, safeId);
  if (!dir.startsWith(WORKSPACE_ROOT + path.sep)) {
    throw new Error('Invalid workspace identifier.');
  }
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

/**
 * Resolves the platform-isolated root directory inside a project workspace:
 * - WebsiteBuildEngine: `<workspaceDir>/` (keeps existing web workspaces 100% compatible; excludes `android-app/`)
 * - AndroidBuildEngine: `<workspaceDir>/android-app/` (unless legacy Android-only files already live at root with no web files)
 */
export function resolvePlatformRoot(projectId: string, platform: BuildPlatform = 'website'): string {
  const baseDir = getWorkspaceDir(projectId);
  if (platform === 'website') {
    return baseDir;
  }

  const androidDir = path.join(baseDir, ANDROID_SUBDIR_NAME);
  if (!fs.existsSync(androidDir)) {
    // Check for legacy root-level Android-only workspace without web files
    const hasWebAtRoot =
      fs.existsSync(path.join(baseDir, 'package.json')) ||
      fs.existsSync(path.join(baseDir, 'index.html'));
    const hasLegacyAndroidAtRoot =
      !hasWebAtRoot &&
      (fs.existsSync(path.join(baseDir, 'settings.gradle.kts')) ||
        fs.existsSync(path.join(baseDir, 'settings.gradle')) ||
        fs.existsSync(path.join(baseDir, 'app', 'src', 'main', 'AndroidManifest.xml')));
    if (hasLegacyAndroidAtRoot) {
      return baseDir;
    }
    fs.mkdirSync(androidDir, { recursive: true });
  }
  return androidDir;
}

export function resolveSafeWorkspacePath(
  projectId: string,
  relPath: string,
  platform: BuildPlatform = 'website'
): {
  workspaceDir: string;
  fullPath: string;
  normalizedRel: string;
} {
  const workspaceDir = resolvePlatformRoot(projectId, platform);
  const cleanedRel = String(relPath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .trim();

  if (!cleanedRel || cleanedRel === '.') {
    return { workspaceDir, fullPath: workspaceDir, normalizedRel: '.' };
  }

  const segments = cleanedRel.split('/').filter(Boolean);
  if (
    segments.some(
      (s) =>
        s === '..' ||
        s === '.' ||
        s === SNAPSHOTS_DIR_NAME ||
        s === META_FILE_NAME ||
        (platform === 'website' && segments[0] === ANDROID_SUBDIR_NAME)
    )
  ) {
    throw new Error(`Unsafe or restricted path rejected: ${relPath}`);
  }

  const fullPath = path.resolve(workspaceDir, ...segments);
  if (fullPath !== workspaceDir && !fullPath.startsWith(workspaceDir + path.sep)) {
    throw new Error(`Path escapes workspace boundary: ${relPath}`);
  }

  return {
    workspaceDir,
    fullPath,
    normalizedRel: segments.join('/'),
  };
}

export function detectLanguage(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase().slice(1);
  const map: Record<string, string> = {
    ts: 'typescript',
    tsx: 'tsx',
    js: 'javascript',
    jsx: 'jsx',
    mjs: 'javascript',
    cjs: 'javascript',
    html: 'html',
    htm: 'html',
    css: 'css',
    scss: 'scss',
    json: 'json',
    md: 'markdown',
    kt: 'kotlin',
    kts: 'kotlin',
    java: 'java',
    xml: 'xml',
    gradle: 'groovy',
    properties: 'properties',
    pro: 'proguard',
    py: 'python',
    sh: 'bash',
    txt: 'text',
    svg: 'svg',
    yml: 'yaml',
    yaml: 'yaml',
  };
  return map[ext] || ext || 'text';
}

function loadWorkspaceMeta(projectId: string): WorkspaceMeta {
  const dir = getWorkspaceDir(projectId);
  const metaPath = path.join(dir, META_FILE_NAME);
  if (fs.existsSync(metaPath)) {
    try {
      const raw = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as Partial<WorkspaceMeta>;
      return {
        id: sanitizeProjectId(projectId),
        title: raw.title || 'Build ai chat',
        description: raw.description,
        source: raw.source || 'by-you',
        platform: normalizePlatform(raw.platform),
        cwdRel: raw.cwdRel || '.',
        cwdRelAndroid: raw.cwdRelAndroid || '.',
        requirements: Array.isArray(raw.requirements) ? raw.requirements : [],
        lastVerification: raw.lastVerification || null,
        lastVerificationAndroid: raw.lastVerificationAndroid || null,
        chatMessages: Array.isArray(raw.chatMessages) ? raw.chatMessages : [],
        commandHistory: Array.isArray(raw.commandHistory) ? raw.commandHistory : [],
        errorRepaired: Boolean(raw.errorRepaired),
        createdAt: raw.createdAt || Date.now(),
        updatedAt: raw.updatedAt || Date.now(),
      };
    } catch {
      // recreate clean meta
    }
  }
  const fresh: WorkspaceMeta = {
    id: sanitizeProjectId(projectId),
    title: 'Build ai chat',
    source: 'by-you',
    platform: 'website',
    cwdRel: '.',
    cwdRelAndroid: '.',
    requirements: [],
    lastVerification: null,
    lastVerificationAndroid: null,
    chatMessages: [],
    commandHistory: [],
    errorRepaired: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  saveWorkspaceMeta(projectId, fresh);
  return fresh;
}

function saveWorkspaceMeta(projectId: string, meta: WorkspaceMeta): void {
  const dir = getWorkspaceDir(projectId);
  const metaPath = path.join(dir, META_FILE_NAME);
  meta.updatedAt = Date.now();
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), 'utf8');
}

export function getWorkspaceState(projectId: string, requestedPlatform?: BuildPlatform): {
  id: string;
  title: string;
  description?: string;
  source: 'by-you' | 'github' | 'gallery';
  platform: BuildPlatform;
  cwdRel: string;
  files: WorkspaceFileEntry[];
  requirements: BuildRequirement[];
  lastVerification: WorkspaceVerificationReport | null;
  chatMessages: unknown[];
  serverStatus: WorkspaceServerStatus;
  hasUndoSnapshot: boolean;
  artifacts: WorkspaceArtifactEntry[];
  createdAt: number;
  updatedAt: number;
} {
  const meta = loadWorkspaceMeta(projectId);
  const effectivePlatform = requestedPlatform || meta.platform || 'website';
  const files = listWorkspaceFiles(projectId, effectivePlatform);
  const serverStatus = getWorkspaceServerStatus(projectId);
  const snapshotRoot = path.join(
    getWorkspaceDir(projectId),
    SNAPSHOTS_DIR_NAME,
    effectivePlatform
  );
  const legacySnapshotRoot = path.join(getWorkspaceDir(projectId), SNAPSHOTS_DIR_NAME);
  const hasUndoSnapshot =
    (fs.existsSync(snapshotRoot) && fs.readdirSync(snapshotRoot).length > 0) ||
    (effectivePlatform === 'website' &&
      fs.existsSync(legacySnapshotRoot) &&
      fs.readdirSync(legacySnapshotRoot).some((x) => /^\d+$/.test(x)));

  const lastVerification =
    effectivePlatform === 'android'
      ? meta.lastVerificationAndroid || null
      : meta.lastVerification || null;

  return {
    id: meta.id,
    title: meta.title,
    description: meta.description,
    source: meta.source || 'by-you',
    platform: effectivePlatform,
    cwdRel: effectivePlatform === 'android' ? meta.cwdRelAndroid || '.' : meta.cwdRel || '.',
    files,
    requirements: meta.requirements,
    lastVerification,
    chatMessages: meta.chatMessages || [],
    serverStatus,
    hasUndoSnapshot,
    artifacts: listPlatformArtifacts(projectId, effectivePlatform),
    createdAt: meta.createdAt,
    updatedAt: meta.updatedAt,
  };
}

export function listAllWorkspaces(): WorkspaceSummary[] {
  ensureRootDir();
  const dirs = fs.readdirSync(WORKSPACE_ROOT, { withFileTypes: true });
  const summaries: WorkspaceSummary[] = [];

  for (const d of dirs) {
    if (!d.isDirectory()) continue;
    const id = d.name;
    if (id.startsWith('e2e-') || id.startsWith('bench-')) continue;

    const metaPath = path.join(WORKSPACE_ROOT, id, META_FILE_NAME);
    let meta: WorkspaceMeta | null = null;
    if (fs.existsSync(metaPath)) {
      try {
        meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as WorkspaceMeta;
      } catch {
        meta = null;
      }
    }

    const webFiles = listWorkspaceFiles(id, 'website');
    const androidFiles = listWorkspaceFiles(id, 'android');
    const activePlatform = normalizePlatform(meta?.platform);
    const primaryFiles = activePlatform === 'android' && androidFiles.length > 0 ? androidFiles : webFiles.length > 0 ? webFiles : androidFiles;
    const totalFilesCount = webFiles.length + androidFiles.length;

    const hasChat = Array.isArray(meta?.chatMessages) && meta.chatMessages.length > 0;
    if (totalFilesCount === 0 && !hasChat) {
      continue;
    }

    const stat = fs.statSync(path.join(WORKSPACE_ROOT, id));
    const title = meta?.title && meta.title !== 'Build ai chat' ? meta.title : id;
    const nonDistFiles = primaryFiles.filter((f) => !f.path.startsWith('dist/'));
    const previewList = (nonDistFiles.length > 0 ? nonDistFiles : primaryFiles)
      .slice(0, 4)
      .map((f) => f.path);

    const hasPkg = webFiles.some((f) => f.path === 'package.json');
    const hasNext = webFiles.some(
      (f) => f.path.startsWith('next.config.') || f.path.startsWith('app/layout.')
    );
    const hasAndroid = androidFiles.some(
      (f) =>
        f.path.endsWith('.kt') ||
        f.path.endsWith('.java') ||
        f.path.endsWith('AndroidManifest.xml')
    );

    const projectType: WorkspaceSummary['projectType'] =
      totalFilesCount === 0
        ? 'empty'
        : activePlatform === 'android' || (hasAndroid && webFiles.length === 0)
        ? 'android-native'
        : hasNext
        ? 'nextjs'
        : hasPkg
        ? 'node-vite'
        : 'static-web';

    const autoDescription =
      meta?.description ||
      (totalFilesCount > 0
        ? `${totalFilesCount} file${totalFilesCount === 1 ? '' : 's'} · ${previewList.join(', ')}`
        : 'Workspace prompt history');

    const lastVer =
      activePlatform === 'android' ? meta?.lastVerificationAndroid : meta?.lastVerification;

    summaries.push({
      id,
      title,
      description: autoDescription,
      source: meta?.source || 'by-you',
      platform: activePlatform,
      filesCount: totalFilesCount,
      filesPreview: previewList,
      projectType,
      score: lastVer?.totalScore ?? null,
      overallPassed: lastVer?.overallPassed ?? null,
      serverRunning: getWorkspaceServerStatus(id).running,
      createdAt: meta?.createdAt || stat.birthtimeMs || stat.ctimeMs,
      updatedAt: meta?.updatedAt || stat.mtimeMs,
    });
  }

  summaries.sort((a, b) => b.updatedAt - a.updatedAt);
  return summaries;
}

export function deleteWorkspace(projectId: string): boolean {
  const safeId = sanitizeProjectId(projectId);
  stopWorkspaceServer(safeId);
  const dir = path.resolve(WORKSPACE_ROOT, safeId);
  if (!dir.startsWith(WORKSPACE_ROOT + path.sep)) {
    throw new Error('Invalid workspace path');
  }
  if (!fs.existsSync(dir)) return false;
  fs.rmSync(dir, { recursive: true, force: true });
  return !fs.existsSync(dir);
}

export function updateWorkspaceMetaFields(
  projectId: string,
  patch: Partial<
    Pick<
      WorkspaceMeta,
      | 'title'
      | 'description'
      | 'source'
      | 'platform'
      | 'requirements'
      | 'lastVerification'
      | 'lastVerificationAndroid'
      | 'chatMessages'
      | 'errorRepaired'
      | 'cwdRel'
      | 'cwdRelAndroid'
    >
  >
): WorkspaceMeta {
  const meta = loadWorkspaceMeta(projectId);
  const updated: WorkspaceMeta = { ...meta, ...patch };
  saveWorkspaceMeta(projectId, updated);
  return updated;
}

export function listWorkspaceFiles(
  projectId: string,
  platform: BuildPlatform = 'website'
): WorkspaceFileEntry[] {
  const root = resolvePlatformRoot(projectId, platform);
  if (!fs.existsSync(root)) return [];
  const entries: WorkspaceFileEntry[] = [];

  const walk = (dir: string, relPrefix: string) => {
    const items = fs.readdirSync(dir, { withFileTypes: true });
    items.sort((a, b) => a.name.localeCompare(b.name));
    for (const item of items) {
      if (
        item.name === 'node_modules' ||
        item.name === '.git' ||
        item.name === '.gradle' ||
        item.name === SNAPSHOTS_DIR_NAME ||
        item.name === META_FILE_NAME ||
        (platform === 'website' && !relPrefix && item.name === ANDROID_SUBDIR_NAME)
      ) {
        continue;
      }
      const full = path.join(dir, item.name);
      const rel = relPrefix ? `${relPrefix}/${item.name}` : item.name;
      if (item.isDirectory()) {
        walk(full, rel);
      } else if (item.isFile()) {
        const stat = fs.statSync(full);
        entries.push({
          path: rel,
          size: stat.size,
          language: detectLanguage(rel),
          updatedAt: stat.mtimeMs,
        });
      }
    }
  };

  walk(root, '');
  return entries;
}

export function listPlatformArtifacts(
  projectId: string,
  platform: BuildPlatform = 'website'
): WorkspaceArtifactEntry[] {
  const root = resolvePlatformRoot(projectId, platform);
  if (!fs.existsSync(root)) return [];
  const artifacts: WorkspaceArtifactEntry[] = [];

  if (platform === 'android') {
    const outputsDir = path.join(root, 'app', 'build', 'outputs');
    if (fs.existsSync(outputsDir)) {
      const scan = (dir: string) => {
        for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, item.name);
          if (item.isDirectory()) {
            scan(full);
          } else if (item.isFile()) {
            const lower = item.name.toLowerCase();
            if (lower.endsWith('.apk') || lower.endsWith('.aab')) {
              const stat = fs.statSync(full);
              artifacts.push({
                name: item.name,
                path: path.relative(root, full).replace(/\\/g, '/'),
                kind: lower.endsWith('.apk') ? 'apk' : 'aab',
                size: stat.size,
              });
            }
          }
        }
      };
      scan(outputsDir);
    }
  } else {
    const distDir = path.join(root, 'dist');
    const nextDir = path.join(root, '.next');
    const targetDir = fs.existsSync(distDir) ? distDir : fs.existsSync(nextDir) ? nextDir : null;
    if (targetDir) {
      const scan = (dir: string) => {
        for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, item.name);
          if (item.isDirectory()) {
            if (artifacts.length < 30) scan(full);
          } else if (item.isFile()) {
            const stat = fs.statSync(full);
            artifacts.push({
              name: item.name,
              path: path.relative(root, full).replace(/\\/g, '/'),
              kind: 'web-dist',
              size: stat.size,
            });
            if (artifacts.length >= 30) return;
          }
        }
      };
      scan(targetDir);
    }
  }
  return artifacts;
}

export function readArtifactFile(
  projectId: string,
  relPath: string,
  platform: BuildPlatform = 'website'
): { fullPath: string; fileName: string } {
  const { fullPath } = resolveSafeWorkspacePath(projectId, relPath, platform);
  if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
    throw new Error(`Build artifact not found: ${relPath}`);
  }
  return { fullPath, fileName: path.basename(fullPath) };
}

export function readWorkspaceFile(
  projectId: string,
  relPath: string,
  platform: BuildPlatform = 'website'
): { exists: boolean; path: string; content: string; size: number; language: string } {
  const { fullPath, normalizedRel } = resolveSafeWorkspacePath(projectId, relPath, platform);
  if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    return {
      exists: false,
      path: normalizedRel,
      content: '',
      size: 0,
      language: detectLanguage(normalizedRel),
    };
  }
  const content = fs.readFileSync(fullPath, 'utf8');
  return {
    exists: true,
    path: normalizedRel,
    content,
    size: Buffer.byteLength(content, 'utf8'),
    language: detectLanguage(normalizedRel),
  };
}

export function writeWorkspaceFile(
  projectId: string,
  relPath: string,
  content: string,
  platform: BuildPlatform = 'website'
): {
  path: string;
  size: number;
  bytesWritten: number;
  verified: boolean;
  language: string;
} {
  const { fullPath, normalizedRel } = resolveSafeWorkspacePath(projectId, relPath, platform);
  if (normalizedRel === '.') {
    throw new Error('Cannot overwrite workspace root as a file.');
  }
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, 'utf8');

  const verifyStat = fs.statSync(fullPath);
  const readBack = fs.readFileSync(fullPath, 'utf8');
  const verified = readBack === content;
  if (verified) {
    const meta = loadWorkspaceMeta(projectId);
    meta.platform = platform;
    saveWorkspaceMeta(projectId, meta);
  }

  return {
    path: normalizedRel,
    size: verifyStat.size,
    bytesWritten: verifyStat.size,
    verified,
    language: detectLanguage(normalizedRel),
  };
}

export function editWorkspaceFile(
  projectId: string,
  relPath: string,
  searchText: string,
  replaceText: string,
  platform: BuildPlatform = 'website'
): { path: string; bytesWritten: number; verified: boolean } {
  const existing = readWorkspaceFile(projectId, relPath, platform);
  if (!existing.exists) {
    throw new Error(`File not found on disk: ${relPath}`);
  }
  if (!searchText || !existing.content.includes(searchText)) {
    throw new Error(`Target snippet not found in ${relPath}. Read the file first to get exact lines.`);
  }
  const updated = existing.content.replace(searchText, replaceText);
  const res = writeWorkspaceFile(projectId, relPath, updated, platform);
  return {
    path: res.path,
    bytesWritten: res.bytesWritten,
    verified: res.verified,
  };
}

export function appendWorkspaceFile(
  projectId: string,
  relPath: string,
  content: string,
  platform: BuildPlatform = 'website'
) {
  const existing = readWorkspaceFile(projectId, relPath, platform);
  return writeWorkspaceFile(projectId, relPath, existing.content + content, platform);
}

export function createWorkspaceFolder(
  projectId: string,
  relPath: string,
  platform: BuildPlatform = 'website'
): { path: string; created: boolean } {
  const { fullPath, normalizedRel } = resolveSafeWorkspacePath(projectId, relPath, platform);
  fs.mkdirSync(fullPath, { recursive: true });
  return { path: normalizedRel, created: fs.existsSync(fullPath) };
}

export function renameWorkspaceEntry(
  projectId: string,
  fromRel: string,
  toRel: string,
  platform: BuildPlatform = 'website'
): { from: string; to: string } {
  const src = resolveSafeWorkspacePath(projectId, fromRel, platform);
  const dest = resolveSafeWorkspacePath(projectId, toRel, platform);
  if (!fs.existsSync(src.fullPath)) {
    throw new Error(`Source not found: ${fromRel}`);
  }
  if (fs.existsSync(dest.fullPath)) {
    throw new Error(`Destination already exists: ${toRel}`);
  }
  fs.mkdirSync(path.dirname(dest.fullPath), { recursive: true });
  fs.renameSync(src.fullPath, dest.fullPath);
  return { from: src.normalizedRel, to: dest.normalizedRel };
}

export function deleteWorkspaceEntry(
  projectId: string,
  relPath: string,
  platform: BuildPlatform = 'website'
): { path: string; deleted: boolean } {
  const { fullPath, normalizedRel } = resolveSafeWorkspacePath(projectId, relPath, platform);
  if (normalizedRel === '.') {
    throw new Error('Cannot delete workspace root.');
  }
  if (!fs.existsSync(fullPath)) {
    return { path: normalizedRel, deleted: false };
  }
  fs.rmSync(fullPath, { recursive: true, force: true });
  return { path: normalizedRel, deleted: !fs.existsSync(fullPath) };
}

export function searchWorkspaceFiles(
  projectId: string,
  query: string,
  platform: BuildPlatform = 'website'
): Array<{ path: string; line: number; preview: string }> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const files = listWorkspaceFiles(projectId, platform);
  const matches: Array<{ path: string; line: number; preview: string }> = [];
  for (const f of files) {
    if (f.size > 512_000) continue;
    const content = readWorkspaceFile(projectId, f.path, platform).content;
    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      if (lines[i].toLowerCase().includes(q)) {
        matches.push({
          path: f.path,
          line: i + 1,
          preview: lines[i].trim().slice(0, 140),
        });
        if (matches.length >= 100) return matches;
      }
    }
  }
  return matches;
}

export function saveWorkspaceSnapshot(
  projectId: string,
  platform: BuildPlatform = 'website'
): { saved: boolean; fileCount: number } {
  const root = resolvePlatformRoot(projectId, platform);
  const baseDir = getWorkspaceDir(projectId);
  const files = listWorkspaceFiles(projectId, platform);
  if (files.length === 0) return { saved: false, fileCount: 0 };

  const snapPlatformDir = path.join(baseDir, SNAPSHOTS_DIR_NAME, platform);
  const snapRoot = path.join(snapPlatformDir, String(Date.now()));
  fs.mkdirSync(snapRoot, { recursive: true });
  for (const f of files) {
    const src = path.join(root, f.path);
    const dst = path.join(snapRoot, f.path);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }

  const snaps = fs.readdirSync(snapPlatformDir).sort();
  while (snaps.length > 5) {
    const oldest = snaps.shift()!;
    fs.rmSync(path.join(snapPlatformDir, oldest), { recursive: true, force: true });
  }

  return { saved: true, fileCount: files.length };
}

export function undoWorkspaceBuild(
  projectId: string,
  platform: BuildPlatform = 'website'
): { restored: boolean; fileCount: number } {
  const root = resolvePlatformRoot(projectId, platform);
  const baseDir = getWorkspaceDir(projectId);
  const snapPlatformDir = path.join(baseDir, SNAPSHOTS_DIR_NAME, platform);
  const fallbackLegacyDir = path.join(baseDir, SNAPSHOTS_DIR_NAME);

  let targetSnapDir: string | null = null;
  if (fs.existsSync(snapPlatformDir)) {
    const snaps = fs.readdirSync(snapPlatformDir).sort();
    const latest = snaps.pop();
    if (latest) targetSnapDir = path.join(snapPlatformDir, latest);
  } else if (platform === 'website' && fs.existsSync(fallbackLegacyDir)) {
    const legacy = fs.readdirSync(fallbackLegacyDir).filter((x) => /^\d+$/.test(x)).sort();
    const latest = legacy.pop();
    if (latest) targetSnapDir = path.join(fallbackLegacyDir, latest);
  }

  if (!targetSnapDir || !fs.existsSync(targetSnapDir)) {
    return { restored: false, fileCount: 0 };
  }

  for (const entry of fs.readdirSync(root)) {
    if (
      entry === SNAPSHOTS_DIR_NAME ||
      entry === META_FILE_NAME ||
      entry === 'node_modules' ||
      (platform === 'website' && entry === ANDROID_SUBDIR_NAME)
    ) {
      continue;
    }
    fs.rmSync(path.join(root, entry), { recursive: true, force: true });
  }

  let count = 0;
  const copyRecursive = (src: string, dst: string) => {
    for (const item of fs.readdirSync(src, { withFileTypes: true })) {
      const s = path.join(src, item.name);
      const d = path.join(dst, item.name);
      if (item.isDirectory()) {
        fs.mkdirSync(d, { recursive: true });
        copyRecursive(s, d);
      } else {
        fs.mkdirSync(path.dirname(d), { recursive: true });
        fs.copyFileSync(s, d);
        count += 1;
      }
    }
  };

  copyRecursive(targetSnapDir, root);
  fs.rmSync(targetSnapDir, { recursive: true, force: true });

  return { restored: true, fileCount: count };
}

export function resetWorkspace(projectId: string, platform?: BuildPlatform): void {
  stopWorkspaceServer(projectId);
  if (!platform) {
    const dir = getWorkspaceDir(projectId);
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    getWorkspaceDir(projectId);
    loadWorkspaceMeta(projectId);
    return;
  }

  const root = resolvePlatformRoot(projectId, platform);
  for (const entry of fs.readdirSync(root)) {
    if (
      entry === META_FILE_NAME ||
      entry === SNAPSHOTS_DIR_NAME ||
      (platform === 'website' && entry === ANDROID_SUBDIR_NAME)
    ) {
      continue;
    }
    fs.rmSync(path.join(root, entry), { recursive: true, force: true });
  }
  updateWorkspaceMetaFields(projectId, {
    ...(platform === 'android' ? { lastVerificationAndroid: null, cwdRelAndroid: '.' } : { lastVerification: null, cwdRel: '.' }),
  });
}

export function exportWorkspaceBundle(
  projectId: string,
  platform: BuildPlatform = 'website'
): {
  projectId: string;
  platform: BuildPlatform;
  title: string;
  exportedAt: string;
  files: Array<{ path: string; language: string; content: string }>;
  standaloneHtml: string | null;
} {
  const meta = loadWorkspaceMeta(projectId);
  const entries = listWorkspaceFiles(projectId, platform);
  const files = entries
    .filter((e) => e.size < 1_000_000)
    .map((e) => ({
      path: e.path,
      language: e.language,
      content: readWorkspaceFile(projectId, e.path, platform).content,
    }));

  const html =
    platform === 'website'
      ? files.find((f) => f.path === 'index.html' || f.path === 'dist/index.html')
      : undefined;

  return {
    projectId: meta.id,
    platform,
    title: meta.title,
    exportedAt: new Date().toISOString(),
    files,
    standaloneHtml: html ? html.content : null,
  };
}

export async function exportWorkspaceZipBuffer(
  projectId: string,
  platform: BuildPlatform = 'website'
): Promise<{ filename: string; buffer: Buffer; fileCount: number }> {
  const meta = loadWorkspaceMeta(projectId);
  const root = resolvePlatformRoot(projectId, platform);
  const entries = listWorkspaceFiles(projectId, platform);
  const zip = new JSZip();

  let added = 0;
  for (const f of entries) {
    if (f.size > 10_000_000) continue;
    const fullPath = path.join(root, f.path);
    if (!fs.existsSync(fullPath)) continue;
    zip.file(f.path, fs.readFileSync(fullPath));
    added += 1;
  }

  const slug = (meta.title || meta.id || 'sujith-project')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'sujith-project';
  const suffix = platform === 'android' ? '-android-source.zip' : '-website-source.zip';
  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  return { filename: `${slug}${suffix}`, buffer, fileCount: added };
}

function getSanitizedChildEnv(extra?: Record<string, string>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.SUJITH_API_KEY;
  delete env.SUJITH_SECRET_KEY;
  delete env.OPENAI_API_KEY;
  delete env.ANTHROPIC_API_KEY;
  delete env.DEEPSEEK_API_KEY;
  delete env.CUSTOM_MODEL_API_KEY;
  env.FORCE_COLOR = '0';
  env.NO_COLOR = '1';
  if (extra) {
    Object.assign(env, extra);
  }
  return env;
}

function validateShellCommand(command: string): void {
  const trimmed = command.trim();
  if (!trimmed) {
    throw new Error('Command cannot be empty.');
  }
  const blockedPatterns = [
    /rm\s+(-[a-zA-Z]*r[a-zA-Z]*\s+|-[a-zA-Z]*f[a-zA-Z]*\s+)*\//i,
    /\/app\/applet\/(src|server|package\.json)/i,
    /\/proc\/.*environ/i,
    /SUJITH_API_KEY|SUJITH_SECRET_KEY/i,
    /\b(mkfs|fdisk|shutdown|reboot|halt|poweroff|iptables)\b/i,
    /\.\.\/\.\.\//,
  ];
  for (const pat of blockedPatterns) {
    if (pat.test(trimmed)) {
      throw new Error(`Command blocked by workspace sandbox policy: ${trimmed}`);
    }
  }
}

export interface CommandExecResult {
  command: string;
  cwd: string;
  platform: BuildPlatform;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
}

export async function executeWorkspaceCommand(
  projectId: string,
  command: string,
  options?: {
    platform?: BuildPlatform;
    timeoutMs?: number;
    onChunk?: (stream: 'stdout' | 'stderr', text: string) => void;
  }
): Promise<CommandExecResult> {
  const meta = loadWorkspaceMeta(projectId);
  const platform = options?.platform || meta.platform || 'website';
  const workspaceDir = resolvePlatformRoot(projectId, platform);
  const trimmed = command.trim();
  validateShellCommand(trimmed);

  const savedCwdRel = platform === 'android' ? meta.cwdRelAndroid || '.' : meta.cwdRel || '.';
  const currentCwdFull =
    savedCwdRel && savedCwdRel !== '.'
      ? resolveSafeWorkspacePath(projectId, savedCwdRel, platform).fullPath
      : workspaceDir;
  const effectiveCwd = fs.existsSync(currentCwdFull) ? currentCwdFull : workspaceDir;

  // Handle pure `cd <dir>` statefully within the platform root jail
  const cdMatch = trimmed.match(/^cd(?:\s+(.*))?$/);
  if (cdMatch && !trimmed.includes('&&') && !trimmed.includes(';')) {
    const targetRaw = (cdMatch[1] || '').trim().replace(/^["']|["']$/g, '');
    if (!targetRaw || targetRaw === '~' || targetRaw === '/') {
      updateWorkspaceMetaFields(
        projectId,
        platform === 'android' ? { cwdRelAndroid: '.' } : { cwdRel: '.' }
      );
      return {
        command: trimmed,
        cwd: '.',
        platform,
        exitCode: 0,
        stdout: '',
        stderr: '',
        durationMs: 1,
        timedOut: false,
      };
    }
    const candidate = path.resolve(effectiveCwd, targetRaw);
    if (candidate !== workspaceDir && !candidate.startsWith(workspaceDir + path.sep)) {
      return {
        command: trimmed,
        cwd: savedCwdRel,
        platform,
        exitCode: 1,
        stdout: '',
        stderr: `cd: permission denied outside ${platform} workspace boundary: ${targetRaw}\n`,
        durationMs: 1,
        timedOut: false,
      };
    }
    if (!fs.existsSync(candidate) || !fs.statSync(candidate).isDirectory()) {
      return {
        command: trimmed,
        cwd: savedCwdRel,
        platform,
        exitCode: 1,
        stdout: '',
        stderr: `cd: ${targetRaw}: No such directory\n`,
        durationMs: 1,
        timedOut: false,
      };
    }
    const nextRel = path.relative(workspaceDir, candidate) || '.';
    updateWorkspaceMetaFields(
      projectId,
      platform === 'android' ? { cwdRelAndroid: nextRel } : { cwdRel: nextRel }
    );
    return {
      command: trimmed,
      cwd: nextRel,
      platform,
      exitCode: 0,
      stdout: '',
      stderr: '',
      durationMs: 1,
      timedOut: false,
    };
  }

  // Real toolchain availability guard: never fabricate output when Android SDK/Gradle/adb isn't installed
  const envCaps = await getEnvironmentCapabilities();
  const firstToken = trimmed.split(/\s+/)[0];
  if (firstToken === 'gradle' || firstToken === './gradlew') {
    const hasLocalWrapper =
      firstToken === './gradlew' && fs.existsSync(path.join(effectiveCwd, 'gradlew'));
    if ((!envCaps.gradle && !hasLocalWrapper) || !envCaps.java || !envCaps.androidSdk) {
      const missing: string[] = [];
      if (!envCaps.java) missing.push('Java JDK');
      if (!envCaps.gradle && !hasLocalWrapper) missing.push('Gradle');
      if (!envCaps.androidSdk) missing.push('Android SDK (ANDROID_HOME / ANDROID_SDK_ROOT)');
      const msg =
        `Toolchain unavailable in this Linux container for "${trimmed}".\n` +
        `Missing required tools: ${missing.join(', ')}.\n` +
        `Status: Real Android APK/AAB compilation cannot run until Android SDK & Gradle are installed in the runtime environment. Export the Android Source ZIP to build locally in Android Studio or CI.\n`;
      options?.onChunk?.('stderr', msg);
      return {
        command: trimmed,
        cwd: savedCwdRel,
        platform,
        exitCode: 127,
        stdout: '',
        stderr: msg,
        durationMs: 5,
        timedOut: false,
      };
    }
  }
  if (firstToken === 'adb' && !envCaps.adb) {
    const msg =
      `Android Debug Bridge (adb) is not installed in this Linux container.\n` +
      `Status: Cannot probe or install APK onto physical/emulated Android devices from this container.\n`;
    options?.onChunk?.('stderr', msg);
    return {
      command: trimmed,
      cwd: savedCwdRel,
      platform,
      exitCode: 127,
      stdout: '',
      stderr: msg,
      durationMs: 5,
      timedOut: false,
    };
  }

  const start = Date.now();
  const timeoutMs = Math.min(Math.max(options?.timeoutMs || 60_000, 1000), 180_000);
  const procKey = `${sanitizeProjectId(projectId)}:${platform}`;

  return new Promise<CommandExecResult>((resolve) => {
    const child = spawn('/bin/bash', ['-c', trimmed], {
      cwd: effectiveCwd,
      env: getSanitizedChildEnv(),
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    activeTerminalProcs.set(procKey, child);

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      if (stdout.length < 250_000) {
        stdout += text;
      }
      options?.onChunk?.('stdout', text);
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      if (stderr.length < 250_000) {
        stderr += text;
      }
      options?.onChunk?.('stderr', text);
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (activeTerminalProcs.get(procKey) === child) {
        activeTerminalProcs.delete(procKey);
      }
      const result: CommandExecResult = {
        command: trimmed,
        cwd: savedCwdRel,
        platform,
        exitCode: timedOut ? 124 : code,
        stdout,
        stderr: timedOut ? `${stderr}\nCommand timed out after ${timeoutMs}ms.` : stderr,
        durationMs: Date.now() - start,
        timedOut,
      };
      const updatedMeta = loadWorkspaceMeta(projectId);
      updatedMeta.commandHistory = [
        {
          command: trimmed,
          exitCode: result.exitCode,
          cwd: result.cwd,
          platform,
          timestamp: Date.now(),
        },
        ...updatedMeta.commandHistory.slice(0, 49),
      ];
      saveWorkspaceMeta(projectId, updatedMeta);
      resolve(result);
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      if (activeTerminalProcs.get(procKey) === child) {
        activeTerminalProcs.delete(procKey);
      }
      resolve({
        command: trimmed,
        cwd: savedCwdRel,
        platform,
        exitCode: 1,
        stdout,
        stderr: err.message,
        durationMs: Date.now() - start,
        timedOut: false,
      });
    });
  });
}

export function killWorkspaceTerminalCommand(
  projectId: string,
  platform: BuildPlatform = 'website'
): boolean {
  const procKey = `${sanitizeProjectId(projectId)}:${platform}`;
  const proc = activeTerminalProcs.get(procKey) || activeTerminalProcs.get(`${sanitizeProjectId(projectId)}:website`);
  if (!proc) return false;
  try {
    proc.kill('SIGTERM');
    setTimeout(() => {
      if (!proc.killed) {
        proc.kill('SIGKILL');
      }
    }, 600);
    activeTerminalProcs.delete(procKey);
    return true;
  } catch {
    return false;
  }
}

async function findFreePort(start = 4200, end = 4899): Promise<number> {
  const used = new Set<number>();
  for (const srv of activeServers.values()) {
    used.add(srv.port);
  }
  for (let p = start; p <= end; p += 1) {
    if (used.has(p)) continue;
    const isFree = await new Promise<boolean>((resolve) => {
      const tester = net.createServer();
      tester.once('error', () => resolve(false));
      tester.once('listening', () => {
        tester.close(() => resolve(true));
      });
      tester.listen(p, '127.0.0.1');
    });
    if (isFree) return p;
  }
  throw new Error('No available local preview ports in range 4200-4899.');
}

const MIME_MAP: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
};

export function getWorkspaceServerStatus(projectId: string): WorkspaceServerStatus {
  const safeId = sanitizeProjectId(projectId);
  const srv = activeServers.get(safeId);
  if (!srv) {
    return {
      running: false,
      port: null,
      pid: null,
      mode: 'none',
      previewUrl: null,
      startedAt: null,
      logs: [],
      error: null,
    };
  }
  return {
    running: true,
    port: srv.port,
    pid: srv.pid,
    mode: srv.mode,
    previewUrl: `/workspace-preview/${safeId}/`,
    startedAt: srv.startedAt,
    logs: srv.logs.slice(-50),
    error: srv.error,
  };
}

export function stopWorkspaceServer(projectId: string): WorkspaceServerStatus {
  const safeId = sanitizeProjectId(projectId);
  const srv = activeServers.get(safeId);
  if (srv) {
    if (srv.process) {
      try {
        srv.process.kill('SIGTERM');
        setTimeout(() => {
          if (srv.process && !srv.process.killed) {
            srv.process.kill('SIGKILL');
          }
        }, 500);
      } catch {
        // already dead
      }
    }
    if (srv.httpServer) {
      try {
        srv.httpServer.close();
      } catch {
        // already closed
      }
    }
    activeServers.delete(safeId);
  }
  return getWorkspaceServerStatus(safeId);
}

/**
 * WebsiteBuildEngine runtime server launcher.
 * Serves built static output (`dist/`), Express/Node `start` servers, or live Vite/Next `dev` servers.
 * Rejects Android-only workspaces cleanly rather than faking a browser preview.
 */
export async function startWorkspaceServer(projectId: string): Promise<WorkspaceServerStatus> {
  const safeId = sanitizeProjectId(projectId);
  stopWorkspaceServer(safeId);

  const workspaceDir = resolvePlatformRoot(safeId, 'website');
  const files = listWorkspaceFiles(safeId, 'website');
  if (files.length === 0) {
    throw new Error('Website workspace is empty. Generate or create website files before starting the server.');
  }

  const port = await findFreePort();
  const pkgPath = path.join(workspaceDir, 'package.json');
  const distIndex = path.join(workspaceDir, 'dist', 'index.html');
  const hasNodeModules = fs.existsSync(path.join(workspaceDir, 'node_modules'));

  let shouldRunNodeScript: 'dev' | 'start' | null = null;
  let pkgJson: { scripts?: Record<string, string>; dependencies?: Record<string, string> } | null = null;

  if (fs.existsSync(pkgPath)) {
    try {
      pkgJson = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      const scripts = pkgJson?.scripts || {};
      const depsCount = Object.keys(pkgJson?.dependencies || {}).length;

      if (fs.existsSync(distIndex) && scripts.build && hasNodeModules) {
        const distMtime = fs.statSync(distIndex).mtimeMs;
        const stale = files.some(
          (f) => !f.path.startsWith('dist/') && f.updatedAt > distMtime + 250
        );
        if (stale) {
          await executeWorkspaceCommand(safeId, 'npm run build', { platform: 'website', timeoutMs: 90_000 });
        }
      }

      if (scripts.dev && hasNodeModules && !fs.existsSync(distIndex)) {
        shouldRunNodeScript = 'dev';
      } else if (scripts.start && (hasNodeModules || depsCount === 0)) {
        shouldRunNodeScript = 'start';
      }
    } catch {
      pkgJson = null;
    }
  }

  if (shouldRunNodeScript) {
    const logs: string[] = [];
    const scriptName = shouldRunNodeScript;
    const scriptBody = (pkgJson?.scripts?.[scriptName] || '').toLowerCase();
    const isVite = scriptBody.includes('vite');
    const isNext = scriptBody.includes('next');
    const args = isVite
      ? ['run', scriptName, '--', '--port', String(port), '--host', '127.0.0.1']
      : isNext
      ? ['run', scriptName, '--', '-p', String(port), '-H', '127.0.0.1']
      : ['run', scriptName];

    const child = spawn('npm', args, {
      cwd: workspaceDir,
      env: getSanitizedChildEnv({ PORT: String(port), HOST: '127.0.0.1' }),
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const record: ManagedServer = {
      mode: 'dev-server',
      port,
      pid: child.pid || null,
      process: child,
      startedAt: Date.now(),
      logs,
      error: null,
    };

    const pushLog = (line: string) => {
      const cleaned = line.trim();
      if (cleaned) {
        logs.push(cleaned);
        if (logs.length > 100) logs.shift();
      }
    };

    child.stdout?.on('data', (d: Buffer) => pushLog(d.toString('utf8')));
    child.stderr?.on('data', (d: Buffer) => pushLog(d.toString('utf8')));
    child.on('exit', (code) => {
      pushLog(`Process exited with code ${code}`);
      if (activeServers.get(safeId)?.pid === child.pid) {
        record.error = `Server exited with code ${code}`;
        activeServers.delete(safeId);
      }
    });

    activeServers.set(safeId, record);

    const deadline = Date.now() + 15_000;
    let ready = false;
    while (Date.now() < deadline) {
      if (!activeServers.has(safeId)) break;
      try {
        const probe = await fetch(`http://127.0.0.1:${port}/`);
        if (probe.status < 500) {
          ready = true;
          break;
        }
      } catch {
        // waiting for server port
      }
      await new Promise((r) => setTimeout(r, 350));
    }

    if (!ready && !activeServers.has(safeId)) {
      throw new Error(`Dev server failed to start:\n${logs.join('\n')}`);
    }

    return getWorkspaceServerStatus(safeId);
  }

  // Static HTTP server over workspace (preferring built dist/ if dist/index.html exists)
  const serveBase = fs.existsSync(distIndex)
    ? path.join(workspaceDir, 'dist')
    : workspaceDir;

  const logs: string[] = [`Static HTTP server serving ${path.relative(WORKSPACE_ROOT, serveBase)} on 127.0.0.1:${port}`];
  const httpServer = http.createServer((req, res) => {
    const reqUrl = (req.url || '/').split('?')[0];
    const cleanReq = decodeURIComponent(reqUrl).replace(/^\/+/, '');
    const targetRel = cleanReq || 'index.html';
    const candidate = path.resolve(serveBase, targetRel);

    if (!candidate.startsWith(serveBase + path.sep) && candidate !== serveBase) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('Forbidden');
      return;
    }

    let fileToServe = candidate;
    if (!fs.existsSync(fileToServe) || fs.statSync(fileToServe).isDirectory()) {
      const idx = path.join(fileToServe, 'index.html');
      if (fs.existsSync(idx)) {
        fileToServe = idx;
      } else if (fs.existsSync(path.join(serveBase, 'index.html')) && !path.extname(targetRel)) {
        fileToServe = path.join(serveBase, 'index.html');
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(`Not found: ${targetRel}`);
        return;
      }
    }

    const ext = path.extname(fileToServe).toLowerCase();
    const mime = MIME_MAP[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(fileToServe).pipe(res);
  });

  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(port, '127.0.0.1', () => resolve());
  });

  activeServers.set(safeId, {
    mode: 'static-http',
    port,
    pid: process.pid,
    httpServer,
    startedAt: Date.now(),
    logs,
    error: null,
  });

  return getWorkspaceServerStatus(safeId);
}

export async function proxyWorkspacePreviewRequest(req: Request, res: Response): Promise<void> {
  const safeId = sanitizeProjectId(req.params.projectId);
  const srv = activeServers.get(safeId);

  if (!srv) {
    res
      .status(503)
      .setHeader('Content-Type', 'text/html; charset=utf-8')
      .send(`<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Preview Server Stopped</title></head>
  <body style="font-family: Inter, system-ui, sans-serif; display:flex; align-items:center; justify-content:center; min-height:100vh; margin:0; background:#F8FAFC; color:#0F172A; padding:24px; text-align:center;">
    <div style="max-width:360px;">
      <div style="font-size:18px; font-weight:700; margin-bottom:8px;">Preview Server Stopped</div>
      <div style="font-size:14px; color:#475569; line-height:1.5;">No live website server is running for workspace <code>${safeId}</code>. Start the server or run npm build to preview.</div>
    </div>
  </body>
</html>`);
    return;
  }

  const subPath = req.params[0] ? `/${req.params[0]}` : '/';
  const queryIdx = req.originalUrl.indexOf('?');
  const qs = queryIdx >= 0 ? req.originalUrl.slice(queryIdx) : '';
  const targetUrl = `http://127.0.0.1:${srv.port}${subPath}${qs}`;

  try {
    const upstream = await fetch(targetUrl, {
      method: req.method,
      headers: {
        accept: String(req.headers.accept || '*/*'),
      },
    });

    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    res.status(upstream.status);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'no-store');

    if (contentType.includes('text/html')) {
      let html = await upstream.text();
      const baseHref = `/workspace-preview/${safeId}/`;
      if (!/<base\s/i.test(html)) {
        if (/<head[^>]*>/i.test(html)) {
          html = html.replace(/<head[^>]*>/i, (m) => `${m}\n<base href="${baseHref}">`);
        } else {
          html = `<base href="${baseHref}">\n` + html;
        }
      }
      html = html.replace(/(src|href)=(["'])\/(?!\/|workspace-preview\/)/gi, `$1=$2${baseHref}`);
      res.send(html);
      return;
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    res.send(buf);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Preview proxy failed.';
    res
      .status(502)
      .setHeader('Content-Type', 'text/html; charset=utf-8')
      .send(`<!doctype html>
<html>
  <body style="font-family: Inter, system-ui, sans-serif; padding:24px; color:#991B1B; background:#FEF2F2;">
    <h3 style="margin-top:0;">Preview Connection Error</h3>
    <pre style="white-space:pre-wrap; font-size:13px;">${msg}</pre>
  </body>
</html>`);
  }
}

async function execSimpleProbe(cmd: string): Promise<string | null> {
  return new Promise((resolve) => {
    const child = spawn('/bin/bash', ['-c', cmd], {
      env: getSanitizedChildEnv(),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout?.on('data', (d: Buffer) => {
      out += d.toString('utf8');
    });
    child.stderr?.on('data', (d: Buffer) => {
      if (!out) out += d.toString('utf8');
    });
    child.on('close', (code) => {
      resolve(code === 0 ? out.trim() || 'available' : null);
    });
    child.on('error', () => resolve(null));
  });
}

export async function getEnvironmentCapabilities(forceRefresh = false): Promise<EnvironmentCapabilities> {
  if (cachedEnvCaps && !forceRefresh && Date.now() - cachedEnvCheckedAt < 30_000) {
    return cachedEnvCaps;
  }
  const [node, npm, python3, git, javaOut, gradleOut, adbOut] = await Promise.all([
    execSimpleProbe('node -v'),
    execSimpleProbe('npm -v'),
    execSimpleProbe('python3 --version'),
    execSimpleProbe('git --version'),
    execSimpleProbe('java -version 2>&1 | head -n 1'),
    execSimpleProbe('gradle -v 2>&1 | grep -m1 Gradle'),
    execSimpleProbe('which adb'),
  ]);

  let adbDevices: string[] = [];
  if (adbOut) {
    const devText = await execSimpleProbe('adb devices | tail -n +2');
    if (devText) {
      adbDevices = devText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('*'));
    }
  }

  const sdkEnv = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || '';
  const androidSdk = Boolean(sdkEnv && fs.existsSync(sdkEnv));

  cachedEnvCaps = {
    node,
    npm,
    python3,
    git,
    java: Boolean(javaOut),
    javaVersion: javaOut,
    gradle: Boolean(gradleOut),
    gradleVersion: gradleOut,
    androidSdk,
    adb: Boolean(adbOut),
    adbDevices,
  };
  cachedEnvCheckedAt = Date.now();
  return cachedEnvCaps;
}

/**
 * INDEPENDENT WEBSITE BUILD ENGINE VERIFICATION
 */
async function verifyWebsiteWorkspace(
  safeId: string,
  meta: WorkspaceMeta,
  envCaps: EnvironmentCapabilities,
  options?: { strictTypeCheck?: boolean }
): Promise<WorkspaceVerificationReport> {
  const workspaceDir = resolvePlatformRoot(safeId, 'website');
  const files = listWorkspaceFiles(safeId, 'website');
  const syntaxErrors: CompilerErrorMarker[] = [];
  let buildExecuted = false;
  let buildExitCode: number | null = null;
  let buildOutput = '';

  const hasPkg = files.some((f) => f.path === 'package.json');
  const hasTsConfig = files.some((f) => f.path === 'tsconfig.json');
  const hasNext = files.some(
    (f) => f.path.startsWith('next.config.') || f.path.startsWith('app/layout.')
  );
  const projectType: WorkspaceVerificationReport['projectType'] =
    files.length === 0 ? 'empty' : hasNext ? 'nextjs' : hasPkg ? 'node-vite' : 'static-web';

  for (const f of files.slice(0, 60)) {
    const ext = path.extname(f.path).toLowerCase();
    if (['.js', '.jsx', '.ts', '.tsx', '.mjs'].includes(ext)) {
      const content = readWorkspaceFile(safeId, f.path, 'website').content;
      const loader = ext === '.mjs' ? 'js' : (ext.slice(1) as esbuild.Loader);
      try {
        await esbuild.transform(content, { loader, sourcefile: f.path });
      } catch (err: unknown) {
        const esErr = err as { errors?: Array<{ location?: { line?: number }; text?: string }>; message?: string };
        if (Array.isArray(esErr.errors) && esErr.errors.length > 0) {
          for (const e of esErr.errors) {
            syntaxErrors.push({
              file: f.path,
              line: e.location?.line,
              message: e.text || 'Syntax error',
            });
          }
        } else {
          syntaxErrors.push({ file: f.path, message: esErr.message || 'Parse error' });
        }
      }
    } else if (ext === '.json') {
      const content = readWorkspaceFile(safeId, f.path, 'website').content;
      try {
        JSON.parse(content);
      } catch (err: unknown) {
        syntaxErrors.push({
          file: f.path,
          message: err instanceof Error ? err.message : 'Invalid JSON',
        });
      }
    } else if (ext === '.html' || ext === '.htm') {
      const content = readWorkspaceFile(safeId, f.path, 'website').content;
      const scriptRegex = /<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gi;
      let match: RegExpExecArray | null;
      while ((match = scriptRegex.exec(content)) !== null) {
        const attrs = match[1] || '';
        if (/type\s*=\s*["']application\/(ld\+)?json["']/i.test(attrs)) continue;
        const scriptBody = match[2];
        if (!scriptBody.trim()) continue;
        const prefixLines = content.slice(0, match.index).split('\n').length - 1;
        try {
          await esbuild.transform(scriptBody, { loader: 'js', sourcefile: f.path });
        } catch (err: unknown) {
          const esErr = err as { errors?: Array<{ location?: { line?: number }; text?: string }>; message?: string };
          if (Array.isArray(esErr.errors) && esErr.errors.length > 0) {
            for (const e of esErr.errors) {
              syntaxErrors.push({
                file: f.path,
                line: prefixLines + (e.location?.line || 1),
                message: e.text || 'Inline script syntax error',
              });
            }
          }
        }
      }

      const refRegex = /<(?:script|link)\s+[^>]*?(?:src|href)=["']([^"']+)["']/gi;
      let refMatch: RegExpExecArray | null;
      while ((refMatch = refRegex.exec(content)) !== null) {
        const ref = refMatch[1].trim();
        if (
          !ref ||
          ref.startsWith('http://') ||
          ref.startsWith('https://') ||
          ref.startsWith('//') ||
          ref.startsWith('data:') ||
          ref.startsWith('#')
        ) {
          continue;
        }
        const cleanedRef = ref.split('?')[0].split('#')[0].replace(/^\/+/, '');
        if (!cleanedRef) continue;
        const baseFolder = path.dirname(path.join(workspaceDir, f.path));
        const candidate = path.resolve(baseFolder, cleanedRef);
        const rootCandidate = path.resolve(workspaceDir, cleanedRef);
        if (!fs.existsSync(candidate) && !fs.existsSync(rootCandidate)) {
          syntaxErrors.push({
            file: f.path,
            message: `Referenced local asset not found on disk: ${ref}`,
          });
        }
      }
    }
  }

  if (hasPkg) {
    const hasModules = fs.existsSync(path.join(workspaceDir, 'node_modules'));
    let pkgScripts: Record<string, string> = {};
    try {
      const parsed = JSON.parse(readWorkspaceFile(safeId, 'package.json', 'website').content) as {
        scripts?: Record<string, string>;
      };
      pkgScripts = parsed.scripts || {};
    } catch {
      // Invalid JSON already captured
    }

    if (hasModules && hasTsConfig && options?.strictTypeCheck !== false) {
      const tscRes = await executeWorkspaceCommand(safeId, 'npx tsc --noEmit', {
        platform: 'website',
        timeoutMs: 45_000,
      });
      buildExecuted = true;
      buildExitCode = tscRes.exitCode;
      buildOutput += `$ npx tsc --noEmit (exit ${tscRes.exitCode})\n${tscRes.stdout}${tscRes.stderr}\n`;
      if (tscRes.exitCode !== 0) {
        syntaxErrors.push({
          file: 'tsconfig.json',
          message: `TypeScript check failed: ${(tscRes.stdout + tscRes.stderr).slice(0, 300)}`,
        });
      }
    }

    if (hasModules && pkgScripts.build && (buildExitCode === null || buildExitCode === 0)) {
      const buildRes = await executeWorkspaceCommand(safeId, 'npm run build', {
        platform: 'website',
        timeoutMs: 90_000,
      });
      buildExecuted = true;
      buildExitCode = buildRes.exitCode;
      buildOutput += `$ npm run build (exit ${buildRes.exitCode})\n${buildRes.stdout}${buildRes.stderr}\n`;
      if (buildRes.exitCode !== 0) {
        syntaxErrors.push({
          file: 'package.json',
          message: `Build command failed (exit ${buildRes.exitCode})`,
        });
      }
    } else if (!hasModules && Object.keys(pkgScripts).length > 0) {
      buildOutput += 'node_modules not installed yet; run "npm install" before "npm run build".\n';
    }
  } else if (projectType === 'static-web') {
    buildExecuted = true;
    buildExitCode = syntaxErrors.length === 0 ? 0 : 1;
    buildOutput =
      syntaxErrors.length === 0
        ? `Static website validation passed across ${files.length} file(s).`
        : `Static website validation detected ${syntaxErrors.length} error(s).`;
  }

  let previewHttpStatus: number | null = null;
  let previewReachable = false;
  let previewContentNonEmpty = false;
  let previewError: string | null = null;

  if (files.length > 0) {
    try {
      let srv = getWorkspaceServerStatus(safeId);
      if (!srv.running) {
        srv = await startWorkspaceServer(safeId);
      }
      if (srv.running && srv.port) {
        const resp = await fetch(`http://127.0.0.1:${srv.port}/`);
        previewHttpStatus = resp.status;
        const body = await resp.text();
        previewReachable = resp.ok;
        previewContentNonEmpty = body.trim().length > 20;
        if (!resp.ok) previewError = `Preview server returned HTTP ${resp.status}`;
        else if (!previewContentNonEmpty) previewError = 'Preview HTML response is empty.';
      } else {
        previewError = srv.error || 'Preview server failed to start.';
      }
    } catch (err: unknown) {
      previewError = err instanceof Error ? err.message : 'Preview request failed.';
    }
  } else {
    previewError = 'Website workspace has no files.';
  }

  const syntaxCheckPassed = syntaxErrors.length === 0;
  const reqCount = meta.requirements.length;
  const verifiedReqs = meta.requirements.filter((r) => r.status === 'verified').length;
  const webCmds = meta.commandHistory.filter((c) => !c.platform || c.platform === 'website');
  const nonZeroCmds = webCmds.filter((c) => c.exitCode !== 0);

  const breakdown: CheckCriterionScore[] = [
    {
      key: 'requirements',
      label: 'Requirement coverage',
      max: 10,
      score: reqCount > 0 ? Math.round((verifiedReqs / reqCount) * 10) : files.length > 0 ? 7 : 0,
      passed: reqCount > 0 ? verifiedReqs === reqCount : files.length > 0,
      evidence:
        reqCount > 0
          ? `${verifiedReqs}/${reqCount} tracked requirements verified`
          : files.length > 0
          ? 'Website source files generated'
          : 'No requirements tracked',
    },
    {
      key: 'files',
      label: 'Website workspace files',
      max: 10,
      score: files.length > 0 ? 10 : 0,
      passed: files.length > 0,
      evidence: `${files.length} website file(s) verified on disk`,
    },
    {
      key: 'terminal',
      label: 'npm / build execution',
      max: 15,
      score: webCmds.length > 0 ? (nonZeroCmds.length === 0 || meta.errorRepaired ? 15 : 10) : buildExecuted ? 12 : 0,
      passed: webCmds.length > 0 || buildExecuted,
      evidence:
        webCmds.length > 0
          ? `${webCmds.length} terminal command(s) executed`
          : buildExecuted
          ? 'Validation executed'
          : 'No npm commands executed yet',
    },
    {
      key: 'correctness',
      label: 'TypeScript / syntax checks',
      max: 15,
      score: files.length === 0 ? 0 : syntaxCheckPassed ? 15 : Math.max(0, 15 - syntaxErrors.length * 4),
      passed: files.length > 0 && syntaxCheckPassed,
      evidence: syntaxCheckPassed
        ? '0 syntax, JSON, or missing-asset errors'
        : `${syntaxErrors.length} error(s) found`,
    },
    {
      key: 'build',
      label: 'Website production build',
      max: 15,
      score: files.length === 0 ? 0 : buildExecuted && buildExitCode === 0 ? 15 : 0,
      passed: buildExecuted && buildExitCode === 0,
      evidence: buildExecuted && buildExitCode === 0 ? 'Build passed (exit 0)' : buildOutput.slice(0, 140) || 'Build pending',
    },
    {
      key: 'repair',
      label: 'Error detection & repair',
      max: 10,
      score: files.length === 0 ? 0 : syntaxCheckPassed ? (meta.errorRepaired ? 10 : 8) : 3,
      passed: files.length > 0 && syntaxCheckPassed,
      evidence: syntaxCheckPassed ? '0 unresolved compiler errors' : 'Compiler/syntax errors awaiting repair',
    },
    {
      key: 'preview',
      label: 'Live browser preview',
      max: 15,
      score: previewReachable && previewContentNonEmpty ? 15 : 0,
      passed: previewReachable && previewContentNonEmpty,
      evidence:
        previewReachable && previewContentNonEmpty
          ? `HTTP ${previewHttpStatus} served from live local server`
          : previewError || 'Preview unreachable',
    },
    {
      key: 'functional',
      label: 'Runtime completeness',
      max: 10,
      score: files.length > 0 && syntaxCheckPassed && previewReachable && previewContentNonEmpty ? 10 : 0,
      passed: files.length > 0 && syntaxCheckPassed && previewReachable && previewContentNonEmpty,
      evidence: previewReachable && syntaxCheckPassed ? 'HTTP response & assets verified' : 'Incomplete website runtime',
    },
  ];

  const totalScore = breakdown.reduce((sum, item) => sum + item.score, 0);
  const overallPassed =
    files.length > 0 &&
    syntaxCheckPassed &&
    (buildExitCode === 0 || !buildExecuted) &&
    previewReachable &&
    previewContentNonEmpty;

  const report: WorkspaceVerificationReport = {
    timestamp: Date.now(),
    overallPassed,
    totalScore,
    maxScore: 100,
    platform: 'website',
    projectType,
    environmentCapabilities: envCaps,
    filesVerifiedCount: files.length,
    buildExecuted,
    buildExitCode,
    buildOutput: buildOutput.trim(),
    syntaxCheckPassed,
    syntaxErrors,
    previewHttpStatus,
    previewReachable,
    previewContentNonEmpty,
    previewError,
    artifacts: listPlatformArtifacts(safeId, 'website'),
    breakdown,
  };

  updateWorkspaceMetaFields(safeId, { lastVerification: report });
  return report;
}

/**
 * INDEPENDENT NATIVE ANDROID BUILD ENGINE VERIFICATION
 */
async function verifyAndroidWorkspace(
  safeId: string,
  meta: WorkspaceMeta,
  envCaps: EnvironmentCapabilities
): Promise<WorkspaceVerificationReport> {
  const androidRoot = resolvePlatformRoot(safeId, 'android');
  const files = listWorkspaceFiles(safeId, 'android');
  const syntaxErrors: CompilerErrorMarker[] = [];

  const hasManifest = files.some((f) => f.path.endsWith('AndroidManifest.xml'));
  const hasAppGradle = files.some(
    (f) => f.path === 'app/build.gradle.kts' || f.path === 'app/build.gradle'
  );
  const hasRootGradle = files.some(
    (f) => f.path === 'build.gradle.kts' || f.path === 'build.gradle' || f.path === 'settings.gradle.kts' || f.path === 'settings.gradle'
  );
  const hasKotlinOrJava = files.some((f) => f.path.endsWith('.kt') || f.path.endsWith('.java'));

  if (files.length > 0) {
    if (!hasManifest) {
      syntaxErrors.push({
        file: 'app/src/main/AndroidManifest.xml',
        message: 'Missing AndroidManifest.xml in native Android project.',
      });
    }
    if (!hasRootGradle || !hasAppGradle) {
      syntaxErrors.push({
        file: 'app/build.gradle.kts',
        message: 'Missing Gradle configuration (settings.gradle.kts / app/build.gradle.kts).',
      });
    }
    if (!hasKotlinOrJava) {
      syntaxErrors.push({
        file: 'app/src/main/java',
        message: 'Missing Kotlin or Java Activity source file.',
      });
    }
  }

  // Structural & syntax validation for XML, Kotlin/Java, JSON
  for (const f of files.slice(0, 60)) {
    const content = readWorkspaceFile(safeId, f.path, 'android').content;
    if (f.path.endsWith('.xml')) {
      if (!content.includes('<') || !content.includes('>')) {
        syntaxErrors.push({ file: f.path, message: 'Invalid XML file content.' });
      }
      if (f.path.endsWith('AndroidManifest.xml') && !content.includes('<manifest')) {
        syntaxErrors.push({ file: f.path, message: 'AndroidManifest.xml must declare <manifest> root element.' });
      }
    } else if (f.path.endsWith('.kt') || f.path.endsWith('.java')) {
      let balance = 0;
      for (const ch of content) {
        if (ch === '{') balance += 1;
        else if (ch === '}') balance -= 1;
      }
      if (balance !== 0) {
        syntaxErrors.push({
          file: f.path,
          message: `Unbalanced curly braces detected (${balance > 0 ? 'missing }' : 'extra }'}).`,
        });
      }
    } else if (f.path.endsWith('.json')) {
      try {
        JSON.parse(content);
      } catch (err: unknown) {
        syntaxErrors.push({
          file: f.path,
          message: err instanceof Error ? err.message : 'Invalid JSON',
        });
      }
    }
  }

  let buildExecuted = false;
  let buildExitCode: number | null = null;
  let buildOutput = '';

  const hasGradleWrapper = fs.existsSync(path.join(androidRoot, 'gradlew'));
  const canCompileApk = (envCaps.gradle || hasGradleWrapper) && envCaps.java && envCaps.androidSdk;

  if (files.length > 0 && canCompileApk) {
    const gradleCmd = hasGradleWrapper ? './gradlew assembleDebug' : 'gradle assembleDebug';
    const res = await executeWorkspaceCommand(safeId, gradleCmd, {
      platform: 'android',
      timeoutMs: 180_000,
    });
    buildExecuted = true;
    buildExitCode = res.exitCode;
    buildOutput = `$ ${gradleCmd} (exit ${res.exitCode})\n${res.stdout}${res.stderr}`.trim();
    if (res.exitCode !== 0) {
      syntaxErrors.push({
        file: 'app/build.gradle.kts',
        message: `Gradle build failed (exit ${res.exitCode})`,
      });
    }
  } else if (files.length > 0) {
    const missing: string[] = [];
    if (!envCaps.java) missing.push('Java JDK');
    if (!envCaps.gradle && !hasGradleWrapper) missing.push('Gradle');
    if (!envCaps.androidSdk) missing.push('Android SDK');
    buildExecuted = false;
    buildExitCode = 127;
    buildOutput =
      `Native Android source files (${files.length}) are stored on disk under android-app/.\n` +
      `APK compilation skipped because required Android toolchain is missing in this container: ${missing.join(', ')}.`;
  }

  const artifacts = listPlatformArtifacts(safeId, 'android');
  const apkBuilt = artifacts.some((a) => a.kind === 'apk' || a.kind === 'aab');
  const syntaxCheckPassed = syntaxErrors.length === 0;
  const androidCmds = meta.commandHistory.filter((c) => c.platform === 'android');
  const reqCount = meta.requirements.length;
  const verifiedReqs = meta.requirements.filter((r) => r.status === 'verified').length;

  const breakdown: CheckCriterionScore[] = [
    {
      key: 'requirements',
      label: 'Android requirements',
      max: 10,
      score: reqCount > 0 ? Math.round((verifiedReqs / reqCount) * 10) : files.length > 0 ? 7 : 0,
      passed: reqCount > 0 ? verifiedReqs === reqCount : files.length > 0,
      evidence:
        reqCount > 0
          ? `${verifiedReqs}/${reqCount} tracked requirements verified`
          : files.length > 0
          ? 'Native Android files generated'
          : 'No Android requirements yet',
    },
    {
      key: 'files',
      label: 'Android project structure',
      max: 15,
      score: hasManifest && hasAppGradle && hasKotlinOrJava ? 15 : files.length > 0 ? 7 : 0,
      passed: hasManifest && hasAppGradle && hasKotlinOrJava,
      evidence:
        hasManifest && hasAppGradle && hasKotlinOrJava
          ? `Manifest, Gradle, and Kotlin/Java source verified (${files.length} files)`
          : 'Missing Manifest, Gradle, or Kotlin/Java source',
    },
    {
      key: 'correctness',
      label: 'Manifest, XML & Kotlin checks',
      max: 20,
      score: files.length === 0 ? 0 : syntaxCheckPassed ? 20 : Math.max(0, 20 - syntaxErrors.length * 5),
      passed: files.length > 0 && syntaxCheckPassed,
      evidence: syntaxCheckPassed
        ? 'Manifest, Gradle, XML, and Kotlin/Java structural checks passed'
        : `${syntaxErrors.length} structural/syntax error(s) detected`,
    },
    {
      key: 'build',
      label: 'Gradle APK compilation',
      max: 35,
      score: buildExecuted && buildExitCode === 0 && apkBuilt ? 35 : 0,
      passed: buildExecuted && buildExitCode === 0 && apkBuilt,
      evidence:
        buildExecuted && buildExitCode === 0 && apkBuilt
          ? `Compiled ${artifacts.map((a) => a.name).join(', ')}`
          : canCompileApk
          ? 'Gradle build did not produce an APK'
          : 'Unavailable in container: Java / Gradle / Android SDK missing',
    },
    {
      key: 'preview',
      label: 'ADB device / Emulator',
      max: 20,
      score: envCaps.adb && envCaps.adbDevices.length > 0 ? 20 : 0,
      passed: envCaps.adb && envCaps.adbDevices.length > 0,
      evidence:
        envCaps.adb && envCaps.adbDevices.length > 0
          ? `Connected device(s): ${envCaps.adbDevices.join(', ')}`
          : 'No Android Emulator / ADB device connected in container',
    },
  ];

  const totalScore = breakdown.reduce((sum, item) => sum + item.score, 0);
  const overallPassed =
    files.length > 0 &&
    syntaxCheckPassed &&
    canCompileApk &&
    buildExitCode === 0 &&
    apkBuilt;

  const report: WorkspaceVerificationReport = {
    timestamp: Date.now(),
    overallPassed,
    totalScore,
    maxScore: 100,
    platform: 'android',
    projectType: files.length === 0 ? 'empty' : 'android-native',
    environmentCapabilities: envCaps,
    filesVerifiedCount: files.length,
    buildExecuted,
    buildExitCode,
    buildOutput,
    syntaxCheckPassed,
    syntaxErrors,
    previewHttpStatus: null,
    previewReachable: false,
    previewContentNonEmpty: false,
    previewError: canCompileApk
      ? envCaps.adbDevices.length > 0
        ? null
        : 'Android APK compiled; connect an Android device or emulator via ADB to install and launch.'
      : 'Native Android compilation & emulator unavailable in this container (missing Android SDK / Gradle). Export Android Source ZIP to compile APK locally.',
    artifacts,
    breakdown,
  };

  updateWorkspaceMetaFields(safeId, { lastVerificationAndroid: report });
  return report;
}

export async function verifyWorkspace(
  projectId: string,
  requestedPlatform?: BuildPlatform,
  options?: { strictTypeCheck?: boolean }
): Promise<WorkspaceVerificationReport> {
  const safeId = sanitizeProjectId(projectId);
  const meta = loadWorkspaceMeta(safeId);
  const platform = requestedPlatform || meta.platform || 'website';
  const envCaps = await getEnvironmentCapabilities(true);

  if (platform === 'android') {
    return verifyAndroidWorkspace(safeId, meta, envCaps);
  }
  return verifyWebsiteWorkspace(safeId, meta, envCaps, options);
}

/**
 * PLATFORM-SPECIFIC PUBLISHING ENGINE (Website Host vs Native Android APK/AAB)
 */
export async function publishWorkspace(
  projectId: string,
  platform: BuildPlatform,
  options?: {
    androidTarget?: 'debug-apk' | 'release-apk' | 'release-aab';
    generateWebConfigs?: boolean;
    vercelToken?: string;
  }
): Promise<PublishResult> {
  const safeId = sanitizeProjectId(projectId);
  const envCaps = await getEnvironmentCapabilities(true);

  if (platform === 'website') {
    const files = listWorkspaceFiles(safeId, 'website');
    if (files.length === 0) {
      return {
        ok: false,
        platform: 'website',
        mode: 'website-config',
        publishedUrl: null,
        artifacts: [],
        logs: 'Website workspace is empty. Build a website first before publishing.',
        missingTools: [],
        instructions: ['Create or generate website files first.'],
      };
    }

    const root = resolvePlatformRoot(safeId, 'website');
    const pkgExists = fs.existsSync(path.join(root, 'package.json'));
    let logs = '';

    if (options?.generateWebConfigs) {
      const distOut = fs.existsSync(path.join(root, 'next.config.mjs')) || fs.existsSync(path.join(root, 'next.config.ts')) ? '.next' : 'dist';
      if (!fs.existsSync(path.join(root, 'vercel.json'))) {
        writeWorkspaceFile(
          safeId,
          'vercel.json',
          JSON.stringify({ buildCommand: 'npm run build', outputDirectory: distOut }, null, 2),
          'website'
        );
        logs += 'Generated vercel.json deployment config.\n';
      }
      if (!fs.existsSync(path.join(root, 'netlify.toml'))) {
        writeWorkspaceFile(
          safeId,
          'netlify.toml',
          `[build]\n  command = "npm run build"\n  publish = "${distOut}"\n`,
          'website'
        );
        logs += 'Generated netlify.toml deployment config.\n';
      }
    }

    if (pkgExists) {
      if (!fs.existsSync(path.join(root, 'node_modules'))) {
        const inst = await executeWorkspaceCommand(safeId, 'npm install --no-audit --no-fund --prefer-offline', {
          platform: 'website',
          timeoutMs: 120_000,
        });
        logs += `$ npm install (exit ${inst.exitCode})\n${inst.stdout}${inst.stderr}\n`;
        if (inst.exitCode !== 0) {
          return {
            ok: false,
            platform: 'website',
            mode: 'website-host',
            publishedUrl: null,
            artifacts: [],
            logs,
            missingTools: [],
            instructions: ['Fix npm install errors before publishing.'],
          };
        }
      }
      const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as {
        scripts?: Record<string, string>;
      };
      if (pkg.scripts?.build) {
        const b = await executeWorkspaceCommand(safeId, 'npm run build', {
          platform: 'website',
          timeoutMs: 120_000,
        });
        logs += `$ npm run build (exit ${b.exitCode})\n${b.stdout}${b.stderr}\n`;
        if (b.exitCode !== 0) {
          return {
            ok: false,
            platform: 'website',
            mode: 'website-host',
            publishedUrl: null,
            artifacts: [],
            logs,
            missingTools: [],
            instructions: ['Resolve TypeScript/Vite build errors and retry Publish.'],
          };
        }
      }
    }

    const srv = await startWorkspaceServer(safeId);
    const artifacts = listPlatformArtifacts(safeId, 'website');
    const publishedUrl = srv.previewUrl || `/workspace-preview/${safeId}/`;
    logs += `Production server running on 127.0.0.1:${srv.port} -> ${publishedUrl}\n`;

    return {
      ok: srv.running,
      platform: 'website',
      mode: 'website-host',
      publishedUrl,
      artifacts,
      logs: logs.trim(),
      missingTools: [],
      instructions: [
        `Production bundle verified and live at ${publishedUrl}.`,
        'Download the Website Source ZIP or push to GitHub/Vercel/Netlify using the generated config.',
      ],
    };
  }

  // ANDROID PUBLISH PIPELINE
  const androidFiles = listWorkspaceFiles(safeId, 'android');
  if (androidFiles.length === 0) {
    return {
      ok: false,
      platform: 'android',
      mode: 'unavailable-toolchain',
      publishedUrl: null,
      artifacts: [],
      logs: 'Android workspace is empty. Switch to Android and generate a native Kotlin/Java project first.',
      missingTools: [],
      instructions: ['Build a native Android app before compiling APK/AAB.'],
    };
  }

  const androidRoot = resolvePlatformRoot(safeId, 'android');
  const hasWrapper = fs.existsSync(path.join(androidRoot, 'gradlew'));
  const missingTools: string[] = [];
  if (!envCaps.java) missingTools.push('Java JDK');
  if (!envCaps.gradle && !hasWrapper) missingTools.push('Gradle');
  if (!envCaps.androidSdk) missingTools.push('Android SDK');

  const target = options?.androidTarget || 'debug-apk';
  if (missingTools.length > 0) {
    return {
      ok: false,
      platform: 'android',
      mode: 'unavailable-toolchain',
      publishedUrl: null,
      artifacts: [],
      logs:
        `Cannot compile genuine Android ${target.toUpperCase()} in this container.\n` +
        `Missing required Android build toolchain: ${missingTools.join(', ')}.\n` +
        `Zero fake APK files were generated.`,
      missingTools,
      instructions: [
        '1. Export the complete Android project as a ZIP archive.',
        '2. Open in Android Studio or a CI runner with Java JDK + Android SDK installed.',
        target === 'release-aab'
          ? '3. Run `./gradlew bundleRelease` after configuring keystore signing to generate app-release.aab for Google Play Console.'
          : target === 'release-apk'
          ? '3. Run `./gradlew assembleRelease` with release signing keys to generate app-release.apk.'
          : '3. Run `./gradlew assembleDebug` and install onto your phone via `adb install app/build/outputs/apk/debug/app-debug.apk`.',
      ],
    };
  }

  const gradleBin = hasWrapper ? './gradlew' : 'gradle';
  const task =
    target === 'release-aab'
      ? 'bundleRelease'
      : target === 'release-apk'
      ? 'assembleRelease'
      : 'assembleDebug';

  const res = await executeWorkspaceCommand(safeId, `${gradleBin} ${task}`, {
    platform: 'android',
    timeoutMs: 180_000,
  });
  const artifacts = listPlatformArtifacts(safeId, 'android');

  return {
    ok: res.exitCode === 0 && artifacts.length > 0,
    platform: 'android',
    mode: target === 'release-aab' ? 'android-aab' : 'android-apk',
    publishedUrl: null,
    artifacts,
    logs: `$ ${gradleBin} ${task} (exit ${res.exitCode})\n${res.stdout}${res.stderr}`.trim(),
    missingTools: [],
    instructions:
      res.exitCode === 0
        ? [
            `Build succeeded! Generated ${artifacts.map((a) => `${a.name} (${a.size} bytes)`).join(', ')}.`,
            'Download the APK/AAB artifact or install via ADB when connected.',
          ]
        : ['Inspect the Gradle build error log above and repair compilation errors before retrying.'],
  };
}
