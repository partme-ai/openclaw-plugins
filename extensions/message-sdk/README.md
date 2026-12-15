# OpenClaw Message SDK

Delivery telemetry from `dispatchChannelMessage` uses OpenClaw's public diagnostics bus (`partme.delivery-recall.v1`). A `delivery.started` fact is emitted after a durable send-start record and shares a pseudonymous delivery ID with its final settlement. A `delivered` result is reported only after durable settlement or deferred broker confirmation; a duplicate replay and repeated `confirmDelivery()` do not report a second success. `retryable` reports a retry, `ambiguous` an uncertain final result, and `no-reply`/`cancelled` do not become false successes. Identity fields are pseudonyms in diagnostics and are never intended as Prometheus labels. Diagnostics disabled or an overloaded host queue can lose observations; the durable journal remains the delivery authority. Ack-pending recovery cannot restore an Agent run ID because the journal does not persist one.

<!-- README_STANDARD_START -->

> Standard reading order: positioning → architecture → flow → boundaries → installation → configuration → operations → deep dive.
> This block favors text diagrams that render reliably on npm; when applicable, deeper Mermaid diagrams remain in the repository's `doc/` design material.

[English](./README.md) | [简体中文](./README.zh-CN.md)

## 1. Component positioning

Provides shared primitives for Wire and Transcript channels. Component type: **Shared message SDK**.

| Item | Value |
|---|---|
| npm package | `@partme.ai/openclaw-message-sdk` |
| Version | `2026.12.15` |
| Plugin ID | `message-sdk` |
| Channel ID | — |
| OpenClaw | `>=2026.11.3` |
| Source | `extensions/message-sdk` |

## 2. At a glance

```text
[Raw channel messages and media]
          │
          ▼
┌──────────────────────────────────────────────────────────────┐
│ Inside OpenClaw Gateway: message-sdk
│ 1. Convert into UnifiedMessage and Envelope
│ 2. Apply queue, idempotency, and media boundaries
│ 3. Bridge OpenClaw inbound and reply pipelines
└──────────────────────────────────────────────────────────────┘
          │
          ▼
[Stable cross-plugin message contract]
```

## 3. Architecture and core flow

The component keeps protocol and platform differences inside its own boundary and exposes stable plugin, channel, hook, tool, or service contracts to OpenClaw.

```text
Raw channel messages and media
  │
  ▼
Convert into UnifiedMessage and Envelope
  │
  ▼
Apply queue, idempotency, and media boundaries
  │
  ▼
Bridge OpenClaw inbound and reply pipelines
  │
  ▼
Stable cross-plugin message contract

Failure path: Any failed stage: record a diagnosable error, then retry, reject, or degrade per component policy
```

## 4. Capabilities and boundaries

| Area | Contract |
|---|---|
| Owns | Provides shared primitives for Wire and Transcript channels |
| Does not own | It is not a standalone runtime channel |
| Input | Raw channel messages and media |
| Output | Stable cross-plugin message contract |
| Failure rule | Failures remain observable; authentication, boundary validation, and persistence failures must not be reported as success |

## 5. Quick start

```bash
npm install "@partme.ai/openclaw-message-sdk@2026.12.15"
```

Start with least-privilege configuration, then launch the Gateway. Validate connectivity, authorization, and recovery in an isolated profile before production use.

## 6. Configuration entry points

| Layer | Path |
|---|---|
| Plugin configuration | No runtime plugin configuration; consumers install it as an SDK dependency |
| Channel configuration | Not applicable |
| Configuration schema | `extensions/message-sdk/openclaw.plugin.json` |

Field definitions, environment variables, and complete examples remain in the preserved detailed reference below.

## 7. Operations, security, and troubleshooting

- Confirm the OpenClaw version, package version, manifest ID, and configuration key first.
- Keep credentials in environment variables or SecretRef values, never in logs, source control, or plaintext examples.
- Diagnose by layer: Gateway logs, plugin health, then the external dependency.
- Back up state before upgrades; for cursors, queues, or indexes, verify restart recovery and duplicate-delivery semantics.

