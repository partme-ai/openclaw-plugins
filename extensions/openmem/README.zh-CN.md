# OpenClaw OpenMem

<!-- README_STANDARD_START -->

> 统一阅读顺序：组件定位 → 架构 → 流程 → 边界 → 安装 → 配置 → 运维 → 深入阅读。
> 本区块以 npm 可稳定渲染的 text 图为主；适用时，更深入的 Mermaid 图保留在仓库 `doc/` 设计资料中。

[简体中文](./README.zh-CN.md) | [English](./README.md)

## 1. 组件定位

把 OpenMem 作为可插拔记忆后端接入。组件类型：**外部记忆桥**。

| 项目 | 内容 |
|---|---|
| npm 包 | `@partme.ai/openclaw-openmem` |
| 当前版本 | `2026.12.15` |
| 插件 ID | `openmem` |
| Channel ID | — |
| OpenClaw | `>=2026.11.3` |
| 源码目录 | `extensions/openmem` |

## 2. 一眼看懂

```text
[OpenClaw 记忆查询与生命周期事件]
          │
          ▼
┌──────────────────────────────────────────────────────────────┐
│ OpenClaw Gateway 内: openmem
│ 1. 按租户和会话构造请求
│ 2. 调用 OpenMem HTTP 召回或写入
│ 3. 限制、清洗并合并结果
└──────────────────────────────────────────────────────────────┘
          │
          ▼
[外部记忆上下文与写入状态]
```

## 3. 架构与核心流程

该组件把“协议/平台差异”限制在自身边界内，对 OpenClaw 暴露稳定的插件、Channel、Hook、Tool 或 Service 契约。

```text
OpenClaw 记忆查询与生命周期事件
  │
  ▼
按租户和会话构造请求
  │
  ▼
调用 OpenMem HTTP 召回或写入
  │
  ▼
限制、清洗并合并结果
  │
  ▼
外部记忆上下文与写入状态

异常路径: 任一步失败：记录可诊断错误并按组件策略重试、拒绝或降级
```

## 4. 能力与边界

| 能力 | 说明 |
|---|---|
| 负责 | 把 OpenMem 作为可插拔记忆后端接入 |
| 不负责 | 不部署 OpenMem 服务，也不绕过其租户隔离 |
| 输入 | OpenClaw 记忆查询与生命周期事件 |
| 输出 | 外部记忆上下文与写入状态 |
| 失败原则 | 默认失败应可观测；鉴权、边界校验和持久化失败不得伪装成功 |

## 5. 快速开始

```bash
openclaw plugins install "@partme.ai/openclaw-openmem@2026.12.15"
```

安装后先按最小权限配置，再启动 Gateway；生产环境应在隔离配置目录中完成连通性、权限和失败恢复验证。

## 6. 配置入口

| 配置层 | 路径 |
|---|---|
| 插件配置 | `plugins.entries.openmem.config` |
| Channel 配置 | 不适用 |
| 配置 Schema | `extensions/openmem/openclaw.plugin.json` |

配置字段、环境变量与完整示例继续保留在下方原有详细说明中。

## 7. 运维、安全与故障定位

- 先确认 OpenClaw 版本、插件版本、manifest ID 与配置键一致。
- 凭据使用环境变量或 SecretRef，不写入日志、仓库和示例明文。
- 通过 Gateway 日志、插件健康状态及外部依赖状态分层定位问题。
- 升级前备份状态数据；涉及游标、队列或索引时，必须验证重启恢复与重复投递语义。

## 8. 验证与深入阅读

```bash
pnpm --filter "@partme.ai/openclaw-openmem" typecheck
pnpm --filter "@partme.ai/openclaw-openmem" test
pnpm --filter "@partme.ai/openclaw-openmem" build
```

- [插件总体架构](../../doc/OpenClaw-Plugins-Architecture_CN.md)
- [统一插件结构规范](../../doc/OpenClaw-Plugins-Structure-Standard.md)

## 9. 原有详细说明

以下内容保留该组件原有的配置表、协议细节、示例和故障排查资料。

<!-- README_STANDARD_END -->


OpenClaw 2026.12.11 的 OpenMem REST 记忆桥接插件。

