# OpenClaw Web STOMP

<!-- README_STANDARD_START -->

> Standard reading order: positioning → architecture → flow → boundaries → installation → configuration → operations → deep dive.
> This block favors text diagrams that render reliably on npm; when applicable, deeper Mermaid diagrams remain in the repository's `doc/` design material.

[English](./README.md) | [简体中文](./README.zh-CN.md)

## 1. Component positioning

Provides STOMP access for browsers and the Spring ecosystem. Component type: **STOMP/WebSocket wire channel**.

| Item | Value |
|---|---|
| npm package | `@partme.ai/openclaw-web-stomp` |
| Version | `2026.12.15` |
| Plugin ID | `web-stomp` |
| Channel ID | `stomp` |
| OpenClaw | `>=2026.11.3` |
| Source | `extensions/web-stomp` |

## 2. At a glance

```text
[Spring and web STOMP clients]
          │
          ▼
┌──────────────────────────────────────────────────────────────┐
│ Inside OpenClaw Gateway: web-stomp
│ 1. Upgrade WebSocket and negotiate STOMP
│ 2. Handle subscriptions, frames, heartbeats, and ACK
│ 3. Run the Agent and send STOMP MESSAGE frames
└──────────────────────────────────────────────────────────────┘
          │
          ▼
[Web STOMP messages and subscription state]
```

## 3. Architecture and core flow

The component keeps protocol and platform differences inside its own boundary and exposes stable plugin, channel, hook, tool, or service contracts to OpenClaw.

```text
Spring and web STOMP clients
  │
  ▼
Upgrade WebSocket and negotiate STOMP
  │
  ▼
Handle subscriptions, frames, heartbeats, and ACK
  │
  ▼
Run the Agent and send STOMP MESSAGE frames
  │
  ▼
Web STOMP messages and subscription state

Failure path: Any failed stage: record a diagnosable error, then retry, reject, or degrade per component policy
```

## 4. Capabilities and boundaries

| Area | Contract |
|---|---|
| Owns | Provides STOMP access for browsers and the Spring ecosystem |
| Does not own | Does not implement SockJS, a full broker relay, or JMS |
| Input | Spring and web STOMP clients |
| Output | Web STOMP messages and subscription state |
| Failure rule | Failures remain observable; authentication, boundary validation, and persistence failures must not be reported as success |

## 5. Quick start

```bash
openclaw plugins install "@partme.ai/openclaw-web-stomp@2026.12.15"
```

Start with least-privilege configuration, then launch the Gateway. Validate connectivity, authorization, and recovery in an isolated profile before production use.

## 6. Configuration entry points

| Layer | Path |
|---|---|
| Plugin configuration | `plugins.entries.web-stomp.config` |
| Channel configuration | `channels["stomp"]` |
| Configuration schema | `extensions/web-stomp/openclaw.plugin.json` |

Field definitions, environment variables, and complete examples remain in the preserved detailed reference below.

## 7. Operations, security, and troubleshooting

- Confirm the OpenClaw version, package version, manifest ID, and configuration key first.
- Keep credentials in environment variables or SecretRef values, never in logs, source control, or plaintext examples.
- Diagnose by layer: Gateway logs, plugin health, then the external dependency.
- Back up state before upgrades; for cursors, queues, or indexes, verify restart recovery and duplicate-delivery semantics.

## 8. Verification and deep dives

```bash
pnpm --filter "@partme.ai/openclaw-web-stomp" typecheck
pnpm --filter "@partme.ai/openclaw-web-stomp" test
pnpm --filter "@partme.ai/openclaw-web-stomp" build
```

- [Plugin architecture overview](../../doc/OpenClaw-Plugins-Architecture.md)
- [Unified plugin structure standard](../../doc/OpenClaw-Plugins-Structure-Standard.md)

## 9. Preserved detailed reference

The original configuration tables, protocol details, examples, and troubleshooting material continue below.

<!-- README_STANDARD_END -->


