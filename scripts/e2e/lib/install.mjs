/**
 * Build, pack, and install queue/channel plugins into OpenClaw E2E profile.
 */
import { execFileSync, execSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, isAbsolute, join, relative, resolve } from "node:path";
import { MESSAGE_SDK, PLUGIN_REGISTRY, resolvePlugins } from "./registry.mjs";
import { OPENCLAW_BIN, PROFILE, REPO_ROOT, STATE_DIR } from "./utils.mjs";

const TOOL_PATH = `${process.env.PATH ?? ""}:/opt/homebrew/bin`;
const APPROVED_E2E_CAPABILITIES = {
  amap: { amapWebService: true },
  mtls: { security: true, mtls: true, tls: true, authentication: true, reverseProxy: true, websocketProxy: true },
  oauth2: { authentication: true, reverseProxy: true, websocketProxy: true, oidcDiscovery: true, authorizationCode: true, pkce: true, refreshToken: true, tokenRevocation: true, tokenIntrospection: true },
  knowledge: { knowledgeRAG: true },
  tracing: { distributedTracing: true },
  mqtt: { protocolBridge: true, iot: true },
  "web-mqtt": { protocolBridge: true, websocket: true },
  "web-socket": { protocolBridge: true },
  rabbitmq: {},
  meituan: {},
  prometheus: { metricsExport: true },
  nacos: {},
  stomp: { protocolBridge: true, tcp: true, tls: true, transactions: true },
  "web-stomp": { protocolBridge: true, websocket: true, wss: true },
  "wecom-kf": { humanTransfer: true, satisfactionSurvey: true, sessionManagement: true },
  wechat: {},
};
// Exact reviewed E2E package snapshots. Update only after reviewing the changed
// package, including dist; this does not claim a complete runtime surface list.
const APPROVED_E2E_ARTIFACT_SHA256 = {
  wecom: "6f02f57fdbab65125ea39deefd2c4de7dfae7b060d93a2e910dbeafdf5ada1ec",
  "wechat-ipad": "6d84bf15c36c6e02d06a89ed87c8e71678c3459686009b6e40275401dcbfabdd",
  rednode: "a7b3179a638a9e75a28fb63fba223b6824b1696b658ff7c0dbd7256fca2c4945",
  amap: "371878914573515590fecad8dc32b4d890d0a444be80a7661050b2c98beb2d45",
  bridge: "d558589a017f15341fabb56b7205cb2a745a2478087e06c1d7b84d827dda9041",
  mtls: "3aedd86a1c20901159f4d01ad77d12b9db8b4c27a3a7c6dc945c50ef5a95d750",
  oauth2: "7edc5e27097159d41aca4d8f76b39bf079a1600c0371484f877f3fd023656f41",
  knowledge: "9a3f77a48bf9bc78d25aa17763e910e2f59c630f15c8698aad05790567b10638",
  memory: "c018cd53b0a2fb86e7a099b9fd345c8a8990968e0ef115846401fa52776af393",
  openmem: "333d916b5537dc996f2ff4e5f927951c664e51709cbf413ba7c631c68c150aa0",
  router: "48936ace0916f3ce2d1a7df738ace0e397ac9cf30a42d0ca7cd8f4f3e28a32a5",
  gotify: "9082c9c43e08c7f63626cceae6cdba75a808da88c8005b9d831b124752024f13",
  douyin: "a2bf804f0aefc66120999ae08d0c5caefbfa3e20a4e1ed51326ea411c1d6c060",
  "wecom-kf": "77ce7da4c8505ad4a50d11078cd7d4f84725cbed334cd6654c5f0a2d24572501",
  tracing: "08a3594a2959f39cc3b6c742b1c21bb38b1d445dc149c2acb6ce7d8ca5f0f086",
  mqtt: "22e8c2d36734a5b1d2dc290fbf5bca1901cfe629c997caae1aff04f213041d01",
  "web-mqtt": "4e7e4b30532a31da0e75c6e6bfbd3a06b53d9e898ee8085196dce0bf22dedbff",
  "web-socket": "6864c556f3a4dcc629c369190827f19802320fcc10cf0e8c6897e12bd2573708",
  rabbitmq: "b01b64666b0d8c5b7d901cbdc86b2c5d6ef8db9a92a2af18727a34b9709747f5",
  "redis-stream": "a29820cf2452844d773fbf3b19d07501117a8535fb44f0670a869ff0e7fbef5b",
  rocketmq: "f4fb25eb1d4cc7047f6e29067ed7cda86eaf2e3a708fe31b09694488d78ecfde",
  meituan: "c96543691410a5b0505915277bab7f096cec2c76a04a57368d58cdfeb582518d",
  prometheus: "d1ebe6d505e97c8e1c7036909a925b4e9e054a71cc2f974d222f9438f9a7a285",
  nacos: "392b07b43132bddb1a1fdfb0c66c2dcd9b1a9a640843d2d4d7bfbf8e8a82dd88",
  stomp: "42fc87cf6f1d8bc3e5221348022e28b20f96252d0232a21d8eebeb5ee6be3fa1",
  "web-stomp": "eda5dae9c2b924d60c1b3e3e62139a681ef3f4768176fa38e8624aa8f666e0a0",
  wechat: "11e13286e81e1dc01b8f53cdc9a044427d84ed9fe5bc0725ac6ced6a39c288bf",
};
const REVIEWED_CONSENT_IDS = new Set(Object.keys(APPROVED_E2E_ARTIFACT_SHA256));

