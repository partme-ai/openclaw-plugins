<div align="center">

# OpenClaw Nacos

**OpenClaw plugin — Nacos Config Center merge and Gateway / Hooks naming registration**

![npm](https://img.shields.io/badge/npm-2026.12.15-blue)
![Node](https://img.shields.io/badge/Node.js-22+-green)
![License](https://img.shields.io/badge/License-MIT-green)
![Nacos](https://img.shields.io/badge/Nacos-SDK-orange)

</div>

<!-- README_STANDARD_START -->

> Standard reading order: positioning → architecture → flow → boundaries → installation → configuration → operations → deep dive.
> This block favors text diagrams that render reliably on npm; when applicable, deeper Mermaid diagrams remain in the repository's `doc/` design material.

[English](./README.md) | [简体中文](./README.zh-CN.md)

## 1. Component positioning

Provides configuration sync, rollback backups, and Gateway registration. Component type: **Configuration and service discovery**.

| Item | Value |
|---|---|
| npm package | `@partme.ai/openclaw-nacos` |
| Version | `2026.12.15` |
| Plugin ID | `nacos` |
| Channel ID | — |
| OpenClaw | `>=2026.11.3` |
| Source | `extensions/nacos` |

## 2. At a glance

```text
[Nacos Config and Naming]
          │
          ▼
┌──────────────────────────────────────────────────────────────┐
│ Inside OpenClaw Gateway: nacos
│ 1. Pull and deep-merge configuration layers
│ 2. Expand environment values, validate, back up, and write
│ 3. Register the Gateway and subscribe to peer changes
└──────────────────────────────────────────────────────────────┘
          │
          ▼
[OpenClaw configuration and peer view]
```

## 3. Architecture and core flow

The component keeps protocol and platform differences inside its own boundary and exposes stable plugin, channel, hook, tool, or service contracts to OpenClaw.

```text
Nacos Config and Naming
  │
  ▼
Pull and deep-merge configuration layers
  │
  ▼
Expand environment values, validate, back up, and write
  │
  ▼
Register the Gateway and subscribe to peer changes
  │
  ▼
OpenClaw configuration and peer view

Failure path: Any failed stage: record a diagnosable error, then retry, reject, or degrade per component policy
```

## 4. Capabilities and boundaries

| Area | Contract |
|---|---|
| Owns | Provides configuration sync, rollback backups, and Gateway registration |
| Does not own | Does not replace Nacos Server availability or access governance |
| Input | Nacos Config and Naming |
| Output | OpenClaw configuration and peer view |
| Failure rule | Failures remain observable; authentication, boundary validation, and persistence failures must not be reported as success |

## 5. Quick start

```bash
openclaw plugins install "@partme.ai/openclaw-nacos@2026.12.15"
```

Start with least-privilege configuration, then launch the Gateway. Validate connectivity, authorization, and recovery in an isolated profile before production use.

## 6. Configuration entry points

| Layer | Path |
|---|---|
| Plugin configuration | `plugins.entries.nacos.config` |
| Channel configuration | Not applicable |
| Configuration schema | `extensions/nacos/openclaw.plugin.json` |

Field definitions, environment variables, and complete examples remain in the preserved detailed reference below.

## 7. Operations, security, and troubleshooting

- Confirm the OpenClaw version, package version, manifest ID, and configuration key first.
- Keep credentials in environment variables or SecretRef values, never in logs, source control, or plaintext examples.
- Diagnose by layer: Gateway logs, plugin health, then the external dependency.
- Back up state before upgrades; for cursors, queues, or indexes, verify restart recovery and duplicate-delivery semantics.

## 8. Verification and deep dives

```bash
pnpm --filter "@partme.ai/openclaw-nacos" typecheck
pnpm --filter "@partme.ai/openclaw-nacos" test
pnpm --filter "@partme.ai/openclaw-nacos" build
```

- [nacos deep-design documents](../../doc/nacos/)
- [Unified plugin structure standard](../../doc/OpenClaw-Plugins-Structure-Standard.md)

## 9. Preserved detailed reference

The original configuration tables, protocol details, examples, and troubleshooting material continue below.

<!-- README_STANDARD_END -->


[English](https://github.com/partme-ai/openclaw-plugins/tree/main/extensions/nacos/README.md) | [简体中文](https://github.com/partme-ai/openclaw-plugins/tree/main/extensions/nacos/README.zh-CN.md)

## 📖 Introduction

**OpenClaw Nacos** (`@partme.ai/openclaw-nacos`) is a plugin for [OpenClaw](https://github.com/openclaw/openclaw) that integrates [Nacos](https://nacos.io/) using the official Node.js SDK [`nacos`](https://github.com/nacos-group/nacos-sdk-nodejs). After the Gateway is up, it provides **Naming** (Gateway / Hooks service discovery) and optional **Config Center** (pull remote config, deep-merge with the live config, backup before `writeConfigFile`, subscribe to changes). See [OpenClaw docs](https://docs.openclaw.ai) for the host runtime.

### 🎯 Core capabilities

#### **Naming**

- Registers the current node as an **ephemeral** instance via `NacosNamingClient` so consumers can resolve **IP + port** (same as the Gateway port, including [Hooks](https://docs.openclaw.ai) / webhook metadata).
- Port resolution matches OpenClaw: `OPENCLAW_GATEWAY_PORT` → `gateway.port` → default `18789`.

#### **Config Center (optional)**

- Uses `NacosConfigClient` to load config from Nacos. Two modes:
  - **Primary config mode** (`primaryConfigDataId`): Load the **complete** `openclaw.json` from a single Nacos dataId as the source of truth. `sharedConfigs` and `pluginConfigIds` are still layered on top.
  - **Shared configs mode** (`sharedConfigs`): Pull multiple partial configs and deep-merge them with the current runtime config.
- Supports optional `applicationDataId` and per-plugin `<pluginId>-<profile>.json` via `pluginConfigIds`.
- Before `runtime.config.replaceConfigFile`, backs up the active config as `openclaw-nacos-<yyyyMMddHHmmss>-<random>.json` so same-second writes cannot collide. The newest 20 backups are retained by default; `backupRetentionCount` controls the bounded history.
- Subscribes to Nacos config changes and **re-applies** on every change (pull → merge → backup → write).
- Naming and Config share **`serverList` / `username` / `password` / default `namespace`**; Config may override with **`configCenter.namespace`**.

#### **Webhook Cluster Discovery (NEW)**

- Discovers peer Gateway nodes registered under the same Nacos service name.
- Maintains an in-memory peer list that **auto-updates** via Nacos naming subscription.
- Exposes `GET /nacos/cluster` with peer IP, port, hooks path and health; sensitive metadata keys are redacted.
- `GET /nacos/health` includes cluster discovery status and peer count.
- The config, naming, and cluster services and both diagnostic routes are scoped to each full registration. A stopped registration cannot clear a newer registration's health or peer state; late start callbacks are discarded.

### ✨ Highlights

#### 1. Naming and metadata

- **IP / port**: `registerIp` → `OPENCLAW_NACOS_REGISTER_IP` → first non-loopback IPv4 → `127.0.0.1` (with a warning).
- **Metadata**: `hooksEnabled`, `hooksBasePath`, `gatewayPort`, `provider`, plus custom `metadata` — **do not** put `hooks.token` or secrets here.

#### 2. Merge and placeholders

- Nacos bodies may be **JSON** or **YAML** (parsed with the `yaml` package).
- After merge, string values support **`${VAR}`** and **`${VAR:default}`** expansion from the environment.

#### 3. Backup and write

- Backup source: `OPENCLAW_CONFIG_PATH` if set, else `stateDir/openclaw.json`.
- Backup file: `stateDir/openclaw-nacos-<yyyyMMddHHmmss>-<8-char random>.json`.
- Retention: newest 20 by default; cleanup only matches strict plugin backup names and never removes `openclaw.json` or manual backups.

#### 4. Switches

| **Switch**                        | **Behavior**                                              |
| --------------------------------- | --------------------------------------------------------- |
| `enabled: false`                  | Disables the entire plugin                                |
| `naming.enabled: false`           | Skips naming only; Config Center may still run            |
| `configCenter.enabled: true`      | Enables pull, merge, subscribe, and write                 |
| `clusterDiscovery.enabled: false` | Skips peer discovery only; naming registration still runs |

#### 5. Webhook cluster

- **Auto-discovery**: Subscribe to Nacos naming changes → maintain live peer list.
- **HTTP API**: `GET /nacos/cluster` returns all peers with IP, port, hooks metadata.
- **Health**: `GET /nacos/health` includes `clusterDiscovery.running` and peer count.
- **Self-filtering**: The local node is excluded from the peer list automatically.

### 🏗️ Conceptual flow

```
┌──────────────────────────────────────────────────────────────────┐
│                 OpenClaw (Gateway listening)                      │
└────────────────────────┬─────────────────────────────────────────┘
                         │
         ┌───────────────┼───────────────┐
         ▼               ▼               ▼
┌──────────────┐ ┌──────────────┐ ┌──────────────────┐
│ Nacos Naming │ │ Nacos Config │ │ Cluster Discovery│
│ register +   │ │ pull→merge→ │ │ subscribe naming │
│ Hooks meta   │ │ backup→write│ │ → live peer list │
└──────────────┘ └──────┬───────┘ └──────────────────┘
                        │
                        ▼
               subscribe → re-pull / merge
```

```mermaid
flowchart LR
    N["Nacos Config"] --> P["Safe JSON/YAML parse"]
    P --> M["Deterministic deep merge"]
    M --> E["Environment expansion"]
    E --> B[("Unique backup<br/>retain newest N")]
    B --> W["runtime.config.replaceConfigFile<br/>afterWrite: auto"]
    W --> R["OpenClaw reload plan"]
```

**Startup order**: OpenClaw loads local `openclaw.json` and starts the Gateway first; this plugin runs **after** that. The first Nacos merge is a **second convergence**. Bootstrapping **only** from Nacos before `loadConfig` requires OpenClaw core support.

### 📖 Quick start

#### Prerequisites

- [OpenClaw](https://github.com/openclaw/openclaw) **2026.12.15+** (see `peerDependencies` and `openclaw.compat` / `openclaw.build` in `package.json`)
- **Node.js 22+** ([Building plugins](https://docs.openclaw.ai/plugins/building-plugins) prerequisites; also in `engines`)
- **Nacos Server** reachable from the Gateway host (compatible with [nacos-sdk-nodejs](https://github.com/nacos-group/nacos-sdk-nodejs))

#### 1. Install with OpenClaw CLI (recommended)

```bash
openclaw plugins install @partme.ai/openclaw-nacos
```

This typically:

- Downloads the package from npm
- Installs it under your OpenClaw extensions directory (e.g. `~/.openclaw/extensions/`)
- Updates your OpenClaw config so the plugin can be enabled

Then enable and configure the plugin under `plugins.entries` (see below). Exact CLI behavior depends on your OpenClaw version; see [OpenClaw documentation](https://docs.openclaw.ai).

#### 2. Install with npm (manual / advanced)

```bash
npm install @partme.ai/openclaw-nacos
```

Wire the package into OpenClaw using your version’s plugin discovery rules (`openclaw.plugin.json`, `plugins.entries`, paths).

#### Spring-style `nacos` block (optional)

You may nest a `nacos` object under `plugins.entries.nacos.config` (similar to Spring Boot `application.yml`). The plugin flattens it before validation; **top-level keys win** when both are present. See [README.zh-CN.md](./README.zh-CN.md) for field mapping (`server-addr`, `discovery`, `config`, `shared-configs`, `data-id`).

#### npm `nacos` 2.x only

This plugin targets the official npm package [`nacos`](https://www.npmjs.com/package/nacos) **v2** ([nacos-sdk-nodejs](https://github.com/nacos-group/nacos-sdk-nodejs)). Older major lines are not supported.

#### OpenClaw plugin conventions

- `package.json` includes the full **`openclaw`** block from [Building plugins](https://docs.openclaw.ai/plugins/building-plugins): `extensions` (this published package points to **`./dist/index.js`**; the doc quickstart uses `./index.ts` for source-first layouts), **`compat.pluginApi`**, **`compat.minGatewayVersion`**, and **`build.openclawVersion` / `build.pluginSdkVersion`**.
- Entry uses [`definePluginEntry`](https://docs.openclaw.ai/plugins/sdk-entrypoints) from `openclaw/plugin-sdk/plugin-entry` (focused subpath; avoid the deprecated monolithic `openclaw/plugin-sdk` root import).
- Nacos clients start only when [`registrationMode === "full"`](https://docs.openclaw.ai/plugins/sdk-entrypoints#registration-mode), matching the doc guidance for long-lived services.
- Config merge uses [`api.runtime.config.loadConfig` / `writeConfigFile`](https://docs.openclaw.ai/plugins/sdk-runtime); `loadConfig` may be async per docs.
- Reload hints use the plugin definition **`reload`** field (same semantics as `OpenClawPluginReloadRegistration` in the [SDK overview](https://docs.openclaw.ai/plugins/sdk-overview)).

#### Config reload

The plugin sets `reload: { restartPrefixes, hotPrefixes }` on the entry object so Gateway reload planning after a Nacos-driven `writeConfigFile` can classify changes (restart vs hot) consistently with OpenClaw core.

#### 3. Minimal example (naming only)

Edit your OpenClaw config (often `~/.openclaw/openclaw.json` or `OPENCLAW_CONFIG_PATH`):

```jsonc
{
  "plugins": {
    "entries": {
      "nacos": {
        "enabled": true,
        "config": {
          "serverList": "127.0.0.1:8848",
          "namespace": "public",
          "username": "nacos",
          "password": "YOUR_NACOS_PASSWORD_HERE",
          "serviceName": "openclaw-gateway",
          "groupName": "DEFAULT_GROUP",
          "registerIp": "10.0.0.12",
          "metadata": { "env": "prod" },
        },
      },
    },
  },
  "gateway": { "port": 18789 },
  "hooks": {
    "enabled": true,
    "token": "your-secret-token",
    "path": "/hooks",
  },
}
```

#### 3a. Complete config from Nacos (primaryConfigDataId)

Store your **entire** `openclaw.json` as a Nacos config (e.g. dataId `openclaw.json`, group `DEFAULT_GROUP`), then use `primaryConfigDataId` to load it as the source of truth. `sharedConfigs` and `pluginConfigIds` are still layered on top.

```jsonc
{
  "plugins": {
    "entries": {
      "nacos": {
        "enabled": true,
        "config": {
          "serverList": "127.0.0.1:8848",
          "configCenter": {
            "enabled": true,
            "primaryConfigDataId": "openclaw.json",
            "primaryConfigGroup": "DEFAULT_GROUP",
            "pluginConfigIds": ["wechat", "dingtalk-connector"],
            "profile": "dev",
          },
        },
      },
    },
  },
}
```

With this setup:

- The **primary config** (`openclaw.json` in Nacos) replaces the local config snapshot as the base.
- `wechat-dev.json` and `dingtalk-connector-dev.json` are loaded into `plugins.entries["wechat"].config` and `plugins.entries["dingtalk-connector"].config`.
- Any Nacos config change triggers: pull → validate → merge → **unique backup** (`openclaw-nacos-yyyyMMddHHmmss-xxxxxxxx.json`) → write.

#### 3b. Webhook cluster with peer discovery

```jsonc
{
  "plugins": {
    "entries": {
      "nacos": {
        "enabled": true,
        "config": {
          "serverList": "127.0.0.1:8848",
          "serviceName": "openclaw-gateway",
          "registerIp": "10.0.0.12",
          "metadata": { "env": "prod", "region": "us-east-1" },
        },
      },
    },
  },
}
```

After startup:

- `GET /nacos/cluster` → `{ "peers": [...], "peerCount": 2, "discoveryRunning": true }`
- `GET /nacos/health` → `{ "status": "ok", "clusterDiscovery": { "running": true } }`

#### 4. Build and test (from this repository)

```bash
pnpm install
pnpm run build
pnpm test
```

### 📁 Project structure

```
extensions/nacos/            # In the openclaw-plugins monorepo
├── src/
│   ├── index.ts              # Plugin entry (register services, HTTP routes)
│   ├── nacos-registry.ts     # Nacos Naming (Gateway / Hooks)
│   ├── nacos-config-sync.ts  # Nacos Config (merge, backup, subscribe, primary)
│   ├── nacos-cluster.ts      # Webhook cluster discovery
│   ├── shared.ts             # Shared constants & utilities
│   ├── types.ts
│   └── ...
├── dist/                     # Published build output
├── openclaw.plugin.json      # OpenClaw plugin manifest
├── package.json
└── README.md / README.zh-CN.md
```

Full documentation: [openclaw-plugins docs](https://github.com/partme-ai/openclaw-plugins/tree/main/doc/nacos)

### 📚 Documentation

- [Architecture](https://github.com/partme-ai/openclaw-plugins/blob/main/doc/nacos/OpenClaw-Nacos-Architecture.md)
- [Configuration](https://github.com/partme-ai/openclaw-plugins/blob/main/doc/nacos/OpenClaw-Nacos-Configuration.md)
- [Usage Guide](https://github.com/partme-ai/openclaw-plugins/blob/main/doc/nacos/OpenClaw-Nacos-Guide.md)
- [API Reference](https://github.com/partme-ai/openclaw-plugins/blob/main/doc/nacos/OpenClaw-Nacos-API.md)
- [Technical Details](https://github.com/partme-ai/openclaw-plugins/blob/main/doc/nacos/OpenClaw-Nacos-Technical.md)

### ❓ FAQ

#### Q: Does Nacos replace my local `openclaw.json` on startup?

**A:** No. OpenClaw still loads local config first and starts the Gateway; this plugin runs afterward. Config Center merges remote config into the live config and can persist via `writeConfigFile` — a **second convergence**. Full “Nacos-only before first load” would require OpenClaw core support.

#### Q: How do I use the webhook cluster feature?

**A:** When `naming` is enabled (the default), the plugin automatically starts cluster discovery. It subscribes to the same Nacos service name used for registration and maintains a live peer list. Access `GET /nacos/cluster` for the current cluster state including all peer IPs, ports, and hooks metadata. External services can discover webhook nodes via Nacos SDK using the registered service name. Self-filtering excludes the local node from the peer list.

#### Q: Is Gateway auth (`gateway.auth.token`) required for Nacos discovery?

**A:** **Naming** only registers IP/port and metadata for other services. Consumers still call Hooks using your normal OpenClaw auth. Do **not** put `hooks.token` or Gateway secrets into Nacos metadata or config bodies.

#### Q: Where are CI build artifacts?

**A:** CI is managed at the monorepo level — [openclaw-plugins](https://github.com/partme-ai/openclaw-plugins/actions).

### 🤖 CI/CD

CI is managed at the monorepo level. See [openclaw-plugins CI](https://github.com/partme-ai/openclaw-plugins/blob/main/.github/workflows/ci.yml).

**Release:** bump version in `package.json` and publish:

```bash
cd extensions/nacos
npm version patch  # or minor / major
npm publish --access public
```

Or use the monorepo release script:

```bash
node scripts/publish-changed.mjs --plugin nacos
```

### 📝 Configuration

#### Required

| **Field**    | **Description**                                         |
| ------------ | ------------------------------------------------------- |
| `serverList` | Nacos address, e.g. `host:8848` or comma-separated list |

#### Naming (optional)

| **Field**               | **Default**        | **Description**                                                                             |
| ----------------------- | ------------------ | ------------------------------------------------------------------------------------------- |
| `enabled`               | `true`             | `false` disables the **entire** plugin                                                      |
| `naming.enabled`        | `true`             | `false` skips naming only                                                                   |
| `namespace`             | `public`           | Naming namespace; Config maps the displayed `public` name to Nacos' empty default tenant id |
| `username` / `password` | —                  | Nacos auth (shared by Naming and Config)                                                    |
| `serviceName`           | `openclaw-gateway` | Service name                                                                                |
| `groupName`             | `DEFAULT_GROUP`    | Group                                                                                       |
| `clusterName`           | —                  | Cluster name                                                                                |
| `weight`                | `1`                | Weight                                                                                      |
| `ephemeral`             | `true`             | Ephemeral instance                                                                          |
| `registerIp`            | env / auto         | IP registered to Nacos                                                                      |
| `metadata`              | —                  | Extra metadata (string map)                                                                 |

#### Config Center `configCenter` (optional)

| **Field**                           | **Description**                                                                    |
| ----------------------------------- | ---------------------------------------------------------------------------------- |
| `configCenter.enabled`              | When `true`, enables pull, merge, subscribe, write                                 |
| `configCenter.namespace`            | Config tenant; overrides top-level `namespace` for Config only                     |
| `configCenter.sharedConfigs`        | Ordered `{ dataId, group?, refresh? }` list, merged in order                       |
| `configCenter.applicationDataId`    | Optional main dataId (supports `${profile}` in templates)                          |
| `configCenter.profile`              | Profile for dataIds and `<pluginId>-<profile>.json`                                |
| `configCenter.pluginConfigIds`      | Plugin IDs; merge into `plugins.entries.<id>.config`                               |
| `configCenter.skipValidation`       | When `true`, skips extra plugin-side checks (JSON serializable checks still apply) |
| `configCenter.backupRetentionCount` | Pre-write rollback backups retained; default `20`, range `1..1000`                 |

#### Environment variables

| **Variable**                 | **Purpose**                                          |
| ---------------------------- | ---------------------------------------------------- |
| `OPENCLAW_GATEWAY_PORT`      | Overrides Gateway port resolution                    |
| `OPENCLAW_NACOS_REGISTER_IP` | Advertised IP if `registerIp` unset                  |
| `OPENCLAW_CONFIG_PATH`       | If set, this file is copied before `writeConfigFile` |
| `OPENCLAW_PROFILE`           | Profile (overridden by `configCenter.profile`)       |
| `SPRING_PROFILES_ACTIVE`     | Used if `OPENCLAW_PROFILE` unset                     |

### 🔒 Security

- **`writeConfigFile` is powerful** — enable Config Center only in trusted environments; never store `hooks.token` or secrets in Nacos bodies or metadata.
- After discovery, call Hooks with normal OpenClaw auth headers; **never** treat Nacos metadata as a secret channel.

### 🌐 Consumer flow (other services)

1. Subscribe to the service name in Nacos.
2. Pick an instance (IP + port).
3. Build Hooks URL: `http://<ip>:<port><hooksBasePath>/...` with OpenClaw auth headers.

### 🛠️ Tech stack

| **Area** | **Details**                                                                  |
| -------- | ---------------------------------------------------------------------------- |
| Runtime  | Node.js 22+, ESM                                                             |
| SDK      | [`nacos`](https://github.com/nacos-group/nacos-sdk-nodejs) (Naming + Config) |
| Parsing  | `yaml` for YAML config bodies                                                |
| Host     | OpenClaw plugin API (`registerService`, `runtime.config`)                    |

### 📦 Version

| **Item**                  | **Version** |
| ------------------------- | ----------- |
| @partme.ai/openclaw-nacos | 2026.12.15    |
| Recommended Node          | 22+         |

### 🔗 Links

| **Resource**      | **URL**                                                                                            |
| ----------------- | -------------------------------------------------------------------------------------------------- |
| Nacos             | [https://nacos.io](https://nacos.io)                                                               |
| nacos-sdk-nodejs  | [https://github.com/nacos-group/nacos-sdk-nodejs](https://github.com/nacos-group/nacos-sdk-nodejs) |
| OpenClaw          | [https://docs.openclaw.ai](https://docs.openclaw.ai)                                               |
| OpenClaw (source) | [https://github.com/openclaw/openclaw](https://github.com/openclaw/openclaw)                       |
| 中文说明          | [README.zh-CN.md](./README.zh-CN.md)                                                               |

#### OpenClaw plugins (official docs)

| **Topic**         | **URL**                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------ |
| Plugins           | [https://docs.openclaw.ai/tools/plugin](https://docs.openclaw.ai/tools/plugin)             |
| Community plugins | [https://docs.openclaw.ai/plugins/community](https://docs.openclaw.ai/plugins/community)   |
| Bundles           | [https://docs.openclaw.ai/plugins/bundles](https://docs.openclaw.ai/plugins/bundles)       |
| Voice call        | [https://docs.openclaw.ai/plugins/voice-call](https://docs.openclaw.ai/plugins/voice-call) |

#### Building plugins

| **Topic**            | **URL**                                                                                                        |
| -------------------- | -------------------------------------------------------------------------------------------------------------- |
| Building plugins     | [https://docs.openclaw.ai/plugins/building-plugins](https://docs.openclaw.ai/plugins/building-plugins)         |
| SDK channel plugins  | [https://docs.openclaw.ai/plugins/sdk-channel-plugins](https://docs.openclaw.ai/plugins/sdk-channel-plugins)   |
| SDK provider plugins | [https://docs.openclaw.ai/plugins/sdk-provider-plugins](https://docs.openclaw.ai/plugins/sdk-provider-plugins) |
| SDK migration        | [https://docs.openclaw.ai/plugins/sdk-migration](https://docs.openclaw.ai/plugins/sdk-migration)               |

#### SDK reference

| **Topic**       | **URL**                                                                                              |
| --------------- | ---------------------------------------------------------------------------------------------------- |
| SDK overview    | [https://docs.openclaw.ai/plugins/sdk-overview](https://docs.openclaw.ai/plugins/sdk-overview)       |
| SDK entrypoints | [https://docs.openclaw.ai/plugins/sdk-entrypoints](https://docs.openclaw.ai/plugins/sdk-entrypoints) |
| SDK runtime     | [https://docs.openclaw.ai/plugins/sdk-runtime](https://docs.openclaw.ai/plugins/sdk-runtime)         |
| SDK setup       | [https://docs.openclaw.ai/plugins/sdk-setup](https://docs.openclaw.ai/plugins/sdk-setup)             |
| SDK testing     | [https://docs.openclaw.ai/plugins/sdk-testing](https://docs.openclaw.ai/plugins/sdk-testing)         |
| Manifest        | [https://docs.openclaw.ai/plugins/manifest](https://docs.openclaw.ai/plugins/manifest)               |
| Architecture    | [https://docs.openclaw.ai/plugins/architecture](https://docs.openclaw.ai/plugins/architecture)       |

### 📄 License

This project is licensed under the [MIT License](LICENSE).

### 🙏 Acknowledgements

- [Nacos](https://nacos.io)
- [nacos-sdk-nodejs](https://github.com/nacos-group/nacos-sdk-nodejs)
- [OpenClaw](https://docs.openclaw.ai)

---

<div align="center">

**If this project helps you, consider giving it a ⭐️**

Made with ❤️ by PartMe

</div>
