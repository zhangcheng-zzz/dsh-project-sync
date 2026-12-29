import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createLocalGit } from "../git/index.js";
import { createService, createRpc } from "../index.js";

const execFileAsync = promisify(execFile);
const GIT_ENV = {
  ...process.env,
  GIT_TERMINAL_PROMPT: "0",
  GIT_AUTHOR_NAME: "Test User",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "Test User",
  GIT_COMMITTER_EMAIL: "test@example.com"
};

async function git(cwd, args) {
  try {
    const result = await execFileAsync("git", args, { cwd, env: GIT_ENV, timeout: 30000 });
    return result.stdout.trim();
  } catch (error) {
    error.message = `${error.message}\n${error.stderr || ""}\n${error.stdout || ""}`;
    throw error;
  }
}

async function tempDir(t, label) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), `dsh-local-git-${label}-`));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

async function initRepo(dir) {
  await fs.mkdir(dir, { recursive: true });
  await git(dir, ["init", "-q", "-b", "main"]);
  await git(dir, ["config", "user.name", "Test User"]);
  await git(dir, ["config", "user.email", "test@example.com"]);
}

async function writeFile(dir, relPath, content) {
  const file = path.join(dir, relPath);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, content);
}

async function commitFile(dir, relPath, content, message) {
  await writeFile(dir, relPath, content);
  await git(dir, ["add", "--", relPath]);
  await git(dir, ["commit", "-q", "-m", message]);
}

const api = createLocalGit();

test("root repo wins; otherwise discovers first-level child repos only", async (t) => {
  const ws = await tempDir(t, "discover");
  await fs.mkdir(path.join(ws, "plain"));
  await fs.mkdir(path.join(ws, "node_modules"));

  await initRepo(path.join(ws, "alpha"));
  await commitFile(path.join(ws, "alpha"), "a.txt", "alpha\n", "init alpha");
  await initRepo(path.join(ws, "alpha", "nested"));
  await commitFile(path.join(ws, "alpha", "nested"), "n.txt", "nested\n", "init nested");
  await initRepo(path.join(ws, "zeta"));
  await commitFile(path.join(ws, "zeta"), "z.txt", "zeta\n", "init zeta");

  // 使用 .git 文件（worktree）而不是 .git 目录的仓库同样要被识别
  await git(path.join(ws, "alpha"), ["worktree", "add", "-q", "-b", "wt-branch", path.join(ws, "wt")]);
  assert.equal((await fs.lstat(path.join(ws, "wt", ".git"))).isFile(), true);

  const listed = await api.listRepos(ws);
  assert.deepEqual(listed.repos.map((r) => r.repo.id), ["alpha", "wt", "zeta"]);
  assert.equal(listed.repos.every((r) => !r.error), true);
  const wt = listed.repos.find((r) => r.repo.id === "wt");
  assert.equal(wt.repo.isRoot, false);
  assert.equal(wt.repo.relPath, "wt");
  assert.equal(wt.branch, "wt-branch");

  const root = await tempDir(t, "root-repo");
  await initRepo(root);
  await commitFile(root, "root.txt", "root\n", "init root");
  // 根是 Git 仓库时，即使一级子目录里还有仓库，也只返回工作区根
  await initRepo(path.join(root, "child"));
  await commitFile(path.join(root, "child"), "child.txt", "child\n", "init child");
  const rootList = await api.listRepos(root);
  assert.deepEqual(rootList.repos.map((r) => r.repo.id), ["."]);
  assert.equal(rootList.repos[0].repo.name, path.basename(root));
  assert.equal(rootList.repos[0].repo.isRoot, true);
  await assert.rejects(() => api.status(root, "child"), /只以工作区根作为仓库/);
  const rootStatus = await api.status(root, ".");
  assert.equal(rootStatus.repo.isRoot, true);
  assert.equal(rootStatus.branch, "main");
  assert.equal(rootStatus.hasHead, true);
  assert.ok(rootStatus.files.some((f) => f.untracked && f.path.startsWith("child")), "根仓库状态里把子仓库目录当作未跟踪内容");

  // 根通过 .git 文件（worktree）声明仓库时同样只看根，不再扫描一级子目录
  const wtBase = await tempDir(t, "root-wt-base");
  await initRepo(wtBase);
  await commitFile(wtBase, "base.txt", "base\n", "init wt base");
  const wtParent = await tempDir(t, "root-wt-parent");
  const wtRoot = path.join(wtParent, "wt-root");
  await git(wtBase, ["worktree", "add", "-q", "-b", "wt-root-branch", wtRoot]);
  assert.equal((await fs.lstat(path.join(wtRoot, ".git"))).isFile(), true);
  await initRepo(path.join(wtRoot, "child"));
  await commitFile(path.join(wtRoot, "child"), "child.txt", "child\n", "init wt child");
  const wtList = await api.listRepos(wtRoot);
  assert.deepEqual(wtList.repos.map((r) => r.repo.id), ["."]);
  assert.equal(wtList.repos[0].repo.isRoot, true);
  await assert.rejects(() => api.status(wtRoot, "child"), /只以工作区根作为仓库/);
});

