import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createJenkins } from "../jenkins/index.js";

test("saveConfig probes Jenkins one connection at a time for concurrent saves", async (t) => {
  let active = 0;
  let peak = 0;
  const server = http.createServer(async (req, res) => {
    if (req.url.startsWith("/api/json")) {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 40));
      active -= 1;
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ mode: "NORMAL" }));
      return;
    }
    res.writeHead(404, { "content-type": "application/json" });
    res.end("{}");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const port = server.address().port;

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "dsh-jenkins-save-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const dataFile = path.join(dir, "jenkins.json");
  const jk = createJenkins({ dataFile });

  await Promise.all([
    jk.saveConfig({ url: "http://127.0.0.1:" + port, username: "first", apiToken: "one" }),
    jk.saveConfig({ url: "http://127.0.0.1:" + port, username: "second", apiToken: "two" })
  ]);

  assert.equal(peak, 1, "concurrent saveConfig calls must not probe in parallel");
  const stored = JSON.parse(await fs.readFile(dataFile, "utf8"));
  assert.equal(stored.version, 2);
  assert.equal(stored.configs[0].username, "second", "the later save applies after the earlier save completes");
  assert.equal(stored.configs[0].apiToken, "two");
});
