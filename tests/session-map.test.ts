import assert from "node:assert/strict";
import test from "node:test";
import {
  addSessionBinding,
  movePathBindings,
  normalizeSessionBindings,
  removePathBindings,
  replaceSessionBinding,
  selectSessionBinding
} from "../src/state/session-map";

test("one Obsidian target owns multiple Sessions and the newest becomes current", () => {
  const first = addSessionBinding({}, {}, "Research/Note.md", "session-a");
  const second = addSessionBinding(
    first.sessionsByPath,
    first.sessionByPath,
    "Research/Note.md",
    "session-b"
  );
  assert.deepEqual(second.sessionsByPath, {
    "Research/Note.md": ["session-a", "session-b"]
  });
  assert.equal(second.sessionByPath["Research/Note.md"], "session-b");
});

test("an existing bound Session can become the current selection", () => {
  const memberships = { "Note.md": ["session-a", "session-b"] };
  const active = { "Note.md": "session-a" };
  assert.deepEqual(selectSessionBinding(memberships, active, "Note.md", "session-b"), {
    "Note.md": "session-b"
  });
  assert.throws(
    () => selectSessionBinding(memberships, active, "Note.md", "not-bound"),
    /cannot select unbound session/
  );
});

test("a blank legacy Session can be replaced without changing target order", () => {
  const replaced = replaceSessionBinding(
    { Research: ["session-a", "legacy-blank", "session-c"] },
    { Research: "legacy-blank" },
    "Research",
    "legacy-blank",
    "workspace-session"
  );
  assert.deepEqual(replaced.sessionsByPath, {
    Research: ["session-a", "workspace-session", "session-c"]
  });
  assert.equal(replaced.sessionByPath.Research, "workspace-session");
});

test("legacy migration detaches ambiguous paths instead of guessing an owner", () => {
  const normalized = normalizeSessionBindings({}, {
    "Board.canvas": "shared-blank",
    Boards: "shared-blank",
    "Unique.md": "unique"
  });
  assert.deepEqual(normalized.sessionsByPath, { "Unique.md": ["unique"] });
  assert.deepEqual(normalized.sessionByPath, { "Unique.md": "unique" });
  assert.deepEqual(normalized.conflictingSessionIds, ["shared-blank"]);
  assert.equal(normalized.conflictingPathCount, 2);
});

test("normalization deduplicates members and repairs a stale current selection", () => {
  const normalized = normalizeSessionBindings(
    { "Note.md": ["session-a", "session-a", "session-b", ""] },
    { "Note.md": "stale" }
  );
  assert.deepEqual(normalized.sessionsByPath, { "Note.md": ["session-a", "session-b"] });
  assert.equal(normalized.sessionByPath["Note.md"], "session-a");
});

test("folder lifecycle moves and removes membership arrays without sharing them", () => {
  const original = {
    Folder: ["folder-a", "folder-b"],
    "Folder/Note.md": ["note-a"],
    Folderish: ["keep"]
  };
  const moved = movePathBindings(original, "Folder", "Renamed");
  assert.deepEqual(moved, {
    Renamed: ["folder-a", "folder-b"],
    "Renamed/Note.md": ["note-a"],
    Folderish: ["keep"]
  });
  assert.deepEqual(removePathBindings(moved, "Renamed"), { Folderish: ["keep"] });
  assert.deepEqual(original.Folder, ["folder-a", "folder-b"]);
});
