export type WorkspaceView =
  | 'home'
  | 'history'
  | 'build'
  | 'my-apps'
  | 'gallery'
  | 'dashboard'
  | 'docs'
  | 'notifications'
  | 'api-keys'
  | 'arena'
  | 'model-studio'
  | 'api-playground'
  | 'prompts'
  | 'settings'
  | 'upgrade'
  | 'termux'
  | 'github';

export type EngineStatus = 'READY' | 'THINKING' | 'ERROR';

export type BuildPlatform = 'website' | 'android';

export interface Attachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'text' | 'binary';
  data: string; // base64 for image/binary, UTF-8 text for text
  previewUrl?: string;
}

export interface GroundingSource {
  uri: string;
  title: string;
}

export interface GeneratedMedia {
  kind: 'image' | 'video' | 'audio' | 'voice';
  mimeType: string;
  dataUrl: string;
  caption?: string;
}

export interface FailedRequestMeta {
  prompt: string;
  attachments?: Attachment[];
  modelPreset?: string;
  thinkingOverride?: AppSettings['thinkingOverride'];
  enableSearch?: boolean;
  errorCode?: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  attachments?: Attachment[];
  media?: GeneratedMedia[];
  sources?: GroundingSource[];
  modelLabel?: string;
  isError?: boolean;
  errorCode?: number;
  failedRequestMeta?: FailedRequestMeta;
}

export interface ChatSession {
  id: string;
  number: number;
  title: string;
  createdAt: number;
  updatedAt: number;
  bookmarked: boolean;
  messages: ChatMessage[];
}

export type ModelProviderStyle = 'sujith';

export type ModelCategory =
  | 'flagship'
  | 'reasoning'
  | 'coding'
  | 'vision'
  | 'lightweight';

export type ModelModality = 'text' | 'image' | 'video' | 'audio' | 'voice';

export interface ModelCapabilityFlags {
  text: boolean;
  reasoning: boolean;
  coding: boolean;
  vision: boolean;
  imageGen: boolean;
  videoGen: boolean;
  audioGen: boolean;
  voiceTts: boolean;
  search: boolean;
  urlContext: boolean;
  streaming: boolean;
  fileUpload: boolean;
  agentTools: boolean;
}

export interface ModelOption {
  id: string;
  label: string;
  actualModelId: string;
  providerName: string;
  requiresKey: boolean;
  providerBadge: string;
  description: string;
  iconStyle: ModelProviderStyle;
  supportsSearch: boolean;
  category?: ModelCategory;
  contextWindow?: string;
  releaseYear?: string;
  modality?: ModelModality;
  capabilities?: ModelCapabilityFlags;
  isSujithCore?: boolean;
  isCustom?: boolean;
  upstreamModel?: string;
  customEndpointUrl?: string;
  systemInstruction?: string;
}

export interface SujithProjectRecord {
  id: string;
  name: string;
  projectNumber: string;
  billingTier: string;
  createdAt: number;
}

export interface SujithApiKeyPublic {
  id: string;
  name: string;
  projectId: string;
  projectName: string;
  projectNumber: string;
  userId?: string;
  keyPrefix: string;
  keySuffix: string;
  createdAt: number;
  expiresAt: number | null;
  revoked: boolean;
  permissions?: string[];
  rateLimitPerMin: number;
  monthlyLimit: number;
  usageCount: number;
  errorCount: number;
  inputTokens?: number;
  outputTokens?: number;
  tokensUsed: number;
  lastUsedAt: number | null;
  billingTier: string;
}

export type SujithUpstreamProvider = 'sujith' | 'custom-http';

export type ModelRuntimeStatus =
  | 'operational'
  | 'available'
  | 'connecting'
  | 'unavailable'
  | 'integration_required'
  | 'authentication_error'
  | 'unsupported_capability'
  | 'disabled';

export interface SujithModelRuntimeInfo {
  id: string; // e.g. 'sujith-1-astra'
  modelId: string; // e.g. 'SUJITH-1-ASTRA'
  purpose: string;
  description: string;
  modality: ModelModality;
  category?: ModelCategory;
  contextWindow?: string;
  releaseYear?: string;
  providerName?: string;
  isCustom?: boolean;
  enabled: boolean;
  available: boolean;
  status: ModelRuntimeStatus;
  unavailableReason: string | null;
  integrationType: 'builtin-free' | 'sujith-gateway' | 'custom-gateway' | 'unconfigured';
  provider: SujithUpstreamProvider;
  upstreamModel: string;
  customEndpointUrl: string;
  systemInstruction: string;
  supportsStreaming: boolean;
  capabilities: ModelCapabilityFlags;
  totalRequests: number;
  successCount: number;
  errorCount: number;
  inputTokens?: number;
  outputTokens?: number;
  tokensUsed?: number;
  avgLatencyMs: number;
  lastLatencyMs?: number | null;
  lastCheckedAt?: number | null;
  lastUsedAt: number | null;
  lastError: string | null;
}