test("status / diff / stage / commit / log / show work and invalid requests are refused", async (t) => {
  const ws = await tempDir(t, "basic");
  const repo = path.join(ws, "app");
  await initRepo(repo);
  await commitFile(repo, "src/a.txt", "line1\nline2\n", "init");

  await writeFile(repo, "src/a.txt", "line1\nline2 changed\n");
  await writeFile(repo, "src/new.txt", "hello\nworld\n");

  let status = await api.status(ws, "app");
  assert.equal(status.branch, "main");
  assert.equal(status.hasHead, true);
  assert.equal(status.detached, false);
  assert.equal(status.blockReason, null);
  assert.equal(status.counts.unstaged, 1);
  assert.equal(status.counts.untracked, 1);
  assert.equal(status.counts.staged, 0);
  const tracked = status.files.find((f) => f.path === "src/a.txt");
  assert.equal(tracked.staged, false);
  assert.equal(tracked.unstaged, true);
  assert.equal(tracked.statusLabel, "M");
  const untracked = status.files.find((f) => f.path === "src/new.txt");
  assert.equal(untracked.untracked, true);
  assert.equal(untracked.statusLabel, "??");
  assert.match(await git(repo, ["status", "--porcelain"]), /src\/a\.txt/);

  const trackedDiff = await api.diff(ws, "app", { path: "src/a.txt" });
  const trackedText = trackedDiff.sections.map((section) => section.text).join("\n");
  assert.deepEqual(trackedDiff.sections.map((section) => section.scope), ["unstaged"]);
  assert.match(trackedText, /-line2/);
  assert.match(trackedText, /\+line2 changed/);
  assert.equal(trackedDiff.binary, false);
  const newDiff = await api.diff(ws, "app", { path: "src/new.txt" });
  const newText = newDiff.sections.map((section) => section.text).join("\n");
  assert.match(newText, /new file/);
  assert.match(newText, /\+hello/);
  assert.match(newText, /\+world/);
  assert.equal(newDiff.sections[0].scope, "untracked");

  let staged = await api.stage(ws, "app", { paths: ["src/a.txt", "src/new.txt"] });
  assert.equal(staged.status.counts.staged, 2);
  assert.equal(staged.status.counts.unstaged, 0);
  assert.equal(staged.status.counts.untracked, 0);

  let unstaged = await api.unstage(ws, "app", { paths: ["src/new.txt"] });
  assert.equal(unstaged.status.counts.staged, 1);
  assert.equal(unstaged.status.counts.untracked, 1);
  await api.stage(ws, "app", { paths: ["src/new.txt"] });

  await assert.rejects(() => api.commit(ws, "app", { message: "   " }), /提交说明/);
  await assert.rejects(() => api.stage(ws, "app", { paths: ["../outside.txt"] }), /路径不合法/);
  await assert.rejects(() => api.stage(ws, "app", { paths: ["not-changed.txt"] }), /不在当前改动中/);
  await assert.rejects(() => api.status(ws, "../app"), /仓库标识不合法/);
  await assert.rejects(() => api.status(ws, "app/../app"), /仓库标识不合法/);
  await assert.rejects(() => api.status(ws, "not-a-repo"), /未找到仓库/);

  const committed = await api.commit(ws, "app", { message: "更新第二行并新增文件" });
  assert.equal(committed.ok, true);
  assert.equal(committed.status.counts.total, 0);
  await assert.rejects(() => api.commit(ws, "app", { message: "没有暂存内容" }), /没有已暂存的文件/);

  const log = await api.log(ws, "app", {});
  assert.equal(log.commits.length, 2);
  assert.equal(log.commits[0].subject, "更新第二行并新增文件");
  assert.equal(log.commits[1].subject, "init");
  assert.match(log.commits[0].hash, /^[0-9a-f]{40}$/);
  assert.match(log.commits[0].date, /^\d{4}-\d{2}-\d{2}T/);

  const shown = await api.showCommit(ws, "app", { hash: log.commits[0].hash });
  assert.match(shown.text, /更新第二行并新增文件/);
  assert.match(shown.text, /\+hello/);
  await assert.rejects(() => api.showCommit(ws, "app", { hash: "--all" }), /提交标识不合法/);

  // 重命名暂存后取消暂存：新旧两个索引项都要恢复
  await git(repo, ["mv", "src/a.txt", "src/renamed.txt"]);
  status = await api.status(ws, "app");
  const renamed = status.files.find((f) => f.path === "src/renamed.txt");
  assert.ok(renamed);
  assert.equal(renamed.origPath, "src/a.txt");
  assert.equal(renamed.staged, true);
  unstaged = await api.unstage(ws, "app", { paths: ["src/renamed.txt"] });
  assert.equal(unstaged.status.counts.staged, 0);
  assert.equal(unstaged.status.counts.unstaged, 1, "原路径的删除回到未暂存");
  assert.equal(unstaged.status.counts.untracked, 1, "新路径回到未跟踪");
  assert.equal(unstaged.status.files.some((f) => f.staged), false);
});

