import { execFileSync } from "node:child_process";

const sections = new Map([
  ["feat", "Features"],
  ["fix", "Bug Fixes"],
  ["perf", "Performance"],
  ["refactor", "Improvements"],
  ["docs", "Documentation"],
]);
const release = /^(v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))(?:-(?:beta|rc)\.(?:0|[1-9]\d*))?$/;

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8" }).trimEnd();
}

function previousTag(target, series) {
  // 只看目標提交可追溯的版本。依版本排序，避免同一提交上的 rc 和正式版互相截斷。
  const tags = git("tag", "--merged", `refs/tags/${target}`, "--sort=-version:refname").split("\n");
  const earlier = tags.slice(tags.indexOf(target) + 1).filter((tag) => release.test(tag));
  if (target !== series) {
    const preview = earlier.find((tag) => tag.startsWith(`${series}-`));
    if (preview) return preview;
  }
  return earlier.find((tag) => !tag.includes("-") && tag !== series);
}

function formatNotes(subjects) {
  const changes = new Map();
  for (const subject of subjects) {
    const title = subject.replace(/^\p{RGI_Emoji}\uFE0F?\s*/v, "");
    const match = /^(\w+)(?:\([^)]+\))?!?:\s+(.+)$/.exec(title);
    if (!match) continue;
    const [, type, description] = match;
    if (!sections.has(type)) continue;
    if (!changes.has(type)) changes.set(type, []);
    changes.get(type).push(`- ${description}`);
  }
  const blocks = [];
  for (const [type, heading] of sections) {
    if (changes.has(type)) blocks.push(`## ${heading}\n\n${changes.get(type).join("\n")}`);
  }
  return blocks.join("\n\n");
}

const target = process.argv[2];
const match = release.exec(target);
if (!match) throw new Error("Usage: node scripts/generate-release-notes.mjs <version-tag>");
if (git("rev-parse", "--is-shallow-repository") === "true") {
  throw new Error("Release notes require the full Git history and tags.");
}
const previous = previousTag(target, match[1]);
const range = previous ? `refs/tags/${previous}..refs/tags/${target}` : `refs/tags/${target}`;
const subjects = git("log", "--no-merges", "--reverse", "--format=%s", range, "--");
console.log(formatNotes(subjects.split("\n")));
