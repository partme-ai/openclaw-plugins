# @partme.ai/openclaw-web-socket

<!-- README_STANDARD_START -->

> 统一阅读顺序：组件定位 → 架构 → 流程 → 边界 → 安装 → 配置 → 运维 → 深入阅读。
> 本区块以 npm 可稳定渲染的 text 图为主；适用时，更深入的 Mermaid 图保留在仓库 `doc/` 设计资料中。

[简体中文](./README.zh-CN.md) | [English](./README.md)

## 1. 组件定位

提供轻量嵌入式 WebSocket 消息入口。组件类型：**原生 WebSocket Channel**。

| 项目 | 内容 |
|---|---|
| npm 包 | `@partme.ai/openclaw-web-socket` |
| 当前版本 | `2026.12.15` |
| 插件 ID | `web-socket` |
| Channel ID | `web-socket` |
| OpenClaw | `>=2026.11.3` |
| 源码目录 | `extensions/web-socket` |

## 2. 一眼看懂

```text
[WebSocket JSON/Text 客户端]
          │
          ▼
┌──────────────────────────────────────────────────────────────┐
│ OpenClaw Gateway 内: web-socket
│ 1. 鉴权、连接限额与协议解析
│ 2. 映射会话并进入 Agent
│ 3. 按连接路由发送响应
└──────────────────────────────────────────────────────────────┘
          │
          ▼
[WebSocket 消息与连接状态]
```

## 3. 架构与核心流程

该组件把“协议/平台差异”限制在自身边界内，对 OpenClaw 暴露稳定的插件、Channel、Hook、Tool 或 Service 契约。

```text
WebSocket JSON/Text 客户端
  │
  ▼
鉴权、连接限额与协议解析
  │
  ▼
映射会话并进入 Agent
  │
  ▼
按连接路由发送响应
  │
  ▼
WebSocket 消息与连接状态

异常路径: 任一步失败：记录可诊断错误并按组件策略重试、拒绝或降级
```

## 4. 能力与边界

| 能力 | 说明 |
|---|---|
| 负责 | 提供轻量嵌入式 WebSocket 消息入口 |
| 不负责 | 不提供跨节点连接共享或通用 Socket.IO 协议 |
| 输入 | WebSocket JSON/Text 客户端 |
| 输出 | WebSocket 消息与连接状态 |
| 失败原则 | 默认失败应可观测；鉴权、边界校验和持久化失败不得伪装成功 |

## 5. 快速开始

```bash
openclaw plugins install "@partme.ai/openclaw-web-socket@2026.12.15"
```

安装后先按最小权限配置，再启动 Gateway；生产环境应在隔离配置目录中完成连通性、权限和失败恢复验证。

## 6. 配置入口

| 配置层 | 路径 |
|---|---|
| 插件配置 | `plugins.entries.web-socket.config` |
| Channel 配置 | `channels["web-socket"]` |
| 配置 Schema | `extensions/web-socket/openclaw.plugin.json` |

配置字段、环境变量与完整示例继续保留在下方原有详细说明中。

## 7. 运维、安全与故障定位

- 先确认 OpenClaw 版本、插件版本、manifest ID 与配置键一致。
- 凭据使用环境变量或 SecretRef，不写入日志、仓库和示例明文。
- 通过 Gateway 日志、插件健康状态及外部依赖状态分层定位问题。
- 升级前备份状态数据；涉及游标、队列或索引时，必须验证重启恢复与重复投递语义。

## 8. 验证与深入阅读

```bash
pnpm --filter "@partme.ai/openclaw-web-socket" typecheck
pnpm --filter "@partme.ai/openclaw-web-socket" test
pnpm --filter "@partme.ai/openclaw-web-socket" build
```

- [插件总体架构](../../doc/OpenClaw-Plugins-Architecture_CN.md)
- [统一插件结构规范](../../doc/OpenClaw-Plugins-Structure-Standard.md)

## 9. 原有详细说明

以下内容保留该组件原有的配置表、协议细节、示例和故障排查资料。

<!-- README_STANDARD_END -->


OpenClaw 2026.12.11+ 的生产型 WebSocket 渠道插件。它不是一个简单的 Socket 转发器，而是把外部长连接转换为 OpenClaw 的标准消息、Agent 会话与回复管线，并负责鉴权、限流、心跳、背压和断线治理。

## 它解决什么问题

- `server`：Web、App 或设备连接 OpenClaw 内置 WebSocket，同一连接接收 Agent 回复。
- `client`：OpenClaw 主动连接外部 `wss://` 网关，由外部网关承载终端连接。
- `both`：同时启用两条链路，适合生产桥接与本地运维入口并存。
- 使用 `defaultAgentId`、连接绑定或受控的帧内 `agentId` 将消息路由到 Agent。
- 把 `connectionId / peerId` 映射为 OpenClaw session，支持断线后的会话延续策略。

