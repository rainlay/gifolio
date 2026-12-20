import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const files = ["package.json", "plugin.json", "gifolio.js", "save-gif.js", "assets/extension-icon.png"];
const entries = files.map((file) => `Gifolio/${file}`);

function verifyArchive(archive, workspace) {
  const listing = execFileSync("unzip", ["-Z1", archive], { encoding: "utf8" });
  assert.deepEqual(listing.trimEnd().split("\n").sort(), [...entries].sort(), "Unexpected ZIP contents");
  const extracted = path.join(workspace, "extracted");
  execFileSync("unzip", ["-q", archive, "-d", extracted]);
  const read = (file) => readFileSync(path.join(extracted, "Gifolio", file));
  for (const file of files) {
    const data = read(file);
    assert(data.length > 0, `Empty file: ${file}`);
    const localPath = [root, homedir(), tmpdir()].some((dir) => data.includes(`${dir}/`));
    assert(!localPath && !/\/(?:Users|Volumes|private|var\/folders|home|tmp)\//.test(data), `Local path in ${file}`);
  }

  const manifest = JSON.parse(read("package.json"));
  const plugin = JSON.parse(read("plugin.json"));
  assert.equal(manifest.name, "gifolio");
  assert.equal(plugin.name, manifest.name);
  assert.deepEqual(manifest.commands.map((command) => `${command.name}.js`).sort(), ["gifolio.js", "save-gif.js"]);
  assert.equal(`assets/${manifest.icon}`, "assets/extension-icon.png");
}

const output = process.argv[2];
if (!output) throw new Error("Usage: node scripts/package-release.mjs <output-directory>");
const destination = path.resolve(output, "Gifolio.zip");
const workspace = mkdtempSync(path.join(tmpdir(), "gifolio-release-"));
try {
  const bundle = path.join(workspace, "extension.rayext");
  execFileSync(path.join(root, "node_modules/.bin/ray"), ["bundle", "-I", "--exit-on-error", "--output", bundle], {
    cwd: root,
    stdio: "inherit",
  });

  // ray bundle 也會收進示範 GIF 和 Source Maps，只取安裝需要的檔案。
  mkdirSync(path.join(workspace, "Gifolio/assets"), { recursive: true });
  for (const file of files) {
    const data = execFileSync("unzip", ["-p", bundle, file]);
    writeFileSync(path.join(workspace, "Gifolio", file), data);
  }
  const archive = path.join(workspace, "Gifolio.zip");
  execFileSync("zip", ["-qX", archive, ...entries], { cwd: workspace });
  verifyArchive(archive, workspace);
  mkdirSync(path.dirname(destination), { recursive: true });
  copyFileSync(archive, destination, constants.COPYFILE_EXCL);
  console.log(destination, ...entries.map((entry) => `\n  ${entry}`));
} finally {
  rmSync(workspace, { recursive: true, force: true });
}