export interface SujithRequestLog {
  id: string;
  timestamp: number;
  endpoint: string;
  modelId: string;
  upstreamModel?: string;
  keyId: string | null;
  keySuffix: string | null;
  statusCode: number;
  ok: boolean;
  latencyMs: number;
  modality: ModelModality;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  summary: string;
  error: string | null;
}

export type KeyConnectionStatus =
  | 'not_connected'
  | 'connecting'
  | 'operational'
  | 'invalid_key'
  | 'authentication_error'
  | 'integration_required'
  | 'backend_error'
  | 'service_unavailable';

export type KeyAuthStatus = 'unconfigured' | 'active' | 'revoked' | 'expired' | 'invalid';

export interface KeyTestDiagnosticItem {
  name: string;
  status: 'connected' | 'operational' | 'pending' | 'failed' | 'warning';
  label: string;
  detail?: string;
}

export interface KeyTestDiagnostics {
  apiKeyAuth: KeyTestDiagnosticItem;
  backendServer: KeyTestDiagnosticItem;
  databaseConnection: KeyTestDiagnosticItem;
  modelRegistry: KeyTestDiagnosticItem;
  modelIntegration: KeyTestDiagnosticItem;
  aiResponseTest: KeyTestDiagnosticItem;
  overallStatus: KeyTestDiagnosticItem;
}

export interface SujithKeyPublicStatus {
  configured: boolean;
  keyConfigured: boolean;
  clientKeyConfigured: boolean;
  clientKeyPreview: string | null;
  source: 'settings' | 'env' | 'none';
  maskedPreview: string | null;
  authStatus: KeyAuthStatus;
  connectionStatus: KeyConnectionStatus;
  integrationConfigured: boolean;
  integrationMode: 'builtin-free' | 'sujith-gateway' | 'custom-gateway' | 'unconfigured';
  gatewayUrlPreview?: string | null;
  gatewaySource?: 'settings' | 'env' | 'builtin' | 'none';
  gatewayTokenConfigured?: boolean;
  updatedAt: number | null;
  lastTestedAt: number | null;
  lastTestOk: boolean | null;
  lastTestError: string | null;
  lastTestDetails?: {
    keyValid: boolean;
    backendOk: boolean;
    integrationConfigured: boolean;
    operationalModels: number;
    totalModels: number;
    latencyMs: number;
    diagnostics?: KeyTestDiagnostics;
  } | null;
}

export interface ProjectFile {
  id: string; // `${repoFullName}:${path}` or `local:${path}`
  repoFullName: string;
  branch: string;
  path: string;
  content: string;
  size: number;
  importedAt: number;
}

export interface SavedApp {
  id: string;
  name: string;
  description: string;
  code: string;
  updatedAt: number;
}

export interface AppNotification {
  id: string;
  title: string;
  detail: string;
  kind: 'info' | 'success' | 'error';
  createdAt: number;
  read: boolean;
}

export interface AppSettings {
  theme: 'light' | 'dark';
  themePreference?: 'light' | 'dark' | 'system';
  modelPreset: string;
  enableSearch: boolean;
  autoSpeak: boolean;
  thinkingOverride: 'auto' | 'low' | 'medium' | 'high' | 'xhigh';
  customSystemInstruction: string;
  speechLang: string;
  autoInstallDeps: boolean;
  strictTypeCheck: boolean;
  generateHostingConfigs: boolean;
  autoAndroidPermissions: boolean;
  adbAutoDiscovery: boolean;
  targetJavaVersion: '17' | '21';
  // General
  appLanguage?: string;
  startupView?: 'new-chat' | 'last-chat';
  sendWithEnter?: boolean;
  streamResponses?: boolean;
  // Notifications
  pushNotifications?: boolean;
  responseNotifications?: boolean;
  soundEffects?: boolean;
  // Voice & Audio
  voiceName?: string;
  speechSpeed?: number;
  microphoneGain?: 'normal' | 'high' | 'studio';
  liveVoiceAutoSend?: boolean;
  // Appearance
  chatDensity?: 'comfortable' | 'compact';
  fontSize?: 'small' | 'medium' | 'large';
  accentColor?: 'blue' | 'indigo' | 'emerald' | 'slate';
  // Personalization & Memory
  memoryEnabled?: boolean;
  rememberPreferences?: boolean;
  personalizationNotes?: string;
  responseTone?: 'balanced' | 'concise' | 'detailed' | 'technical';
  // Safety & Privacy
  improveModelOptIn?: boolean;
  contentSafetyFilter?: 'standard' | 'strict' | 'minimal';
  redactSensitiveLogs?: boolean;
  saveChatHistory?: boolean;
  // Security & Login
  sessionPersistence?: boolean;
  requireKeyVerification?: boolean;
  // Image Generation
  imageQuality?: 'standard' | 'hd' | 'ultra';
  imageAspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  imageStyle?: 'natural' | 'vivid' | 'minimal';
  // Video Generation
  videoQuality?: 'standard' | 'high';
  videoDurationSec?: 5 | 8 | 10;
  videoResolution?: '720p' | '1080p';
  videoAspectRatio?: '16:9' | '9:16' | '1:1';
  // Search & Research
  deepResearchMode?: boolean;
  citeSourcesInline?: boolean;
  searchFreshness?: 'any' | 'week' | 'month';
  // Agent Configuration
  agentAutoVerify?: boolean;
  agentShellTool?: boolean;
  agentFileWriteTool?: boolean;
  agentWebFetchTool?: boolean;
}