## 总体架构

先用字符图快速看清运行边界；下方 Mermaid 保留组件关系和可渲染版本，两者表达同一套架构：

```text
┌──────────────────────────────────────────────────────────────────────────┐
│                          OpenClaw Gateway                                │
├──────────────────────────────────────────────────────────────────────────┤
│  openclaw-web-socket                                                    │
│                                                                          │
│  ┌──────────────────────────┐       ┌───────────────────────────────┐    │
│  │ Server 模式              │       │ Client 模式                   │    │
│  │ • Path / Origin 校验     │       │ • 主动连接外部 WS/WSS        │    │
│  │ • Bearer / 子协议鉴权    │       │ • Bearer / 自定义 Header     │    │
│  │ • 连接数 / 速率限制      │       │ • 指数退避 + 随机抖动重连    │    │
│  └────────────┬─────────────┘       └──────────────┬────────────────┘    │
│               └────────────────┬───────────────────┘                     │
│                                ▼                                         │
│  ┌────────────────────────────────────────────────────────────────────┐  │
│  │ 有界串行入站队列 → Agent 路由 → Session 映射 → message-sdk Bridge │  │
  │  │ peerId + messageId 持久幂等 │ Ping/Pong │ 背压 │ 停机排空      │  │
│  └──────────────────────────────┬─────────────────────────────────────┘  │
│                                 ▼                                        │
│                    OpenClaw Runtime → Agent                              │
└──────────────────────────────────────────────────────────────────────────┘
           ▲                                      ▲
           │ WS/WSS                               │ WS/WSS
   浏览器 / App / 设备                      外部 WebSocket 网关
```

```mermaid
flowchart LR
  subgraph Clients["外部调用方"]
    Browser["浏览器 / Web App"]
    Native["原生 App / 服务"]
    External["外部 WebSocket 网关"]
  end

  subgraph Plugin["openclaw-web-socket"]
    Upgrade["Upgrade 安全闸门<br/>Path · Origin · Token · 容量"]
    Transport["WS/WSS 传输层<br/>心跳 · 限速 · 有界队列"]
    Router["Agent 路由<br/>Binding → Frame → Default"]
    Session["Session 映射与幂等"]
    Bridge["message-sdk Bridge"]
    Hub["Connection Hub<br/>背压与回复定位"]
  end

  Runtime["OpenClaw Runtime"]
  Agent["Agent"]

  Browser -->|"openclaw.v1 + 认证子协议"| Upgrade
  Native -->|"Authorization: Bearer"| Upgrade
  External <-->|"client / both 模式"| Transport
  Upgrade --> Transport --> Router --> Session --> Bridge --> Runtime --> Agent
  Agent --> Runtime --> Bridge --> Hub --> Transport
```

### 两种运行方向

```mermaid
flowchart TB
  subgraph ServerMode["server 模式：调用方主动连接 OpenClaw"]
    C1["客户 App"] -->|"WS/WSS"| S1["插件内置 Server"]
    S1 --> A1["OpenClaw Agent"]
    A1 -->|"同一 connectionId 回复"| S1 --> C1
  end

  subgraph ClientMode["client 模式：OpenClaw 主动连接外部网关"]
    A2["OpenClaw Agent"] --> C2["插件 WS Client"]
    C2 <-->|"WS/WSS + 自动重连"| G2["外部网关"]
    G2 <--> U2["多个终端用户"]
  end
```

## 消息时序与成功语义

`accepted` 不是“Socket 已收到字节”，而是“Agent 处理和回复投递链路已经完成”。处理失败、连接消失或慢消费者触发背压时不会产生假成功。

```text
调用方          WS 传输层         单连接有界队列       OpenClaw       Agent
  │ message(m-1)    │                  │                  │             │
  ├────────────────▶├── 入队 ────────▶├── dispatch ─────▶├── Turn ────▶│
  │                 │                  │                  │◀── 回复 ────┤
  │◀── reply ───────┤◀─────────────────┴──────────────────┤             │
  │◀── accepted ────┤  仅在 Agent 与回复投递均完成后发送                 │
  │                 │  失败：error，不发送 accepted                       │
```

字符时序图突出成功确认点；下面的 Mermaid 保留 server/client 共用的完整参与者与处理顺序。

```mermaid
sequenceDiagram
  autonumber
  participant C as 客户端
  participant W as WebSocket 插件
  participant R as OpenClaw Runtime
  participant A as Agent

  C->>W: message(version=1, peerId=p-1, messageId=m-1)
  W->>W: 校验帧、限流、路由、会话映射
  W->>R: dispatchChannelMessage
  R->>A: Agent Turn
  A-->>R: 回复内容
  R-->>W: reply pipeline
  W-->>C: reply(version=1)
  W-->>C: accepted(version=1, messageId=m-1)
  Note over C,W: 任一步失败则发送 error，不发送 accepted
```

