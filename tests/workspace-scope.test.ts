import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import test from "node:test";
import { targetWorkspacePath } from "../src/state/workspace-scope";

const vault = resolve("fixture-vault");

test("a folder badge creates or selects that exact folder file workspace", () => {
  assert.equal(
    targetWorkspacePath(vault, "A-Tasks", "folder"),
    join(vault, "A-Tasks")
  );
  assert.equal(
    targetWorkspacePath(vault, "INFO/knowledge", "folder"),
    join(vault, "INFO", "knowledge")
  );
});

test("a file badge selects its parent folder workspace", () => {
  assert.equal(
    targetWorkspacePath(vault, "A-Tasks/计划.md", "file"),
    join(vault, "A-Tasks")
  );
  assert.equal(
    targetWorkspacePath(vault, "首页.md", "file"),
    vault
  );
});