export { ALL_REAL_MODELS as MODEL_OPTIONS, SUJITH_PLATFORM_MODELS } from './lib/modelsCatalog';

export interface WorkspaceFileEntry {
  path: string;
  size: number;
  language: string;
  updatedAt: number;
}

export interface WorkspaceServerStatus {
  running: boolean;
  port: number | null;
  pid: number | null;
  mode: 'none' | 'dev-server' | 'static-http';
  previewUrl: string | null;
  startedAt: number | null;
  logs: string[];
  error: string | null;
}

export interface BuildRequirement {
  id: string;
  title: string;
  status: 'pending' | 'verified' | 'failed';
  evidence: string;
}

export interface CompilerErrorMarker {
  file?: string;
  line?: number;
  message: string;
}

export interface CheckCriterionScore {
  key: string;
  label: string;
  score: number;
  max: number;
  passed: boolean;
  evidence: string;
}

export interface EnvironmentCapabilities {
  node: string | null;
  npm: string | null;
  python3: string | null;
  git: string | null;
  java: boolean;
  javaVersion: string | null;
  gradle: boolean;
  gradleVersion: string | null;
  androidSdk: boolean;
  adb: boolean;
  adbDevices: string[];
}

export interface WorkspaceArtifactEntry {
  name: string;
  path: string;
  kind: 'apk' | 'aab' | 'web-dist' | 'other';
  size: number;
}

export interface WorkspaceVerificationReport {
  timestamp: number;
  overallPassed: boolean;
  totalScore: number;
  maxScore: number;
  platform: BuildPlatform;
  projectType: 'static-web' | 'node-vite' | 'nextjs' | 'android-native' | 'empty';
  environmentCapabilities: EnvironmentCapabilities;
  filesVerifiedCount: number;
  buildExecuted: boolean;
  buildExitCode: number | null;
  buildOutput: string;
  syntaxCheckPassed: boolean;
  syntaxErrors: CompilerErrorMarker[];
  previewHttpStatus: number | null;
  previewReachable: boolean;
  previewContentNonEmpty: boolean;
  previewError: string | null;
  artifacts: WorkspaceArtifactEntry[];
  breakdown: CheckCriterionScore[];
}

export interface PublishResult {
  ok: boolean;
  platform: BuildPlatform;
  mode: 'website-host' | 'website-config' | 'android-apk' | 'android-aab' | 'unavailable-toolchain';
  publishedUrl: string | null;
  artifacts: WorkspaceArtifactEntry[];
  logs: string;
  missingTools: string[];
  instructions: string[];
}

export interface AgentTimelineStep {
  id: string;
  kind: 'thought' | 'read' | 'edit' | 'command' | 'verify' | 'plan' | 'fix';
  label: string;
  detail?: string;
  durationSec?: number;
  status: 'running' | 'success' | 'error';
  files?: Array<{ path: string; verified: boolean; bytes?: number }>;
  command?: string;
  exitCode?: number | null;
  output?: string;
}

export interface WorkspaceSummary {
  id: string;
  title: string;
  description: string;
  source: 'by-you' | 'github' | 'gallery';
  platform: BuildPlatform;
  filesCount: number;
  filesPreview: string[];
  projectType: 'static-web' | 'node-vite' | 'nextjs' | 'android-native' | 'empty';
  score: number | null;
  overallPassed: boolean | null;
  serverRunning: boolean;
  createdAt: number;
  updatedAt: number;
}