STOMP 1.2 over WebSocket/WSS for OpenClaw 2026.12.11. The plugin accepts authenticated browser or service connections, routes `SEND` frames to an allowlisted Agent, and exposes that connection's Agent replies as `MESSAGE` frames.

[中文说明](README.zh-CN.md)

## Architecture

The character diagram highlights the browser trust boundary, per-connection isolation, and bounded ACK window. The Mermaid diagram below preserves the full renderable component relationship.

```text
Browser / Spring STOMP client
        │  WS/WSS Upgrade
        ▼
┌──────────────────────────────────────────────────────────────┐
│ openclaw-web-stomp                                           │
│                                                              │
│ path + Origin + capacity ──▶ CONNECT auth ──▶ heartbeat/rate │
│                                                  │           │
│                                                  ▼           │
│                                   per-connection frame queue │
│                                                  │           │
│                   ┌──────────────────────────────┴───────┐   │
│                   ▼                                      ▼   │
│       SEND /queue/agent.{id}              own-session SUBSCRIBE│
│                   │                                      │   │
│                   ▼                                      │   │
│       message-sdk → OpenClaw Agent                       │   │
│                   │                                      │   │
│                   └────────── Agent reply ───────────────┘   │
│                                          │                   │
│                                          ▼                   │
│                              MESSAGE + bounded ACK window     │
└──────────────────────────────────────────┬───────────────────┘
                                           ▼
                                     ACK / NACK / RECEIPT
```

```mermaid
flowchart LR
    Client["Browser / Spring STOMP client"] --> Guard["Path + Origin + capacity"]
    Guard --> WS["WS/WSS\nframe and backpressure limits"]
    WS --> Protocol["STOMP 1.2\nauth + heartbeat + rate limit"]
    Protocol --> Queue["Per-connection serial queue"]
    Queue --> Route["Destination routing\nAgent allowlist + session isolation"]
    Route --> SDK["message-sdk\nparse + dedupe + dispatch"]
    SDK --> Agent["OpenClaw Agent"]
    Agent --> Subscription["Session subscription\nMESSAGE + ACK window"]
    Subscription --> WS
```

This is an in-process STOMP access layer for one OpenClaw Gateway. Each connection owns its session id, serial frame queue, subscriptions, and ACK window; disconnect and shutdown remove all of them.

Internal Agent/Runtime failures are never returned verbatim to clients. A stable `Agent dispatch failed` protocol error is exposed while the redacted reason is retained in Gateway logs and channel status, preventing URL credentials, Authorization values, or tokens from leaking through STOMP `ERROR` frames.

## Scope

- STOMP 1.2 `CONNECT`, `SEND`, `SUBSCRIBE`, `UNSUBSCRIBE`, `ACK`, `NACK`, and `DISCONNECT`
- WebSocket and TLS-backed WSS listeners
- Login/passcode authentication with environment-variable or SHA-256/SHA-512 credentials
- Negotiated STOMP heartbeats, connection and subscription limits, rate limiting, frame-size limits, and outbound backpressure
- Exact Origin allowlists for browser deployments
- Connection-scoped reply topics by default, preventing one client from subscribing to another client's session
- OpenClaw gateway lifecycle integration and a redacted `/stomp/status` endpoint

This is an OpenClaw channel adapter, not a durable message broker. Subscriptions and pending acknowledgements live in memory. `NACK` clears pending state; it does not redeliver or route to a dead-letter queue. With `content-length`, a UTF-8 body may contain NUL; without it, the first NUL terminates the frame. Use RabbitMQ or another broker when durable queues, replay, transactions, or broker clustering are required.

`client` cumulative ACK ordering uses a monotonic delivery sequence, not millisecond timestamps, so acknowledging one message cannot accidentally acknowledge a later message emitted in the same millisecond.

## Configuration

The safe default binds `127.0.0.1:15674`, requires authentication, and refuses to start until at least one credential is configured. A non-loopback listener must use WSS.

