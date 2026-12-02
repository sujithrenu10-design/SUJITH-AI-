import type { Request, Response } from 'express';
import { parseProviderError, resolveModelConfig } from './aiProvider';
import { getDefaultModelForModality, redactSecrets } from './modelRegistry';
import {
  authenticateBearerApiKey,
  findSujithModelConfig,
  recordPlatformExecution,
} from './platformDb';
import {
  fetchGatewaySafely,
  gatewayModelAliases,
  queryGatewayAvailableModels,
  resolveEffectiveGatewayModel,
} from './sujithEngine';
import { runBuiltinFreeBuilderRound } from './freeGateway';
import {
  getActiveClientAccessKey,
  getServerIntegrationConfig,
  isValidApiBaseUrl,
  resolveOpenAiCompatibleEndpoint,
} from './sujithKeyStore';
import {
  deleteWorkspaceEntry,
  editWorkspaceFile,
  executeWorkspaceCommand,
  getEnvironmentCapabilities,
  getWorkspaceState,
  listWorkspaceFiles,
  normalizePlatform,
  readWorkspaceFile,
  renameWorkspaceEntry,
  saveWorkspaceSnapshot,
  startWorkspaceServer,
  updateWorkspaceMetaFields,
  verifyWorkspace,
  writeWorkspaceFile,
} from './workspaceEngine';
import type { BuildPlatform, BuildRequirement } from '../src/types';

export interface AgentAttachment {
  name: string;
  mimeType: string;
  kind: 'image' | 'text' | 'binary';
  data: string;
}

export interface AgentChatMessage {
  role: 'user' | 'assistant';
  content: string;
  attachments?: AgentAttachment[];
}

export interface AgentBuildRequestBody {
  projectId: string;
  platform: BuildPlatform;
  modelPreset?: string;
  thinkingOverride?: string;
  customSystemInstruction?: string;
  messages: AgentChatMessage[];
}

const OPENAI_BUILDER_TOOLS = [
  {
    type: 'function' as const,
    function: {
      name: 'plan_requirements',
      description:
        'Register numbered acceptance criteria for the current user build request before creating files.',
      parameters: {
        type: 'object',
        properties: {
          projectTitle: {
            type: 'string',
            description: 'Concise 2-5 word title for this project.',
          },
          requirements: {
            type: 'array',
            description: 'List of concrete acceptance requirements to implement and verify.',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string', description: 'Short ID like R1, R2, R3' },
                title: { type: 'string', description: 'Clear requirement summary' },
              },
              required: ['id', 'title'],
            },
          },
        },
        required: ['requirements'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'list_workspace_files',
      description: 'List all actual files currently stored on disk inside the project workspace.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'read_workspace_file',
      description: 'Read the exact contents of a file on disk inside the workspace.',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'Relative workspace file path (e.g. index.html, src/App.tsx)',
          },
        },
        required: ['path'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'write_workspace_file',
      description:
        'Create or overwrite a file on disk in the workspace. Always write complete, production-ready source code.',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'Relative file path (e.g. index.html, styles.css, app.js)',
          },
          content: {
            type: 'string',
            description: 'Complete UTF-8 file content to write to disk.',
          },
        },
        required: ['path', 'content'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'edit_workspace_file',
      description:
        'Modify an existing file on disk by replacing an exact snippet. Read the file first if unsure.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Relative file path to modify.' },
          searchText: { type: 'string', description: 'Exact existing text to find.' },
          replaceText: { type: 'string', description: 'Replacement text.' },
        },
        required: ['path', 'searchText', 'replaceText'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'rename_workspace_file',
      description: 'Rename or move a file or folder inside the current platform workspace.',
      parameters: {
        type: 'object',
        properties: {
          from: { type: 'string', description: 'Existing relative path.' },
          to: { type: 'string', description: 'New relative path.' },
        },
        required: ['from', 'to'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'delete_workspace_file',
      description: 'Delete a file or folder from the workspace disk.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Relative path to delete.' },
        },
        required: ['path'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'run_terminal_command',
      description:
        'Execute a real shell command inside the platform workspace directory (e.g. npm install, npm run build, npx tsc --noEmit, node test.js, gradle tasks, ls -la). Returns actual stdout, stderr, and exitCode.',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string', description: 'Shell command to execute inside workspace root.' },
        },
        required: ['command'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'start_and_verify_preview',
      description:
        'For Website builds: starts/restarts the live local HTTP preview server, runs tsc/build/syntax checks, probes the live URL. For Android builds: validates AndroidManifest.xml, Gradle, XML resources, Kotlin/Java syntax, and compiles APK if Gradle/SDK is present.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'update_requirements_status',
      description:
        'Update verification status and real observed evidence for each tracked requirement after testing.',
      parameters: {
        type: 'object',
        properties: {
          updates: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                status: { type: 'string', description: 'verified or failed' },
                evidence: {
                  type: 'string',
                  description: 'Concrete observed evidence from disk/terminal/HTTP check',
                },
              },
              required: ['id', 'status', 'evidence'],
            },
          },
        },
        required: ['updates'],
      },
    },
  },
];