function isChildOf(parent, child) {
  const suffix = relative(parent, child);
  return suffix.length > 0 && !suffix.startsWith("..") && !isAbsolute(suffix);
}

/** npm may create these later; they must not be hidden in a packed candidate. */
export function assertCleanPackedArtifact(root) {
  for (const name of ["node_modules", "package-lock.json"]) {
    if (existsSync(join(root, name))) throw new Error(`Refusing packed artifact with ${name}`);
  }
}

/** Hash every packaged file that can affect plugin behavior after npm adds dependencies. */
export function reviewedArtifactDigest(root) {
  const hash = createHash("sha256");
  const visit = (directory, prefix = "") => {
    for (const entry of readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (prefix === "" && ["node_modules", "package-lock.json"].includes(entry.name)) continue;
      const name = prefix ? `${prefix}/${entry.name}` : entry.name;
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        visit(path, name);
      } else if (entry.isFile()) {
        hash.update(name).update("\0").update(readFileSync(path)).update("\0");
      } else {
        throw new Error(`Refusing unsupported artifact entry: ${name}`);
      }
    }
  };
  visit(root);
  return hash.digest("hex");
}

/** Confirm --force only for a packed plugin from this checkout in a disposable E2E profile. */
export function trustedE2ELinkArgs(pluginDir, extPath, repoRoot = REPO_ROOT, stateDir = STATE_DIR, pluginId, approvedArtifacts = APPROVED_E2E_ARTIFACT_SHA256) {
  const realRepo = realpathSync(repoRoot);
  const realSource = realpathSync(join(repoRoot, pluginDir));
  const realState = realpathSync(stateDir);
  const realDestination = realpathSync(extPath);
  if (!basename(realState).toLowerCase().includes("e2e") ||
      !isChildOf(realRepo, realSource) ||
      !isChildOf(join(realState, "extensions"), realDestination)) {
    throw new Error("Refusing forced install outside this checkout's disposable E2E plugin directories");
  }
  const args = ["--profile", PROFILE, "plugins", "install", "--link", "--force"];
  const approvedCapabilities = APPROVED_E2E_CAPABILITIES[pluginId];
  const consentRequired = REVIEWED_CONSENT_IDS.has(pluginId);
  if (pluginId) {
    const definition = PLUGIN_REGISTRY.find((entry) => entry.id === pluginId);
    if (!definition || pluginDir !== definition.dir) {
      throw new Error(`Refusing install for unregistered ${pluginId} source`);
    }
    for (const path of [realSource, realDestination]) {
      const manifest = JSON.parse(readFileSync(join(path, "openclaw.plugin.json"), "utf8"));
      const pkg = JSON.parse(readFileSync(join(path, "package.json"), "utf8"));
      const actual = manifest.capabilities;
      const actualCapabilities = actual === undefined ? {} : actual;
      if (manifest.id !== (definition.manifestId ?? pluginId) || pkg.name !== definition.filter) {
        throw new Error(`Refusing install for changed ${pluginId} package identity`);
      }
      if (approvedCapabilities && (typeof actualCapabilities !== "object" || actualCapabilities === null ||
          Object.keys(actualCapabilities).length !== Object.keys(approvedCapabilities).length ||
          Object.entries(approvedCapabilities).some(([key, value]) => actualCapabilities[key] !== value))) {
        throw new Error(`Refusing capability consent for changed ${pluginId} manifest`);
      }
      if (!approvedCapabilities && Object.keys(actual ?? {}).length > 0) {
        throw new Error(`Refusing unlisted capability consent for ${pluginId}`);
      }
    }
  }
  if (consentRequired) {
    const expected = approvedArtifacts[pluginId];
    if (!expected || reviewedArtifactDigest(realDestination) !== expected) {
      throw new Error(`Refusing capability consent for changed ${pluginId} package artifact`);
    }
    args.push("--accept-capabilities");
  }
  return [...args, realDestination];
}

