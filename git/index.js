/**
 * dsh-project-sync — 本地仓库（只读查看 + 无冲突基础操作）
 *
 * 设计边界（与产品评估一致）：
 * - 绑定工作区根有 .git（目录或文件均可，兼容 worktree / 子模块）时只以工作区根为唯一仓库，不再看子目录；
 *   根没有 .git 时才识别它的一级子目录里的 Git 仓库，最多一层、不递归更深层；
 * - 只提供改动查看、diff、提交记录、逐文件暂存 / 取消暂存、提交、推送、fetch 刷新远端状态；
 * - 不做 merge / rebase / cherry-pick / pull / 切分支 / 强制推送；仓库已处于冲突、合并、变基等状态时，
 *   所有写操作一律拒绝并提示到 VSCode / 终端处理；
 * - 所有写操作只接受项目绑定工作区里识别到的一级仓库标识 + 当前 status 中确实存在的文件路径，
 *   git 参数一律走 execFile 数组，不经 shell。
 */
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const READ_TIMEOUT_MS = 15000;
const WRITE_TIMEOUT_MS = 30000;
const NETWORK_TIMEOUT_MS = 120000;
const DIFF_LIMIT_BYTES = 300 * 1024;
const STATUS_FILES_LIMIT = 300;
const UNTRACKED_PREVIEW_LIMIT_BYTES = 512 * 1024;

export class GitError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "GitError";
    this.status = status;
  }
}
const fail = (message, status = 400) => { throw new GitError(message, status); };

function cleanText(value, max = 200) { return String(value ?? "").trim().slice(0, max); }

// 脱敏 git 输出里的凭据（remote URL 中可能包含 username:token@），并限制长度
function sanitizeGitText(value, max = 1200) {
  const text = String(value ?? "").replace(/\r\n/g, "\n").trim();
  return text.replace(/(https?:\/\/)[^\s/@]+@/gi, "$1***@").slice(0, max);
}

function formatGitFailure(error, label) {
  if (error instanceof GitError) return error;
  if (error && error.code === "ENOENT") {
    return new GitError("未找到 git 命令，请确认本机已安装 Git，并可从 DSH 的启动环境访问", 500);
  }
  if (error && (error.killed || error.signal)) {
    return new GitError(`Git 操作超时（${label || "读取"}），仓库可能过大或网络不可达，请稍后重试或在终端处理`, 504);
  }
  const stderr = error && error.stderr !== undefined ? String(error.stderr) : "";
  const stdout = error && error.stdout !== undefined ? String(error.stdout) : "";
  const raw = sanitizeGitText(stderr || stdout || (error && error.message) || "Git 操作失败", 800);
  const lower = raw.toLowerCase();
  let hint = "";
  if (label === "push") {
    if (/non-fast-forward|fetch first|\[rejected\]/.test(lower)) {
      hint = "远端分支有新提交，无法快进推送；请先在 VSCode 或终端同步后再推（页面不会自动合并或变基）";
    } else if (/has no upstream branch|no upstream branch/.test(lower)) {
      hint = "当前分支未配置上游分支，请先在终端设置上游后再推送";
    } else if (/\[remote rejected\]/.test(lower)) {
      hint = "远端拒绝了推送，请检查分支权限或保护规则";
    } else if (/authentication failed|could not read username|could not read password|terminal prompts disabled|permission denied|publickey/.test(lower)) {
      hint = "远端认证失败，请先在终端完成认证（SSH key / 凭据助手）";
    }
  } else if (label === "fetch") {
    if (/authentication failed|could not read username|could not read password|terminal prompts disabled|permission denied|publickey/.test(lower)) {
      hint = "远端认证失败，请先在终端完成认证（SSH key / 凭据助手）";
    } else if (/could not resolve host|unable to access|failed to connect|network is unreachable|timed out/.test(lower)) {
      hint = "无法连接远端，请检查网络或远端地址";
    }
  } else if (label === "commit") {
    if (/author identity unknown|tell me who you are|unable to auto-detect email/.test(lower)) {
      hint = "未配置 Git 提交身份，请先在终端配置 user.name / user.email";
    } else if (/hook declined|pre-commit|husky|eslint|no-verify/.test(lower)) {
      hint = "提交被仓库的 Git 钩子拒绝，请按下面的输出处理后再试";
    }
  }
  if (/index\.lock/.test(lower)) hint = "仓库正被其他 Git 操作占用（存在 index.lock），请稍后重试";
  if (/not a git repository/.test(lower)) hint = "不是有效的 Git 仓库";
  const firstLines = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 4).join(" ");
  if (hint) return new GitError(`Git ${label || "操作"}失败：${hint}（${firstLines}）`, 409);
  return new GitError(`Git ${label || "操作"}失败：${raw || "未知错误"}`, 400);
}

