import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { loadStore, withStore } from "../index.js";

async function tempFile(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "dsh-project-sync-store-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return path.join(dir, "project-sync-data.json");
}

test("withStore serializes concurrent read-modify-write for the same file", async (t) => {
  const file = await tempFile(t);
  await Promise.all(Array.from({ length: 25 }, (_, i) => withStore(file, async (store) => {
    // 放大竞态窗口：没有串行队列时，多处会基于同一份旧快照写回，最终只剩最后一条
    await new Promise((resolve) => setTimeout(resolve, 2));
    if (!Array.isArray(store.serialized)) store.serialized = [];
    store.serialized.push(i);
  })));
  const store = await loadStore(file);
  assert.equal(store.serialized.length, 25);
  assert.deepEqual([...store.serialized].sort((a, b) => a - b), Array.from({ length: 25 }, (_, i) => i));
});

test("a rejected mutation does not poison the queue", async (t) => {
  const file = await tempFile(t);
  await assert.rejects(withStore(file, async () => { throw new Error("boom"); }), /boom/);
  await withStore(file, async (store) => { store.afterFailure = true; });
  const store = await loadStore(file);
  assert.equal(store.afterFailure, true);
});

test("different files do not wait for each other", async (t) => {
  const first = await tempFile(t);
  const second = await tempFile(t);
  let releaseFirst;
  const gate = new Promise((resolve) => { releaseFirst = resolve; });
  const slow = withStore(first, async (store) => { await gate; store.slow = true; });
  await withStore(second, async (store) => { store.fast = true; });
  assert.equal((await loadStore(second)).fast, true);
  releaseFirst();
  await slow;
  assert.equal((await loadStore(first)).slow, true);
});
