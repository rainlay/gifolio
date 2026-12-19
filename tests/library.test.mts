import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { scanGrid } from "../src/grid-scan.ts";
import { findShareableFile, scanLibrary, hashFile, type CollectionItem } from "../src/library.ts";

const demo = path.resolve("assets/demo");

async function library(t: TestContext): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), "gifolio-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

async function copy(root: string, source: string, destination: string): Promise<string> {
  const target = path.join(root, destination);
  await mkdir(path.dirname(target), { recursive: true });
  await copyFile(path.join(demo, source), target);
  return target;
}

function metadataPath(root: string, hash: string): string {
  return path.join(root, "Gifolio", "metadata", `${hash}.json`);
}

async function scan(
  root: string,
  options: Pick<Parameters<typeof scanLibrary>[1], "cacheDirectory" | "hashFile"> = {},
): Promise<Map<string, CollectionItem>> {
  const items = new Map<string, CollectionItem>();
  const issues: Array<{ path: string; error: unknown }> = [];
  await scanLibrary(root, {
    ...options,
    onItem: (item) => items.set(item.hash, item),
    onIssue: (path, error) => issues.push({ path, error }),
  });
  assert.deepEqual(issues, []);
  return items;
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

test("A: duplicate files share metadata through rename, removal and restoration", async (t) => {
  const root = await library(t);
  const first = await copy(root, "Love.gif", "one/laugh.gif");
  const second = await copy(root, "Love.gif", "two/happy.gif");
  const old = new Date("2001-01-01T00:00:00Z");
  await Promise.all([utimes(first, old, old), utimes(second, old, old)]);
  const before = Date.now();
  const items = await scan(root);
  const after = Date.now();
  assert.equal(items.size, 1);
  const item = [...items.values()][0];
  assert.equal(item.hash, "1bfb7212e99996ba06d0dd4d6d26cf585343af93f40f172bc31504f04d2496a3");
  assert.deepEqual(new Set(item.files), new Set([first, second]));
  assert.ok(item.metadata);
  const created = Date.parse(item.metadata.createdAt);
  assert.ok(created >= before && created <= after);
  assert.deepEqual(await readdir(path.join(root, "Gifolio", "metadata")), [`${item.hash}.json`]);
  assert.deepEqual(item.metadata.tags, []);
  assert.equal(item.metadata.favorite, false);

  const saved = { ...item.metadata, tags: ["笑死"], favorite: true };
  const jsonPath = metadataPath(root, item.hash);
  assert.deepEqual(JSON.parse(await readFile(jsonPath, "utf8")), item.metadata);
  await writeFile(jsonPath, JSON.stringify(saved));
  const renamed = path.join(root, "one", "renamed.gif");
  await rename(first, renamed);
  let current = await scan(root);
  assert.deepEqual(new Set(current.get(item.hash)?.files), new Set([renamed, second]));
  assert.equal(current.get(item.hash)?.metadata?.createdAt, saved.createdAt);

  await rm(renamed);
  current = await scan(root);
  assert.deepEqual(current.get(item.hash)?.files, [second]);
  await rm(second);
  assert.equal((await scan(root)).size, 0);
  assert.deepEqual(JSON.parse(await readFile(jsonPath, "utf8")), saved);

  const restored = await copy(root, "Love.gif", "restored.gif");
  current = await scan(root);
  assert.equal(current.size, 1);
  assert.deepEqual(current.get(item.hash)?.files, [restored]);
  assert.deepEqual(current.get(item.hash)?.metadata, saved);
});

test("K: scanning copies legacy details and skips only the two root metadata directories", async (t) => {
  const root = await library(t);
  const first = await copy(root, "Love.gif", "Gifmo/heart.gif");
  const second = await copy(root, "Love.gif", "Gifolio/heart.gif");
  await copy(root, "Yay.gif", "Gifmo/metadata/hidden.gif");
  await copy(root, "Side Eye.gif", "Gifolio/metadata/hidden.gif");
  const hash = await hashFile(first);
  const oldFile = path.join(root, "Gifmo", "metadata", `${hash}.json`);
  const createdAt = "2020-01-01T00:00:00Z";
  const original = { version: 1, tags: ["喜歡"], favorite: true, createdAt, updatedAt: createdAt };
  const bytes = JSON.stringify(original);
  await writeFile(oldFile, bytes);

  const items = await scan(root);
  assert.equal(items.size, 1);
  assert.deepEqual(new Set(items.get(hash)?.files), new Set([first, second]));
  assert.deepEqual(items.get(hash)?.metadata, original);
  assert.equal(await readFile(metadataPath(root, hash), "utf8"), bytes);
  assert.equal(await readFile(oldFile, "utf8"), bytes);
});

test("K: a legacy symlink cannot seed details or trigger a blank replacement", async (t) => {
  const root = await library(t);
  const other = await library(t);
  const hash = await hashFile(await copy(root, "Love.gif", "heart.gif"));
  await symlink(other, path.join(root, "Gifmo"), "dir");
  const issues: string[] = [];
  await scanLibrary(root, {
    onItem: (item) => assert.equal(item.metadata, undefined),
    onIssue: (_path, _error, kind) => issues.push(kind),
  });
  assert.deepEqual(issues, ["metadata"]);
  await assert.rejects(readFile(metadataPath(root, hash)), { code: "ENOENT" });
  assert.deepEqual(await readdir(other), []);
});

test("B: metadata created by another writer is preserved and used", async (t) => {
  const root = await library(t);
  const file = await copy(root, "Love.gif", "race.gif");
  const hash = await hashFile(file);
  const jsonPath = metadataPath(root, hash);
  const saved = {
    version: 1 as const,
    title: "existing",
    tags: ["kept"],
    favorite: true,
    createdAt: "2020-01-01T00:00:00.000Z",
    updatedAt: "2020-01-02T00:00:00.000Z",
  };
  const contents = JSON.stringify(saved);
  const items = new Map<string, CollectionItem>();
  const issues: unknown[] = [];
  await scanLibrary(root, {
    hashFile: async (file, signal) => {
      const result = await hashFile(file, signal);
      await mkdir(path.dirname(jsonPath), { recursive: true });
      await writeFile(jsonPath, contents, { flag: "wx" });
      return result;
    },
    onItem: (item) => items.set(item.hash, item),
    onIssue: (_path, error) => issues.push(error),
  });
  assert.deepEqual(issues, []);
  assert.equal(await readFile(jsonPath, "utf8"), contents);
  assert.deepEqual(items.get(hash)?.metadata, saved);
  assert.deepEqual(items.get(hash)?.files, [file]);
});

for (const [description, contents] of [
  ["corrupt", "{ invalid json"],
  [
    "unsupported",
    JSON.stringify({
      version: 99,
      tags: [],
      favorite: false,
      createdAt: "2020-01-01T00:00:00.000Z",
      updatedAt: "2020-01-01T00:00:00.000Z",
    }),
  ],
] as const) {
  test(`B: ${description} metadata is reported without rewriting or hiding its GIF`, async (t) => {
    const root = await library(t);
    const file = await copy(root, "Love.gif", "searchable.gif");
    const hash = await hashFile(file);
    const jsonPath = metadataPath(root, hash);
    await mkdir(path.dirname(jsonPath), { recursive: true });
    await writeFile(jsonPath, contents);
    const items = new Map<string, CollectionItem>();
    const issues: string[] = [];
    await scanLibrary(root, {
      onItem: (item) => items.set(item.hash, item),
      onIssue: (path) => issues.push(path),
    });
    assert.ok(issues.includes(jsonPath));
    assert.equal(await readFile(jsonPath, "utf8"), contents);
    assert.equal(items.size, 1);
    assert.deepEqual(items.get(hash)?.files, [file]);
  });
}

test("J: the final grid distinguishes skipped files from usable GIFs with missing details", async (t) => {
  const root = await library(t);
  const cacheDirectory = await library(t);
  const first = await copy(root, "Love.gif", "heart.gif");
  const second = await copy(root, "Love.gif", "work/love.gif");
  const other = await copy(root, "Yay.gif", "yay.gif");
  await writeFile(path.join(root, "broken.gif"), "not a GIF");
  const jsonPath = metadataPath(root, await hashFile(first));
  await mkdir(path.dirname(jsonPath), { recursive: true });
  await writeFile(jsonPath, "{ broken");

  let visible: CollectionItem[] = [];
  const summary = await scanGrid(root, {
    cacheDirectory,
    signal: new AbortController().signal,
    onBatch: (items) => {
      visible = items;
    },
  });

  assert.deepEqual(summary, { count: 2, skipped: 1, firstSkipped: "broken.gif", missingDetails: 1 });
  assert.equal(visible.length, 2);
  assert.deepEqual(new Set(visible.find((item) => !item.metadata)?.files), new Set([first, second]));
  assert.deepEqual(visible.find((item) => item.metadata)?.files, [other]);
});

test("B: a slow file and a failed file do not prevent another result from appearing", async (t) => {
  const root = await library(t);
  const slow = await copy(root, "Love.gif", "slow.gif");
  const failed = await copy(root, "Side Eye.gif", "failed.gif");
  const ready = await copy(root, "Yay.gif", "ready.gif");
  const failedHash = await hashFile(failed);
  const jsonPath = metadataPath(root, failedHash);
  const contents = JSON.stringify({
    version: 1,
    tags: ["preserve"],
    favorite: true,
    createdAt: "2020-01-01T00:00:00.000Z",
    updatedAt: "2020-01-01T00:00:00.000Z",
  });
  await mkdir(path.dirname(jsonPath), { recursive: true });
  await writeFile(jsonPath, contents);
  const release = deferred();
  const readySeen = deferred();
  const failureSeen = deferred();
  const items = new Map<string, CollectionItem>();
  const issues: string[] = [];
  let finished = false;
  const scanning = scanLibrary(root, {
    hashFile: async (file, signal) => {
      if (file === slow) await release.promise;
      if (file === failed) throw new Error("read failed");
      return hashFile(file, signal);
    },
    onItem: (item) => {
      items.set(item.hash, item);
      if (item.files.includes(ready)) readySeen.resolve();
    },
    onIssue: (path) => {
      issues.push(path);
      if (path === failed) failureSeen.resolve();
    },
  }).finally(() => {
    finished = true;
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.all([readySeen.promise, failureSeen.promise]),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("results did not arrive before releasing the slow file")), 5000);
      }),
    ]);
    assert.equal(finished, false);
    assert.ok([...items.values()].some((item) => item.files.includes(ready)));
    assert.ok(issues.includes(failed));
    assert.equal(await readFile(jsonPath, "utf8"), contents);
  } finally {
    clearTimeout(timer);
    release.resolve();
    await scanning;
  }
  assert.ok([...items.values()].some((item) => item.files.includes(slow)));
  assert.equal(await readFile(jsonPath, "utf8"), contents);
});