/** @returns {NodeJS.ProcessEnv} */
function toolEnv() {
  return {
    ...process.env,
    PATH: TOOL_PATH,
    RABBITMQ_URL: process.env.RABBITMQ_URL ?? "amqp://127.0.0.1:5672",
    ROCKETMQ_ENDPOINTS: process.env.ROCKETMQ_ENDPOINTS ?? "127.0.0.1:8081",
  };
}

/**
 * @param {string} cmd
 * @param {{ cwd?: string }} [opts]
 */
function run(cmd, opts = {}) {
  console.log(`\n$ ${cmd}`);
  execSync(cmd, { stdio: "inherit", cwd: REPO_ROOT, env: toolEnv(), ...opts });
}

/**
 * @param {string} tgzPath
 * @param {string} dest
 */
function extractTgz(tgzPath, dest) {
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  run(`tar -xzf "${tgzPath}" -C "${dest}"`);
  const pkgDir = readdirSync(dest).find((n) => n.startsWith("package"));
  if (!pkgDir) throw new Error(`No package dir in ${tgzPath}`);
  const inner = join(dest, pkgDir);
  for (const name of readdirSync(inner)) {
    cpSync(join(inner, name), join(dest, name), { recursive: true, force: true });
  }
  rmSync(join(dest, pkgDir), { recursive: true, force: true });
}

/** @param {string} extPath */
function installProductionDeps(extPath, messageSdkArchive) {
  const pkgPath = join(extPath, "package.json");
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
  // --omit=dev 仍会解析根包的开发依赖；纯插件归档在宿主提供 peer 时没有待安装项。
  const hasRuntimeDeps = Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies }).length > 0;
  const hasInstallHook = ["preinstall", "install", "postinstall", "prepublish", "preprepare", "prepare", "postprepare"]
    .some((hook) => pkg.scripts?.[hook]);
  if (!hasRuntimeDeps && !hasInstallHook) return;
  const consumesMessageSdk = ["dependencies", "peerDependencies", "optionalDependencies"]
    .some((section) => pkg[section]?.["@partme.ai/openclaw-message-sdk"]);
  const sdkArg = consumesMessageSdk ? ` --no-save "${messageSdkArchive}"` : "";
  run(`npm install --omit=dev --legacy-peer-deps --no-audit --no-fund${sdkArg}`, { cwd: extPath });
}

/** Extract a packed plugin and record the package content before dependency installation. */
export function preparePackedCandidate(tgzPath, extPath) {
  extractTgz(tgzPath, extPath);
  return reviewedArtifactDigest(extPath);
}

/** 测试已校验的发行包时保留原归档字节；常规开发仍从工作区构建。 */
function resolveCandidate(def, packRoot, releaseDir) {
  const pkgDir = join(REPO_ROOT, def.dir);
  const pkg = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
  const filename = `${pkg.name.replace(/^@/u, "").replace("/", "-")}-${pkg.version}.tgz`;
  if (releaseDir) return join(releaseDir, filename);
  if (def.id !== MESSAGE_SDK.id) run(`pnpm --filter ${def.filter} typecheck`);
  run(`pnpm --filter ${def.filter} build`);
  if (def.id !== MESSAGE_SDK.id) run(`pnpm --filter ${def.filter} test`);
  const packDir = join(packRoot, def.id);
  mkdirSync(packDir, { recursive: true });
  execFileSync("pnpm", ["pack", "--pack-destination", packDir], { cwd: pkgDir, env: toolEnv(), stdio: "inherit" });
  return join(packDir, filename);
}

