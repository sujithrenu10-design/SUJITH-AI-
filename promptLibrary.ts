export type PromptPresetCategory =
  | 'coding'
  | 'architecture'
  | 'debugging'
  | 'study'
  | 'research';

export interface PromptPresetItem {
  id: string;
  title: string;
  category: PromptPresetCategory;
  recommendedModelId: string;
  recommendedModelLabel: string;
  summary: string;
  prompt: string;
  isUserCreated?: boolean;
}

export const CURATED_PROMPT_PRESETS: PromptPresetItem[] = [
  {
    id: 'coding-fullstack-feature',
    title: 'Full-Stack Feature Blueprint & Code',
    category: 'coding',
    recommendedModelId: 'sujith-c1-forge',
    recommendedModelLabel: 'SUJITH-C1-FORGE',
    summary: 'Design data schema, backend REST API route, and responsive React UI together.',
    prompt:
      'Build a production-ready feature for [describe feature]. Include: 1) TypeScript interfaces, 2) Express route handlers with strict validation and error states, and 3) modular React + Tailwind components ready to integrate.',
  },
  {
    id: 'coding-refactor-clean',
    title: 'Refactor & Eliminate Technical Debt',
    category: 'coding',
    recommendedModelId: 'sujith-c1-forge',
    recommendedModelLabel: 'SUJITH-C1-FORGE',
    summary: 'Simplify complex functions into readable, type-safe, zero-duplication TypeScript.',
    prompt:
      'Refactor the following code to improve readability, strict TypeScript typing, edge-case handling, and modular separation without changing behavior. Show before/after highlights briefly:\n\n```\n[paste code]\n```',
  },
  {
    id: 'arch-system-scale',
    title: 'System Architecture & Trade-Off Review',
    category: 'architecture',
    recommendedModelId: 'sujith-c2-architect',
    recommendedModelLabel: 'SUJITH-C2-ARCHITECT',
    summary: 'Evaluate latency, persistence, caching, failure modes, and clean component boundaries.',
    prompt:
      'Design a resilient system architecture for [describe app or service]. Provide an ASCII component diagram, storage schema, API contracts, failure recovery strategy, and concrete trade-offs.',
  },
  {
    id: 'arch-api-spec',
    title: 'REST API Contract & Auth Guard Design',
    category: 'architecture',
    recommendedModelId: 'sujith-2-nexus',
    recommendedModelLabel: 'SUJITH-2-NEXUS',
    summary: 'Draft clean OpenAI-style endpoints, rate limiting, and validation rules.',
    prompt:
      'Draft an OpenAPI-style REST contract for [describe domain]. Define exact request/response JSON shapes, HTTP status codes (200, 400, 401, 429, 503), authentication headers, and pagination.',
  },
  {
    id: 'debug-root-cause',
    title: 'Root-Cause Bug Investigation',
    category: 'debugging',
    recommendedModelId: 'sujith-c2-architect',
    recommendedModelLabel: 'SUJITH-C2-ARCHITECT',
    summary: 'Trace stack errors, race conditions, and async state mismatches to the exact line.',
    prompt:
      'Diagnose the root cause of this error step by step, identify any subtle async/state bugs, and provide the minimal verified fix:\n\nError:\n[paste error log]\n\nRelevant Code:\n[paste snippet]',
  },
  {
    id: 'debug-security-hardening',
    title: 'Backend Security & Input Audit',
    category: 'debugging',
    recommendedModelId: 'sujith-r1-logic',
    recommendedModelLabel: 'SUJITH-R1-LOGIC',
    summary: 'Audit API endpoints for auth bypass, unsafe URL fetching, and secret leaks.',
    prompt:
      'Audit this backend endpoint code for authentication gaps, unsafe URL handling, injection risks, secret exposure in logs, and missing validation. Return concrete fixes for each finding:\n\n```\n[paste route handler]\n```',
  },
  {
    id: 'study-concept-mastery',
    title: 'Deep Concept Breakdown & Intuition',
    category: 'study',
    recommendedModelId: 'sujith-r1-logic',
    recommendedModelLabel: 'SUJITH-R1-LOGIC',
    summary: 'Master difficult CS, math, or engineering topics from first principles with examples.',
    prompt:
      'Explain [topic or theorem] from first principles so I build lasting intuition. Structure as: 1) Core mental model in plain English, 2) Concrete worked example, 3) Common misconceptions to avoid, 4) 3 active-recall check questions.',
  },
  {
    id: 'study-exam-sprint',
    title: 'Active-Recall Quiz & Exam Drills',
    category: 'study',
    recommendedModelId: 'sujith-r2-math',
    recommendedModelLabel: 'SUJITH-R2-MATH',
    summary: 'Generate progressive practice problems with step-by-step verification hints.',
    prompt:
      'Create a 5-question progressive practice drill on [subject / syllabus topic] mixing conceptual, numerical, and debugging questions. Ask me Question 1 first, wait for my answer, then grade and explain step-by-step.',
  },
  {
    id: 'study-bilingual-notes',
    title: 'Bilingual Tamil + English Study Guide',
    category: 'study',
    recommendedModelId: 'sujith-l3-lingua',
    recommendedModelLabel: 'SUJITH-L3-LINGUA',
    summary: 'Clear technical concepts explained cleanly in Tanglish / Tamil paired with English terms.',
    prompt:
      'Explain [topic] clearly in simple Tamil mixed with standard English technical terms (Tanglish-friendly study notes) with key formulas, real-world analogies, and a quick revision summary table.',
  },
  {
    id: 'research-comparison-matrix',
    title: 'Technical Comparison & Decision Matrix',
    category: 'research',
    recommendedModelId: 'sujith-3-omega',
    recommendedModelLabel: 'SUJITH-3-OMEGA',
    summary: 'Compare frameworks, databases, or architectures across performance, cost, and ops.',
    prompt:
      'Compare [Option A] vs [Option B] vs [Option C] for building [use case]. Build a factual Markdown comparison matrix covering latency, developer ergonomics, scaling limits, failure modes, and a clear recommendation.',
  },
];

const CUSTOM_PROMPTS_STORAGE_KEY = 'sujith_custom_prompt_presets_v1';

export function loadUserPromptPresets(): PromptPresetItem[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PROMPTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PromptPresetItem[];
    return Array.isArray(parsed) ? parsed.filter((p) => p && p.id && p.title && p.prompt) : [];
  } catch {
    return [];
  }
}

export function saveUserPromptPresets(items: PromptPresetItem[]): void {
  try {
    localStorage.setItem(CUSTOM_PROMPTS_STORAGE_KEY, JSON.stringify(items.slice(0, 60)));
  } catch {
    // ignore storage errors
  }
}
