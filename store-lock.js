// 数据文件的跨进程互斥锁：同一数据文件在多个 DSH 进程之间也只有一个「读改写」在进行。
// 锁文件是数据文件旁边的 `<file>.lock`，内容记录持有者 token；正常退出时只删除自己持有的锁。
// 持有者崩溃留下的过期锁（超过 staleMs）会被下一次获取清掉。
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

export async function withFileLock(file, fn, options = {}) {
  const target = path.resolve(file);
  const lockPath = `${target}.lock`;
  const timeoutMs = Math.max(1000, Number(options.timeoutMs) || 15000);
  const staleMs = Math.max(1000, Number(options.staleMs) || 60000);
  const retryMs = Math.max(5, Number(options.retryMs) || 25);
  await fs.mkdir(path.dirname(lockPath), { recursive: true });

  const token = randomUUID();
  const startedAt = Date.now();
  let acquired = false;
  while (!acquired) {
    try {
      const handle = await fs.open(lockPath, "wx", 0o600);
      try {
        await handle.writeFile(JSON.stringify({ pid: process.pid, at: new Date().toISOString(), token }));
      } finally {
        await handle.close().catch(() => {});
      }
      acquired = true;
    } catch (error) {
      if (!error || error.code !== "EEXIST") throw error;
      // 只有确认过期（且读到的内容/时间没变）才清理，避免误删别人刚建的新锁。
      let stale = false;
      let before = null;
      try {
        const info = await fs.stat(lockPath);
        stale = Date.now() - info.mtimeMs > staleMs;
        if (stale) before = await fs.readFile(lockPath, "utf8").catch(() => null);
      } catch (statError) {
        if (statError && statError.code === "ENOENT") continue;
        throw statError;
      }
      if (stale) {
        const after = await fs.stat(lockPath).catch(() => null);
        const content = after ? await fs.readFile(lockPath, "utf8").catch(() => null) : null;
        if (after && content === before && Date.now() - after.mtimeMs > staleMs) {
          await fs.rm(lockPath, { force: true }).catch(() => {});
        }
        continue;
      }
      if (Date.now() - startedAt > timeoutMs) {
        throw new Error(`等待数据文件锁超时（${path.basename(file)} 正被其他进程使用）`);
      }
      await new Promise((resolve) => setTimeout(resolve, retryMs));
    }
  }

  try {
    return await fn();
  } finally {
    // 如果锁因为卡顿超时被别人清掉并重建，这里不会误删新持有者的锁。
    const raw = await fs.readFile(lockPath, "utf8").catch(() => "");
    try {
      if (raw && JSON.parse(raw).token === token) await fs.rm(lockPath, { force: true });
    } catch { /* 不可解析的锁内容不动它，等它过期 */ }
  }
}
