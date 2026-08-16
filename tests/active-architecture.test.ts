import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../", import.meta.url));
const expectedSources = [
  "src/companion/file-tree-bridge.ts",
  "src/companion/gui/embedded-root.ts",
  "src/companion/gui/gui-boot.ts",
  "src/companion/gui/transport.ts",
  "src/companion/main-instance-client.ts",
  "src/companion/main-instance-view.ts",
  "src/main.ts",
  "src/settings.ts",
  "src/state/serialized-snapshot-writer.ts",
  "src/state/session-map.ts",
  "src/state/workspace-scope.ts",
  "src/types/css.d.ts"
];

test("the public source tree contains only the active 3080 product graph", async () => {
  const actual = (await typescriptFiles(join(root, "src")))
    .map((path) => relative(root, path).split(sep).join("/"))
    .sort();
  assert.deepEqual(actual, expectedSources);
  const combined = (await Promise.all(actual.map((path) => readFile(join(root, path), "utf8")))).join("\n");
  assert.doesNotMatch(combined, /3099|3081|sidecar|CompanionView|TaskCenterView|ProposalStore|WritebackBackupStore/i);
});

test("Obsidian owns the center while the official DSH client owns the right panel", async () => {
  const [main, embedded, gui] = await Promise.all([
    readFile(join(root, "src/main.ts"), "utf8"),
    readFile(join(root, "src/companion/gui/embedded-root.ts"), "utf8"),
    readFile(join(root, "src/companion/gui/gui-boot.ts"), "utf8")
  ]);
  assert.match(main, /const MAIN_INSTANCE_URL = "http:\/\/127\.0\.0\.1:3080"/);
  assert.deepEqual(
    [...main.matchAll(/this\.registerView\(([^,]+),/g)].map((match) => match[1]?.trim()),
    ["DSH_MAIN_SESSION_VIEW_TYPE"]
  );
  assert.doesNotMatch(main, /querySelector\(|innerHTML\s*=/);
  assert.match(main, /settingsWriter\.save\(this\.settings\)/);
  assert.match(embedded, /renderSlot\("sidebar\.settings"/);
  assert.match(embedded, /renderSlot\("conversation"\)/);
  assert.match(embedded, /renderSlot\("details"\)/);
  assert.match(embedded, /renderSlot\("shell\.overlay"\)/);
  assert.match(gui, /OFFICIAL_LIGHT_TOKENS/);
  assert.match(gui, /document\.body/);
  assert.match(gui, /body\.style\.setProperty\(name, value\)/);
});

test("every official runtime bundle loaded by the GUI is copied by the build", async () => {
  const [gui, build] = await Promise.all([
    readFile(join(root, "src/companion/gui/gui-boot.ts"), "utf8"),
    readFile(join(root, "esbuild.config.mjs"), "utf8")
  ]);
  const guiIds = arrayPackageIds(gui, "const BUNDLED_PLUGIN_IDS");
  const buildIds = arrayPackageIds(build, "const GUI_BUNDLE_IDS");
  assert.ok(guiIds.length > 20);
  assert.deepEqual(buildIds, [
    "@deepseek-ai/dsh-client-modules",
    "@deepseek-ai/dsh-client-connection",
    ...guiIds
  ]);
  assert.match(build, /cp\("THIRD_PARTY_NOTICES\.md", "dist\/THIRD_PARTY_NOTICES\.md"\)/);
  assert.match(build, /copyThirdPartyLicenses\(\)/);
});

test("the generic installer has no private Vault path or retired runtime", async () => {
  const installer = await readFile(join(root, "scripts/install-vault.mjs"), "utf8");
  assert.match(installer, /process\.argv\[2\]/);
  assert.match(installer, /join\(vaultRoot, "\.obsidian"\)/);
  assert.match(installer, /data\.json/);
  assert.doesNotMatch(installer, /\/Users\/|\\Users\\|Notes|3099|3081|profile/i);
});

function arrayPackageIds(source: string, marker: string): string[] {
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, `missing ${marker}`);
  const end = source.indexOf("];", start);
  assert.notEqual(end, -1, `unterminated ${marker}`);
  return [...source.slice(start, end).matchAll(/"(@deepseek-ai\/[^"]+)"/g)]
    .map((match) => match[1]!)
    .filter((id, index, values) => values.indexOf(id) === index);
}

async function typescriptFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return typescriptFiles(path);
    return entry.isFile() && entry.name.endsWith(".ts") ? [path] : [];
  }));
  return nested.flat().sort();
}
