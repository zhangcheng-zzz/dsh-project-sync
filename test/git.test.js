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

async function readText(file) {
  return (await fs.readFile(file, "utf8")).replace(/\r\n/g, "\n");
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

test("status / file diff / selected-file commit / log / per-file commit diff", async (t) => {
  const ws = await tempDir(t, "basic");
  const repo = path.join(ws, "app");
  await initRepo(repo);
  await writeFile(repo, "src/a.txt", "line1\nline2\n");
  await writeFile(repo, "src/b.txt", "b base\n");
  await git(repo, ["add", "-A"]);
  await git(repo, ["commit", "-q", "-m", "init"]);

  await writeFile(repo, "src/a.txt", "line1\nline2 changed\n");
  await writeFile(repo, "src/new.txt", "hello\nworld\n");
  // 模拟外部工具留下的暂存内容：页面不再处理暂存区，但提交选中文件时也不能把它带进去
  await writeFile(repo, "src/b.txt", "b staged\n");
  await git(repo, ["add", "--", "src/b.txt"]);
  await writeFile(repo, "src/b.txt", "b working\n");

  let status = await api.status(ws, "app");
  assert.equal(status.branch, "main");
  assert.equal(status.hasHead, true);
  assert.equal(status.detached, false);
  assert.equal(status.blockReason, null);
  assert.equal(status.counts.total, 3);
  const tracked = status.files.find((f) => f.path === "src/a.txt");
  assert.equal(tracked.staged, false);
  assert.equal(tracked.unstaged, true);
  assert.equal(tracked.statusLabel, "M");
  const untracked = status.files.find((f) => f.path === "src/new.txt");
  assert.equal(untracked.untracked, true);
  assert.equal(untracked.statusLabel, "??");
  const legacyStaged = status.files.find((f) => f.path === "src/b.txt");
  assert.equal(legacyStaged.staged, true);
  assert.equal(legacyStaged.unstaged, true);
  assert.equal(legacyStaged.statusLabel, "M");
  assert.equal(typeof api.stage, "undefined");
  assert.equal(typeof api.unstage, "undefined");

  const trackedDiff = await api.diff(ws, "app", { path: "src/a.txt" });
  assert.match(trackedDiff.text, /-line2/);
  assert.match(trackedDiff.text, /\+line2 changed/);
  assert.equal(trackedDiff.binary, false);
  assert.equal(trackedDiff.sections, undefined);
  const newDiff = await api.diff(ws, "app", { path: "src/new.txt" });
  assert.match(newDiff.text, /new file/);
  assert.match(newDiff.text, /\+hello/);
  assert.match(newDiff.text, /\+world/);

  await assert.rejects(() => api.commit(ws, "app", { message: "   ", paths: ["src/a.txt"] }), /提交说明/);
  await assert.rejects(() => api.commit(ws, "app", { message: "没有文件" }), /请选择要提交的文件/);
  await assert.rejects(() => api.commit(ws, "app", { message: "x", paths: ["../outside.txt"] }), /路径不合法/);
  await assert.rejects(() => api.commit(ws, "app", { message: "x", paths: ["not-changed.txt"] }), /不在当前改动中/);
  await assert.rejects(() => api.status(ws, "../app"), /仓库标识不合法/);
  await assert.rejects(() => api.status(ws, "app/../app"), /仓库标识不合法/);
  await assert.rejects(() => api.status(ws, "not-a-repo"), /未找到仓库/);

  const committed = await api.commit(ws, "app", { message: "更新第二行并新增文件", paths: ["src/a.txt", "src/new.txt"] });
  assert.equal(committed.ok, true);
  assert.equal(committed.status.counts.total, 1, "未选中的 b.txt 仍留在工作区");
  assert.equal(committed.status.files[0].path, "src/b.txt");
  assert.equal(await git(repo, ["show", "HEAD:src/a.txt"]), "line1\nline2 changed");
  assert.equal(await git(repo, ["show", "HEAD:src/new.txt"]), "hello\nworld");
  assert.equal(await git(repo, ["show", "HEAD:src/b.txt"]), "b base", "外部暂存的 b.txt 内容不能被带入本次提交");
  assert.equal(await readText(path.join(repo, "src/b.txt")), "b working\n");

  const log = await api.log(ws, "app", {});
  assert.equal(log.commits.length, 2);
  assert.equal(log.commits[0].subject, "更新第二行并新增文件");
  assert.equal(log.commits[1].subject, "init");
  assert.match(log.commits[0].hash, /^[0-9a-f]{40}$/);
  assert.match(log.commits[0].date, /^\d{4}-\d{2}-\d{2}T/);

  const shown = await api.showCommit(ws, "app", { hash: log.commits[0].hash });
  assert.equal(shown.subject, "更新第二行并新增文件");
  assert.deepEqual(shown.files.map((f) => f.path).sort(), ["src/a.txt", "src/new.txt"]);
  assert.equal(shown.files.find((f) => f.path === "src/a.txt").statusLabel, "M");
  assert.equal(shown.files.find((f) => f.path === "src/new.txt").statusLabel, "A");
  const newFileDiff = await api.commitDiff(ws, "app", { hash: log.commits[0].hash, path: "src/new.txt" });
  assert.match(newFileDiff.text, /new file/);
  assert.match(newFileDiff.text, /\+hello/);
  assert.match(newFileDiff.text, /\+world/);
  const aFileDiff = await api.commitDiff(ws, "app", { hash: log.commits[0].hash, path: "src/a.txt" });
  assert.match(aFileDiff.text, /-line2/);
  assert.match(aFileDiff.text, /\+line2 changed/);
  await assert.rejects(() => api.showCommit(ws, "app", { hash: "--all" }), /提交标识不合法/);
  await assert.rejects(() => api.commitDiff(ws, "app", { hash: log.commits[0].hash, path: "src/b.txt" }), /不在这次提交的改动中/);

  const rootShow = await api.showCommit(ws, "app", { hash: log.commits[1].hash });
  assert.equal(rootShow.parents.length, 0);
  assert.deepEqual(rootShow.files.map((f) => f.path).sort(), ["src/a.txt", "src/b.txt"]);
  const rootDiff = await api.commitDiff(ws, "app", { hash: log.commits[1].hash, path: "src/a.txt" });
  assert.match(rootDiff.text, /new file/);
  assert.match(rootDiff.text, /\+line1/);
});

test("an unborn repository can preview and commit its selected first file", async (t) => {
  const ws = await tempDir(t, "unborn");
  const repo = path.join(ws, "fresh");
  await initRepo(repo);
  await writeFile(repo, "first.txt", "hello\nworld\n");
  await writeFile(repo, "second.txt", "later\n");

  let status = await api.status(ws, "fresh");
  assert.equal(status.hasHead, false);
  assert.equal(status.branch, "main");
  assert.equal(status.counts.untracked, 2);
  const preview = await api.diff(ws, "fresh", { path: "first.txt" });
  assert.match(preview.text, /\+hello/);
  assert.match(preview.text, /\+world/);
  assert.equal(preview.sections, undefined);

  const committed = await api.commit(ws, "fresh", { message: "首次提交", paths: ["first.txt"] });
  status = committed.status;
  assert.equal(status.hasHead, true);
  assert.equal(status.counts.total, 1);
  assert.equal(status.files[0].path, "second.txt");
  const log = await api.log(ws, "fresh", {});
  assert.equal(log.commits.length, 1);
  assert.equal(log.commits[0].subject, "首次提交");
  const shown = await api.showCommit(ws, "fresh", { hash: log.commits[0].hash });
  assert.deepEqual(shown.files.map((f) => f.path), ["first.txt"]);
  const diff = await api.commitDiff(ws, "fresh", { hash: log.commits[0].hash, path: "first.txt" });
  assert.match(diff.text, /\+hello/);
  assert.match(diff.text, /\+world/);
  await assert.rejects(() => api.commit(ws, "fresh", { message: "重复提交", paths: ["first.txt"] }), /不在当前改动中/);
});

test("selected commit handles rename, delete and untracked files without including unselected changes", async (t) => {
  const ws = await tempDir(t, "selected");
  const repo = path.join(ws, "app");
  await initRepo(repo);
  await writeFile(repo, "keep.txt", "keep\n");
  await writeFile(repo, "old.txt", "move me\n");
  await writeFile(repo, "del.txt", "delete me\n");
  await git(repo, ["add", "-A"]);
  await git(repo, ["commit", "-q", "-m", "base"]);

  await git(repo, ["mv", "old.txt", "renamed.txt"]);
  await writeFile(repo, "new.txt", "new\n");
  await fs.unlink(path.join(repo, "del.txt"));
  await writeFile(repo, "keep.txt", "keep changed\n");

  const status = await api.status(ws, "app");
  const renamed = status.files.find((f) => f.path === "renamed.txt");
  assert.ok(renamed);
  assert.equal(renamed.origPath, "old.txt");
  assert.equal(renamed.statusLabel, "R");
  assert.equal(status.files.find((f) => f.path === "del.txt").statusLabel, "D");
  assert.equal(status.files.find((f) => f.path === "new.txt").statusLabel, "??");
  assert.equal(status.files.find((f) => f.path === "keep.txt").statusLabel, "M");

  const committed = await api.commit(ws, "app", { message: "重命名、删除并新增", paths: ["renamed.txt", "del.txt", "new.txt"] });
  assert.equal(committed.ok, true);
  const names = (await git(repo, ["ls-tree", "-r", "--name-only", "HEAD"])).split(/\r?\n/);
  assert.ok(names.includes("renamed.txt"));
  assert.ok(!names.includes("old.txt"));
  assert.ok(!names.includes("del.txt"));
  assert.ok(names.includes("new.txt"));
  assert.equal(await git(repo, ["show", "HEAD:keep.txt"]), "keep", "未选中的 keep.txt 不在本次提交里");
  assert.equal(await readText(path.join(repo, "keep.txt")), "keep changed\n");
  assert.equal(committed.status.counts.total, 1);
  assert.equal(committed.status.files[0].path, "keep.txt");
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

  await assert.rejects(() => api.commit(ws, "app", { message: "should not commit", paths: ["shared.txt"] }), /冲突|合并/);
  await assert.rejects(() => api.switchBranch(ws, "app", { branch: "feature" }), /冲突|合并/);
  await assert.rejects(() => api.mergeBranch(ws, "app", { ref: "refs/heads/feature" }), /冲突|合并/);
  await assert.rejects(() => api.push(ws, "app"), /冲突|合并/);
  const before = await readText(path.join(repo, "shared.txt"));
  assert.match(before, /<<<<<<<|>>>>>>>/);
  // 页面只拒绝写操作，不改写冲突内容
  assert.match(await git(repo, ["diff", "--name-only", "--diff-filter=U"]), /shared\.txt/);

  await git(repo, ["merge", "--abort"]);
  const clean = await api.status(ws, "app");
  assert.equal(clean.conflict, false);
  assert.equal(clean.blockReason, null);
  assert.equal(clean.operation, null);
});

test("branches can switch when clean, and local / fetched remote branches merge with conflict precheck", async (t) => {
  const ws = await tempDir(t, "branches");
  const repo = path.join(ws, "app");
  const originParent = await tempDir(t, "branches-origin");
  const origin = path.join(originParent, "origin.git");
  await git(originParent, ["init", "-q", "--bare", "--initial-branch=main", origin]);
  await initRepo(repo);
  await writeFile(repo, "shared.txt", "base\n");
  await writeFile(repo, "base.txt", "base\n");
  await git(repo, ["add", "-A"]);
  await git(repo, ["commit", "-q", "-m", "base"]);
  await git(repo, ["remote", "add", "origin", origin]);
  await api.push(ws, "app");

  await git(repo, ["switch", "-q", "-c", "feature"]);
  await commitFile(repo, "feature.txt", "feature\n", "feature");
  await git(repo, ["switch", "-q", "main"]);

  await git(repo, ["switch", "-q", "-c", "remote-feature"]);
  await commitFile(repo, "remote.txt", "remote\n", "remote feature");
  await git(repo, ["push", "-q", "-u", "origin", "remote-feature"]);
  await git(repo, ["switch", "-q", "main"]);
  await git(repo, ["branch", "-D", "remote-feature"]);
  await git(repo, ["fetch", "-q", "--all", "--prune"]);

  await git(repo, ["switch", "-q", "-c", "conflict"]);
  await commitFile(repo, "shared.txt", "conflict\n", "conflict change");
  await git(repo, ["switch", "-q", "main"]);
  await commitFile(repo, "shared.txt", "main\n", "main change");

  const branches = await api.branches(ws, "app");
  assert.equal(branches.current, "main");
  const localNames = branches.local.map((b) => b.name);
  assert.ok(localNames.includes("main"));
  assert.ok(localNames.includes("feature"));
  assert.ok(localNames.includes("conflict"));
  const remoteNames = branches.remote.map((b) => b.name);
  assert.ok(remoteNames.includes("origin/main"));
  assert.ok(remoteNames.includes("origin/remote-feature"));
  assert.equal(remoteNames.some((name) => name.endsWith("/HEAD")), false, "远端符号引用不能当作可合并分支");

  // 工作区不干净时，切换与合并都拒绝
  await writeFile(repo, "base.txt", "dirty\n");
  await assert.rejects(() => api.switchBranch(ws, "app", { branch: "feature" }), /未提交改动/);
  await assert.rejects(() => api.mergeBranch(ws, "app", { ref: "refs/heads/feature" }), /未提交改动/);
  await git(repo, ["restore", "--", "base.txt"]);

  let switched = await api.switchBranch(ws, "app", { branch: "feature" });
  assert.equal(switched.ok, true);
  assert.equal(switched.status.branch, "feature");
  assert.equal(await git(repo, ["rev-parse", "--abbrev-ref", "HEAD"]), "feature");
  await assert.rejects(() => api.switchBranch(ws, "app", { branch: "feature" }), /当前已经在分支/);
  await assert.rejects(() => api.switchBranch(ws, "app", { branch: "no-such-branch" }), /不存在/);
  switched = await api.switchBranch(ws, "app", { branch: "main" });
  assert.equal(switched.status.branch, "main");

  // 本地分支合并且当前分支有新提交：生成合并提交，提交详情按第一父提交展示文件 diff
  let merged = await api.mergeBranch(ws, "app", { ref: "refs/heads/feature" });
  assert.equal(merged.ok, true);
  assert.equal(merged.status.branch, "main");
  assert.equal(await readText(path.join(repo, "feature.txt")), "feature\n");
  const parents = (await git(repo, ["show", "-s", "--format=%P", "HEAD"])).split(/\s+/);
  assert.equal(parents.length, 2, "main 有新提交，feature 合并不是快进");
  const log = await api.log(ws, "app", {});
  const mergeDetail = await api.showCommit(ws, "app", { hash: log.commits[0].hash });
  assert.equal(mergeDetail.parents.length, 2);
  assert.ok(mergeDetail.files.some((f) => f.path === "feature.txt"));
  const mergeFileDiff = await api.commitDiff(ws, "app", { hash: log.commits[0].hash, path: "feature.txt" });
  assert.match(mergeFileDiff.text, /\+feature/);

  // 合并已 fetch 的远端跟踪分支
  merged = await api.mergeBranch(ws, "app", { ref: "refs/remotes/origin/remote-feature" });
  assert.equal(merged.ok, true);
  assert.equal(await readText(path.join(repo, "remote.txt")), "remote\n");

  // 预检发现冲突：直接拒绝，HEAD、工作区文件和合并状态都不变
  const headBefore = await git(repo, ["rev-parse", "HEAD"]);
  await assert.rejects(() => api.mergeBranch(ws, "app", { ref: "refs/heads/conflict" }), /合并会产生冲突.*shared\.txt|合并会产生冲突/);
  assert.equal(await git(repo, ["rev-parse", "HEAD"]), headBefore);
  assert.equal(await readText(path.join(repo, "shared.txt")), "main\n");
  assert.equal(await fs.access(path.join(repo, ".git", "MERGE_HEAD")).then(() => true, () => false), false);
  const afterConflict = await api.status(ws, "app");
  assert.equal(afterConflict.blockReason, null);
  assert.equal(afterConflict.conflict, false);

  await assert.rejects(() => api.mergeBranch(ws, "app", { ref: "refs/heads/main" }), /不能把当前分支合并到自己/);
  await assert.rejects(() => api.mergeBranch(ws, "app", { ref: "refs/heads/no-such-branch" }), /不存在/);
  await assert.rejects(() => api.mergeBranch(ws, "app", { ref: "--no-edit" }), /请选择要合并的分支/);
  const upToDate = await api.mergeBranch(ws, "app", { ref: "refs/remotes/origin/main" });
  assert.equal(upToDate.ok, true);
  assert.match(upToDate.message, /已是最新|无需合并/);
});

test("push sets upstream on the single remote, fetches, and refuses divergent pushes without force", async (t) => {
  const ws = await tempDir(t, "push");
  const repo = path.join(ws, "app");
  const originParent = await tempDir(t, "origin");
  const origin = path.join(originParent, "origin.git");
  await git(originParent, ["init", "-q", "--bare", "--initial-branch=main", origin]);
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
  await git(originParent, ["init", "-q", "--bare", "--initial-branch=main", origin]);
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

test("主 RPC 按项目绑定解析工作区，并接通提交、提交内文件 diff 与分支操作", async (t) => {
  const ws = await tempDir(t, "rpc-ws");
  const repo = path.join(ws, "app");
  await initRepo(repo);
  await commitFile(repo, "a.txt", "one\n", "init");
  const storeDir = await tempDir(t, "rpc-store");
  const service = createService({ file: path.join(storeDir, "store.json"), deviceName: "测试设备" });
  const { project } = await service.projectCreate({ code: "GIT", name: "本地仓库测试" });
  await service.bindingSave({ projectId: project.id, deviceName: "测试设备", dshWorkspaceName: "ws-git", localPath: ws });
  const rpc = createRpc(service);

  const listed = await rpc("git.repos", { projectId: project.id });
  assert.deepEqual(listed.repos.map((r) => r.repo.id), ["app"]);
  let status = await rpc("git.status", { projectId: project.id, repo: "app" });
  assert.equal(status.branch, "main");
  assert.equal(status.counts.total, 0);

  await writeFile(repo, "a.txt", "one changed\n");
  await writeFile(repo, "b.txt", "to be removed\n");
  const diff = await rpc("git.diff", { projectId: project.id, repo: "app", path: "a.txt" });
  assert.match(diff.text, /\+one changed/);
  const committed = await rpc("git.commit", { projectId: project.id, repo: "app", message: "RPC 选文件提交", paths: ["a.txt"] });
  assert.equal(committed.ok, true);
  status = committed.status;
  assert.equal(status.counts.total, 1);
  assert.equal(status.files[0].path, "b.txt");
  await fs.unlink(path.join(repo, "b.txt"));

  const log = await rpc("git.log", { projectId: project.id, repo: "app" });
  assert.equal(log.commits[0].subject, "RPC 选文件提交");
  const shown = await rpc("git.show", { projectId: project.id, repo: "app", hash: log.commits[0].hash });
  assert.deepEqual(shown.files.map((f) => f.path), ["a.txt"]);
  const commitDiff = await rpc("git.commitDiff", { projectId: project.id, repo: "app", hash: log.commits[0].hash, path: "a.txt" });
  assert.match(commitDiff.text, /\+one changed/);

  await git(repo, ["switch", "-q", "-c", "feature"]);
  await commitFile(repo, "feature.txt", "feature\n", "feature");
  await git(repo, ["switch", "-q", "main"]);
  const branches = await rpc("git.branches", { projectId: project.id, repo: "app" });
  assert.ok(branches.local.some((b) => b.name === "feature" && !b.current));
  const merged = await rpc("git.merge", { projectId: project.id, repo: "app", ref: "refs/heads/feature" });
  assert.equal(merged.ok, true);
  assert.equal(await readText(path.join(repo, "feature.txt")), "feature\n");
  const switched = await rpc("git.switch", { projectId: project.id, repo: "app", branch: "feature" });
  assert.equal(switched.status.branch, "feature");

  await assert.rejects(
    () => rpc("git.stage", { projectId: project.id, repo: "app", paths: ["a.txt"] }),
    (error) => error.status === 404 && /未知操作/.test(error.message)
  );
  await assert.rejects(
    () => rpc("git.unstage", { projectId: project.id, repo: "app", paths: ["a.txt"] }),
    (error) => error.status === 404 && /未知操作/.test(error.message)
  );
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