同时提供稳定的客户端声明 `peerId` 与 `messageId` 时，message-sdk 持久 journal 记录完成结果，断线重连仍可识别重投；同一对 ID 对应不同业务内容会报冲突。`peerId` 仅用于客户端声明的幂等作用域，不代表已认证身份。缺任一字段时保留尽力而为兼容路径；结果不确定时不会自动重跑 Agent。

```mermaid
stateDiagram-v2
  [*] --> Pending: peerId + messageId
  Pending --> Completed: Agent + reply 成功
  Pending --> Failed: Agent 或 reply 失败
  Completed --> Duplicate: 同一业务消息重投
  Completed --> Conflict: 同一 ID 改业务内容
  Failed --> ManualReview: 结果不确定时人工核对
```

## 帧协议 v1

连接成功后服务端首先发送：

```json
{ "version": "1", "type": "connected", "connectionId": "<uuid>" }
```

客户端发送消息：

```json
{
  "version": "1",
  "type": "message",
  "text": "你好",
  "messageId": "msg-1",
  "peerId": "user-1"
}
```

服务端可能返回：

| 帧 | 含义 |
|---|---|
| `connected` | 握手完成，公布协议版本和连接 ID |
| `reply` | Agent 回复；包含正文及可选 sessionKey/messageId |
| `accepted` | 该消息的 Agent 处理与回复投递已完成 |
| `pong` | 应用层 ping 的响应；传输层还会使用标准 WS ping/pong |
| `error` | 帧、路由、处理或投递失败 |

为兼容 0.1.x，未声明 `version` 的 JSON 帧和纯文本帧仍可接收；一旦显式声明版本，就必须为 `"1"`。新客户端应始终发送版本。

## 浏览器安全鉴权

浏览器原生 `WebSocket` 不能设置 `Authorization` Header。插件默认允许使用子协议携带 token，URL 中不会出现凭据：

```js
const token = "replace-with-a-long-random-token";
const encoded = btoa(token)
  .replaceAll("+", "-")
  .replaceAll("/", "_")
  .replaceAll("=", "");

const socket = new WebSocket(
  "wss://gateway.example.com/openclaw/ws",
  ["openclaw.v1", `openclaw.auth.${encoded}`],
);
```

服务端只协商并回显 `openclaw.v1`，不会把认证子协议当作应用协议返回。原生 Node/App 客户端优先使用 `Authorization: Bearer <token>`。`auth.allowQueryToken` 默认关闭，因为 URL 可能进入代理、历史记录与访问日志。

## 最小生产配置（插件直接终止 WSS）

```json
{
  "channels": {
    "web-socket": {
      "mode": "server",
      "host": "0.0.0.0",
      "wsPort": 18789,
      "path": "/openclaw/ws",
      "defaultAgentId": "main",
      "allowedOrigins": ["https://app.example.com"],
      "auth": {
        "enabled": true,
        "tokens": ["replace-with-a-long-random-token"],
        "allowProtocolToken": true,
        "allowQueryToken": false
      },
      "tls": {
        "enabled": true,
        "keyFile": "/etc/openclaw/tls/server.key",
        "certFile": "/etc/openclaw/tls/server.crt",
        "minVersion": "TLSv1.2"
      },
      "limits": {
        "maxPayloadBytes": 1048576,
        "maxBufferedBytes": 1048576,
        "maxPendingMessages": 32,
        "messagesPerMinute": 120,
        "heartbeatIntervalMs": 30000,
        "heartbeatTimeoutMs": 10000,
        "sendTimeoutMs": 10000,
        "shutdownTimeoutMs": 10000
      }
    }
  }
}
```

也可以只监听 `127.0.0.1`，由 Nginx、Envoy 或云网关终止 TLS。非 loopback 的明文监听必须同时启用 token 并显式设置 `allowInsecureRemote: true`；该开关只是风险确认，不会加密传输。

## 客户端模式

```json
{
  "channels": {
    "web-socket": {
      "mode": "client",
      "defaultAgentId": "main",
      "client": {
        "url": "wss://upstream.example.com/openclaw",
        "token": "replace-with-upstream-token",
        "clientId": "openclaw-bridge-1",
        "connectTimeoutMs": 10000,
        "reconnect": {
          "enabled": true,
          "initialDelayMs": 1000,
          "maxDelayMs": 30000,
          "jitterRatio": 0.2
        }
      }
    }
  }
}
```

重连采用带随机抖动的指数退避，避免多实例同时恢复时形成惊群。远程明文 `ws://` 默认拒绝，生产应使用 `wss://`。

## 路由优先级