async function runGit(cwd, args, options = {}) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_PAGER: "cat", LC_ALL: "C" };
  // 避免宿主环境里残留的 Git 仓库定位变量覆盖我们明确指定的 cwd
  delete env.GIT_DIR;
  delete env.GIT_WORK_TREE;
  delete env.GIT_INDEX_FILE;
  try {
    const result = await execFileAsync("git", args, {
      cwd,
      env,
      timeout: options.timeout || READ_TIMEOUT_MS,
      maxBuffer: options.maxBuffer || 4 * 1024 * 1024,
      windowsHide: true,
      encoding: "utf8"
    });
    return { stdout: result.stdout || "", stderr: result.stderr || "" };
  } catch (error) {
    throw formatGitFailure(error, options.label);
  }
}

async function validateWorkspaceRoot(workspaceRoot) {
  const raw = cleanText(workspaceRoot, 2048);
  if (!raw) fail("项目尚未绑定本机工作区，无法查看本地仓库", 409);
  let real;
  try { real = await fs.realpath(raw); } catch { fail("绑定的工作区目录不存在或不可访问", 409); }
  let stat;
  try { stat = await fs.stat(real); } catch { fail("绑定的工作区目录不存在或不可访问", 409); }
  if (!stat.isDirectory()) fail("绑定的工作区路径不是目录", 409);
  return real;
}

async function hasGitEntry(dir) {
  try { await fs.lstat(path.join(dir, ".git")); return true; } catch { return false; }
}

// 仓库候选：根有 .git（目录或文件）时只返回根仓库；否则才检查一级子目录里的仓库。
// 最多一层、不递归更深层，不跟随符号链接目录。
async function discoverCandidates(workspaceRoot) {
  const realRoot = await validateWorkspaceRoot(workspaceRoot);
  if (await hasGitEntry(realRoot)) {
    return { realRoot, repos: [{ id: ".", name: path.basename(realRoot), relPath: "", path: realRoot, isRoot: true }] };
  }
  const repos = [];
  let entries;
  try {
    entries = await fs.readdir(realRoot, { withFileTypes: true });
  } catch (error) {
    fail(`读取工作区目录失败：${error instanceof Error ? error.message : String(error)}`, 500);
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name === ".git" || entry.name === "node_modules") continue;
    const dir = path.join(realRoot, entry.name);
    if (!(await hasGitEntry(dir))) continue;
    repos.push({ id: entry.name, name: entry.name, relPath: entry.name, path: dir, isRoot: false });
  }
  return { realRoot, repos };
}

