import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";

const script = path.resolve("scripts/generate-release-notes.mjs");

function repository(t: TestContext) {
  const cwd = mkdtempSync(path.join(tmpdir(), "gifolio-notes-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  // 不沿用開發者的 Git 目錄、簽章或 hooks，也不讓測試標籤寫入專案。
  const env = { PATH: process.env.PATH, HOME: cwd, GIT_CONFIG_NOSYSTEM: "1" };
  const git = (...args: string[]) => execFileSync("git", args, { cwd, env });
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Gifolio Test");
  git("config", "user.email", "test@example.invalid");
  return {
    git,
    commit: (subject: string) => git("commit", "-q", "--allow-empty", "-m", subject),
    notes: (tag: string) => execFileSync(process.execPath, [script, tag], { cwd, env, encoding: "utf8" }).trim(),
  };
}

test("N: first release groups scoped and unscoped changes, excluding maintenance and merge commits", (t) => {
  const { git, commit, notes } = repository(t);
  commit("✨ feat(grid): Search GIFs");
  commit("🐛 fix: Preserve favorites");
  commit("⚡️ perf(scan): Reuse hashes");
  commit("♻️ refactor: Simplify imports");
  commit("📝 docs: Explain setup");
  commit("🔧 chore: Configure tools");
  commit("🔄 ci: Run checks");
  git("switch", "-qc", "topic");
  commit("🧪 test: Cover imports");
  git("switch", "-q", "main");
  git("merge", "--no-ff", "topic", "-m", "✨ feat: Merge topic");
  git("tag", "-a", "v1.0.0", "-m", "First release");
  commit("✨ feat: After release");

  assert.equal(
    notes("v1.0.0"),
    `## Features

- Search GIFs

## Bug Fixes

- Preserve favorites

## Performance

- Reuse hashes

## Improvements

- Simplify imports

## Documentation

- Explain setup`,
  );
});

test("N: beta and rc share a series, but stable releases include changes across all previews", (t) => {
  const { git, commit, notes } = repository(t);
  commit("✨ feat: Browse GIFs");
  git("tag", "v1.0.0");
  commit("✨ feat: Save GIFs");
  git("tag", "v1.1.0-beta.1");
  commit("🐛 fix(import): Keep the original");
  git("tag", "v1.1.0-rc.1");
  git("tag", "v1.1.0");

  assert.equal(notes("v1.1.0-beta.1"), "## Features\n\n- Save GIFs");
  assert.equal(notes("v1.1.0-rc.1"), "## Bug Fixes\n\n- Keep the original");
  assert.equal(notes("v1.1.0"), "## Features\n\n- Save GIFs\n\n## Bug Fixes\n\n- Keep the original");
});

test("N: first preview ignores other series and tags outside the target history", (t) => {
  const { git, commit, notes } = repository(t);
  commit("✨ feat: Browse GIFs");
  git("tag", "v1.0.0-beta.1");
  git("switch", "-qc", "unrelated");
  commit("✨ feat: Unreleased work");
  git("tag", "v1.0.0");
  git("switch", "-q", "main");
  commit("✨ feat: Save GIFs");
  git("tag", "v2.0.0-beta.1");

  assert.equal(notes("v2.0.0-beta.1"), "## Features\n\n- Browse GIFs\n- Save GIFs");
});