```text
入站 message
    │
    ├─ connectionId 精确/前缀绑定 ─────▶ 配置绑定 Agent
    │
    ├─ allowFrameAgentId=true ─────────▶ 帧内 Agent
    │
    ├─ defaultAgentId 已配置 ──────────▶ 默认 Agent
    │
    └─ 均未命中 ───────────────────────▶ error / 不进入 Agent
```

```mermaid
flowchart TD
  In["入站 message"] --> Exact{"connectionId 精确绑定?"}
  Exact -->|是| Bound["使用绑定 Agent"]
  Exact -->|否| Prefix{"connectionIdPrefix 匹配?"}
  Prefix -->|是| Bound
  Prefix -->|否| Frame{"allowFrameAgentId=true<br/>且帧提供 agentId?"}
  Frame -->|是| FrameAgent["使用帧内 Agent"]
  Frame -->|否| Default{"配置 defaultAgentId?"}
  Default -->|是| DefaultAgent["使用默认 Agent"]
  Default -->|否| Reject["拒绝并返回 error"]
```

生产环境通常保持 `allowFrameAgentId: false`，防止调用方绕过服务端路由策略选择任意 Agent。

## 资源与故障治理

- `maxConnections`：Upgrade 前拒绝超容量连接。
- `maxPayloadBytes`：由 `ws` 在解析阶段限制单帧大小。
- `maxPendingMessages`：每条连接独立的有界串行队列，保证消息顺序并避免无限堆积。
- `messagesPerMinute`：server/client 两种方向都执行连接级时间窗限流。
- `maxBufferedBytes`：慢消费者超过发送缓存上限时关闭连接，避免拖垮 Gateway。
- `sendTimeoutMs`：Agent reply、`accepted` 和公共 Outbound 都必须等到 `ws.send` 回调；超过上限终止连接并向业务层报告失败。
- `heartbeatIntervalMs / heartbeatTimeoutMs`：标准 WS Ping/Pong 检测半开连接。
- `messageId`：对入站消息做幂等去重。
- 停机时先拒绝新 Upgrade/新帧并停止重连和心跳，但暂时保留 Socket、Connection Hub 与 Runtime 引用；已接纳 Agent 任务完成 reply/accepted 后才关闭连接。达到 `shutdownTimeoutMs` 会告警并有界退出。
- 日志与 Gateway `lastError` 在落盘或暴露前统一遮蔽 URL 凭据、Bearer Token 和认证 Header。
- 状态与日志中的 Client URL 只保留 scheme、host、port 和 path，移除 userinfo、query 与 fragment。
- 帧内 `agentId`、`messageId`、`peerId` 最长 256 字符，并在进入路由、Session 和幂等状态前拒绝控制字符。
- `server` 与 `client` 两种模式都只在 Agent 和回复投递完成后发送 `accepted`，外部网关可使用同一提交语义。
- client 握手完成前对端关闭也会明确失败，不会让 Gateway 启动或停机 Promise 悬空。
- 公共 Outbound Adapter 遇到离线连接、上下文缺失或背压失败时抛错，使 Router Outbox 能重试/DLQ；不会用占位 `messageId` 冒充成功。

## 有界停机排空

```text
Gateway AbortSignal
       │
       ▼
拒绝新 Upgrade / 新帧 ──▶ 停止重连与心跳
       │
       ▼
保留 Socket + Connection Hub + Runtime 引用
       │
       ▼
等待已接纳 Agent Turn ──▶ reply ──▶ accepted
       │                              │
       ├── 全部完成 ──────────────────┤
       └── shutdownTimeoutMs → 告警 ──┘
                                      ▼
                             关闭连接并清理会话映射
```

```mermaid
sequenceDiagram
  participant G as OpenClaw Gateway
  participant W as WebSocket 传输层
  participant A as Agent Runtime
  participant C as 已连接客户端
  G->>W: AbortSignal / stopAccount
  W->>W: 拒绝新 Upgrade / 新帧，停止重连与心跳
  Note over W,C: 排空期间保留 Socket 和 Connection Hub
  W->>A: 等待已接纳 Agent Turn
  A-->>W: reply pipeline 完成
  W-->>C: reply + accepted（等待 ws.send 回调）
  W--xC: 排空完成或达到 shutdownTimeoutMs 后关闭
  W-->>G: 清理完成
```

## 验证

```bash
cd extensions/web-socket
pnpm typecheck
pnpm test
pnpm build
```

2026-07-17 本地门禁：9 个测试文件、44 个测试通过，typecheck/build 通过。门禁覆盖处理失败后同一 `messageId` 可重试、client 模式入站限流、写出回调失败/超时、协议版本不可覆盖、停机期间 reply/accepted 可交付，以及离线出站必须向上层报告失败。

英文及完整字段索引见 [README.md](./README.md)。
