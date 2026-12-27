import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadStore, withStore } from "../index.js";
import { withFileLock } from "../store-lock.js";

function execFileAsync(file, args, options) {
  return new Promise((resolve, reject) => {
    execFile(file, args, options, (error, stdout, stderr) => {
      if (error) reject(new Error(`${error.message}\n${stderr}`));
      else resolve(stdout);
    });
  });
}

test("withStore keeps every increment when several processes write the same store", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "dsh-project-sync-cross-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, "project-sync-data.json");
  const indexUrl = pathToFileURL(fileURLToPath(new URL("../index.js", import.meta.url))).href;
  const child = [
    `import { withStore } from ${JSON.stringify(indexUrl)};`,
    "const file = process.env.TEST_STORE_FILE;",
    "const worker = process.env.TEST_WORKER;",
    "for (let i = 0; i < 8; i += 1) {",
    "  await withStore(file, async (store) => {",
    "    await new Promise((resolve) => setTimeout(resolve, 3));",
    "    store.count = (store.count || 0) + 1;",
    "    store.owners = [...(store.owners || []), worker + ':' + i];",
    "  });",
    "}"
  ].join("\n");
  const workers = 3;
  await Promise.all(Array.from({ length: workers }, (_, worker) => execFileAsync(
    process.execPath,
    ["--input-type=module", "-e", child],
    { env: { ...process.env, TEST_STORE_FILE: file, TEST_WORKER: String(worker) } }
  )));
  const store = await loadStore(file);
  assert.equal(store.count, workers * 8, "every cross-process read-modify-write must be preserved");
  assert.equal(store.owners.length, workers * 8);
  await assert.rejects(fs.stat(file + ".lock"), (error) => error.code === "ENOENT", "lock file is released");
});

test("withFileLock cleans an expired lock left by a crashed holder", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "dsh-project-sync-lock-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, "data.json");
  const lock = file + ".lock";
  await fs.writeFile(lock, JSON.stringify({ pid: 999999, at: "old", token: "dead" }));
  const old = new Date(Date.now() - 5000);
  await fs.utimes(lock, old, old);
  let ran = false;
  await withFileLock(file, async () => { ran = true; }, { staleMs: 1000, timeoutMs: 2000 });
  assert.equal(ran, true);
  await assert.rejects(fs.stat(lock), (error) => error.code === "ENOENT");
});

test("withFileLock times out and does not delete a fresh lock held elsewhere", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "dsh-project-sync-lock-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, "data.json");
  const lock = file + ".lock";
  await fs.writeFile(lock, JSON.stringify({ pid: 1, at: "fresh", token: "other" }));
  await assert.rejects(
    withFileLock(file, async () => {}, { staleMs: 60000, timeoutMs: 1000 }),
    /等待数据文件锁超时/
  );
  assert.equal(JSON.parse(await fs.readFile(lock, "utf8")).token, "other");
});
