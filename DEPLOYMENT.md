# SUJITH AI Platform — Deployment & Operations Guide

SUJITH AI runs as a full-stack React + Vite + Express TypeScript server on port `3000`, hosting the curated catalog of 16 original SUJITH AI models plus Custom SUJITH Models, single `sk-sujith-...` API key authentication, centralized model routing, encrypted keystore & request telemetry, and the `/api/v1/*` API platform.

## 1. Environment Variables & Gateway Setup

Users authenticate with a single `sk-sujith-...` API key managed under **Settings > SUJITH API Keys**, where they can also configure the SUJITH Backend Gateway URL directly in-app or via `.env`:

| Variable | Required | Purpose |
| --- | --- | --- |
| `SUJITH_API_URL` | Yes (or via UI) | OpenAI-compatible SUJITH Backend Gateway URL routing all core SUJITH models. |
| `SUJITH_API_KEY` | Optional | Optional gateway bearer token if your SUJITH Backend Gateway requires authentication. |
| `CUSTOM_MODEL_API_KEY` | Optional | Optional fallback bearer token for custom model routes. |
| `SUJITH_SECRET_KEY` | Optional | Server secret used to derive the AES-256-GCM encryption key for persisted credentials. |
| `PORT` | Optional | HTTP port (default `3000`). |
| `NODE_ENV` | Production | Set `NODE_ENV=production` when serving compiled `dist/`. |

## 2. Production Build, Test & Start

```bash
npm install
npm test
npm run build
NODE_ENV=production npm start
```

The Express backend stores projects, SHA-256 key hashes (`sk-sujith-...`), encrypted AES-256-GCM user keys & gateway settings, model configurations, salted `scrypt` user accounts, session hashes, and bounded usage/request logs atomically on disk under `.sujith-data/`.

## 3. SUJITH API v1 Quickstart

1. Generate an `sk-sujith-...` key and set your SUJITH Backend Gateway URL under **Settings > SUJITH API Keys**.
2. Authenticate requests using `Authorization: Bearer sk-sujith-...`:

```bash
# Discover all SUJITH AI models with live status & capabilities
curl -H "Authorization: Bearer sk-sujith-YOUR_KEY" \
  http://localhost:3000/api/v1/models

# Chat / Reasoning / Code completion
curl -X POST http://localhost:3000/api/v1/chat/completions \
  -H "Authorization: Bearer sk-sujith-YOUR_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"SUJITH-1-ASTRA","messages":[{"role":"user","content":"Hello"}]}'

# Modality endpoints (capability-checked against the model registry)
# POST /api/v1/images/generations
# POST /api/v1/videos/generations
# POST /api/v1/audio/generations
```
