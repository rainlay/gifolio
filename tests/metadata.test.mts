import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { copyFile, lstat, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { scanLibrary, type CollectionItem } from "../src/library.ts";
import { MetadataConflictError, openMetadata, saveMetadata } from "../src/metadata.ts";

async function library(t: TestContext) {
  const root = await mkdtemp(path.join(tmpdir(), "gifolio-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await copyFile("assets/demo/Love.gif", path.join(root, "Love.gif"));

  const items: CollectionItem[] = [];
  await scanLibrary(root, {
    onItem: (item) => items.push(item),
    onIssue: (_path, error) => {
      throw error;
    },
  });
  const [item] = items;
  assert.ok(item?.metadata);
  const jsonPath = path.join(root, "Gifolio", "metadata", `${item.hash}.json`);
  return { root, hash: item.hash, jsonPath, metadata: item.metadata };
}

test("F: editing saves the title, tags and favorite without resetting the collection date", async (t) => {
  const { root, hash, jsonPath, metadata } = await library(t);
  const createdAt = "2020-01-01T00:00:00.000Z";
  await writeFile(jsonPath, JSON.stringify({ ...metadata, createdAt, updatedAt: createdAt }));
  const snapshot = await openMetadata(root, hash);
  const changes = { title: "比心", tags: ["喜歡", "reaction"], favorite: true };
  const saved = await saveMetadata(snapshot, changes);

  const stored = JSON.parse(await readFile(jsonPath, "utf8"));
  assert.deepEqual(stored, { version: 1, ...changes, createdAt, updatedAt: saved.updatedAt });
  assert.ok(Date.parse(stored.updatedAt) > Date.parse(createdAt));
  assert.deepEqual(saved, stored);
  assert.deepEqual((await openMetadata(root, hash)).metadata, stored);
});

test("F: an external edit with unchanged version and timestamps survives a stale save and reload", async (t) => {
  const { root, hash, jsonPath, metadata } = await library(t);
  const snapshot = await openMetadata(root, hash);
  const external = { ...metadata, title: "另一台裝置的名稱" };
  const contents = JSON.stringify(external);
  await writeFile(jsonPath, contents);

  await assert.rejects(saveMetadata(snapshot, { title: "草稿", tags: [], favorite: false }), MetadataConflictError);
  assert.equal(await readFile(jsonPath, "utf8"), contents);
  assert.deepEqual((await openMetadata(root, hash)).metadata, external);
});

test("F: saving after external removal reports a conflict without recreating the JSON", async (t) => {
  const { root, hash, jsonPath } = await library(t);
  const snapshot = await openMetadata(root, hash);
  await rm(jsonPath);

  await assert.rejects(saveMetadata(snapshot, { tags: [], favorite: true }), MetadataConflictError);
  await assert.rejects(lstat(jsonPath), { code: "ENOENT" });
});