function buildGatewayUserContent(
  msg: AgentChatMessage
): string | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }> {
  const atts = Array.isArray(msg.attachments) ? msg.attachments : [];
  if (atts.length === 0) return msg.content?.trim() || 'Build or inspect the project.';

  const textChunks: string[] = [];
  const imageUrls: string[] = [];
  for (const att of atts) {
    if (att.kind === 'image' && att.data) {
      const mime = att.mimeType || 'image/jpeg';
      imageUrls.push(att.data.startsWith('data:') ? att.data : `data:${mime};base64,${att.data}`);
    } else if (att.kind === 'text' && att.data) {
      textChunks.push(`[Attached file: ${att.name}]\n\`\`\`\n${att.data}\n\`\`\``);
    } else if (att.name) {
      textChunks.push(`[Attached binary: ${att.name} (${att.mimeType})]`);
    }
  }
  if (msg.content?.trim()) textChunks.push(msg.content.trim());
  const text = textChunks.join('\n\n') || 'Build or inspect the project.';
  if (imageUrls.length === 0) return text;
  return [
    { type: 'text', text },
    ...imageUrls.map((url) => ({ type: 'image_url' as const, image_url: { url } })),
  ];
}

function describeWriteStatus(filePath: string, alreadyExisted: boolean, detectedErrorOnce: boolean): {
  headerStatus: string;
  actionKind: 'fix' | 'edit';
  stepLabel: string;
} {
  if (detectedErrorOnce) {
    return { headerStatus: 'Fixing error', actionKind: 'fix', stepLabel: 'Edited 1 file' };
  }
  const normalized = filePath.replace(/\\/g, '/');
  const baseName = normalized.split('/').pop() || normalized;
  if (/src\/components\/([A-Za-z0-9_-]+)\.tsx?$/i.test(normalized)) {
    const compName = baseName.replace(/\.tsx?$/i, '');
    return {
      headerStatus: `Constructing ${compName} Component`,
      actionKind: 'edit',
      stepLabel: 'Edited 1 file',
    };
  }
  if (/^src\/App\.tsx$/i.test(normalized)) {
    return {
      headerStatus: 'Constructing App Component',
      actionKind: 'edit',
      stepLabel: 'Edited 1 file',
    };
  }
  return {
    headerStatus: alreadyExisted ? 'Editing files' : `Writing ${baseName}`,
    actionKind: 'edit',
    stepLabel: 'Edited 1 file',
  };
}