/**
 * Build, pack, and install selected plugins.
 * @param {string[]|undefined} pluginIds
 * @returns {Array<{ id: string; path: string; version: string; tgz: string; artifactSha256: string }>}
 */
export function installPlugins(pluginIds) {
  const ids = resolvePlugins(pluginIds);
  const releaseDir = process.env.OPENCLAW_E2E_ARCHIVES ? realpathSync(resolve(process.env.OPENCLAW_E2E_ARCHIVES)) : undefined;
  if (!releaseDir) run("pnpm install --frozen-lockfile");
  const packRoot = mkdtempSync(join(tmpdir(), "openclaw-e2e-packs-"));

  /** @type {Array<{ id: string; path: string; version: string; tgz: string; artifactSha256: string }>} */
  const installed = [];
  const candidateDir = join(REPO_ROOT, "scripts/e2e/reports/candidates");
  const candidateRunId = randomUUID();
  const candidates = [];

  try {
    const messageSdkArchive = resolveCandidate(MESSAGE_SDK, packRoot, releaseDir);
    for (const def of PLUGIN_REGISTRY) {
      if (!ids.includes(def.id)) continue;

      const tgzPath = resolveCandidate(def, packRoot, releaseDir);
      const tgzName = basename(tgzPath);
      const artifactSha256 = createHash("sha256").update(readFileSync(tgzPath)).digest("hex");
      mkdirSync(candidateDir, { recursive: true });
      const archivePath = join(candidateDir, `${candidateRunId}-${def.id}.tgz`);
      cpSync(tgzPath, archivePath, { errorOnExist: true, force: false });

      const extPath = join(STATE_DIR, "extensions", def.extDir ?? def.id);
      const packedContentDigest = preparePackedCandidate(tgzPath, extPath);
      if (REVIEWED_CONSENT_IDS.has(def.id)) assertCleanPackedArtifact(extPath);

      const pkg = JSON.parse(readFileSync(join(extPath, "package.json"), "utf8"));
      installProductionDeps(extPath, messageSdkArchive);
      if (reviewedArtifactDigest(extPath) !== packedContentDigest) {
        throw new Error(`${def.id}: installed package content differs from packed tarball`);
      }
      // Register the extracted local tarball with OpenClaw's installed-plugin
      // index. Merely adding plugins.load.paths is insufficient on 2026.7.1:
      // startup migrations may otherwise treat an unpublished configured
      // plugin as missing and attempt an npm repair before Gateway startup.
      const installArgs = trustedE2ELinkArgs(def.dir, extPath, REPO_ROOT, STATE_DIR, def.id);
      console.log(`\n$ ${OPENCLAW_BIN} ${installArgs.slice(0, -1).join(" ")} "${extPath}"`);
      execFileSync(OPENCLAW_BIN, installArgs, { stdio: "inherit", cwd: REPO_ROOT, env: toolEnv() });
      installed.push({ id: def.id, path: extPath, version: pkg.version, tgz: tgzName, artifactSha256 });
      candidates.push({ id: def.id, version: pkg.version, artifactSha256, archivePath });
    }

    run(`${OPENCLAW_BIN} --profile ${PROFILE} plugins list`);

    writeFileSync(join(STATE_DIR, ".e2e-installed.json"), JSON.stringify(installed, null, 2));
    const candidateManifest = join(candidateDir, `${candidateRunId}.json`);
    writeFileSync(candidateManifest, JSON.stringify({ candidates }, null, 2), { flag: "wx" });
    Object.defineProperty(installed, "candidateManifest", { value: candidateManifest });
    console.log("\n[install] done:", installed.map((i) => `${i.id}@${i.version}`).join(", "));
    return installed;
  } finally {
    rmSync(packRoot, { recursive: true, force: true });
  }
}