test("sharing rechecks the scanned files without rescanning the collection", async (t) => {
  const root = await library(t);
  const first = await copy(root, "Side Eye.gif", "first.gif");
  const [single] = (await scan(root)).values();
  assert.equal(await findShareableFile(single), first);
  await rm(first);
  assert.equal(await findShareableFile(single), undefined);

  await copy(root, "Yay.gif", "first.gif");
  assert.equal(await findShareableFile(single), undefined);
  const backup = await copy(root, "Side Eye.gif", "backup.gif");
  assert.equal(await findShareableFile({ ...single, files: [first, backup] }), backup);
});

test("C: reopening reuses hashes but reads current metadata and identifies replaced files", async (t) => {
  const root = await library(t);
  const cacheDirectory = await library(t);
  const kept = await copy(root, "Love.gif", "kept.gif");
  const replaced = await copy(root, "Love.gif", "replaced.gif");

  async function rescan(expectedPaths: string[]) {
    const hashed: string[] = [];
    const items = await scan(root, {
      cacheDirectory,
      hashFile: (file, signal) => {
        hashed.push(file);
        return hashFile(file, signal);
      },
    });
    assert.deepEqual(hashed.sort(), expectedPaths.sort());
    return items;
  }

  const initial = await rescan([kept, replaced]);
  const [original] = initial.values();
  assert.ok(original.metadata);
  const edited = { ...original.metadata, tags: ["喜歡"] };
  await writeFile(metadataPath(root, original.hash), JSON.stringify(edited));

  const reopened = await rescan([]);
  assert.deepEqual(reopened.get(original.hash)?.metadata, edited);
  assert.deepEqual(new Set(reopened.get(original.hash)?.files), new Set([kept, replaced]));

  await copy(root, "Yay.gif", "replaced.gif");
  const updated = await rescan([replaced]);
  assert.equal(updated.size, 2);
  assert.deepEqual(updated.get(original.hash)?.files, [kept]);
  assert.deepEqual(updated.get(original.hash)?.metadata, edited);
  const replacement = [...updated.values()].find((item) => item.files.includes(replaced));
  assert.deepEqual(replacement?.metadata?.tags, []);

  await rm(cacheDirectory, { recursive: true });
  await mkdir(cacheDirectory);
  assert.deepEqual(await rescan([kept, replaced]), updated);
});
