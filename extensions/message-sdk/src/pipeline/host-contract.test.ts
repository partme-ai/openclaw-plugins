import { expect, test, vi } from "vitest";
import { safeFetch } from "../http/safe-fetch.js";
import { resolveOutboundMedia } from "../media/resolve-outbound.js";
import { resolveSendableOutboundReplyParts, resolveTextChunksWithFallback } from "./reply-parts.js";

const host = vi.hoisted(() => ({
  fetchWithSsrFGuard: vi.fn(),
  fetchRemoteMedia: vi.fn(),
  resolveSendableOutboundReplyParts: () => ({ trimmedText: "你😀好", mediaUrls: ["a.png"] }),
}));
vi.mock("../openclaw/loader.js", () => ({
  importOpenClawPluginSdk: async (path: string) => path === "channel-media" ? null : host,
}));

test("宿主返回对象时仍输出有序文本和媒体数组，分块保留完整字符", async () => {
  expect(await resolveSendableOutboundReplyParts({ text: "你😀好", maxChunkChars: 2 })).toEqual([
    { text: "你😀" }, { text: "好" }, { mediaUrl: "a.png" },
  ]);
  await expect(resolveTextChunksWithFallback("abc", 0)).rejects.toThrow(RangeError);
});

test("远程媒体向宿主透传上限且检查实际大小", async () => {
  host.fetchRemoteMedia.mockResolvedValue({ buffer: Buffer.from("abc") });
  await expect(resolveOutboundMedia({ pathOrUrl: "https://example.org/a", maxBytes: 2 })).rejects.toThrow(/maxBytes/);
  expect(host.fetchRemoteMedia).toHaveBeenCalledWith({ url: "https://example.org/a", maxBytes: 2 });
});

test("受保护请求保留响应，并在读取完成、超限和取消时释放连接", async () => {
  const url = "https://example.org/a";
  for (const mode of ["read", "limit", "cancel"]) {
    const release = vi.fn();
    host.fetchWithSsrFGuard.mockResolvedValueOnce({ response: new Response("abc"), release });
    const response = await safeFetch(url, { timeoutMs: 500, maxBytes: mode === "limit" ? 2 : 3 });
    expect(host.fetchWithSsrFGuard).toHaveBeenCalledWith(expect.objectContaining({ url, timeoutMs: 500 }));
    if (mode === "read") expect(await response.text()).toBe("abc");
    if (mode === "limit") await expect(response.text()).rejects.toThrow(/maxBytes/);
    if (mode === "cancel") await response.body!.cancel();
    expect(release).toHaveBeenCalledTimes(1);
  }
});
