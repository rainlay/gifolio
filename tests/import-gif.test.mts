import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { scanGrid } from "../src/grid-scan.ts";
import { importImage } from "../src/import-gif.ts";
import { openMetadata, saveMetadata } from "../src/metadata.ts";
import { searchGIFs } from "../src/search.ts";

const demo = path.resolve("assets/demo");
const images = path.resolve("tests/fixtures");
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
  const saved = await importImage(root, source, cache);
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
  const duplicate = await importImage(root, source, cache);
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

  const { snapshot } = await importImage(root, source);
  assert.ok(snapshot);
  assert.deepEqual(snapshot.metadata, original);
  assert.equal(await readFile(currentFile, "utf8"), bytes);
  const edited = await saveMetadata(snapshot, { title: "新版", tags: [], favorite: false });
  const again = await importImage(root, source);
  assert.deepEqual(again.snapshot?.metadata, edited);
  assert.equal(await readFile(oldFile, "utf8"), bytes);
});

test("H: different content with the same filename keeps both GIFs intact", async (t) => {
  const { root, source } = await fixture(t);
  const existing = path.join(root, "Love.gif");
  const other = await readFile(path.join(demo, "Yay.gif"));
  await writeFile(existing, other);

  const saved = await importImage(root, source);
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

  const partial = await importImage(root, source);
  assert.equal(partial.status, "saved");
  assert.equal(partial.snapshot, undefined);
  assert.deepEqual(await gifFiles(root), [partial.file]);
  assert.deepEqual(await readFile(partial.file), await readFile(source));
  assert.equal(await readFile(blocked, "utf8"), "occupied");

  await rm(blocked);
  const retry = await importImage(root, source);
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

  const saved = await importImage(root, source);
  assert.equal(saved.status, "saved");
  assert.equal(saved.snapshot, undefined);
  assert.deepEqual(await gifFiles(root), [saved.file]);
  assert.deepEqual(await readFile(saved.file), await readFile(source));
  assert.equal(await readFile(jsonPath, "utf8"), "{ broken");
});

for (const [original, filename] of [
  ["sky.png", "sky.PNG"],
  ["sun.jpg", "sun.jpg"],
  ["sun.jpg", "sun.jpeg"],
  ["leaf.webp", "leaf.webp"],
]) {
  test(`I2: importing ${filename} keeps the original and saves an editable copy without conversion`, async (t) => {
    const { root } = await fixture(t);
    const source = path.join(path.dirname(root), filename);
    const bytes = await readFile(path.join(images, original));
    await writeFile(source, bytes);

    const saved = await importImage(root, source);
    assert.equal(saved.status, "saved");
    assert.equal(saved.file, path.join(root, filename));
    assert.deepEqual(await readFile(saved.file), bytes);
    assert.deepEqual(await readFile(source), bytes);
    assert.ok(saved.snapshot);
  });
}

test("I2: a WebP name collision preserves both images and a renamed duplicate reopens its details", async (t) => {
  const { root, cache } = await fixture(t);
  const source = path.join(path.dirname(root), "leaf.webp");
  await copyFile(path.join(images, "leaf.webp"), source);
  const other = await readFile(path.join(images, "lake.webp"));
  const existing = path.join(root, "leaf.webp");
  await writeFile(existing, other);
  const saved = await importImage(root, source, cache);
  assert.equal(saved.status, "saved");
  assert.equal(saved.file, path.join(root, "leaf (2).webp"));
  assert.deepEqual(await readFile(existing), other);
  assert.deepEqual(await readFile(saved.file), await readFile(source));
  assert.ok(saved.snapshot);
  const edited = await saveMetadata(saved.snapshot, { title: "葉子", tags: ["綠"], favorite: true });

  const copy = path.join(path.dirname(root), "copy.webp");
  await copyFile(source, copy);
  const duplicate = await importImage(root, copy, cache);
  assert.equal(duplicate.status, "duplicate");
  assert.equal(duplicate.file, saved.file);
  assert.deepEqual(duplicate.snapshot?.metadata, edited);
  assert.deepEqual((await readdir(root)).sort(), ["Gifolio", "leaf (2).webp", "leaf.webp"]);
});

test("I2: a PNG remains searchable without details and retry reuses the saved file", async (t) => {
  const { root, cache } = await fixture(t);
  const source = path.join(path.dirname(root), "sky.png");
  await copyFile(path.join(images, "sky.png"), source);
  const blocked = path.join(root, "Gifolio", "metadata");
  await mkdir(path.dirname(blocked));
  await writeFile(blocked, "occupied");
  const partial = await importImage(root, source, cache);
  assert.equal(partial.status, "saved");
  assert.equal(partial.snapshot, undefined);
  let files: string[] = [];
  const summary = await scanGrid(root, {
    cacheDirectory: cache,
    signal: new AbortController().signal,
    onBatch(items) {
      files = searchGIFs(items, "sky.png", false).flatMap((item) => item.files);
    },
  });
  assert.equal(summary.missingDetails, 1);
  assert.deepEqual(files, [path.join(root, "sky.png")]);

  await rm(blocked);
  const retry = await importImage(root, source, cache);
  assert.equal(retry.status, "duplicate");
  assert.equal(retry.file, partial.file);
  assert.ok(retry.snapshot);
  assert.deepEqual((await readdir(root)).sort(), ["Gifolio", "sky.png"]);
});

test("I2: animated and mislabeled static formats are rejected before changing the library", async (t) => {
  const { root, source } = await fixture(t);
  const folder = path.dirname(root);
  await copyFile(path.join(images, "sky.png"), path.join(folder, "fake.gif"));
  await copyFile(source, path.join(folder, "fake.png"));
  await copyFile(path.join(images, "motion.png"), path.join(folder, "motion.png"));
  await copyFile(path.join(images, "motion.webp"), path.join(folder, "motion.webp"));
  for (const file of ["fake.gif", "fake.png", "motion.png", "motion.webp"]) {
    await assert.rejects(importImage(root, path.join(folder, file)), /Invalid or unsupported/, file);
  }
  assert.deepEqual(await readdir(root), []);
});

test("I2: a GIF without an extension still gets a visible .gif filename", async (t) => {
  const { root, source } = await fixture(t);
  const hidden = path.join(path.dirname(root), ".reaction");
  await rename(source, hidden);
  const saved = await importImage(root, hidden);
  assert.equal(saved.file, path.join(root, "reaction.gif"));
  assert.deepEqual(await readFile(saved.file), await readFile(hidden));
});

test("H: invalid GIF headers and symbolic links are rejected before copying", async (t) => {
  const { root, source } = await fixture(t);
  const fake = path.join(path.dirname(source), "fake.gif");
  await writeFile(fake, "not a GIF");
  await assert.rejects(importImage(root, fake));
  const link = path.join(path.dirname(source), "link.gif");
  await symlink(source, link);
  await assert.rejects(importImage(root, link));
  assert.deepEqual(await gifFiles(root), []);
});
