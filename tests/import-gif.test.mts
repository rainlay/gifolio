import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { importGIF } from "../src/import-gif.ts";
import { openMetadata, saveMetadata } from "../src/metadata.ts";

const demo = path.resolve("assets/demo");
const loveHash = "1bfb7212e99996ba06d0dd4d6d26cf585343af93f40f172bc31504f04d2496a3";

async function fixture(t: TestContext) {
  const folder = await mkdtemp(path.join(tmpdir(), "gifolio-test-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const root = path.join(folder, "library");
  const source = path.join(folder, "Love.gif");
  await mkdir(root);
  await copyFile(path.join(demo, "Love.gif"), source);
  return { root, source, cache: path.join(folder, "cache") };
}

async function gifFiles(root: string) {
  const files = await readdir(root, { recursive: true });
  return files.filter((name) => /\.gif$/i.test(name)).map((name) => path.join(root, name));
}

test("H: importing preserves the source and reuses the edited GIF after a move and rename", async (t) => {
  const { root, source, cache } = await fixture(t);
  const original = await readFile(source);
  const saved = await importGIF(root, source, cache);
  assert.equal(saved.status, "saved");
  assert.equal(saved.file, path.join(root, "Love.gif"));
  assert.equal(saved.hash, loveHash);
  assert.deepEqual(await readFile(source), original);
  assert.deepEqual(await readFile(saved.file), original);
  assert.ok(saved.snapshot);
  const edited = await saveMetadata(saved.snapshot, { title: "比心", tags: ["喜歡"], favorite: true });

  const moved = path.join(root, "work", "reactions", "heart.gif");
  await mkdir(path.dirname(moved), { recursive: true });
  await rename(saved.file, moved);
  const duplicate = await importGIF(root, source, cache);
  assert.equal(duplicate.status, "duplicate");
  assert.equal(duplicate.file, moved);
  assert.equal(duplicate.hash, loveHash);
  assert.deepEqual(await gifFiles(root), [moved]);
  assert.deepEqual(duplicate.snapshot?.metadata, edited);
  assert.deepEqual((await openMetadata(root, loveHash)).metadata, edited);
});

test("K: importing a missing GIF restores legacy details and edits only the new file", async (t) => {
  const { root, source } = await fixture(t);
  const oldFile = path.join(root, "Gifmo", "metadata", `${loveHash}.json`);
  const currentFile = path.join(root, "Gifolio", "metadata", `${loveHash}.json`);
  const createdAt = "2020-01-01T00:00:00Z";
  const original = { version: 1, title: "比心", tags: ["喜歡"], favorite: true, createdAt, updatedAt: createdAt };
  const bytes = JSON.stringify(original);
  await mkdir(path.dirname(oldFile), { recursive: true });
  await writeFile(oldFile, bytes);

  const { snapshot } = await importGIF(root, source);
  assert.ok(snapshot);
  assert.deepEqual(snapshot.metadata, original);
  assert.equal(await readFile(currentFile, "utf8"), bytes);
  const edited = await saveMetadata(snapshot, { title: "新版", tags: [], favorite: false });
  const again = await importGIF(root, source);
  assert.deepEqual(again.snapshot?.metadata, edited);
  assert.equal(await readFile(oldFile, "utf8"), bytes);
});

test("H: different content with the same filename keeps both GIFs intact", async (t) => {
  const { root, source } = await fixture(t);
  const existing = path.join(root, "Love.gif");
  const other = await readFile(path.join(demo, "Yay.gif"));
  await writeFile(existing, other);

  const saved = await importGIF(root, source);
  assert.equal(saved.status, "saved");
  assert.notEqual(saved.file, existing);
  assert.deepEqual(new Set(await gifFiles(root)), new Set([existing, saved.file]));
  assert.deepEqual(await readFile(existing), other);
  assert.deepEqual(await readFile(saved.file), await readFile(source));
});

test("H: a blocked metadata directory leaves the GIF available and retry only creates its JSON", async (t) => {
  const { root, source } = await fixture(t);
  const blocked = path.join(root, "Gifolio", "metadata");
  await mkdir(path.dirname(blocked));
  await writeFile(blocked, "occupied");

  const partial = await importGIF(root, source);
  assert.equal(partial.status, "saved");
  assert.equal(partial.snapshot, undefined);
  assert.deepEqual(await gifFiles(root), [partial.file]);
  assert.deepEqual(await readFile(partial.file), await readFile(source));
  assert.equal(await readFile(blocked, "utf8"), "occupied");

  await rm(blocked);
  const retry = await importGIF(root, source);
  assert.equal(retry.status, "duplicate");
  assert.equal(retry.file, partial.file);
  assert.deepEqual(await gifFiles(root), [partial.file]);
  assert.deepEqual(retry.snapshot, await openMetadata(root, loveHash));
});

test("H: unreadable metadata is not overwritten and does not roll back the new GIF", async (t) => {
  const { root, source } = await fixture(t);
  const jsonPath = path.join(root, "Gifolio", "metadata", `${loveHash}.json`);
  await mkdir(path.dirname(jsonPath), { recursive: true });
  await writeFile(jsonPath, "{ broken");

  const saved = await importGIF(root, source);
  assert.equal(saved.status, "saved");
  assert.equal(saved.snapshot, undefined);
  assert.deepEqual(await gifFiles(root), [saved.file]);
  assert.deepEqual(await readFile(saved.file), await readFile(source));
  assert.equal(await readFile(jsonPath, "utf8"), "{ broken");
});

test("H: invalid GIF headers and symbolic links are rejected before copying", async (t) => {
  const { root, source } = await fixture(t);
  const fake = path.join(path.dirname(source), "fake.gif");
  await writeFile(fake, "not a GIF");
  await assert.rejects(importGIF(root, fake));
  const link = path.join(path.dirname(source), "link.gif");
  await symlink(source, link);
  await assert.rejects(importGIF(root, link));
  assert.deepEqual(await gifFiles(root), []);
});
