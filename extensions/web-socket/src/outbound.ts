/**
 * @module web-socket/outbound
 *
 * WebSocket 渠道出站：按 sessionKey 找到连接并推送 JSON 回复帧。
 */

import type {
  ChannelOutboundAdapter,
  ChannelOutboundContext,
} from "openclaw/plugin-sdk/channel-contract";
import { chunkText } from "openclaw/plugin-sdk/reply-chunking";
import { sanitizeForPlainText } from "openclaw/plugin-sdk/channel-outbound";

import { DEFAULT_WEBSOCKET_CONFIG } from "./config.js";
import { serializeReplyFrame } from "./transport/protocol.js";
import { getConnectionIdBySession, getSessionContext } from "./routing/session-mapper.js";
import { getWebsocketChannelConfig } from "./state/web-socket-state.js";
import { sendToConnectionConfirmed } from "./transport/connection-hub.js";

/**
 * OpenClaw ChannelOutboundAdapter：向 WebSocket 连接发送回复。
 */
export const webSocketOutbound: ChannelOutboundAdapter = {
  deliveryMode: "direct",
  chunker: chunkText,
  chunkerMode: "text",
  textChunkLimit: 4000,
  sanitizeText: ({ text }) => sanitizeForPlainText(text),
  sendText: async (ctx: ChannelOutboundContext) => {
    const sessionKey = ctx.to;
    const connectionId = getConnectionIdBySession(sessionKey);
    if (!connectionId) {
      // Outbound Adapter 的返回值代表“目标已接受”。返回占位 messageId 会让 Router
      // 错把失败任务从 Outbox 删除，因此不可投递必须抛错交给上层重试/DLQ。
      throw new Error(`WebSocket outbound has no connection for session: ${sessionKey}`);
    }

    const sessionContext = getSessionContext(sessionKey);
    if (!sessionContext?.agentId) {
      throw new Error(`WebSocket outbound is missing session context: ${sessionKey}`);
    }

    const cfg = getWebsocketChannelConfig() ?? DEFAULT_WEBSOCKET_CONFIG;
    const frame =
      cfg.payload.outboundFormat === "plain"
        ? ctx.text
        : serializeReplyFrame(ctx.text, { sessionKey });

    const ok = await sendToConnectionConfirmed(
      connectionId,
      frame,
      cfg.limits.maxBufferedBytes,
      cfg.limits.sendTimeoutMs,
    );
    if (!ok) {
      throw new Error(`WebSocket outbound delivery failed: ${connectionId}`);
    }

    return { channel: "web-socket", messageId: sessionKey };
  },
};