## 8. Verification and deep dives

```bash
pnpm --filter "@partme.ai/openclaw-message-sdk" typecheck
pnpm --filter "@partme.ai/openclaw-message-sdk" test
pnpm --filter "@partme.ai/openclaw-message-sdk" build
```

- [Plugin architecture overview](../../doc/OpenClaw-Plugins-Architecture.md)
- [Unified plugin structure standard](../../doc/OpenClaw-Plugins-Structure-Standard.md)

## 9. Preserved detailed reference

The original configuration tables, protocol details, examples, and troubleshooting material continue below.

<!-- README_STANDARD_END -->


> Unified Message Format SDK — cross-channel message standard and shared utility library for all openclaw-plugins channel plugins.

[![npm](https://img.shields.io/badge/npm-@partme.ai%2Fopenclaw--message--sdk-blue)](https://www.npmjs.com/package/@partme.ai/openclaw-message-sdk)
[![Node](https://img.shields.io/badge/Node.js-22+-green)](https://nodejs.org)
[![License](https://img.shields.io/badge/License-MIT-green)](LICENSE)

[简体中文](./README.zh-CN.md) | English

---

## Overview

`@partme.ai/openclaw-message-sdk` is the foundational shared library for the openclaw-plugins ecosystem. It provides:

- **UnifiedMessage** — Common message structure shared by all IM channel plugins, supporting cross-channel routing
- **Media Parser Engine** — Extract images and files from Markdown/HTML/MEDIA directives/bare paths
- **HTTP Client** — Lightweight HTTP wrapper with timeout and exponential backoff retry
- **File Utilities** — MIME/extension mapping, file categorization
- **AI Capability Modules** — ASR speech recognition, OCR text recognition, TTS speech synthesis (optional imports)

The SDK has one direct runtime dependency, `undici`. As the shared runtime library for OpenClaw plugins, it requires the `openclaw >= 2026.11.3` peer; only `prom-client` is optional. Device-side and polyglot integrations should use the repository-level `sdk/typescript` package instead of treating this plugin runtime package as OpenClaw-independent. TypeScript consumers receive compiled declarations and a required Node type peer.

### Core Design Principles

- **No binary data in messages** — only file URL/path references
- **Optional base64 inlining** for small images (<1MB)
- Content type supports `text` / `markdown` / `mixed`
- `traceId` for end-to-end tracing throughout message generation, transmission, and delivery
- All types can be imported from the main entry, or via subpath imports for tree-shaking
- All 23 public runtime entrypoints resolve to compiled `dist/*.js`; published packages do not ship or execute `src/*.ts`

### Queue reliability

- `InboundMessageQueue` is bounded; `pushDetailed` distinguishes `duplicate` from `full`, and a full queue does not reserve an idempotency key. Wire dispatch raises a capacity error for upstream retry/backpressure instead of acknowledging it as a duplicate.
- If its immediate `onPush` handler fails, both the queue item and idempotency reservation are rolled back so delivery can be retried.
- `OutboundMessageQueue` is bounded across all sessions and round-robins generic pops while preserving per-session FIFO.
- `createKeyedRunQueue` bounds pending tasks and active keys. A timeout aborts the task cooperatively, but the next same-key task starts only after the timed-out task actually settles.
- Both queues are process-local buffers, not durable broker replacements.

### Media security

- Remote media defaults to OpenClaw's SSRF-guarded fetch path and enforces `maxSize` while streaming; oversized responses are cancelled before full buffering.
- Failed streaming downloads remove partial temp files. Successful files use UUID names, exclusive creation, and private `0600` permissions.
- Local media allowlists use real directory boundaries and `realpath` checks, preventing prefix confusion and symlink escape.

The character diagram provides a fast ownership view; the Mermaid diagram below preserves the renderable message flow:

```text
┌────────────── Channel plugin / Broker ──────────┐
│ connect · subscribe · publish · ACK · TLS/auth  │
└──────────────────────┬──────────────────────────┘
                       ▼
┌────────────── openclaw-message-sdk ─────────────┐
│ parse → UnifiedMessage → dedupe → keyed queue  │
│                 ├─ Wire Dispatch ───────────┐   │
│                 └─ Transcript Dispatch ─────┤   │
│                                             ▼   │
│ reply → serialize / media guard → deliver      │
└──────────────────────┬──────────────────────────┘
                       ▼
              OpenClaw 2026.12.11 Agent

Boundary: no Broker durability, cross-process exactly-once, or credential lifecycle
```

```mermaid
flowchart LR
    Source["Channel / Broker"] --> Inbound["Inbound queue<br/>duplicate vs full"]
    Inbound --> Keyed["Keyed run queue<br/>same-key serial"]
    Keyed --> Agent["OpenClaw Agent"]
    Agent --> Outbound["Outbound queue<br/>bounded round-robin"]
    Outbound --> Adapter["Channel adapter"]
```

### Release contract gates

```text
23 package exports
       │
       ├─ verify:package ───→ every JS/DTS target exists and imports
       ├─ verify:consumers ─→ 82 production files / 15 subpaths / 138 symbols
       ├─ verify:openclaw ──→ OpenClaw >= 2026.11.3 + 5 Hook Runtime symbols
       └─ benchmark ────────→ envelope and queue order-of-magnitude guard
                               │
                               ▼
                    prepack / prepublishOnly
```

```mermaid
flowchart LR
    B["tsup build<br/>23 JS + DTS entrypoints"] --> P["verify:package<br/>load every export"]
    P --> C["verify:consumers<br/>scan real plugin imports"]
    C --> O["verify:openclaw<br/>version + Hook Runtime"]
    O --> R["release artifact<br/>dist + bilingual docs"]
    M["benchmark<br/>envelope / queue"] -.-> R
    C -->|"missing subpath or symbol"| F["release fails"]
    O -->|"OpenClaw contract drift"| F
```

`verify:consumers` derives contracts from production TypeScript imports instead of a hand-maintained symbol list, so new consumers and subpaths automatically enter the next release check. The benchmark is a conservative local/CI regression guard, not a replacement for real Broker, media, or Agent load tests.

## Installation

```bash
npm install @partme.ai/openclaw-message-sdk
# or
pnpm add @partme.ai/openclaw-message-sdk
```

## Quick Start

```typescript
import {
  buildMessage,
  createImageRef,
  createMediaRef,
  serializeMessage,
  parseMessage,
  type UnifiedMessage,
} from "@partme.ai/openclaw-message-sdk";

// 1. Build a unified message
const msg = buildMessage({
  channel: "wecom",
  accountId: "default",
  userId: "user_zhangsan",
  text: "Please review this image",
  media: [
    createImageRef("https://cdn.example.com/img.png", undefined, "report.png"),
    createMediaRef(
      "https://cdn.example.com/data.pdf",
      "quarterly_report.pdf",
      2048000,
    ),
  ],
});

// 2. Serialize to JSON (for MQ cross-channel routing)
const json = serializeMessage(msg);

// 3. Deserialize with validation
const parsed = parseMessage(json);
if (parsed) {
  console.log(parsed.source.channel); // "wecom"
  console.log(parsed.traceId); // "lj8xk-abc12345"
}
```

---

## API Reference

### 1. UnifiedMessage

```typescript
interface UnifiedMessage {
  messageId: string; // Unique message ID, format: {channel}-{ts36}-{random6}
  traceId: string; // End-to-end tracing ID, format: {ts36}-{random8}
  timestamp: number; // Unix timestamp in milliseconds
  source: {
    channel: string; // Source channel (wecom, dingtalk, feishu...)
    accountId: string; // Account identifier
    userId: string; // User identifier
    chatType: "direct" | "group";
  };
  target?: {
    channels: string[]; // Target channel list
    routingRule?: string; // Routing rule name
  };
  contentType: "text" | "markdown" | "mixed";
  text: string; // Plain text (universal across all channels)
  markdown?: string; // Markdown content (preferred by Markdown channels)
  media: MediaReference[]; // Media reference list
  replyToMessageId?: string; // Original message being replied to
  metadata?: Record<string, unknown>; // Extended metadata
  direction: "inbound" | "outbound";
}
```

**Message Builders**

| Function                                                                | Description                                         |
| ----------------------------------------------------------------------- | --------------------------------------------------- |
| `buildMessage(params)`                                                  | General-purpose builder, auto-detects `contentType` |
| `buildTextMessage(channel, accountId, userId, text, chatType?)`         | Quick plain text message                            |
| `buildMediaMessage(channel, accountId, userId, text, media, chatType?)` | Quick media message                                 |

**Serialization**

| Function                   | Description                                                                 |
| -------------------------- | --------------------------------------------------------------------------- |
| `serializeMessage(msg)`    | Serialize to JSON string                                                    |
| `deserializeMessage(json)` | Deserialize without validation                                              |
| `parseMessage(input)`      | Safe deserialization with basic field validation, returns `null` on failure |
| `parseMessageAny(input)`   | Parse from `string/Buffer/Uint8Array/object`, auto-detects format           |

**Text Extraction** — Extract text from UnifiedMessage for channels with different capability levels:

| Function                   | Description                                                                                          |
| -------------------------- | ---------------------------------------------------------------------------------------------------- |
| `extractPlainText(msg)`    | Plain text extraction, Markdown downgraded to plain text, media replaced with `[image]` placeholders |
| `extractMarkdown(msg)`     | Markdown extraction, media replaced with `![name](url)` or file links                                |
| `parseMediaFromText(text)` | Parse media references from text (Markdown images / MEDIA: directives / bare URLs)                   |

**ID Generation**

```typescript
const traceId = generateTraceId(); // "lj8xk-abc12345"
const msgId = generateMessageId("wecom"); // "wecom-lj8xk-x7y9z1"
```

---

### 2. MediaReference

```typescript
interface MediaReference {
  url: string;
  kind: "image" | "video" | "audio" | "document" | "archive" | "other";
  mimeType: string;
  fileName?: string;
  sizeBytes?: number; // File size in bytes
  base64?: string; // Optional base64 for small images
  thumbnailUrl?: string;
  durationSeconds?: number; // Audio/video duration
  width?: number;
  height?: number;
}
```

**Constructors**

```typescript
// Generic media reference, auto-detects kind
const ref = createMediaRef(
  "https://cdn.example.com/data.pdf",
  "report.pdf",
  2048000,
);

// Image-specific (supports base64 inlining)
const img = createImageRef(
  "https://cdn.example.com/img.png",
  undefined,
  "photo.png",
);
```

**Type Detection**

```typescript
detectMediaKind("report.pdf"); // "document"
detectMediaKind("photo.jpg"); // "image"
detectMediaKind("song.mp3"); // "audio"
detectMediaKind("archive.zip"); // "archive"
detectMediaKindFromMime("image/webp"); // "image"
```

**Predefined Extension Sets**

```typescript
IMAGE_EXTENSIONS; // Set: png, jpg, jpeg, gif, webp, bmp, svg, ico, tiff, heic, heif
VIDEO_EXTENSIONS; // Set: mp4, mov, avi, mkv, webm, flv, wmv, m4v
AUDIO_EXTENSIONS; // Set: mp3, wav, ogg, m4a, amr, flac, aac, opus, wma
DOCUMENT_EXTENSIONS; // Set: pdf, doc, docx, xls, xlsx, ppt, pptx, txt, csv, md, rtf, odt, ods
ARCHIVE_EXTENSIONS; // Set: zip, rar, 7z, tar, gz, tgz, bz2
```

---

### 3. Media Parser Engine

The core tool for channel plugins to extract media references from AI reply text. Supports `MEDIA:` directives, Markdown images, and bare paths.

```typescript
import { extractMediaFromText } from "@partme.ai/openclaw-message-sdk";

const result = extractMediaFromText(
  "Processed image: ![](/tmp/photo.png)\n\nPDF report: [download](/tmp/report.pdf)",
  {
    removeFromText: true, // Remove media references from text after extraction
    checkExists: true, // Only extract files that actually exist on disk
    parseMediaLines: true, // Parse MEDIA: directive lines
    parseMarkdownImages: true,
    parseHtmlImages: true,
    parseBarePaths: true, // Bare paths: /tmp/abc.png
    parseMarkdownLinks: true, // Markdown file links
  },
);

// result.images  → [{ source: "/tmp/photo.png", type: "image", ... }]
// result.files   → [{ source: "/tmp/report.pdf", type: "file", ... }]
// result.all     → [...images, ...files]
// result.text    → Clean text with media references removed
```

**Convenience Functions**

```typescript
// Extract images only
const { text, images } = extractImagesFromText(text, options);

// Extract files only
const { text, files } = extractFilesFromText(text, options);
```

**Exported Path Utilities**

```typescript
import {
  isHttpUrl, // (value: string) => boolean
  isLocalReference, // Check if a value is a local path reference
  normalizeLocalPath, // Normalize local paths: MEDIA:/~/file:// → absolute path
  isImagePath, // (path: string) => boolean
  isNonImageFilePath, // (path: string) => boolean
  getExtension, // (path: string) => string  (no dot)
  detectMediaTypeFromPath, // → "image" | "audio" | "video" | "file"
  type ExtractedMedia,
  type MediaParseResult,
  type MediaParseOptions,
} from "@partme.ai/openclaw-message-sdk";
```

---

### 4. HTTP Client

```typescript
import {
  httpPost,
  httpGet,
  withRetry,
  HttpError,
  TimeoutError,
} from "@partme.ai/openclaw-message-sdk";

// POST JSON, 30s timeout by default
const data = await httpPost<{ token: string }>("https://api.example.com/auth", {
  appId: "xxx",
  secret: "yyy",
});

// GET JSON
const users = await httpGet<{ id: string; name: string }[]>(
  "https://api.example.com/users",
  { headers: { Authorization: "Bearer token" } },
);

// With retry (exponential backoff)
const result = await withRetry(() => fetchUnstableApi(), {
  maxRetries: 5,
  initialDelay: 500, // Start at 500ms
  maxDelay: 10000, // Cap at 10s
  backoffMultiplier: 2, // Double each time: 500 → 1000 → 2000 → 4000 → 8000
  shouldRetry: (err, attempt) => {
    // Default: network errors + 5xx status codes
    return defaultShouldRetry(err) && attempt <= 3;
  },
});
```

---

### 5. File Utilities

```typescript
import {
  resolveFileCategory,
  resolveExtension,
} from "@partme.ai/openclaw-message-sdk";

// MIME + filename → category
resolveFileCategory("image/png"); // "image"
resolveFileCategory("application/pdf", "report.pdf"); // "document"
resolveFileCategory("application/zip"); // "archive"

// MIME / filename → extension
resolveExtension("image/png"); // ".png"
resolveExtension("application/zip", "backup.zip"); // ".zip"
```

---

### 6. ASR — Speech Recognition

```typescript
import {
  transcribeTencentFlash, // Tencent Cloud Flash ASR (real-time)
  ASRError,
  ASRTimeoutError,
  ASRAuthError,
  ASREmptyResultError,
  type TencentFlashASRConfig,
} from "@partme.ai/openclaw-message-sdk";

const config: TencentFlashASRConfig = {
  appId: "1300000000",
  secretId: "AKIDxxxx",
  secretKey: "xxxx",
};

const result = await transcribeTencentFlash(audioBuffer, "voice.amr", config);
// → { text: "Nice weather today", elapsedMs: 230 }
```

**Error Hierarchy**

```
ASRError (base)
├── ASRAuthError            — Authentication failure
├── ASRRequestError         — Request failure
├── ASRResponseParseError   — Response parsing failure
├── ASRServiceError         — Server-side error
├── ASRTimeoutError         — Timeout
└── ASREmptyResultError     — Empty recognition result
```

---

### 7. OCR — Optical Character Recognition

Supports two protocol-backed providers with a unified interface:

```typescript
import {
  recognizeGLM, // ZhipuAI GLM-4.5V
  recognizePaddleOCR, // Baidu PP-OCRv4 (self-hosted)
  type OCRInput,
  type OCRConfig,
  type OCRResult,
} from "@partme.ai/openclaw-message-sdk";

const config: OCRConfig = {
  baseUrl: "https://open.bigmodel.cn/api/paas/v4",
  apiKey: process.env.ZHIPU_API_KEY!,
  model: "glm-4.5v",
};

const input: OCRInput = {
  url: "https://cdn.example.com/receipt.png",
};

const result: OCRResult = await recognizeGLM(input, config);
// result.text           → Full recognized text
// result.blocks[].lines[].words[].text  → Per-word recognition
// result.provider       → "glm"
// result.elapsedMs      → 1234
```

DeepSeek Chat is intentionally not exposed as an OCR provider: its official Chat Completion schema accepts text user content, not the `image_url` array previously sent here. The former Qianfan adapter was also removed because it treated an API key as an access token and relied on an unverified ERNIE image contract. Unsupported providers fail by absence instead of pretending to work.

**OCR Types**

```typescript
interface OCRResult {
  text: string; // Full text
  blocks: OCRBlock[]; // Block → Line → Word hierarchy
  provider: string;
  model: string;
  elapsedMs: number;
  imageSize?: { width: number; height: number };
}
```

---

### 8. TTS — Text-to-Speech

Two executable implementations are provided: OpenAI uses the official HTTP API; Edge TTS invokes the locally installed Python CLI.

```typescript
import {
  synthesizeEdgeTTS,
  synthesizeOpenAI,
  EDGE_TTS_VOICES,
} from "@partme.ai/openclaw-message-sdk";

// Microsoft Edge TTS (requires: pip install edge-tts)
const result = await synthesizeEdgeTTS("Hello, I am an AI assistant", {
  voice: "en-US-JennyNeural",
  outputFormat: "mp3",
  rate: "+10%",
});
// result.audio   → Buffer (MP3)
// result.elapsedMs → 850

// OpenAI TTS
const result2 = await synthesizeOpenAI("Welcome to OpenClaw", {
  apiKey: process.env.OPENAI_API_KEY!,
  model: "gpt-4o-mini-tts",
  voice: "coral",
  outputFormat: "wav",
  maxAudioBytes: 25 * 1024 * 1024,
});
```

The following exports are provider metadata only; they do not contain executable synthesizers:

| Provider             | Description                                 |
| -------------------- | ------------------------------------------- |
| `CHAT_TTS_PROVIDER`  | 2noise/ChatTTS, natural conversation style  |
| `MARS5_TTS_PROVIDER` | CAMB.AI, voice cloning (5s reference audio) |
| `QWEN_TTS_PROVIDER`  | Alibaba Qwen3-TTS, voice design             |
| `PYTTSX3_PROVIDER`   | Fully offline, system speech engine         |

OpenAI input is capped at the service's 4096-character limit. Audio is read as a bounded stream; unknown voices/formats and invalid speed are rejected instead of silently falling back. Edge TTS uses `execFile` argument boundaries, enforces output size before reading, and removes its whole temporary directory on every outcome.

---

### 9. Error Types

```typescript
import {
  MessageParseError, // Message parsing failure (extends Error)
  HttpError, // HTTP request error (status + body)
  TimeoutError, // Request timeout (timeoutMs)
  // ASR errors (see section 6)
  // OCR errors (ocr/errors.ts)
  // TTS errors (tts/errors.ts)
} from "@partme.ai/openclaw-message-sdk";
```

---

## Subpath Imports

Import only what you need to avoid loading unused modules:

```typescript
// Media parser only
import { extractMediaFromText } from "@partme.ai/openclaw-message-sdk/media";

// HTTP client only
import { httpPost, withRetry } from "@partme.ai/openclaw-message-sdk/http";

// ASR only
import { transcribeTencentFlash } from "@partme.ai/openclaw-message-sdk/asr";

// File utilities only
import { resolveFileCategory } from "@partme.ai/openclaw-message-sdk/file";
```

---

## Usage in Channel Plugins

Channel plugins (wecom, dingtalk, feishu, gotify, mqtt, etc.) follow this standard pattern:

```typescript
import {
  buildMessage,
  extractMediaFromText,
} from "@partme.ai/openclaw-message-sdk";

// 1. Inbound: Extract media directives from AI replies
const { text, images, files } = extractMediaFromText(aiReply, {
  removeFromText: true,
  parseMediaLines: true,
  parseMarkdownImages: true,
  parseBarePaths: true,
});

// 2. Outbound: Build unified message for MQ routing
const outbound = buildMessage({
  channel: "wecom",
  accountId: account.accountId,
  userId: senderId,
  text: text,
  media: [
    ...images.map((img) => createImageRef(img.source, undefined, img.fileName)),
    ...files.map((f) => createMediaRef(f.source, f.fileName)),
  ],
});
```

---

## Extension Guide

### Adding a New ASR Provider

```
src/asr/
├── index.ts          ← Export the new function
├── errors.ts         ← Shared error types
└── my-provider.ts    ← Implement transcribeMyProvider()
```

```typescript
// my-provider.ts
import { ASRError, ASRAuthError } from "./errors.js";

export async function transcribeMyProvider(
  audio: Buffer,
  fileName: string,
  config: MyConfig,
): Promise<{ text: string; elapsedMs: number }> {
  // Implement recognition logic
}
```

### Adding a New OCR Provider

Same pattern: implement `recognizeXxx(input: OCRInput, config: OCRConfig): Promise<OCRResult>`.

### Adding a New TTS Provider

Implement `synthesizeXxx(text: string, config: TTSConfig): Promise<TTSResult>`.

## Available Subpath Exports

| Subpath                                      | Contents                                                        |
| -------------------------------------------- | --------------------------------------------------------------- |
| `@partme.ai/openclaw-message-sdk`            | Core types, message builders, serialization                     |
| `@partme.ai/openclaw-message-sdk/media`      | Media parser and IO utilities                                   |
| `@partme.ai/openclaw-message-sdk/http`       | HTTP client with retry                                          |
| `@partme.ai/openclaw-message-sdk/file`       | File category/extension utilities                               |
| `@partme.ai/openclaw-message-sdk/asr`        | Tencent Cloud Flash ASR                                         |
| `@partme.ai/openclaw-message-sdk/ocr`        | OCR via GLM-4.5V or self-hosted PaddleOCR                       |
| `@partme.ai/openclaw-message-sdk/tts`        | TTS with Edge/openai/local providers                            |
| `@partme.ai/openclaw-message-sdk/util`       | withTimeout, truncateUtf8Bytes, formatTemplate, globalSingleton |
| `@partme.ai/openclaw-message-sdk/transcript` | IM streaming config, finish-stream, reply dispatcher factory    |
| `@partme.ai/openclaw-message-sdk/routing`    | dynamic-peer-agent routing                                      |
| `@partme.ai/openclaw-message-sdk/config`     | mergeChannelAccountConfig                                       |
| `@partme.ai/openclaw-message-sdk/queue`      | keyed run queue, debounce buffer                                |

## License

Licensed under the [MIT License](LICENSE).

## About openclaw-plugins

This SDK is part of [openclaw-plugins](https://github.com/partme-ai/openclaw-plugins) — an enterprise OpenClaw plugin collection developed and maintained by the **PartMe.AI team**, featuring 30+ plugins across IM channels, message queues, AI capabilities, and infrastructure.

Each plugin is published independently on npm under the `@partme.ai` scope:

```bash
openclaw plugins install @partme.ai/openclaw-nacos
```

**PartMe.AI** specializes in AI customer service and enterprise AI agent infrastructure, providing end-to-end solutions from WeChat Work/DingTalk/Feishu/QQ channel integration to RAG knowledge bases, multi-layer memory, and production monitoring.

> Contact: partmeai@gmail.com | [GitHub](https://github.com/partme-ai/openclaw-plugins)

## Queue Message Format Guide

For queue plugin wire formats, adapter behavior, and cross-language SDK guidance, see [OpenClaw Queue Message Format Guide](../../doc/OpenClaw-Queue-Message-Format-Guide.en.md).