```json
{
  "channels": {
    "stomp": {
      "enabled": true,
      "host": "127.0.0.1",
      "wsPort": 15674,
      "path": "/ws",
      "defaultAgentId": "main",
      "allowedAgentIds": ["support"],
      "auth": {
        "required": true,
        "users": [
          {
            "login": "browser",
            "passwordEnv": "OPENCLAW_STOMP_PASSWORD"
          }
        ]
      },
      "heartbeat": {
        "serverMs": 10000,
        "clientMs": 10000
      },
      "limits": {
        "maxConnections": 500,
        "maxFrameSize": 262144,
        "maxBufferedBytes": 1048576,
        "maxSubscriptionsPerConnection": 100,
        "maxPendingMessages": 32,
        "maxPendingAcks": 100,
        "messagesPerMinute": 120,
        "connectTimeoutMs": 10000,
        "shutdownTimeoutMs": 10000
      },
      "ws": {
        "allowedOrigins": ["https://console.example.com"]
      },
      "tls": {
        "enabled": false,
        "minVersion": "TLSv1.2"
      }
    }
  }
}
```

For a directly exposed listener, set a non-loopback `host` and configure TLS:

```json
{
  "host": "0.0.0.0",
  "tls": {
    "enabled": true,
    "keyFile": "/etc/openclaw/tls/stomp.key",
    "certFile": "/etc/openclaw/tls/stomp.crt",
    "caFile": "/etc/openclaw/tls/ca.crt",
    "minVersion": "TLSv1.2"
  }
}
```

Plaintext is intentionally limited to loopback. If TLS terminates at a reverse proxy, keep the plugin on loopback and proxy WSS to it. Avoid inline `password`; use `passwordEnv` or `passwordHash`. `allowedOrigins` accepts exact canonical HTTP(S) origins only; wildcard, path, query, and fragment values fail startup validation.

## Destination flow

```mermaid
sequenceDiagram
    autonumber
    participant C as STOMP client
    participant S as Web STOMP server
    participant O as OpenClaw Agent
    C->>S: CONNECT(login, passcode, heart-beat)
    S-->>C: CONNECTED(session, heart-beat)
    C->>S: SUBSCRIBE own session topic + receipt
    S-->>C: RECEIPT
    C->>S: SEND Agent destination + receipt
    S->>O: serialized Agent dispatch
    O-->>S: reply
    S-->>C: MESSAGE with ack id
    S-->>C: SEND RECEIPT
    C->>S: ACK + receipt
    S-->>C: ACK RECEIPT
```

After a successful `CONNECT`, the `CONNECTED` frame contains a generated `session` header. For session `SESSION_ID`:

| Operation | Destination | Meaning |
|---|---|---|
| Send | `/queue/agent` | Send to `defaultAgentId` |
| Send | `/queue/agent.support` | Send to allowlisted Agent `support` |
| Subscribe | `/topic/session.stomp:SESSION_ID@support` | Receive this connection's `support` replies |

With the default `allowSharedTopics: false`, subscriptions outside the current connection's `stomp:SESSION_ID@...` session are rejected. Set `allowSharedTopics: true` only for explicitly trusted clients that need shared topics.

```javascript
import { Client } from "@stomp/stompjs";

const client = new Client({
  brokerURL: "wss://gateway.example.com/ws",
  connectHeaders: {
    login: "browser",
    passcode: "<injected-at-runtime>",
  },
  heartbeatIncoming: 10_000,
  heartbeatOutgoing: 10_000,
  onConnect(frame) {
    const sessionId = frame.headers.session;
    const destination = `/topic/session.stomp:${sessionId}@support`;

    client.subscribe(destination, (message) => {
      console.log(JSON.parse(message.body));
    }, { id: "support-replies", ack: "auto" });

    client.publish({
      destination: "/queue/agent.support",
      headers: { receipt: "request-1" },
      body: JSON.stringify({ text: "Hello" }),
    });
  },
});

client.activate();
```

Do not hardcode the browser credential shown as a placeholder; inject a short-lived or deployment-scoped credential through your application's secure bootstrap path.