[简体中文](./README.zh-CN.md) | [English](./README.md)

## 实际能力

- `session_start`：在 OpenMem 创建或恢复 ACTIVE session。
- `agent_end`：只上传当前轮消息；用 `runId + 消息序号` 生成稳定 `eventId`，可安全重试。
- 崩溃恢复：把事件日志作为事实源，用确定性 `turnId` 标记补齐尚未投影到 working memory 的轮次。
- `session_end`：提交 session，触发 OpenMem archive 和 externalized memory 生成。
- 自动/主动召回：实现 `MemorySearchManager` 和 `openmem_search`。
- 完整 HTTP 保护：请求体硬上限、请求超时、带抖动的有限指数退避、流式响应体上限、JSON/Schema 校验、关闭时取消请求。
- 有界来源缓存：同时限制 1000 个条目和 `maxCacheBytes` 总字节数，按 LRU 淘汰。
- 可选鉴权 Header：密钥只从环境变量读取，适合接入鉴权反向代理。

当前 OpenMem 的 hybrid recall 是 FTS5 + 字符 n-gram 重排，不是 embedding/vector 检索。本插件的能力探测会如实返回 vector 不可用。

## 运行架构与记忆生命周期

```text
OpenClaw session_start
        │
        ▼
创建/恢复 ACTIVE session
        │
agent_end 当前轮
        ├──▶ events/ingest（稳定 eventId，可安全重试）
        │             │
        │             ▼
        └──▶ 检查 turnId ──未投影──▶ working-memory append（不盲目重试）
                              │
                              └─崩溃──▶ 下次恢复/commit 从事件日志重建

search ──▶ continuity（安全默认）/ hybrid（显式共享）──▶ 有界 LRU 来源缓存
session_end ──▶ 恢复未投影轮次 ──▶ commit ──▶ archive/externalize
```

```mermaid
sequenceDiagram
    participant Host as OpenClaw Memory Host
    participant Plugin as OpenMem 插件
    participant Sidecar as OpenMem REST Sidecar

    Host->>Plugin: session_start(sessionKey)
    Plugin->>Sidecar: 创建/恢复 ACTIVE session
    Host->>Plugin: agent_end(runId, 当前轮消息)
    Plugin->>Sidecar: events/ingest(eventId，幂等)
    Plugin->>Sidecar: GET session（检查 turnId 标记）
    alt 尚未投影
        Plugin->>Sidecar: session/append(turnId + 当前轮摘要)
    else 已投影
        Plugin-->>Plugin: 跳过非幂等 append
    end
    Host->>Plugin: search(query, sessionKey)
    Plugin->>Sidecar: continuity inspect 或受控 hybrid search
    Sidecar-->>Plugin: 有界召回结果
    Plugin-->>Host: MemorySearchResult
    Host->>Plugin: session_end
    Plugin->>Sidecar: commit → archive/externalize
```

插件只负责 Host 契约、租户边界和可靠 HTTP 调用；记忆生成与检索算法属于 OpenMem sidecar。默认 continuity 模式只读取当前 `sessionKey` 对应的上一条归档 session。不能优先选择当前 ACTIVE session，因为 OpenMem continuity 是按 `sessionId` 查找已经生成的 archive，ACTIVE session 通常还没有 archive。

### 为什么写入分成事件与工作记忆两层

OpenMem 的 `/events/ingest` 支持 `eventId` 去重，而 `/sessions/:id/append` 没有幂等键。插件不能把后者标成“可重试”，否则服务端已经写入但响应丢失时会重复追加。当前实现先持久化事件，再执行带标记的投影；恢复 ACTIVE session 和 commit 前都会进行对账。

```mermaid
flowchart TD
    A["当前轮消息"] --> B["生成稳定 eventId / turnId"]
    B --> C["events/ingest：持久事实日志"]
    C --> D{"session.append_notes\n已有 turnId?"}
    D -- "是" --> E["判定已投影，跳过 append"]
    D -- "否" --> F["append：更新 working memory"]
    C -. "进程在此退出" .-> G["下次 session 恢复或 commit"]
    G --> H["读取最近 1000 条持久事件并按 turnId 重组"]
    H --> D
```