async function resolveRepo(workspaceRoot, repoId) {
  const realRoot = await validateWorkspaceRoot(workspaceRoot);
  const id = typeof repoId === "string" ? repoId : "";
  if (id === ".") {
    if (!(await hasGitEntry(realRoot))) fail("该工作区根不是有效的 Git 仓库", 404);
    return { workspaceRoot: realRoot, id: ".", name: path.basename(realRoot), relPath: "", path: realRoot, isRoot: true };
  }
  if (await hasGitEntry(realRoot)) {
    fail("当前工作区根已有 .git，只以工作区根作为仓库，不再识别一级子目录；请刷新仓库列表", 409);
  }
  if (!id || id.length > 255 || id === ".." || /[\\/\0]/.test(id) || id.includes("\n") || id.includes("\r")) {
    fail("仓库标识不合法（只支持工作区根或一级子目录）", 400);
  }
  if (process.platform === "win32" && /[<>:"|?*]/.test(id)) fail("仓库标识不合法", 400);
  const dir = path.join(realRoot, id);
  if (path.dirname(dir) !== realRoot) fail("仓库标识不合法", 400);
  let stat;
  try { stat = await fs.lstat(dir); } catch { fail(`未找到仓库 ${id}，请刷新仓库列表`, 404); }
  if (!stat.isDirectory()) fail(`仓库 ${id} 不是工作区的一级子目录`, 400);
  if (!(await hasGitEntry(dir))) fail(`目录 ${id} 不是 Git 仓库，请刷新仓库列表`, 404);
  return { workspaceRoot: realRoot, id, name: id, relPath: id, path: dir, isRoot: false };
}

function normalizeRelPaths(value) {
  if (!Array.isArray(value) || !value.length) fail("请选择要操作的文件", 422);
  if (value.length > 500) fail("一次选择的文件过多（最多 500 个）", 413);
  const seen = new Set();
  const paths = [];
  for (const item of value) {
    if (typeof item !== "string" || !item || item.length > 1500 || item.includes("\0")) fail("文件路径不合法", 400);
    if (process.platform === "win32" && item.includes("\\")) fail("文件路径不合法", 400);
    const segments = item.split("/");
    if (item.startsWith("/") || /^[A-Za-z]:/.test(item) || segments.some((s) => s === "" || s === "." || s === "..")) {
      fail("文件路径不合法", 400);
    }
    if (!seen.has(item)) { seen.add(item); paths.push(item); }
  }
  return paths;
}

function parsePorcelainV2(output) {
  const state = {
    hasHead: false, head: null, branch: null, detached: false,
    upstream: null, hasUpstream: false, ahead: 0, behind: 0, files: []
  };
  const tokens = output.split("\0");
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (!token) continue;
    if (token.startsWith("# branch.oid ")) {
      const oid = token.slice(13);
      if (oid && oid !== "(initial)") { state.hasHead = true; state.head = oid.slice(0, 7); }
      continue;
    }
    if (token.startsWith("# branch.head ")) {
      const name = token.slice(14);
      if (name === "(detached)") state.detached = true;
      else state.branch = name;
      continue;
    }
    if (token.startsWith("# branch.upstream ")) {
      state.upstream = token.slice(18);
      state.hasUpstream = true;
      continue;
    }
    if (token.startsWith("# branch.ab ")) {
      const m = token.slice(12).match(/^\+(\d+)\s+-(\d+)/);
      if (m) { state.ahead = Number(m[1]); state.behind = Number(m[2]); }
      continue;
    }
    if (token.startsWith("? ")) {
      const filePath = token.slice(2);
      if (filePath) state.files.push({ path: filePath, origPath: null, xy: "??", statusLabel: "??", staged: false, unstaged: false, untracked: true, conflict: false });
      continue;
    }
    if (token.startsWith("1 ")) {
      const parts = token.split(" ");
      const xy = parts[1] || "..";
      const filePath = parts.slice(8).join(" ");
      state.files.push(makeFileEntry(filePath, null, xy, false));
      continue;
    }
    if (token.startsWith("2 ")) {
      const parts = token.split(" ");
      const xy = parts[1] || "..";
      const filePath = parts.slice(9).join(" ");
      const origPath = tokens[i + 1] || null;
      i += 1;
      state.files.push(makeFileEntry(filePath, origPath, xy, false));
      continue;
    }
    if (token.startsWith("u ")) {
      const parts = token.split(" ");
      const xy = parts[1] || "UU";
      const filePath = parts.slice(10).join(" ");
      state.files.push(makeFileEntry(filePath, null, xy, true));
      continue;
    }
    // 未知记录（未来 git 版本新增字段）忽略
  }
  return state;
}

function makeFileEntry(filePath, origPath, xy, conflict) {
  const untracked = xy === "??";
  const x = (xy[0] || ".").trim();
  const y = (xy[1] || ".").trim();
  return {
    path: filePath,
    origPath: origPath || null,
    xy,
    statusLabel: untracked ? "??" : (conflict ? xy : (xy.replace(/\./g, "") || "M")),
    staged: !conflict && !untracked && x !== "." && x !== "",
    unstaged: !conflict && !untracked && y !== "." && y !== "",
    untracked,
    conflict: Boolean(conflict)
  };
}

const OPERATION_MARKERS = [
  ["MERGE_HEAD", "合并（merge）进行中"],
  ["rebase-merge", "变基（rebase）进行中"],
  ["rebase-apply", "变基或补丁应用进行中"],
  ["CHERRY_PICK_HEAD", "遴选（cherry-pick）进行中"],
  ["REVERT_HEAD", "回退（revert）进行中"],
  ["sequencer/todo", "提交序列操作进行中"]
];

async function detectOperation(repoPath) {
  const result = await runGit(repoPath, ["rev-parse", "--git-dir"], { label: "读取仓库状态" });
  const gitDir = path.resolve(repoPath, result.stdout.trim());
  for (const [marker, label] of OPERATION_MARKERS) {
    try {
      await fs.access(path.join(gitDir, marker));
      return label;
    } catch { /* 标记不存在 */ }
  }
  return null;
}

function buildStatus(state, operation) {
  const counts = { staged: 0, unstaged: 0, untracked: 0, conflicted: 0, total: state.files.length };
  for (const file of state.files) {
    if (file.staged) counts.staged += 1;
    if (file.unstaged) counts.unstaged += 1;
    if (file.untracked) counts.untracked += 1;
    if (file.conflict) counts.conflicted += 1;
  }
  let blockReason = null;
  if (operation && counts.conflicted > 0) {
    blockReason = `仓库处于${operation}，且有 ${counts.conflicted} 个未解决的冲突文件；请先在 VSCode 或终端处理后再操作（页面不提供冲突解决）`;
  } else if (counts.conflicted > 0) {
    blockReason = `存在 ${counts.conflicted} 个未解决的冲突文件；请先在 VSCode 或终端解决后再操作（页面不提供冲突解决）`;
  } else if (operation) {
    blockReason = `仓库处于${operation}状态，请先在 VSCode 或终端完成或放弃后再操作（页面不提供合并 / 变基）`;
  }
  return { ...state, counts, operation, blockReason };
}

async function readStatus(repoPath) {
  const result = await runGit(repoPath, ["status", "--porcelain=v2", "--branch", "--untracked-files=all", "-z"], { label: "读取仓库状态" });
  const parsed = parsePorcelainV2(result.stdout);
  const operation = await detectOperation(repoPath);
  return buildStatus(parsed, operation);
}

async function readRemotes(repoPath) {
  const result = await runGit(repoPath, ["remote"], { label: "读取远端列表" });
  return result.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

async function readGitConfig(repoPath, key) {
  try {
    return (await runGit(repoPath, ["config", "--get", key], { label: "读取上游配置" })).stdout.trim();
  } catch { return ""; }
}

// 计算推送计划：有上游时显式使用上游 remote + 目标分支，不依赖全局 push.default / push.followTags；
// 无上游且只有一个远端时允许首推并设置上游。不可推送时给出具体原因，前端据此禁用并提示。
async function pushPlan(repoPath, state, remotes) {
  if (!state.branch || state.detached) {
    return { target: null, reason: "当前处于分离 HEAD 状态，请先在终端切换到分支后再推送" };
  }
  if (!state.hasHead) return { target: null, reason: "仓库尚无提交，暂无可推送内容" };
  if (state.blockReason) return { target: null, reason: state.blockReason };
  if (state.hasUpstream) {
    const remote = await readGitConfig(repoPath, `branch.${state.branch}.remote`);
    const mergeRef = await readGitConfig(repoPath, `branch.${state.branch}.merge`);
    if (!remote || !mergeRef) {
      return { target: null, reason: "当前分支的上游配置不完整，请先在终端重新设置上游分支" };
    }
    if (remote === "." || !mergeRef.startsWith("refs/heads/") || !mergeRef.slice("refs/heads/".length)) {
      return { target: null, reason: "当前分支上游不是远端分支，请先在终端设置远端上游后再推送" };
    }
    if (remote.startsWith("-") || /\s/.test(remote)) {
      return { target: null, reason: "远端名称不受支持，请在终端推送" };
    }
    const target = {
      remote,
      branch: mergeRef.slice("refs/heads/".length),
      refspec: `refs/heads/${state.branch}:${mergeRef}`,
      setUpstream: false
    };
    if (Number(state.behind) > 0) {
      return {
        target,
        reason: `远端有新提交（落后 ${state.behind}），请先在 VSCode 或终端同步后再推（页面不会自动合并或变基）`
      };
    }
    if (!Number(state.ahead)) return { target, reason: "没有待推送的提交" };
    return { target, reason: null };
  }
  if (!remotes.length) return { target: null, reason: "仓库未配置远端，无法推送" };
  if (remotes.length !== 1) {
    return { target: null, reason: "当前分支未配置上游且存在多个远端，请先在终端设置上游后再推送" };
  }
  const remote = remotes[0];
  if (!remote || remote.startsWith("-") || /\s/.test(remote)) {
    return { target: null, reason: "远端名称不受支持，请在终端推送" };
  }
  return {
    target: {
      remote,
      branch: state.branch,
      refspec: `refs/heads/${state.branch}:refs/heads/${state.branch}`,
      setUpstream: true
    },
    reason: null
  };
}

function publicStatus(repo, state, { withFiles = true, withRemotes = false } = {}, plan = null) {
  const files = withFiles ? state.files.slice(0, STATUS_FILES_LIMIT) : [];
  const target = plan && plan.target ? plan.target : null;
  return {
    repo: { id: repo.id, name: repo.name, relPath: repo.relPath, isRoot: Boolean(repo.isRoot) },
    branch: state.branch,
    detached: state.detached,
    hasHead: state.hasHead,
    head: state.head,
    hasUpstream: state.hasUpstream,
    upstream: state.upstream,
    ahead: state.ahead,
    behind: state.behind,
    operation: state.operation,
    conflict: state.counts.conflicted > 0,
    blockReason: state.blockReason,
    counts: state.counts,
    files,
    filesTruncated: state.files.length > STATUS_FILES_LIMIT,
    remotes: withRemotes ? state.remotes || [] : undefined,
    canPush: Boolean(target && plan && !plan.reason),
    pushTarget: target ? { remote: target.remote, branch: target.branch, setUpstream: Boolean(target.setUpstream) } : null,
    pushUnavailableReason: plan ? plan.reason || null : null
  };
}

async function fullStatus(repo, state, remotes) {
  const plan = await pushPlan(repo.path, state, remotes);
  return publicStatus(repo, { ...state, remotes }, { withFiles: true, withRemotes: true }, plan);
}

async function repoStatus(repo, { detail = true } = {}) {
  const state = await readStatus(repo.path);
  if (detail) {
    const remotes = await readRemotes(repo.path);
    return fullStatus(repo, state, remotes);
  }
  return publicStatus(repo, state, { withFiles: true, withRemotes: false });
}

async function listRepos(workspaceRoot) {
  const { repos } = await discoverCandidates(workspaceRoot);
  const items = await Promise.all(repos.map(async (repo) => {
    try {
      const state = await readStatus(repo.path);
      return publicStatus(repo, state, { withFiles: false, withRemotes: false });
    } catch (error) {
      return {
        repo: { id: repo.id, name: repo.name, relPath: repo.relPath, isRoot: Boolean(repo.isRoot) },
        error: error instanceof GitError ? error.message : (error instanceof Error ? error.message : String(error)),
        counts: { staged: 0, unstaged: 0, untracked: 0, conflicted: 0, total: 0 },
        files: [], filesTruncated: false, blockReason: null, conflict: false, operation: null,
        branch: null, detached: false, hasHead: false, head: null, hasUpstream: false, upstream: null,
        ahead: 0, behind: 0, canPush: false, pushTarget: null, pushUnavailableReason: null
      };
    }
  }));
  return { repos: items };
}

async function getStatus(workspaceRoot, repoId) {
  const repo = await resolveRepo(workspaceRoot, repoId);
  return repoStatus(repo, { detail: true });
}

async function stage(workspaceRoot, repoId, args = {}) {
  const repo = await resolveRepo(workspaceRoot, repoId);
  const paths = normalizeRelPaths(args.paths);
  return withRepoOperation(repo, async () => {
    const state = await readStatus(repo.path);
    if (state.blockReason) fail(state.blockReason, 409);
    const byPath = new Map(state.files.map((file) => [file.path, file]));
    for (const filePath of paths) {
      const file = byPath.get(filePath);
      if (!file) fail(`文件「${filePath}」不在当前改动中，请刷新后重试`, 409);
      if (file.conflict) fail(`文件「${filePath}」存在冲突，请先在 VSCode 或终端处理`, 409);
      if (!(file.unstaged || file.untracked)) fail(`文件「${filePath}」当前没有可暂存的未暂存改动，请刷新后重试`, 409);
    }
    await runGit(repo.path, ["add", "--", ...paths], { label: "暂存", timeout: WRITE_TIMEOUT_MS });
    const fresh = await readStatus(repo.path);
    return { ok: true, message: "已暂存", status: await fullStatus(repo, fresh, await readRemotes(repo.path)) };
  });
}

async function unstage(workspaceRoot, repoId, args = {}) {
  const repo = await resolveRepo(workspaceRoot, repoId);
  const requested = normalizeRelPaths(args.paths);
  return withRepoOperation(repo, async () => {
    const state = await readStatus(repo.path);
    if (state.blockReason) fail(state.blockReason, 409);
    const byPath = new Map(state.files.map((file) => [file.path, file]));
    const restorePaths = [];
    for (const filePath of requested) {
      const file = byPath.get(filePath);
      if (!file) fail(`文件「${filePath}」不在当前改动中，请刷新后重试`, 409);
      if (file.conflict) fail(`文件「${filePath}」存在冲突，请先在 VSCode 或终端处理`, 409);
      if (!file.staged) fail(`文件「${filePath}」当前没有已暂存的改动，请刷新后重试`, 409);
      if (file.origPath) {
        // 重命名：恢复原路径与目标路径两个索引项，否则只撤掉新路径、旧路径的删除仍留在暂存区
        if (!normalizeRelPaths([file.origPath]).length) fail("文件路径不合法", 400);
        restorePaths.push(file.origPath);
      }
      restorePaths.push(file.path);
    }
    const unique = [...new Set(restorePaths)];
    if (state.hasHead) {
      await runGit(repo.path, ["restore", "--staged", "--", ...unique], { label: "取消暂存", timeout: WRITE_TIMEOUT_MS });
    } else {
      await runGit(repo.path, ["rm", "--cached", "-r", "--ignore-unmatch", "--", ...unique], { label: "取消暂存", timeout: WRITE_TIMEOUT_MS });
    }
    const fresh = await readStatus(repo.path);
    return { ok: true, message: "已取消暂存", status: await fullStatus(repo, fresh, await readRemotes(repo.path)) };
  });
}

function normalizeCommitMessage(value) {
  const message = String(value ?? "").replace(/\r\n/g, "\n").trim();
  if (!message) fail("请填写提交说明", 422);
  if (message.length > 4000) fail("提交说明过长（最多 4000 字符）", 413);
  return message;
}

async function commit(workspaceRoot, repoId, args = {}) {
  const repo = await resolveRepo(workspaceRoot, repoId);
  const message = normalizeCommitMessage(args.message);
  return withRepoOperation(repo, async () => {
    const state = await readStatus(repo.path);
    if (state.blockReason) fail(state.blockReason, 409);
    if (!state.counts.staged) fail("没有已暂存的文件，请先暂存要提交的改动", 422);
    await runGit(repo.path, ["commit", "-m", message], { label: "commit", timeout: WRITE_TIMEOUT_MS });
    const fresh = await readStatus(repo.path);
    return {
      ok: true,
      message: "已提交",
      status: await fullStatus(repo, fresh, await readRemotes(repo.path))
    };
  });
}

function makeDiffSection(scope, title, text) {
  const binary = /Binary files .* differ|GIT binary patch/.test(text);
  const truncated = text.length > DIFF_LIMIT_BYTES;
  return {
    scope, title, binary, truncated,
    text: truncated ? text.slice(0, DIFF_LIMIT_BYTES) + "\n……（差异内容过大，已截断，请在编辑器中查看完整内容）" : text
  };
}

async function readDiffText(repoPath, args) {
  return (await runGit(repoPath, args, { maxBuffer: 8 * 1024 * 1024, label: "读取差异" })).stdout || "";
}

// 按 stash/worktree 语义分层返回差异：已暂存（将提交）与未暂存（不会包含在本次提交）分开，
// 同一文件两边都有修改时不会把未暂存内容误当成将提交内容。
async function getDiff(workspaceRoot, repoId, args = {}) {
  const repo = await resolveRepo(workspaceRoot, repoId);
  const [filePath] = normalizeRelPaths([args.path]);
  const state = await readStatus(repo.path);
  const file = state.files.find((entry) => entry.path === filePath);
  if (!file) fail("该文件当前没有未提交的改动，请刷新后重试", 404);

  if (file.untracked) {
    const abs = path.join(repo.path, ...filePath.split("/"));
    let stat;
    try { stat = await fs.lstat(abs); } catch { fail("未找到该文件，请刷新后重试", 404); }
    if (!stat.isFile()) fail("该路径不是普通文件，无法在页面预览差异", 400);
    if (stat.size > UNTRACKED_PREVIEW_LIMIT_BYTES) {
      return { path: filePath, sections: [], binary: false, truncated: true, notice: `新文件较大（${Math.ceil(stat.size / 1024)} KB），请在编辑器中查看` };
    }
    const buffer = await fs.readFile(abs);
    if (buffer.includes(0)) {
      return { path: filePath, sections: [], binary: true, truncated: false, notice: "二进制文件，无法在页面预览差异" };
    }
    const content = buffer.toString("utf8").replace(/\r\n/g, "\n");
    const lines = content.split("\n");
    if (lines.length && lines[lines.length - 1] === "") lines.pop();
    const text = `diff --git a/${filePath} b/${filePath}\nnew file\n--- /dev/null\n+++ b/${filePath}\n@@ -0,0 +1,${lines.length} @@\n${lines.map((line) => "+" + line).join("\n")}`;
    const section = makeDiffSection("untracked", "未跟踪的新文件（暂存后才会提交）", text);
    return { path: filePath, sections: [section], binary: section.binary, truncated: section.truncated, notice: null };
  }

  const sections = [];
  if (file.conflict) {
    const text = await readDiffText(repo.path, ["diff", "--no-color", "--no-ext-diff", "--no-textconv", "--unified=3", "--", filePath]);
    if (text) sections.push(makeDiffSection("conflict", "冲突内容（只读，请到 VSCode 或终端处理）", text));
  } else {
    if (file.staged) {
      const gitArgs = ["diff", "--no-color", "--no-ext-diff", "--no-textconv", "--unified=3", "--cached"];
      if (state.hasHead) gitArgs.push("HEAD");
      gitArgs.push("--", filePath);
      const text = await readDiffText(repo.path, gitArgs);
      if (text) sections.push(makeDiffSection("staged", "已暂存（将提交）", text));
    }
    if (file.unstaged) {
      const text = await readDiffText(repo.path, ["diff", "--no-color", "--no-ext-diff", "--no-textconv", "--unified=3", "--", filePath]);
      if (text) sections.push(makeDiffSection("unstaged", "未暂存（不会包含在本次提交）", text));
    }
  }
  const binary = sections.length > 0 && sections.every((section) => section.binary);
  const truncated = sections.some((section) => section.truncated);
  return {
    path: filePath, sections, binary, truncated,
    notice: sections.length ? null : "没有可显示的文本差异（可能是仅文件模式变化或子模块指针变化）"
  };
}

async function getLog(workspaceRoot, repoId, args = {}) {
  const repo = await resolveRepo(workspaceRoot, repoId);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(args.limit ?? 30), 10) || 30));
  const headCheck = await runGit(repo.path, ["rev-parse", "--verify", "-q", "HEAD"], { label: "读取提交记录" }).catch(() => null);
  if (!headCheck) return { commits: [] };
  const format = "%H%x1f%h%x1f%an%x1f%aI%x1f%s%x1f%D";
  const result = await runGit(repo.path, ["log", `-n`, String(limit), "-z", `--date=iso-strict`, `--pretty=format:${format}`], { label: "读取提交记录" });
  const commits = result.stdout.split("\0").filter((record) => record.trim()).map((record) => {
    const [hash, shortHash, author, date, subject, refs] = record.split("\x1f");
    return {
      hash, shortHash, author: author || "", date: date || "", subject: subject || "",
      refs: refs ? refs.split(",").map((s) => s.trim()).filter(Boolean) : []
    };
  });
  return { commits };
}