A `RECEIPT` for `SEND` is emitted only after OpenClaw accepts the inbound dispatch. For `client` or `client-individual` subscriptions, acknowledge the `ack` header from the `MESSAGE` frame.

Durable inbound settlement requires `message-id` and an authenticated login or explicit `sender-id`. Without both an ID and sender scope, `SEND` remains best-effort and cannot suppress a replay after reconnect. A client-supplied `sender-id` is an idempotency scope, not an authorization identity. A `receipt` is protocol correlation rather than request identity, and equal bodies may be legitimate repeated user requests, so neither is converted into an implicit idempotency key.

## Failure and backpressure

The character view makes the delivery boundary explicit: an Agent reply is successful only after the WebSocket send callback confirms that the frame reached the socket layer.

```text
Agent reply wire
      │
      ▼
Find session subscription
      ├── none / ACK window full ─────────▶ delivery failed
      ▼
Register pending ACK (non-auto)
      ▼
Check bufferedAmount + frame bytes
      ├── over limit ─▶ close 1013 + discard pending ACK
      ▼
Await ws.send callback
      ├── error ──────▶ terminate + discard pending ACK
      ▼
Confirmed delivery ──▶ finish Agent reply pipeline
```

```mermaid
flowchart TD
    F["Incoming STOMP frame"] --> V{"Protocol, auth, rate and destination valid?"}
    V -- No --> E["ERROR; close on framing errors"]
    V -- Yes --> Q{"Per-connection queue has capacity?"}
    Q -- No --> C1["Close 1013: inbound queue full"]
    Q -- Yes --> A["Run Agent turn"]
    A --> P{"Subscriber, ACK window and send buffer available?"}
    P -- No --> C2["Close 1013 or fail delivery"]
    P -- Yes --> M["Send MESSAGE / RECEIPT"]
```

## Shutdown drain

```text
Gateway AbortSignal
       │
       ▼
Reject new upgrades / frames ──▶ stop heartbeat
        │
        ▼
Retain WebSockets, subscriptions and Runtime references
        │
        ▼
Await accepted Agent turns and reply delivery
        │
        ├── drained ───────────────────────────┐
        │                                      │
        └── shutdownTimeoutMs ──▶ warn          │
                                               ▼
                         close WebSockets → clear subscriptions / ACK / listener
```

```mermaid
sequenceDiagram
    participant G as OpenClaw Gateway
    participant S as Web STOMP Server
    participant Q as Per-connection queue
    participant A as Agent Runtime
    G->>S: AbortSignal / stopAccount
    S->>S: accepting=false; stop heartbeat
    S--xS: reject new upgrades / frames
    Note over S,A: retain WS, subscriptions and Runtime references
    S->>Q: await captured queues
    Q->>A: finish accepted Agent turns
    A-->>S: deliver reply through the original session
    A-->>Q: success / failure
    Q-->>S: drained
    S--xS: close WS; clear subscriptions / ACK / listener
    S-->>G: cleanup complete
    Note over S,Q: warn and exit within shutdownTimeoutMs on timeout
```

The bounded drain prevents routine Gateway shutdown from clearing runtime state underneath an accepted `SEND`. A hard kill can still leave an unknown outcome, so callers should retain idempotency keys.

## Operations

- Restrict `allowedAgentIds`; an unlisted Agent cannot be addressed by a client.
- Keep Origin restrictions enabled for browsers and enforce network policy at the ingress layer.
- Monitor `/stomp/status`; it exposes connections, subscriptions, queued frames, pending ACKs, rejections, auth failures, protocol errors, drops, and redacted configuration.
- Configure realistic frame, queue, ACK, and connection limits before load testing.
- Restarting the gateway drops all WebSocket sessions, subscriptions, and pending ACK state.

## Development

```bash
pnpm --filter @partme.ai/openclaw-web-stomp typecheck
pnpm --filter @partme.ai/openclaw-web-stomp test
pnpm --filter @partme.ai/openclaw-web-stomp build
```

License: MIT.