同一个 `sessionKey` 的 start、ingest、commit 还会在插件内串行执行，避免 `agent_end` 与 `session_end` 交叉导致“先归档、后追加”；不同会话互不阻塞。

### 停止与错误安全边界

```text
Gateway stop
    │
    ├── client.close() ──▶ Abort fetch
    │                 └──▶ Abort retry backoff
    │
    ├── coordinator.drain() ──▶ 等待各 session 串行链释放
    └── manager.close() ──▶ 清空来源 LRU 缓存

Sidecar/Proxy Error ──▶ SDK 脱敏 + Bearer/sk-* 兜底 + 控制字符清理
                                      │
                                      └──▶ 最长 500 字符后进入日志/health
```

```mermaid
flowchart LR
    STOP["Gateway stop"] --> CANCEL["Client lifecycle AbortController"]
    CANCEL --> FETCH["取消在途 fetch"]
    CANCEL --> RETRY["取消指数退避 timer"]
    FETCH --> DRAIN["Coordinator drain<br/>按 session 等待串行链"]
    RETRY --> DRAIN
    DRAIN --> CACHE["Manager close<br/>清空有界来源缓存"]
    ERROR["Sidecar / Proxy error"] --> REDACT["SDK + 本地规则脱敏<br/>控制字符清理 / 500 字符"]
    REDACT --> OBS["日志与 Memory Host health"]
```

### 单次 HTTP 请求边界

```text
Hook / Search Tool
       │ JSON.stringify + maxRequestBytes
       ▼
固定 Sidecar Origin/Path ──▶ Auth Header ──▶ fetch(timeout + AbortSignal)
       │                                           │
       │ 408/425/429/5xx（仅 retrySafe）            ▼
       └──── 带抖动指数退避 ◀────────────── 流式 maxResponseBytes
                                                   │
                                                   ▼
                                      JSON / Schema 校验 → 脱敏错误
```

```mermaid
flowchart LR
    CALL["Hook / Search"] --> BODY["JSON 序列化<br/>请求体字节上限"]
    BODY --> URL["固定 Sidecar Origin + Path"]
    URL --> FETCH["Auth Header + timeout + cancel"]
    FETCH --> RESP["响应流字节上限"]
    RESP --> VALIDATE["JSON / Schema 校验"]
    FETCH -->|"retrySafe + 408/425/429/5xx"| BACKOFF["带抖动指数退避"]
    BACKOFF --> FETCH
    VALIDATE --> SAFE["官方 + 本地错误脱敏"]
```

```mermaid
flowchart LR
    A["当前 OpenClaw sessionKey"] --> B["SHA-256 派生 threadId"]
    B --> C{"同 Agent + threadId\n是否有 ARCHIVED session?"}
    C -- "有" --> D["选择最新 ARCHIVED sessionId"]
    D --> E["continuity search"]
    C -- "无" --> F{"是否允许共享召回?"}
    F -- "否" --> G["Fail closed：返回空结果"]
    F -- "是" --> H["hybrid 全局检索"]
```

## 安全默认

OpenMem 当前 keyword/hybrid 搜索是 sidecar 全局范围，没有 tenant filter。为避免跨会话泄漏，本插件默认：

- 只服务 `agentId: "main"`；其他 Agent 不获得 manager 和工具。
- `allowSharedRecall: false`，只召回同一 OpenClaw sessionKey 对应的上一条已归档 OpenMem session（continuity）。
- `baseUrl` 为非 loopback 地址时必须使用 HTTPS。

只有 sidecar 确认属于单一信任域时，才可启用 `allowSharedRecall: true` 使用全局 hybrid recall。

## 配置

```jsonc
{
  "plugins": {
    "entries": {
      "openmem": {
        "enabled": true,
        "config": {
          "baseUrl": "http://127.0.0.1:3317",
          "agentId": "main",
          "required": false,
          "maxSearchResults": 10,
          "timeoutMs": 5000,
          "maxAttempts": 3,
          "retryBaseDelayMs": 100,
          "maxRequestBytes": 2097152,
          "maxResponseBytes": 2097152,
          "maxCacheBytes": 8388608,
          "allowSharedRecall": false,
          "apiKeyEnv": "OPENMEM_API_KEY",
          "authHeader": "Authorization",
          "authScheme": "Bearer"
        }
      }
    }
  }
}
```