async function showCommit(workspaceRoot, repoId, args = {}) {
  const repo = await resolveRepo(workspaceRoot, repoId);
  const hash = cleanText(args.hash, 64).toLowerCase();
  if (!/^[0-9a-f]{4,64}$/.test(hash)) fail("提交标识不合法", 400);
  const result = await runGit(repo.path, ["show", "--no-color", "--no-ext-diff", "--no-textconv", "--stat", "--patch", "--format=fuller", hash], { maxBuffer: 8 * 1024 * 1024, label: "读取提交内容" });
  const text = result.stdout || "";
  if (text.length > DIFF_LIMIT_BYTES) {
    return { hash, text: text.slice(0, DIFF_LIMIT_BYTES) + "\n……（提交内容过大，已截断）", truncated: true };
  }
  return { hash, text, truncated: false };
}

async function push(workspaceRoot, repoId) {
  const repo = await resolveRepo(workspaceRoot, repoId);
  return withRepoOperation(repo, async () => {
    const state = await readStatus(repo.path);
    const remotes = await readRemotes(repo.path);
    const plan = await pushPlan(repo.path, state, remotes);
    if (!plan.target || plan.reason) fail(plan.reason || "当前状态不能推送", 409);
    // 显式 refspec + 关闭 followTags：只推送确认框里的当前分支与上游分支，不受全局 push.default / matching / followTags 影响
    const args = ["push", "--no-follow-tags", "--recurse-submodules=no"];
    if (plan.target.setUpstream) args.push("--set-upstream");
    args.push(plan.target.remote, plan.target.refspec);
    await runGit(repo.path, args, { label: "push", timeout: NETWORK_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 });
    const fresh = await readStatus(repo.path);
    return {
      ok: true,
      message: "推送成功",
      status: await fullStatus(repo, fresh, remotes)
    };
  });
}

