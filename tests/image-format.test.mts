import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { crc32 } from "node:zlib";
import { ClipboardImageError, importClipboardImage } from "../src/clipboard-image.ts";
import { scanGrid } from "../src/grid-scan.ts";
import { importImage } from "../src/import-gif.ts";
import { findShareableFile } from "../src/library.ts";

async function workspace(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "gifolio-format-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test("a JPEG with trailing data keeps every byte through import, sharing and clipboard deduplication", async (t) => {
  const dir = await workspace(t);
  const root = join(dir, "collection");
  await mkdir(root);
  const source = join(dir, "padded.jpeg");
  const bytes = Buffer.concat([await readFile("tests/fixtures/sun.jpg"), Buffer.from([0, 0, 1, 2])]);
  await writeFile(source, bytes);
  const saved = await importImage(root, source);
  assert.equal(saved.status, "saved");
  const file = await findShareableFile({ hash: saved.hash, files: [saved.file] });
  assert.ok(file);
  assert.deepEqual(await readFile(file), bytes);
  const again = await importClipboardImage(root, async () => ({ file: source }));
  assert.equal(again.status, "duplicate");
  assert.equal(again.file, saved.file);
});

function invalidHeader(png: Buffer, offset: number, value: number) {
  const image = Buffer.from(png);
  image[offset] = value;
  // 保持 IHDR 的 CRC 正確，避免檢查碼錯誤掩蓋不合法的欄位。
  image.writeUInt32BE(crc32(image.subarray(12, 29)), 29);
  return image;
}

test("damaged static images never enter the collection through a scan, file picker or clipboard", async (t) => {
  const dir = await workspace(t);
  const root = join(dir, "collection");
  const sources = join(dir, "sources");
  await mkdir(root);
  await mkdir(sources);
  const png = await readFile("tests/fixtures/sky.png");
  const damaged = Buffer.from(png);
  damaged[damaged.indexOf("IDAT") + 4] ^= 1;
  const webp = await readFile("tests/fixtures/leaf.webp");
  webp.writeUInt16LE(0, webp.indexOf("VP8 ") + 14);
  const jpeg = await readFile("tests/fixtures/sun.jpg");
  const scan = jpeg.indexOf(Buffer.from([0xff, 0xda]));
  const emptyScan = Buffer.concat([jpeg.subarray(0, scan + 2 + jpeg.readUInt16BE(scan + 2)), jpeg.subarray(-2)]);
  const badScan = Buffer.from(jpeg);
  badScan[scan + 4] = 0;
  const cases = {
    "depth.png": invalidHeader(png, 24, 0),
    "color.png": invalidHeader(png, 25, 1),
    "damaged.png": damaged,
    "zero-width.webp": webp,
    "missing-end.jpg": jpeg.subarray(0, -2),
    "empty-scan.jpg": emptyScan,
    "no-components.jpg": badScan,
  };
  for (const [name, bytes] of Object.entries(cases)) {
    const file = join(sources, name);
    await writeFile(file, bytes);
    await t.test(name, async () => {
      await assert.rejects(importImage(root, file), /Invalid or unsupported/);
      await assert.rejects(
        importClipboardImage(root, async () => ({ file })),
        ClipboardImageError,
      );
    });
  }
  assert.deepEqual(await readdir(root), []);
  const summary = await scanGrid(sources, {
    cacheDirectory: join(dir, "cache"),
    signal: new AbortController().signal,
    onBatch: () => assert.fail("damaged image included in a search result"),
  });
  assert.equal(summary.skipped, Object.keys(cases).length);
  assert.equal(summary.count, 0);
});