test("an unborn repository can preview, stage, unstage and commit its first file", async (t) => {
  const ws = await tempDir(t, "unborn");
  const repo = path.join(ws, "fresh");
  await initRepo(repo);
  await writeFile(repo, "first.txt", "hello\nworld\n");

  let status = await api.status(ws, "fresh");
  assert.equal(status.hasHead, false);
  assert.equal(status.branch, "main");
  assert.equal(status.counts.untracked, 1);
  const preview = await api.diff(ws, "fresh", { path: "first.txt" });
  assert.match(preview.sections[0].text, /\+hello/);

  status = (await api.stage(ws, "fresh", { paths: ["first.txt"] })).status;
  assert.equal(status.counts.staged, 1);
  const stagedDiff = await api.diff(ws, "fresh", { path: "first.txt" });
  assert.equal(stagedDiff.sections[0].scope, "staged");
  assert.match(stagedDiff.sections[0].text, /\+world/);

  status = (await api.unstage(ws, "fresh", { paths: ["first.txt"] })).status;
  assert.equal(status.counts.staged, 0);
  assert.equal(status.counts.untracked, 1);
  await api.stage(ws, "fresh", { paths: ["first.txt"] });
  status = (await api.commit(ws, "fresh", { message: "首次提交" })).status;
  assert.equal(status.hasHead, true);
  assert.equal(status.counts.total, 0);
  const log = await api.log(ws, "fresh", {});
  assert.equal(log.commits.length, 1);
  assert.equal(log.commits[0].subject, "首次提交");
});

test("conflicts and in-progress merge states are reported and every write is refused", async (t) => {
  const ws = await tempDir(t, "conflict");
  const repo = path.join(ws, "app");
  await initRepo(repo);
  await commitFile(repo, "shared.txt", "base\n", "base");
  await git(repo, ["checkout", "-q", "-b", "feature"]);
  await commitFile(repo, "shared.txt", "feature\n", "feature change");
  await git(repo, ["checkout", "-q", "main"]);
  await commitFile(repo, "shared.txt", "main\n", "main change");
  await assert.rejects(() => git(repo, ["merge", "feature"]), /CONFLICT|conflict/);

  const status = await api.status(ws, "app");
  assert.equal(status.conflict, true);
  assert.equal(status.counts.conflicted, 1);
  assert.match(status.operation, /合并/);
  assert.match(status.blockReason, /冲突/);
  assert.match(status.blockReason, /VSCode|终端/);
  const conflicted = status.files.find((f) => f.conflict);
  assert.ok(conflicted);
  assert.equal(conflicted.path, "shared.txt");

  await assert.rejects(() => api.stage(ws, "app", { paths: ["shared.txt"] }), /冲突/);
  await assert.rejects(() => api.unstage(ws, "app", { paths: ["shared.txt"] }), /冲突/);
  await assert.rejects(() => api.commit(ws, "app", { message: "should not commit" }), /冲突|合并/);
  await assert.rejects(() => api.push(ws, "app"), /冲突|合并/);
  const before = await fs.readFile(path.join(repo, "shared.txt"), "utf8");
  assert.match(before, /<<<<<<<|>>>>>>>/);
  // 页面只拒绝写操作，不改写冲突内容
  assert.match(await git(repo, ["diff", "--name-only", "--diff-filter=U"]), /shared\.txt/);

  await git(repo, ["merge", "--abort"]);
  const clean = await api.status(ws, "app");
  assert.equal(clean.conflict, false);
  assert.equal(clean.blockReason, null);
  assert.equal(clean.operation, null);
});