async function fetch(workspaceRoot, repoId) {
  const repo = await resolveRepo(workspaceRoot, repoId);
  return withRepoOperation(repo, async () => {
    const remotes = await readRemotes(repo.path);
    if (!remotes.length) fail("仓库未配置远端，无法获取远端状态", 409);
    await runGit(repo.path, ["fetch", "--all"], { label: "fetch", timeout: NETWORK_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 });
    const fresh = await readStatus(repo.path);
    return {
      ok: true,
      message: "已获取远端状态",
      status: await fullStatus(repo, fresh, remotes)
    };
  });
}

// 同一仓库的写操作互斥：页面连点 / 多处同时操作时，后到的请求直接拒绝，避免 index.lock 互相踩踏
const pendingRepoOps = new Set();
async function withRepoOperation(repo, task) {
  if (pendingRepoOps.has(repo.path)) fail("该仓库正在执行其他操作，请稍候再试", 409);
  pendingRepoOps.add(repo.path);
  try { return await task(); } finally { pendingRepoOps.delete(repo.path); }
}

export function createLocalGit() {
  return {
    listRepos, status: getStatus, diff: getDiff, log: getLog, showCommit,
    stage, unstage, commit, push, fetch,
    discover: async (workspaceRoot) => (await discoverCandidates(workspaceRoot)).repos.map((repo) => ({ id: repo.id, path: repo.path, isRoot: repo.isRoot }))
  };
}

export { parsePorcelainV2 };
