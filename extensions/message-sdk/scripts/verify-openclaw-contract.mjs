/**
 * 校验 message-sdk 实际依赖的 OpenClaw 运行时契约。
 *
 * 版本下限只是声明，真正的兼容性还取决于 Hook Runtime 导出是否存在。发布前同时验证版本与
 * 符号，避免包能安装但在首次回复时才因内部入口漂移而失败。
 */
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { dirname, parse, resolve } from "node:path";

const require = createRequire(import.meta.url);
let packageRoot = dirname(require.resolve("openclaw"));
const filesystemRoot = parse(packageRoot).root;
let packageJson;
while (packageRoot !== filesystemRoot) {
  const candidate = resolve(packageRoot, "package.json");
  if (existsSync(candidate)) {
    const parsed = JSON.parse(readFileSync(candidate, "utf8"));
    if (parsed.name === "openclaw") {
      packageJson = parsed;
      break;
    }
  }
  packageRoot = dirname(packageRoot);
}
if (!packageJson)
  throw new Error("Unable to locate the resolved openclaw package root");
const minimum = [2026, 11, 3];
const actual = String(packageJson.version ?? "0.0.0")
  .split(/[.-]/u)
  .slice(0, 3)
  .map((part) => Number(part));

function compareVersion(left, right) {
  for (let index = 0; index < 3; index += 1) {
    const delta = (left[index] ?? 0) - (right[index] ?? 0);
    if (delta !== 0) return delta;
  }
  return 0;
}

const failures = [];
if (
  actual.some((part) => !Number.isSafeInteger(part)) ||
  compareVersion(actual, minimum) < 0
) {
  failures.push(
    `openclaw ${packageJson.version ?? "unknown"} is below required 2026.11.3`,
  );
}

const requiredExports = {
  "media-runtime": ["fetchRemoteMedia"],
  "security-runtime": ["readRegularFile"],
  "reply-payload": ["resolveSendableOutboundReplyParts"],
  "ssrf-runtime": ["fetchWithSsrFGuard"],
  "hook-runtime": ["buildCanonicalSentMessageHookContext", "fireAndForgetHook", "toPluginMessageContext", "toPluginMessageSentEvent"],
  "plugin-runtime": ["getGlobalHookRunner"],
  "channel-outbound": ["sanitizeForPlainText", "createTypingCallbacks", "createChannelMessageReplyPipeline", "createReplyPrefixContext", "formatChannelProgressDraftLineForEntry", "isChannelProgressDraftWorkToolName"],
  "channel-inbound": ["resolveInboundDirectDmAccessWithRuntime"],
  "config-mutation": ["mutateConfigFile"],
  "extension-shared": ["buildTimeoutAbortSignal"],
  "runtime-env": ["retryAsync"],
  "temp-path": ["resolvePreferredOpenClawTmpDir"],
  "media-local-roots": ["getAgentScopedMediaLocalRoots"],
};
for (const [subpath, names] of Object.entries(requiredExports)) {
  const sdkPath = `openclaw/plugin-sdk/${subpath}`;
  let module;
  try {
    module = await import(sdkPath);
  } catch (error) {
    failures.push(`${sdkPath} cannot load: ${String(error)}`);
    continue;
  }
  for (const name of names) {
    if (typeof module[name] !== "function") {
      failures.push(`${sdkPath}.${name} is unavailable`);
    }
  }
}

const { preprocessOutboundReply, resolveTextChunksWithFallback, getPathGuard } = await import("../dist/index.js");
const reply = await preprocessOutboundReply({ payload: { text: "你好", mediaUrl: "https://example.org/p.png" } });
if (reply.text !== "你好" || reply.mediaUrls[0] !== "https://example.org/p.png") failures.push("reply payload");
const chunks = await resolveTextChunksWithFallback("你😀好", 2);
if (chunks.length !== 2 || chunks[0] !== "你😀") failures.push("reply chunks");
const file = await (await getPathGuard()).readRegularFile(import.meta.filename, { rootDir: import.meta.dirname });
if (!Buffer.isBuffer(file) || !file.equals(readFileSync(import.meta.filename))) failures.push("file access");
if (failures.length > 0) {
  console.error(
    `message-sdk OpenClaw contract verification failed:\n${failures.join("\n")}`,
  );
  process.exitCode = 1;
} else {
  console.log(
    `message-sdk OpenClaw contract verification passed (openclaw ${packageJson.version}, ${Object.values(requiredExports).flat().length} runtime symbols)`,
  );
}