test("push sets upstream on the single remote, fetches, and refuses divergent pushes without force", async (t) => {
  const ws = await tempDir(t, "push");
  const repo = path.join(ws, "app");
  const originParent = await tempDir(t, "origin");
  const origin = path.join(originParent, "origin.git");
  await git(originParent, ["init", "-q", "--bare", origin]);
  await initRepo(repo);
  await commitFile(repo, "a.txt", "one\n", "init");
  await git(repo, ["remote", "add", "origin", origin]);

  const first = await api.push(ws, "app");
  assert.equal(first.ok, true);
  assert.equal(first.status.hasUpstream, true);
  assert.equal(first.status.upstream, "origin/main");
  assert.equal(first.status.ahead, 0);
  assert.equal(first.status.behind, 0);
  assert.equal(await git(origin, ["rev-parse", "refs/heads/main"]), await git(repo, ["rev-parse", "HEAD"]));

  await commitFile(repo, "b.txt", "two\n", "second");
  const beforePush = await api.status(ws, "app");
  assert.equal(beforePush.ahead, 1);
  assert.equal(beforePush.canPush, true);
  assert.deepEqual(beforePush.pushTarget, { remote: "origin", branch: "main", setUpstream: false });
  await api.push(ws, "app");
  assert.equal(await git(origin, ["rev-parse", "refs/heads/main"]), await git(repo, ["rev-parse", "HEAD"]));

  // 另一个人先推送了远端，本地也有不同的提交：fetch 只是展示落后/领先，push 被拒且不改写任何一端
  const otherParent = await tempDir(t, "other");
  const other = path.join(otherParent, "clone");
  await git(otherParent, ["clone", "-q", origin, other]);
  await commitFile(other, "remote.txt", "remote\n", "remote change");
  await git(other, ["push", "-q", "origin", "main"]);
  await commitFile(repo, "local.txt", "local\n", "local change");

  const fetched = await api.fetch(ws, "app");
  assert.equal(fetched.ok, true);
  assert.equal(fetched.status.ahead, 1);
  assert.equal(fetched.status.behind, 1);
  assert.equal(fetched.status.canPush, false);
  assert.match(fetched.status.pushUnavailableReason, /落后 1|同步/);
  const localHead = await git(repo, ["rev-parse", "HEAD"]);
  const remoteHead = await git(origin, ["rev-parse", "refs/heads/main"]);

  await assert.rejects(() => api.push(ws, "app"), /无法快进推送|同步后再推/);
  assert.equal(await git(repo, ["rev-parse", "HEAD"]), localHead, "本地提交保持不变");
  assert.equal(await git(origin, ["rev-parse", "refs/heads/main"]), remoteHead, "远端分支保持不变");
  assert.equal((await fs.stat(path.join(repo, ".git", "MERGE_HEAD")).catch(() => null)), null, "不会自动发起合并");
  assert.equal((await fs.stat(path.join(repo, ".git", "rebase-merge")).catch(() => null)), null, "不会自动发起变基");

  const soloWs = await tempDir(t, "solo");
  const solo = path.join(soloWs, "solo");
  await initRepo(solo);
  await commitFile(solo, "solo.txt", "solo\n", "solo");
  const soloStatus = await api.status(soloWs, "solo");
  assert.equal(soloStatus.canPush, false);
  assert.match(soloStatus.pushUnavailableReason, /未配置远端/);
  await assert.rejects(() => api.push(soloWs, "solo"), /未配置远端/);
});

