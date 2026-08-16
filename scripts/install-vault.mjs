import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile
} from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const requestedVault = process.argv[2];
if (requestedVault === undefined || requestedVault.trim() === "") {
  throw new Error("Usage: node scripts/install-vault.mjs <vault-path>");
}

const pluginRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const vaultRoot = await realpath(resolve(requestedVault));
const configRoot = join(vaultRoot, ".obsidian");
const pluginsRoot = join(configRoot, "plugins");
const installRoot = join(pluginsRoot, "deepseek-harness");
const enabledPath = join(configRoot, "community-plugins.json");

await assertDirectory(configRoot, "The selected directory is not an Obsidian Vault");

const manifest = JSON.parse(await readFile(join(pluginRoot, "dist", "manifest.json"), "utf8"));
if (manifest.id !== "deepseek-harness") {
  throw new Error(`Refusing to install an unexpected plugin: ${String(manifest.id)}`);
}

await mkdir(pluginsRoot, { recursive: true });
const stagingRoot = await mkdtemp(join(pluginsRoot, ".deepseek-harness-install-"));
let backupRoot = null;

try {
  await Promise.all([
    cp(join(pluginRoot, "dist", "main.js"), join(stagingRoot, "main.js")),
    cp(join(pluginRoot, "dist", "manifest.json"), join(stagingRoot, "manifest.json")),
    cp(join(pluginRoot, "dist", "styles.css"), join(stagingRoot, "styles.css")),
    cp(join(pluginRoot, "dist", "versions.json"), join(stagingRoot, "versions.json")),
    cp(join(pluginRoot, "dist", "LICENSE"), join(stagingRoot, "LICENSE")),
    cp(
      join(pluginRoot, "dist", "THIRD_PARTY_NOTICES.md"),
      join(stagingRoot, "THIRD_PARTY_NOTICES.md")
    ),
    cp(join(pluginRoot, "dist", "licenses"), join(stagingRoot, "licenses"), { recursive: true }),
    cp(join(pluginRoot, "dist", "plugins"), join(stagingRoot, "plugins"), { recursive: true })
  ]);

  if (await pathExists(installRoot)) {
    const backupParent = join(pluginsRoot, ".deepseek-harness-backups");
    await mkdir(backupParent, { recursive: true });
    backupRoot = join(backupParent, safeTimestamp());
    await rename(installRoot, backupRoot);
  }

  try {
    await rename(stagingRoot, installRoot);
    if (backupRoot !== null && (await pathExists(join(backupRoot, "data.json")))) {
      await cp(join(backupRoot, "data.json"), join(installRoot, "data.json"));
    }
  } catch (error) {
    if (backupRoot !== null && !(await pathExists(installRoot))) {
      await rename(backupRoot, installRoot);
    }
    throw error;
  }

  const enabledPlugins = await readEnabledPlugins(enabledPath);
  if (!enabledPlugins.includes(manifest.id)) enabledPlugins.push(manifest.id);
  await writeFile(enabledPath, `${JSON.stringify(enabledPlugins, null, 2)}\n`);

  process.stdout.write(`${JSON.stringify({
    vault: vaultRoot,
    installed: installRoot,
    version: manifest.version,
    backup: backupRoot
  }, null, 2)}\n`);
} finally {
  await rm(stagingRoot, { recursive: true, force: true });
}

async function assertDirectory(path, message) {
  try {
    const info = await stat(path);
    if (!info.isDirectory()) throw new Error(message);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      throw new Error(message);
    }
    throw error;
  }
}

async function pathExists(path) {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

async function readEnabledPlugins(path) {
  try {
    const value = JSON.parse(await readFile(path, "utf8"));
    if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
      throw new Error(`${basename(path)} must contain an array of plugin IDs`);
    }
    return [...new Set(value)];
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

function safeTimestamp() {
  return new Date().toISOString().replaceAll(":", "-").replaceAll(".", "-");
}
