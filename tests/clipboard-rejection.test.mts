import test from "node:test";
import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ClipboardImageError, importClipboardImage } from "../src/clipboard-image.ts";

const images = path.resolve("tests/fixtures");
const loveHash = "1bfb7212e99996ba06d0dd4d6d26cf585343af93f40f172bc31504f04d2496a3";

test("I4: unsupported clipboard input is rejected before scanning or changing the library", async (t) => {
  const folder = await mkdtemp(path.join(tmpdir(), "gifolio-test-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const root = path.join(folder, "library");
  const metadata = path.join(root, "Gifolio", "metadata", `${loveHash}.json`);
  const createdAt = "2020-01-01T00:00:00Z";
  const details = JSON.stringify({
    version: 1,
    title: "比心",
    tags: ["喜歡"],
    favorite: true,
    createdAt,
    updatedAt: createdAt,
  });
  await mkdir(path.dirname(metadata), { recursive: true });
  await writeFile(metadata, details);
  const saved = path.join(root, "Love.gif");
  const original = await readFile("assets/demo/Love.gif");
  await writeFile(saved, original);
  const unindexed = path.join(root, "unindexed.png");
  const png = await readFile(path.join(images, "sky.png"));
  await writeFile(unindexed, png);
  const before = (await readdir(root, { recursive: true })).sort();

  const source = (name: string) => path.join(folder, `private-${name}`);
  await copyFile(path.join(images, "sun.jpg"), source("photo.jpg"));
  await symlink(source("photo.jpg"), source("link.jpg"));
  await copyFile("assets/demo/Yay.gif", source("reaction.gif"));
  await copyFile(source("reaction.gif"), source("disguised.png"));
  await copyFile(path.join(images, "motion.png"), source("motion.png"));
  await copyFile(path.join(images, "motion.webp"), source("motion.webp"));
  await writeFile(source("invalid.png"), "private-content");

  for (const [label, read, gif] of [
    ["empty clipboard", async () => ({})],
    ["existing path as text", async () => ({ text: source("photo.jpg") })],
    ["URL as text", async () => ({ text: "https://example.invalid/private-photo.jpg" })],
    ["remote file", async () => ({ file: "https://example.invalid/private-photo.jpg" })],
    ["relative path", async () => ({ file: "tests/fixtures/sky.png" })],
    ["HTML only", async () => ({ html: `<img src="${pathToFileURL(source("photo.jpg"))}">` })],
    ["GIF", async () => ({ file: source("reaction.gif") }), true],
    ["GIF disguised as PNG", async () => ({ file: source("disguised.png") }), true],
    ["APNG", async () => ({ file: source("motion.png") })],
    ["animated WebP", async () => ({ file: source("motion.webp") })],
    ["invalid PNG", async () => ({ file: source("invalid.png") })],
    ["symbolic link", async () => ({ file: source("link.jpg") })],
    ["missing file", async () => ({ file: source("missing.png") })],
    ["clipboard read failure", () => Promise.reject(new Error("private-read-error"))],
  ] as const) {
    const clipboard = t.mock.fn(read);
    await assert.rejects(
      importClipboardImage(root, clipboard, path.join(folder, "cache")),
      (error) => {
        assert.ok(error instanceof ClipboardImageError, label);
        assert.match(error.message, gif ? /GIF/ : /\S/, label);
        assert.doesNotMatch(error.message, /private-|gifolio-test-/, label);
        return true;
      },
      label,
    );
    assert.equal(clipboard.mock.callCount(), 1, label);
    assert.equal((await readdir(folder)).includes("cache"), false, label);
    assert.deepEqual((await readdir(root, { recursive: true })).sort(), before, label);
    assert.deepEqual(await readFile(saved), original, label);
    assert.equal(await readFile(metadata, "utf8"), details, label);
    assert.deepEqual(await readFile(unindexed), png, label);
  }
});