test("push explicitly targets the current upstream branch regardless of global push config", async (t) => {
  const ws = await tempDir(t, "push-config");
  const repo = path.join(ws, "app");
  const originParent = await tempDir(t, "push-config-origin");
  const origin = path.join(originParent, "origin.git");
  await git(originParent, ["init", "-q", "--bare", origin]);
  await initRepo(repo);
  await commitFile(repo, "a.txt", "base\n", "base");
  await git(repo, ["remote", "add", "origin", origin]);
  await api.push(ws, "app");

  // side 分支已在远端有旧提交；本地新增提交后未推送
  await git(repo, ["checkout", "-q", "-b", "side"]);
  await commitFile(repo, "side.txt", "one\n", "side one");
  await git(repo, ["push", "-q", "--set-upstream", "origin", "side"]);
  const remoteSideBefore = await git(origin, ["rev-parse", "refs/heads/side"]);
  await commitFile(repo, "side.txt", "two\n", "side two");
  const localSideHead = await git(repo, ["rev-parse", "HEAD"]);

  // 回到 main 增加提交并打一个指向它的标签；再把全局配置调成容易“顺手多推”的组合
  await git(repo, ["checkout", "-q", "main"]);
  await commitFile(repo, "main.txt", "main\n", "main change");
  await git(repo, ["config", "push.default", "matching"]);
  await git(repo, ["config", "push.followTags", "true"]);
  await git(repo, ["tag", "-a", "v-config-test", "-m", "tag should not be pushed"]);
  const localMainHead = await git(repo, ["rev-parse", "HEAD"]);

  const pushed = await api.push(ws, "app");
  assert.equal(pushed.ok, true);
  assert.equal(await git(origin, ["rev-parse", "refs/heads/main"]), localMainHead, "当前分支按上游目标推出");
  assert.equal(await git(origin, ["rev-parse", "refs/heads/side"]), remoteSideBefore, "matching 不应顺带推 side 分支");
  assert.notEqual(remoteSideBefore, localSideHead);
  assert.equal(await git(origin, ["tag", "-l"]), "", "followTags 不应顺带推标签");
  assert.equal(pushed.status.canPush, false, "推完后没有待推送提交");
  assert.match(pushed.status.pushUnavailableReason, /没有待推送/);
});

test("主 RPC 按项目绑定解析工作区并映射 Git 错误", async (t) => {
  const ws = await tempDir(t, "rpc-ws");
  await initRepo(path.join(ws, "app"));
  await commitFile(path.join(ws, "app"), "a.txt", "one\n", "init");
  const storeDir = await tempDir(t, "rpc-store");
  const service = createService({ file: path.join(storeDir, "store.json"), deviceName: "测试设备" });
  const { project } = await service.projectCreate({ code: "GIT", name: "本地仓库测试" });
  await service.bindingSave({ projectId: project.id, deviceName: "测试设备", dshWorkspaceName: "ws-git", localPath: ws });
  const rpc = createRpc(service);

  const listed = await rpc("git.repos", { projectId: project.id });
  assert.deepEqual(listed.repos.map((r) => r.repo.id), ["app"]);
  const status = await rpc("git.status", { projectId: project.id, repo: "app" });
  assert.equal(status.branch, "main");
  assert.equal(status.counts.total, 0);

  await assert.rejects(
    () => rpc("git.status", { projectId: project.id, repo: "../outside" }),
    (error) => error.status === 400 && /仓库标识不合法/.test(error.message)
  );
  const unbound = await service.projectCreate({ code: "GIT2", name: "未绑定工作区" });
  await assert.rejects(
    () => rpc("git.repos", { projectId: unbound.project.id }),
    (error) => error.status === 409 && /尚未在本机绑定工作区/.test(error.message)
  );
});


test("同一文件同时有已暂存与未暂存修改时，差异分段显示且互不混淆", async (t) => {
  const ws = await tempDir(t, "split");
  const repo = path.join(ws, "app");
  await initRepo(repo);
  await commitFile(repo, "a.txt", "base\n", "base");
  await writeFile(repo, "a.txt", "staged-version\n");
  await api.stage(ws, "app", { paths: ["a.txt"] });
  await writeFile(repo, "a.txt", "working-version\n");
  const status = await api.status(ws, "app");
  const file = status.files.find((item) => item.path === "a.txt");
  assert.equal(file.staged, true);
  assert.equal(file.unstaged, true);

  const diff = await api.diff(ws, "app", { path: "a.txt" });
  assert.deepEqual(diff.sections.map((section) => section.scope), ["staged", "unstaged"]);
  assert.match(diff.sections[0].text, /\+staged-version/);
  assert.doesNotMatch(diff.sections[0].text, /working-version/);
  assert.match(diff.sections[1].text, /\-staged-version/);
  assert.match(diff.sections[1].text, /\+working-version/);

  // 提交只包含已暂存内容，未暂存修改仍留在工作区
  const committed = await api.commit(ws, "app", { message: "只提交已暂存版本" });
  assert.equal(committed.status.counts.staged, 0);
  assert.equal(committed.status.counts.unstaged, 1);
  assert.equal(await git(repo, ["show", "HEAD:a.txt"]), "staged-version");
  assert.equal((await fs.readFile(path.join(repo, "a.txt"), "utf8")).trim(), "working-version");
});