async function executeBuilderToolCall(params: {
  call: { id?: string; name: string; args: Record<string, unknown> };
  round: number;
  projectId: string;
  platform: BuildPlatform;
  detectedErrorOnceRef: { value: boolean };
  sendEvent: (payload: Record<string, unknown>) => void;
}): Promise<Record<string, unknown>> {
  const { call, round, projectId, platform, detectedErrorOnceRef, sendEvent } = params;
  const stepId = `step-${round}-${call.name}-${Math.random().toString(36).slice(2, 6)}`;

  if (call.name === 'plan_requirements') {
    const title = typeof call.args.projectTitle === 'string' ? call.args.projectTitle.trim() : '';
    sendEvent({ type: 'agent_status', status: 'Making a plan', actionKind: 'plan' });
    const rawReqs = Array.isArray(call.args.requirements)
      ? (call.args.requirements as Array<{ id?: string; title?: string }>)
      : [];
    const reqs: BuildRequirement[] = rawReqs.map((r, idx) => ({
      id: String(r.id || `R${idx + 1}`),
      title: String(r.title || 'Requirement'),
      status: 'pending',
      evidence: 'Planned — awaiting implementation & verification',
    }));
    updateWorkspaceMetaFields(projectId, {
      ...(title ? { title } : {}),
      requirements: reqs,
    });
    sendEvent({ type: 'requirements_update', projectTitle: title, requirements: reqs });
    sendEvent({
      type: 'tool_result',
      id: stepId,
      kind: 'plan',
      label: `Making a plan (${reqs.length} requirements)`,
      detail: title || undefined,
      ok: true,
    });
    return { ok: true, projectTitle: title, requirementsCount: reqs.length };
  }

  if (call.name === 'list_workspace_files') {
    sendEvent({ type: 'agent_status', status: 'Checking files', actionKind: 'read' });
    const files = listWorkspaceFiles(projectId, platform);
    sendEvent({
      type: 'tool_result',
      id: stepId,
      kind: 'read',
      label: 'Checking files',
      detail:
        files.length === 0 ? `Empty ${platform} workspace` : `${files.length} ${platform} file(s)`,
      ok: true,
    });
    return { platform, files: files.map((f) => ({ path: f.path, size: f.size })) };
  }

  if (call.name === 'read_workspace_file') {
    const filePath = String(call.args.path || '');
    sendEvent({ type: 'agent_status', status: 'Reading the code', actionKind: 'read' });
    sendEvent({
      type: 'tool_start',
      id: stepId,
      kind: 'read',
      label: 'Read file',
      detail: filePath,
    });
    try {
      const readRes = readWorkspaceFile(projectId, filePath, platform);
      sendEvent({
        type: 'tool_result',
        id: stepId,
        kind: 'read',
        label: 'Read file',
        detail: readRes.path,
        ok: readRes.exists,
      });
      return readRes.exists
        ? { exists: true, path: readRes.path, content: readRes.content.slice(0, 60_000) }
        : { exists: false, path: readRes.path, error: 'File not found' };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Read error';
      sendEvent({
        type: 'tool_result',
        id: stepId,
        kind: 'read',
        label: 'Read file',
        detail: filePath,
        ok: false,
      });
      return { exists: false, error: msg };
    }
  }

  if (call.name === 'write_workspace_file') {
    const filePath = String(call.args.path || '');
    const content = String(call.args.content ?? '');
    const alreadyExisted = readWorkspaceFile(projectId, filePath, platform).exists;
    const desc = describeWriteStatus(filePath, alreadyExisted, detectedErrorOnceRef.value);
    sendEvent({
      type: 'agent_status',
      status: desc.headerStatus,
      actionKind: desc.actionKind,
    });
    sendEvent({
      type: 'tool_start',
      id: stepId,
      kind: 'edit',
      label: alreadyExisted ? 'Editing files' : 'Writing code',
      files: [{ path: filePath, verified: false }],
    });
    try {
      const writeRes = writeWorkspaceFile(projectId, filePath, content, platform);
      if (detectedErrorOnceRef.value) {
        updateWorkspaceMetaFields(projectId, { errorRepaired: true });
      }
      sendEvent({
        type: 'tool_result',
        id: stepId,
        kind: 'edit',
        label: desc.stepLabel,
        files: [{ path: writeRes.path, verified: writeRes.verified, bytes: writeRes.bytesWritten }],
        ok: writeRes.verified,
      });
      sendEvent({ type: 'workspace_sync', state: getWorkspaceState(projectId, platform) });
      return {
        ok: writeRes.verified,
        path: writeRes.path,
        bytesWritten: writeRes.bytesWritten,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Write failed';
      sendEvent({
        type: 'tool_result',
        id: stepId,
        kind: 'edit',
        label: `Failed writing ${filePath}`,
        error: msg,
        ok: false,
      });
      return { ok: false, error: msg };
    }
  }

  if (call.name === 'edit_workspace_file') {
    const filePath = String(call.args.path || '');
    const searchText = String(call.args.searchText ?? '');
    const replaceText = String(call.args.replaceText ?? '');
    const desc = describeWriteStatus(filePath, true, detectedErrorOnceRef.value);
    sendEvent({
      type: 'agent_status',
      status: detectedErrorOnceRef.value ? 'Error fix' : desc.headerStatus,
      actionKind: desc.actionKind,
    });
    sendEvent({
      type: 'tool_start',
      id: stepId,
      kind: 'edit',
      label: 'Edit file',
      files: [{ path: filePath, verified: false }],
    });
    try {
      const editRes = editWorkspaceFile(projectId, filePath, searchText, replaceText, platform);
      if (detectedErrorOnceRef.value) {
        updateWorkspaceMetaFields(projectId, { errorRepaired: true });
      }
      sendEvent({
        type: 'tool_result',
        id: stepId,
        kind: 'edit',
        label: 'Edited 1 file',
        files: [{ path: editRes.path, verified: editRes.verified, bytes: editRes.bytesWritten }],
        ok: editRes.verified,
      });
      sendEvent({ type: 'workspace_sync', state: getWorkspaceState(projectId, platform) });
      return { ok: editRes.verified, path: editRes.path, bytesWritten: editRes.bytesWritten };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Edit failed';
      sendEvent({
        type: 'tool_result',
        id: stepId,
        kind: 'edit',
        label: `Edit failed: ${filePath}`,
        error: msg,
        ok: false,
      });
      return { ok: false, error: msg };
    }
  }

  if (call.name === 'rename_workspace_file') {
    const fromPath = String(call.args.from || '');
    const toPath = String(call.args.to || '');
    sendEvent({ type: 'agent_status', status: 'Editing files', actionKind: 'edit' });
    try {
      const renRes = renameWorkspaceEntry(projectId, fromPath, toPath, platform);
      sendEvent({
        type: 'tool_result',
        id: stepId,
        kind: 'edit',
        label: `Moved ${renRes.from} -> ${renRes.to}`,
        ok: true,
      });
      sendEvent({ type: 'workspace_sync', state: getWorkspaceState(projectId, platform) });
      return { ok: true, ...renRes };
    } catch (err: unknown) {
      return { ok: false, error: err instanceof Error ? err.message : 'Rename failed' };
    }
  }

  if (call.name === 'delete_workspace_file') {
    const filePath = String(call.args.path || '');
    sendEvent({ type: 'agent_status', status: 'Editing files', actionKind: 'edit' });
    try {
      const delRes = deleteWorkspaceEntry(projectId, filePath, platform);
      sendEvent({
        type: 'tool_result',
        id: stepId,
        kind: 'edit',
        label: `Removed ${delRes.path}`,
        ok: delRes.deleted,
      });
      sendEvent({ type: 'workspace_sync', state: getWorkspaceState(projectId, platform) });
      return delRes;
    } catch (err: unknown) {
      return { ok: false, error: err instanceof Error ? err.message : 'Delete failed' };
    }
  }

  if (call.name === 'run_terminal_command') {
    const cmd = String(call.args.command || '');
    sendEvent({ type: 'agent_status', status: 'Running command', actionKind: 'command' });
    sendEvent({
      type: 'tool_start',
      id: stepId,
      kind: 'command',
      label: 'Running command',
      command: cmd,
    });
    try {
      const cmdRes = await executeWorkspaceCommand(projectId, cmd, {
        platform,
        timeoutMs: 150_000,
      });
      if (cmdRes.exitCode !== 0 && cmdRes.exitCode !== 127) {
        detectedErrorOnceRef.value = true;
        sendEvent({ type: 'agent_status', status: 'Fixing error', actionKind: 'fix' });
      } else {
        sendEvent({ type: 'agent_status', status: 'Working', actionKind: 'command' });
      }
      const combinedOutput = (cmdRes.stdout + (cmdRes.stderr ? `\n${cmdRes.stderr}` : '')).trim();
      sendEvent({
        type: 'tool_result',
        id: stepId,
        kind: 'command',
        label: 'Ran command',
        detail: cmd,
        command: cmd,
        exitCode: cmdRes.exitCode,
        output: combinedOutput.slice(0, 4000),
        ok: cmdRes.exitCode === 0,
      });
      sendEvent({ type: 'workspace_sync', state: getWorkspaceState(projectId, platform) });
      return {
        exitCode: cmdRes.exitCode,
        stdout: cmdRes.stdout.slice(-12_000),
        stderr: cmdRes.stderr.slice(-8_000),
        durationMs: cmdRes.durationMs,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Command execution failed';
      detectedErrorOnceRef.value = true;
      sendEvent({ type: 'agent_status', status: 'Fixing error', actionKind: 'fix' });
      sendEvent({
        type: 'tool_result',
        id: stepId,
        kind: 'command',
        label: 'Ran command',
        detail: cmd,
        command: cmd,
        exitCode: 1,
        output: msg,
        ok: false,
      });
      return { exitCode: 1, stderr: msg };
    }
  }

  if (call.name === 'start_and_verify_preview') {
    sendEvent({ type: 'agent_status', status: 'Verifying build', actionKind: 'verify' });
    sendEvent({
      type: 'tool_start',
      id: stepId,
      kind: 'verify',
      label: platform === 'android' ? 'Verifying Android project' : 'Verifying build',
    });
    if (platform === 'website') {
      try {
        await startWorkspaceServer(projectId);
      } catch {
        // verifyWorkspace captures any server start failure cleanly
      }
    }
    const report = await verifyWorkspace(projectId, platform);
    const verifyStepOk =
      platform === 'android'
        ? report.syntaxCheckPassed && report.filesVerifiedCount > 0
        : report.overallPassed;
    if (!verifyStepOk) {
      detectedErrorOnceRef.value = true;
      sendEvent({ type: 'agent_status', status: 'Fixing error', actionKind: 'fix' });
    }
    sendEvent({ type: 'checks_update', report });
    sendEvent({ type: 'workspace_sync', state: getWorkspaceState(projectId, platform) });
    sendEvent({
      type: 'tool_result',
      id: stepId,
      kind: 'verify',
      label: 'Build verify',
      detail:
        platform === 'android'
          ? report.syntaxCheckPassed
            ? `Android Source Verified (${report.filesVerifiedCount} files · APK toolchain ${report.environmentCapabilities.androidSdk ? 'ready' : 'pending SDK'})`
            : `${report.syntaxErrors.length} error(s) detected`
          : report.overallPassed
          ? `Verified (${report.totalScore}/100 · HTTP ${report.previewHttpStatus ?? 200})`
          : `${report.syntaxErrors.length} error(s) detected`,
      output: report.buildOutput || report.previewError || '',
      ok: verifyStepOk,
    });
    return {
      platform: report.platform,
      overallPassed: report.overallPassed,
      syntaxCheckPassed: report.syntaxCheckPassed,
      totalScore: report.totalScore,
      syntaxErrors: report.syntaxErrors,
      buildExitCode: report.buildExitCode,
      buildOutput: report.buildOutput.slice(-4000),
      previewHttpStatus: report.previewHttpStatus,
      previewReachable: report.previewReachable,
      previewContentNonEmpty: report.previewContentNonEmpty,
      previewError: report.previewError,
    };
  }

  if (call.name === 'update_requirements_status') {
    const updates = Array.isArray(call.args.updates)
      ? (call.args.updates as Array<{ id?: string; status?: string; evidence?: string }>)
      : [];
    const currentState = getWorkspaceState(projectId, platform);
    const nextReqs = currentState.requirements.map((r) => {
      const match = updates.find((u) => u.id === r.id);
      if (!match) return r;
      return {
        ...r,
        status: (match.status === 'verified' ? 'verified' : 'failed') as BuildRequirement['status'],
        evidence: String(match.evidence || r.evidence),
      };
    });
    updateWorkspaceMetaFields(projectId, { requirements: nextReqs });
    const refreshedReport = await verifyWorkspace(projectId, platform);
    sendEvent({ type: 'requirements_update', requirements: nextReqs });
    sendEvent({ type: 'checks_update', report: refreshedReport });
    return { ok: true, updatedCount: updates.length, totalScore: refreshedReport.totalScore };
  }

  return { ok: false, error: `Unknown tool: ${call.name}` };
}

export async function handleAgentBuildStream(req: Request, res: Response): Promise<void> {
  const body = req.body as AgentBuildRequestBody;
  if (!body || !body.projectId || !Array.isArray(body.messages) || body.messages.length === 0) {
    res.status(400).json({ error: 'projectId and messages are required.' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (payload: Record<string, unknown>) => {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };

  let aborted = false;
  req.on('aborted', () => {
    aborted = true;
  });
  res.on('close', () => {
    if (!res.writableEnded) {
      aborted = true;
    }
  });

  try {
    const projectId = body.projectId;
    const platform: BuildPlatform = normalizePlatform(body.platform);
    const envCaps = await getEnvironmentCapabilities(true);

    updateWorkspaceMetaFields(projectId, { platform });

    const existingFiles = listWorkspaceFiles(projectId, platform);
    if (existingFiles.length > 0) {
      saveWorkspaceSnapshot(projectId, platform);
    }

    const { provider, presetId, sujithModelId } = resolveModelConfig(
      body.modelPreset,
      body.thinkingOverride
    );

    const sujithCfg = findSujithModelConfig(body.modelPreset || presetId || sujithModelId);
    const displayModel = sujithCfg?.modelId || getDefaultModelForModality('text').actualModelId;
    const activeClientKey = getActiveClientAccessKey();
    if (!activeClientKey) {
      const msg =
        'SUJITH API key required. Save or generate an sk-sujith-... key in Settings > SUJITH API Keys.';
      recordPlatformExecution({
        endpoint: '/api/agent/build/stream',
        modelId: displayModel,
        keyId: null,
        keySuffix: null,
        statusCode: 401,
        ok: false,
        isModelHealthFailure: false,
        latencyMs: 0,
        modality: 'text',
        summary: 'Builder Agent blocked: missing sk-sujith key',
        error: msg,
      });
      sendEvent({ type: 'error', code: 401, error: msg });
      if (!res.writableEnded) res.end();
      return;
    }

    const auth = authenticateBearerApiKey(activeClientKey);
    if (!auth.ok) {
      recordPlatformExecution({
        endpoint: '/api/agent/build/stream',
        modelId: displayModel,
        keyId: null,
        keySuffix: activeClientKey.slice(-4),
        statusCode: auth.statusCode,
        ok: false,
        isModelHealthFailure: false,
        latencyMs: 0,
        modality: 'text',
        summary: 'Builder Agent blocked: inactive sk-sujith key',
        error: auth.error,
      });
      sendEvent({ type: 'error', code: auth.statusCode, error: auth.error });
      if (!res.writableEnded) res.end();
      return;
    }

    const activeKeyId: string | null = auth.key.id;
    const activeKeySuffix: string | null = auth.key.keySuffix;
    const integration = getServerIntegrationConfig();

    const useBuiltinFree =
      sujithCfg?.provider !== 'custom-http' && integration.mode === 'builtin-free';
    const customGatewayUrl =
      sujithCfg?.provider === 'custom-http'
        ? sujithCfg.customEndpointUrl
        : integration.gatewayUrl;
    const hasValidGateway =
      useBuiltinFree || Boolean(customGatewayUrl && isValidApiBaseUrl(customGatewayUrl));

    if (!hasValidGateway) {
      const msg =
        'Custom SUJITH Backend Gateway URL is invalid. Check your URL in SUJITH API Keys or clear it to use the Built-in Lifetime Free Gateway.';
      sendEvent({ type: 'error', code: 503, errorCode: 'integration_required', error: msg });
      if (!res.writableEnded) res.end();
      return;
    }

    const canCompileApk = envCaps.java && envCaps.gradle && envCaps.androidSdk;

    const platformDirective =
      platform === 'android'
        ? `ACTIVE ENGINE: AndroidBuildEngine (STRICTLY NATIVE ANDROID ONLY).
Container capabilities: Java=${envCaps.java ? envCaps.javaVersion : 'missing'}, Gradle=${envCaps.gradle ? envCaps.gradleVersion : 'missing'}, Android SDK=${envCaps.androidSdk ? 'installed' : 'missing'}, ADB=${envCaps.adb ? 'installed' : 'missing'}.

CRITICAL ISOLATION & ZERO-MIXING RULES:
1. Build a REAL, complete NATIVE ANDROID project inside this isolated \`android-app/\` workspace using **Kotlin (or Java when requested) + Jetpack Compose / Material 3 + Android XML + Gradle Kotlin DSL**.
2. STRICTLY FORBIDDEN: NEVER create \`package.json\`, \`index.html\`, \`vite.config.ts\`, React, CSS, or any web preview files inside an Android build. NEVER mix Website and Android technologies.
3. Standard native Android project structure you MUST write on disk:
   - \`gradle.properties\` (\`org.gradle.jvmargs=-Xmx2048m\`, \`android.useAndroidX=true\`)
   - \`settings.gradle.kts\` (pluginManagement + dependencyResolutionManagement + \`rootProject.name\`)
   - \`build.gradle.kts\` (top-level Android Gradle Plugin & Kotlin Android plugin versions)
   - \`app/build.gradle.kts\` (compileSdk, minSdk, targetSdk, namespace, applicationId, Jetpack Compose or viewBinding, Material3)
   - \`app/proguard-rules.pro\`
   - \`app/src/main/AndroidManifest.xml\`
   - \`app/src/main/res/values/strings.xml\` & \`app/src/main/res/values/themes.xml\`
   - \`app/src/main/java/com/sujith/app/MainActivity.kt\` and modular Kotlin files
4. ${
            canCompileApk
              ? 'Java, Gradle, and Android SDK ARE available. Run `gradle assembleDebug` via `run_terminal_command` and verify `.apk` output.'
              : 'Java JDK / Gradle / Android SDK are not installed in this Linux container. Validate structure via `start_and_verify_preview` and clearly inform the user that exporting the Android Source ZIP compiles the APK in Android Studio.'
          }`
        : `ACTIVE ENGINE: WebsiteBuildEngine (STRICTLY WEB DEVELOPMENT TECHNOLOGIES ONLY).
Container capabilities: Node ${envCaps.node || 'none'}, npm ${envCaps.npm || 'none'}, Python ${envCaps.python3 || 'none'}, Git ${envCaps.git || 'none'}.

CRITICAL ISOLATION & REAL FULL-STACK RULES:
1. STRICTLY FORBIDDEN: NEVER create Android files (\`.kt\`, \`.java\`, \`.gradle\`, \`AndroidManifest.xml\`). Use real website development technologies only.
2. Build complete, production-ready multi-file applications using **React 19 + TypeScript + Vite + Tailwind CSS v4**.
3. Standard Vite + React + TypeScript workspace layout with \`package.json\`, \`tsconfig.json\`, \`vite.config.ts\` (\`base: './'\`), \`index.html\`, \`src/index.css\`, and modular \`src/components/*.tsx\`.
4. After writing source files, run \`npm install --no-audit --no-fund --prefer-offline\`, \`npx tsc --noEmit\`, and \`npm run build\`, then verify preview with \`start_and_verify_preview\`.`;

    const workflowDirective =
      platform === 'android'
        ? `WORKFLOW YOU MUST FOLLOW:
1. Call \`plan_requirements\` first.
2. Call \`list_workspace_files\` to inspect existing Android files.
3. Create real, complete native Kotlin/Gradle/XML files using \`write_workspace_file\`.
4. Call \`start_and_verify_preview\`.
5. Call \`update_requirements_status\` with actual observed evidence.`
        : `WORKFLOW YOU MUST FOLLOW:
1. Call \`plan_requirements\` first.
2. Call \`list_workspace_files\` to inspect the workspace.
3. Write complete modular files via \`write_workspace_file\` / \`edit_workspace_file\`.
4. Execute \`npm install --no-audit --no-fund --prefer-offline\`, \`npx tsc --noEmit\`, \`npm run build\` via \`run_terminal_command\`.
5. Call \`start_and_verify_preview\`.
6. Call \`update_requirements_status\` with real observed evidence.`;

    const systemInstruction = [
      `You are SUJITH AI — an autonomous, production-grade Software Engineering Agent.`,
      `You operate directly on a real isolated project directory on disk using tool calls.`,
      `NEVER claim to create files, run commands, pass builds, or verify previews unless you ACTUALLY called the corresponding tools and observed real passing outputs.`,
      platformDirective,
      workflowDirective,
      body.customSystemInstruction?.trim()
        ? `User instructions: ${body.customSystemInstruction.trim()}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const agentStartedAt = Date.now();
    const MAX_ROUNDS = 24;
    const detectedErrorOnceRef = { value: false };

    sendEvent({
      type: 'agent_status',
      status: 'Thinking',
      actionKind: 'thought',
      resolvedModel: displayModel,
      provider,
      platform,
    });

    let totalInputTokens = 0;
    let totalOutputTokens = 0;

    const endpointUrl = useBuiltinFree
      ? ''
      : resolveOpenAiCompatibleEndpoint(customGatewayUrl, '/chat/completions');
    const rawTargetModel = (
      (sujithCfg?.upstreamModel && sujithCfg.upstreamModel.trim()) ||
      displayModel
    )
      .trim()
      .replace(/\s+/g, '-');
    const gatewayApiKey =
      sujithCfg?.provider === 'custom-http'
        ? (integration.customModelApiKey || integration.gatewayApiKey).trim()
        : integration.gatewayApiKey.trim();
    const aliasKey = `${(customGatewayUrl || 'builtin').replace(/\/+$/, '').toLowerCase()}:${rawTargetModel.toLowerCase()}`;
    let activeModel = gatewayModelAliases.get(aliasKey) || rawTargetModel;
    if (!useBuiltinFree && !gatewayModelAliases.has(aliasKey)) {
      activeModel = await resolveEffectiveGatewayModel(customGatewayUrl, gatewayApiKey, rawTargetModel, 'text');
      gatewayModelAliases.set(aliasKey, activeModel);
    }

    const openAiMessages: Array<Record<string, unknown>> = [
      { role: 'system', content: systemInstruction },
      ...body.messages.map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: buildGatewayUserContent(m),
      })),
    ];

    for (let round = 0; round < MAX_ROUNDS; round += 1) {
      if (aborted) break;
      sendEvent({
        type: 'agent_status',
        status: round === 0 ? 'Thinking' : 'Working',
        actionKind: 'thought',
      });
      const roundStartedAt = Date.now();

      type RoundResponseShape = {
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
      };

      let data: RoundResponseShape;

      if (useBuiltinFree) {
        data = await runBuiltinFreeBuilderRound({
          modelId: displayModel,
          messages: openAiMessages,
          tools: OPENAI_BUILDER_TOOLS,
          round,
        });
      } else {
        let resp = await fetchGatewaySafely(
          endpointUrl,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(gatewayApiKey ? { Authorization: `Bearer ${gatewayApiKey}` } : {}),
            },
            body: JSON.stringify({
              model: activeModel,
              messages: openAiMessages,
              tools: OPENAI_BUILDER_TOOLS,
              tool_choice: 'auto',
              stream: false,
            }),
          },
          60000
        );

        if (!resp.ok) {
          const errText = await resp.text().catch(() => '');
          const isModelErr =
            (resp.status === 404 || resp.status === 400) &&
            /not found|try pulling it first|model.*does not exist|invalid.*model/i.test(errText);
          if (isModelErr) {
            const available = await queryGatewayAvailableModels(customGatewayUrl, gatewayApiKey, true);
            const fallbackModel =
              available.find((m) => m.toLowerCase() !== activeModel.toLowerCase()) || available[0];
            if (fallbackModel && fallbackModel.toLowerCase() !== activeModel.toLowerCase()) {
              console.warn(
                `[Builder Agent] Model "${activeModel}" returned ${resp.status}. Dynamically re-routing to installed model "${fallbackModel}".`
              );
              activeModel = fallbackModel;
              gatewayModelAliases.set(aliasKey, fallbackModel);
              const retryResp = await fetchGatewaySafely(
                endpointUrl,
                {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    ...(gatewayApiKey ? { Authorization: `Bearer ${gatewayApiKey}` } : {}),
                  },
                  body: JSON.stringify({
                    model: activeModel,
                    messages: openAiMessages,
                    tools: OPENAI_BUILDER_TOOLS,
                    tool_choice: 'auto',
                    stream: false,
                  }),
                },
                60000
              );
              if (retryResp.ok) {
                resp = retryResp;
              } else {
                const retryErr = await retryResp.text().catch(() => '');
                throw new Error(
                  `SUJITH Gateway (${retryResp.status}): ${redactSecrets(retryErr || errText).slice(0, 220)}`
                );
              }
            } else {
              throw new Error(`SUJITH Gateway (${resp.status}): ${redactSecrets(errText).slice(0, 220)}`);
            }
          } else {
            throw new Error(`SUJITH Gateway (${resp.status}): ${redactSecrets(errText).slice(0, 220)}`);
          }
        }

        data = (await resp.json()) as RoundResponseShape;
      }

      if (data.usage) {
        totalInputTokens += Math.max(0, Number(data.usage.prompt_tokens || 0));
        totalOutputTokens += Math.max(0, Number(data.usage.completion_tokens || 0));
      }

      const msg = data.choices?.[0]?.message;
      const thoughtDurationSec = Math.max(1, Math.round((Date.now() - roundStartedAt) / 1000));
      sendEvent({
        type: 'thought',
        durationSec: thoughtDurationSec,
        summary: '',
      });

      const toolCalls = Array.isArray(msg?.tool_calls) ? msg.tool_calls : [];
      if (msg) {
        openAiMessages.push({
          role: 'assistant',
          content: msg.content || '',
          ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
        });
      }

      if (toolCalls.length === 0) {
        const textOut = typeof msg?.content === 'string' ? msg.content : '';
        if (textOut) {
          sendEvent({ type: 'message_chunk', text: textOut });
        }
        break;
      }

      for (let idx = 0; idx < toolCalls.length; idx += 1) {
        if (aborted) break;
        const tc = toolCalls[idx];
        const toolName = tc.function?.name || '';
        let parsedArgs: Record<string, unknown> = {};
        try {
          parsedArgs = tc.function?.arguments ? JSON.parse(tc.function.arguments) : {};
        } catch {
          parsedArgs = {};
        }
        const resultObj = await executeBuilderToolCall({
          call: { id: tc.id || `call_${round}_${idx}`, name: toolName, args: parsedArgs },
          round,
          projectId,
          platform,
          detectedErrorOnceRef,
          sendEvent,
        });
        openAiMessages.push({
          role: 'tool',
          tool_call_id: tc.id || `call_${round}_${idx}`,
          content: JSON.stringify(resultObj),
        });
      }
    }

    const finalReport = await verifyWorkspace(projectId, platform);
    const finalBuildHealthy =
      platform === 'android'
        ? finalReport.filesVerifiedCount > 0 && finalReport.syntaxCheckPassed
        : finalReport.overallPassed;

    sendEvent({ type: 'checks_update', report: finalReport });
    sendEvent({ type: 'workspace_sync', state: getWorkspaceState(projectId, platform) });
    sendEvent({
      type: 'agent_status',
      status: finalBuildHealthy ? 'Build complete' : 'Error fix needed',
      actionKind: finalBuildHealthy ? 'complete' : 'error',
    });

    if (activeKeyId) {
      recordPlatformExecution({
        endpoint: '/api/agent/build/stream',
        modelId: displayModel,
        keyId: activeKeyId,
        keySuffix: activeKeySuffix,
        statusCode: 200,
        ok: true,
        latencyMs: Date.now() - agentStartedAt,
        modality: 'text',
        inputTokens: totalInputTokens,
        outputTokens: totalOutputTokens,
        totalTokens: totalInputTokens + totalOutputTokens,
        summary: `Builder Agent (${platform})`,
      });
    }

    if (!aborted) {
      sendEvent({ type: 'done', resolvedModel: displayModel, provider, platform });
      res.end();
    }
  } catch (err: unknown) {
    const parsed = parseProviderError(err);
    sendEvent({ type: 'error', code: parsed.code, error: parsed.userMessage });
    if (!res.writableEnded) {
      res.end();
    }
  }
}
