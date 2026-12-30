import assert from "node:assert/strict";
import { ReadStream, writeFileSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { ClipboardImageError, importClipboardImage } from "../src/clipboard-image.ts";
import { scanGrid, visibleGIFs } from "../src/grid-scan.ts";
import { findShareableFile, type CollectionItem } from "../src/library.ts";
import { saveMetadata } from "../src/metadata.ts";

async function collection(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "gifolio-clipboard-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const root = join(dir, "library");
  await mkdir(root);
  return { root, cache: join(dir, "cache"), source: join(dir, "Clipboard item") };
}

test("I4: replacing the current clipboard item leaves the edited PNG searchable and shareable", async (t) => {
  const { root, source, cache } = await collection(t);
  const bytes = await readFile("tests/fixtures/sky.png");
  await writeFile(source, bytes);
  let reads = 0;
  const result = await importClipboardImage(
    root,
    async () => {
      reads++;
      return { file: source, text: "https://example.invalid/image.gif" };
    },
    cache,
  );
  assert.equal(reads, 1);
  assert.equal(result.status, "saved");
  assert.equal(dirname(result.file), root);
  assert.equal(extname(result.file), ".png");
  assert.ok(result.snapshot);
  await saveMetadata(result.snapshot, { title: "好耶", tags: ["reaction"], favorite: true });
  await writeFile(source, "unrelated clipboard text");

  let items: CollectionItem[] = [];
  await scanGrid(root, {
    cacheDirectory: cache,
    signal: new AbortController().signal,
    onBatch: (batch) => {
      items = batch;
    },
  });
  const matches = visibleGIFs(items, {
    folder: root,
    phase: "complete",
    usage: {},
    query: "reaction",
    imageType: "Static",
    favoritesOnly: true,
  });
  assert.equal(matches.length, 1);
  assert.equal(matches[0].metadata?.title, "好耶");
  const file = await findShareableFile(matches[0]);
  assert.equal(file, result.file);
  assert.deepEqual(await readFile(file), bytes);
});

test("I4: overwriting the source during the snapshot aborts before scanning the library", async (t) => {
  const { root, source, cache } = await collection(t);
  const bytes = await readFile("tests/fixtures/sky.png");
  await writeFile(source, bytes);
  // 先把修改時間設為過去的時間，避免快速覆寫時因檔案系統的時間精度而看不出差異。
  await utimes(source, 1, 1);
  await copyFile("tests/fixtures/sun.jpg", join(root, "unindexed.jpg"));

  // 串流讀到第一批資料時同步覆寫等長的內容，確保來源在快照完成前已變更。
  const push = ReadStream.prototype.push;
  t.mock.method(
    ReadStream.prototype,
    "push",
    function (this: ReadStream, chunk: Buffer | null) {
      writeFileSync(source, Buffer.alloc(bytes.length));
      return push.call(this, chunk);
    },
    { times: 1 },
  );

  await assert.rejects(
    importClipboardImage(root, async () => ({ file: source }), cache),
    (error) => {
      assert.ok(error instanceof ClipboardImageError);
      assert.match(error.message, /changed/i);
      assert.doesNotMatch(error.message, /Clipboard item|gifolio-clipboard-/);
      return true;
    },
  );
  assert.deepEqual(await readdir(root), ["unindexed.jpg"]);
  assert.equal((await readdir(dirname(source))).includes("cache"), false);
});

test("I4: the same JPEG from a local file URL reopens its existing details without copying again", async (t) => {
  const { root, source } = await collection(t);
  await copyFile("tests/fixtures/sun.jpg", source);
  const existing = join(root, "existing.jpeg");
  await copyFile(source, existing);
  const result = await importClipboardImage(root, async () => ({ file: pathToFileURL(source).href }));
  assert.equal(result.status, "duplicate");
  assert.equal(result.file, existing);
  assert.ok(result.snapshot);
  assert.deepEqual((await readdir(root)).sort(), ["Gifolio", "existing.jpeg"]);
});

test("I4: two different WebP images from the same temporary path keep both originals", async (t) => {
  const { root, source } = await collection(t);
  const read = async () => ({ file: source });
  await copyFile("tests/fixtures/leaf.webp", source);
  const first = await importClipboardImage(root, read);
  await copyFile("tests/fixtures/lake.webp", source);
  const second = await importClipboardImage(root, read);
  // 排除匯入時為同名檔加上的序號，確認兩份快照本來就不同名。
  const names = [first, second].map(({ file }) => basename(file, ".webp").replace(/ \(\d+\)$/, ""));
  assert.notEqual(names[0], names[1]);
  for (const { file } of [first, second]) {
    assert.equal(extname(file), ".webp");
    assert.doesNotMatch(basename(file), /Clipboard item|gifolio-clipboard-/);
  }
  assert.deepEqual(await readFile(first.file), await readFile("tests/fixtures/leaf.webp"));
  assert.deepEqual(await readFile(second.file), await readFile("tests/fixtures/lake.webp"));
});
