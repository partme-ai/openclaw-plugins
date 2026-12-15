# OpenClaw WeChat iPad External Bridge

`@partme.ai/wechat-ipad` is an opt-in OpenClaw 2026.12.11 channel for a separately operated external bridge. It consumes inbound events over WebSocket and sends messages through HTTP; it does not ship or implement the underlying WeChat iPad protocol.

This is not an official WeChat API. The plugin is disabled by default and requires both `enabled=true` and `acknowledgeUnofficialProtocolRisk=true`. Evaluate account, terms, privacy, and operational risk yourself. It is not production-ready for your deployment until the external bridge and an isolated account pass real-environment acceptance tests.

Security properties:

- Remote endpoints require `wss://`, `https://`, and a bridge token; plaintext and tokenless operation are loopback-only.
- WebSocket and HTTP endpoints must use the same host unless `allowSplitBridgeHosts=true` explicitly acknowledges token exposure to two hosts.
- HTTP and WebSocket redirects are disabled, so the Bearer token is never forwarded beyond the validated configured endpoint.
- The bridge token is sent as `Authorization: Bearer`, never in URLs or status output. `WECHAT_IPAD_BRIDGE_TOKEN` is supported.
- Groups are disabled by default and require a non-empty allowlist unless `allowAllGroups=true` is explicit.
- Direct messages default to `dmPolicy=allowlist`; `allowFrom` controls conversation ingress while the separate `commandAllowFrom` controls OpenClaw command authorization.
- Agent turns pass through a bounded serial queue (`maxPendingMessages`) to preserve order and contain event floods.
- Connection, request, payload, response, heartbeat, and text limits are configurable.
- `/wechat-ipad/status` uses exact routing plus OpenClaw Gateway authentication and returns sanitized state only.
- Managed start/stop lifecycle, instance-owned hot-reload cleanup, bounded exponential reconnect with jitter, and persistent message deduplication are included. A reconnect streak is reset only after `stableConnectionMs` or a healthy Pong, heartbeat, or `logged_in` signal, so rapid open-close flapping cannot bypass `maxRetries`. Readiness requires a validated `login_status=logged_in`, not merely an open socket.

The text diagram is retained for terminals and raw Markdown; the Mermaid diagram is retained for rendered component relationships.

```text
┌──────────────────────────┐       ┌────────────────────────────────────┐
│ External iPad bridge     │       │ OpenClaw Gateway 2026.11.3         │
│ protocol / login state   │──WS──▶│ WechatIpadBridge                   │
│                          │◀HTTP──│ auth/validation/heartbeat/reconnect│
└────────────┬─────────────┘       │        │                           │
             ▼                     │ bounded queue → policy/dedupe      │
        WeChat network             │        ▼                           │
                                   │      Agent → outbound pipeline     │
                                   └────────────────────────────────────┘
```

```mermaid
flowchart LR
    W["WeChat network"] <--> S["External iPad bridge<br/>protocol and login state"]
    S -->|"WebSocket events"| B["WechatIpadBridge<br/>auth, validation, heartbeat, reconnect"]
    B --> Q["Bounded serial queue"] --> P["Ingress policy + persistent dedupe"] --> A["OpenClaw Agent"]
    A --> O["Outbound pipeline"] --> B
    B -->|"HTTP API"| S
```

Transport and HTTP business errors are sanitized at the shared bridge boundary: URL userinfo, Bearer/Authorization/token fields, configured credentials, control characters, and overlong diagnostics do not pass through to logs or channel errors.

```text
validated serviceUrl / apiUrl
             │
             ▼
      inject Bearer token
             │
             ├── WebSocket: followRedirects=false
             └── HTTP: redirect=manual
                         │
                         ▼
              treat every 3xx as failure
```

```mermaid
flowchart TD
    C["Validated configured endpoint"] --> T["Inject Bearer token"]
    T --> W["WebSocket<br/>redirects disabled"]
    T --> H["HTTP<br/>redirect=manual"]
    W --> S["External bridge"]
    H --> S
    W -. "redirect" .-> X["Reject without forwarding token"]
    H -. "3xx Location" .-> X
```

See [README.md](./README.md) for the complete configuration and external bridge contract.

Verification:

```bash
pnpm --filter @partme.ai/wechat-ipad typecheck
pnpm --filter @partme.ai/wechat-ipad test
pnpm --filter @partme.ai/wechat-ipad build
```
