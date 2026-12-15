/**
 * @module pipeline/reply-parts
 *
 * 出站回复拆分（对齐 OpenClaw reply-payload，无 OpenClaw 时提供基础实现）。
 *
 * **职责**：将长文本按 maxChunkChars 分块，并将 mediaUrls 拆为可发送片段列表。
 *
 * **关键导出**：`resolveSendableOutboundReplyParts`、`resolveTextChunksWithFallback`
 */

import { importOpenClawPluginSdk } from "../openclaw/loader.js";

/** 单个可发送出站片段 / Single sendable outbound part */
export type OutboundReplyPart = {
  /** 文本块 / Text chunk */
  text?: string;
  /** 媒体 URL / Media URL */
  mediaUrl?: string;
  /** 媒体说明 / Media caption */
  caption?: string;
};

/** resolveSendableOutboundReplyParts 入参 / Params for resolving sendable parts */
export type ResolveReplyPartsParams = {
  /** 原始文本 / Raw text */
  text?: string;
  /** 媒体 URL 列表 / Media URLs */
  mediaUrl?: string;
  mediaUrls?: string[];
  /** 单块最大字符数，默认 4000 / Max chars per chunk */
  maxChunkChars?: number;
};

/**
 * 将出站载荷拆为可发送片段（文本块 + 媒体）/ Split outbound payload into sendable parts.
 *
 * 优先委托 OpenClaw `resolveSendableOutboundReplyParts`；不可用时本地按 maxChunkChars 分块。
 *
 * @param params - 文本与媒体 URL
 * @returns 按顺序发送的片段列表
 */
export async function resolveSendableOutboundReplyParts(
  params: ResolveReplyPartsParams,
): Promise<OutboundReplyPart[]> {
  const sdk = await importOpenClawPluginSdk<typeof import("openclaw/plugin-sdk/reply-payload")>("reply-payload");
  const normalized = sdk?.resolveSendableOutboundReplyParts?.(params);
  const urls = normalized?.mediaUrls ?? (params.mediaUrls?.length ? params.mediaUrls : [params.mediaUrl]);
  const chunks = await resolveTextChunksWithFallback(normalized?.trimmedText ?? params.text ?? "", params.maxChunkChars ?? 4000);
  const parts: OutboundReplyPart[] = chunks.map((text) => ({ text }));
  for (const url of urls) {
    if (url?.trim()) parts.push({ mediaUrl: url.trim() });
  }
  return parts;
}

/** 按 Unicode 码点分块，宿主同名方法的第二个参数是已分块数组。 */
export async function resolveTextChunksWithFallback(
  text: string,
  maxChunkChars: number,
): Promise<string[]> {
  if (!Number.isSafeInteger(maxChunkChars) || maxChunkChars <= 0) {
    throw new RangeError("maxChunkChars must be a positive integer");
  }
  const chars = Array.from(text.trim());
  const chunks: string[] = [];
  for (let i = 0; i < chars.length; i += maxChunkChars) {
    chunks.push(chars.slice(i, i + maxChunkChars).join(""));
  }
  return chunks;
}