| 字段 | 默认值 | 说明 |
|---|---:|---|
| `enabled` | `true` | 是否启用插件 |
| `required` | `false` | `true` 时 sidecar 启动不可用会阻止 Gateway 启动 |
| `baseUrl` | `http://127.0.0.1:3317` | OpenMem REST 地址；远端必须 HTTPS |
| `agentId` | `main` | 此 sidecar 唯一服务的 OpenClaw Agent |
| `maxSearchResults` | `10` | 搜索结果硬上限，最大 100 |
| `timeoutMs` | `5000` | 单次 HTTP 请求超时 |
| `maxAttempts` | `3` | 幂等请求最大尝试次数 |
| `retryBaseDelayMs` | `100` | 指数退避基础延迟 |
| `maxRequestBytes` | `2097152` | 单个 JSON 请求体上限，最大 8 MiB |
| `maxResponseBytes` | `2097152` | 单个响应体上限 |
| `maxCacheBytes` | `8388608` | 搜索来源缓存总字节上限，最大 64 MiB |
| `allowSharedRecall` | `false` | 是否允许 sidecar 全局 hybrid recall |
| `apiKeyEnv` | 无 | API key 所在环境变量；插件不接受明文 key 配置 |
| `authHeader` | `Authorization` | 鉴权 Header 名 |
| `authScheme` | `Bearer` | Header scheme；空字符串表示直接发送 key |

## OpenMem 服务边界

当前工作区 OpenMem Server 没有内置请求鉴权，并且源码中的 `app.listen(PORT)` 没有显式限定监听地址。生产环境必须至少满足一项：

1. sidecar 仅在容器/主机 loopback 或私有网络可达，并由防火墙阻止外部访问；
2. 前置 mTLS/API-key 反向代理，并配置 `apiKeyEnv`；
3. 为 OpenMem Server 增加正式鉴权与明确的 bind host 后再开放网络。

插件不会把 `apiKeyEnv` 误描述成 OpenMem 原生鉴权；它只负责向前置保护层发送 Header。

## 验证

```bash
pnpm --filter @partme.ai/openclaw-openmem test
pnpm --filter @partme.ai/openclaw-openmem typecheck
pnpm --filter @partme.ai/openclaw-openmem build
OPENCLAW_E2E_HOST_GATEWAY=1 node scripts/e2e/run-e2e.mjs --plugins openmem --skip-browser
```

2026-07-17 本地门禁：3 个测试文件、34 个测试通过，typecheck/build 通过。统一 E2E 使用工作区真实 OpenMem Server，完成：

```text
tarball 安装 → Gateway Agent Turn → session/start → events/ingest → working-memory
→ Gateway shutdown drain → session/commit → archive → Gateway 重启
→ continuity search → 下一轮 Prompt 注入
```

更新后的 OpenMem Sidecar 通过 `GET /sessions/:id/commit` 声明按 session ID 幂等且可恢复的提交。插件在重启后发现持久提交意图时，先验证能力，再重试提交；开始下一条 ACTIVE session 前也会先处理待提交会话。旧 Sidecar 没有能力声明，结果不明时仍需人工对账。完整 Sidecar 快照包含提交日志。2026-10-02 的 OpenClaw 2026.9.6 tarball 安装态场景通过；崩溃窗口由目标测试覆盖，不能把该安装态场景当作真实断电演练。

写入仍不是整个 Agent 轮次的单事务：插件通过持久事件、`turnId` 标记和恢复对账补偿最近 1000 条事件；极长 ACTIVE session 超出恢复窗口时，仍需要事务批接口或原生幂等 append。新提交协议假设每个数据目录只有一个 Sidecar 写入者。鉴权隔离、多写入者和部署故障恢复仍是生产验收门禁。

当 `agent_end` 没有可信 `sessionKey/sessionId` 时，插件会跳过写入并告警，不再把不同对话合并进共享的 `unknown` 线程。单轮最多摄取 100 条消息，每条最多 16,000 字符；搜索 query 最长 4,000 字符。
