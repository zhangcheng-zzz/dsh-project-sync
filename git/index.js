/**
 * dsh-project-sync — 本地仓库（改动查看 + 选文件提交 + 分支切换 / 合并）
 *
 * 设计边界（与产品评估一致）：
 * - 绑定工作区根有 .git（目录或文件均可，兼容 worktree / 子模块）时只以工作区根为唯一仓库，不再看子目录；
 *   根没有 .git 时才识别它的一级子目录里的 Git 仓库，最多一层、不递归更深层；
 * - 提供改动查看、按文件查看 diff、提交记录（提交内按文件看 diff）、选择文件提交、推送、fetch 刷新远端状态；
 *   页面不暴露暂存流程，提交时只把选中的文件加入本次提交，未选中的改动不进入提交；
 * - 提供本地分支切换，以及把本地分支 / 已 fetch 的远端跟踪分支合并到当前分支；
 *   切换与合并都要求工作区干净；合并先用 git merge-tree 预检，有冲突直接拒绝，不在仓库里留下合并状态；
 * - 不做冲突解决、rebase / cherry-pick / pull / 强制推送；仓库已处于冲突、合并、变基等状态时，
 *   所有写操作一律拒绝并提示到 VSCode / 终端处理；合并预检需要 Git 2.38+；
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
    return { stdout: result.stdout || "", stderr: result.stderr || "", code: 0 };
  } catch (error) {
    if (Array.isArray(options.acceptExitCodes) && typeof error.code === "number" && options.acceptExitCodes.includes(error.code)) {
      return { stdout: error.stdout || "", stderr: error.stderr || "", code: error.code };
    }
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

function normalizeRelPaths(value, emptyMessage = "请选择要操作的文件") {
  if (!Array.isArray(value) || !value.length) fail(emptyMessage, 422);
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
  let statusLabel = "M";
  if (untracked) statusLabel = "??";
  else if (conflict) statusLabel = xy;
  else if (x === "R" || y === "R") statusLabel = "R";
  else if (x === "C" || y === "C") statusLabel = "C";
  else if (x === "A" || y === "A") statusLabel = "A";
  else if (x === "D" || y === "D") statusLabel = "D";
  else if (x === "T" || y === "T") statusLabel = "T";
  return {
    path: filePath,
    origPath: origPath || null,
    xy,
    statusLabel,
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

function normalizeCommitMessage(value) {
  const message = String(value ?? "").replace(/\r\n/g, "\n").trim();
  if (!message) fail("请填写提交说明", 422);
  if (message.length > 4000) fail("提交说明过长（最多 4000 字符）", 413);
  return message;
}

async function commit(workspaceRoot, repoId, args = {}) {
  const repo = await resolveRepo(workspaceRoot, repoId);
  const message = normalizeCommitMessage(args.message);
  const selectedPaths = normalizeRelPaths(args.paths, "请选择要提交的文件");
  return withRepoOperation(repo, async () => {
    const state = await readStatus(repo.path);
    if (state.blockReason) fail(state.blockReason, 409);
    const byPath = new Map(state.files.map((file) => [file.path, file]));
    const addPaths = [];
    const commitPaths = [];
    for (const filePath of selectedPaths) {
      const file = byPath.get(filePath);
      if (!file) fail(`文件「${filePath}」不在当前改动中，请刷新后重试`, 409);
      if (file.conflict) fail(`文件「${filePath}」存在冲突，请先在 VSCode 或终端处理`, 409);
      commitPaths.push(file.path);
      if (file.origPath) {
        commitPaths.push(file.origPath);
      }
      addPaths.push(file.path);
    }
    const uniqueCommitPaths = [...new Set(commitPaths)];
    const uniqueAddPaths = [...new Set(addPaths)];
    // 只把选中的路径加入本次提交：add -A 处理新增 / 删除 / 重命名，commit --only 不带上未选中的暂存内容
    await runGit(repo.path, ["add", "-A", "--", ...uniqueAddPaths], { label: "准备提交", timeout: WRITE_TIMEOUT_MS });
    const staged = await runGit(repo.path, ["diff", "--cached", "--name-only", "-z"], { label: "准备提交", timeout: WRITE_TIMEOUT_MS });
    const stagedSet = new Set(staged.stdout.split("\0").filter(Boolean));
    if (!uniqueCommitPaths.some((filePath) => stagedSet.has(filePath))) {
      fail("选中的文件没有可提交的改动，请刷新当前改动后重试", 422);
    }
    await runGit(repo.path, ["commit", "--only", "-m", message, "--", ...uniqueCommitPaths], { label: "commit", timeout: WRITE_TIMEOUT_MS });
    const fresh = await readStatus(repo.path);
    return {
      ok: true,
      message: "已提交",
      status: await fullStatus(repo, fresh, await readRemotes(repo.path))
    };
  });
}

async function readDiffText(repoPath, args) {
  return (await runGit(repoPath, args, { maxBuffer: 8 * 1024 * 1024, label: "读取差异" })).stdout || "";
}

function makeDiffResult(text, notice = null) {
  const raw = String(text || "");
  const binary = /Binary files .* differ|GIT binary patch/.test(raw);
  const truncated = raw.length > DIFF_LIMIT_BYTES;
  return {
    text: truncated ? raw.slice(0, DIFF_LIMIT_BYTES) + "\n……（差异内容过大，已截断，请在编辑器中查看完整内容）" : raw,
    binary,
    truncated,
    notice
  };
}

// 未跟踪文件，或尚无 HEAD 的仓库里的文件：按当前工作区内容构造“新文件”差异预览。
async function previewWorktreeFile(repoPath, filePath) {
  const abs = path.join(repoPath, ...filePath.split("/"));
  let stat;
  try { stat = await fs.lstat(abs); } catch { fail("未找到该文件，请刷新后重试", 404); }
  if (!stat.isFile()) fail("该路径不是普通文件，无法在页面预览差异", 400);
  if (stat.size > UNTRACKED_PREVIEW_LIMIT_BYTES) {
    return { path: filePath, text: "", binary: false, truncated: true, notice: `新文件较大（${Math.ceil(stat.size / 1024)} KB），请在编辑器中查看` };
  }
  const buffer = await fs.readFile(abs);
  if (buffer.includes(0)) {
    return { path: filePath, text: "", binary: true, truncated: false, notice: "二进制文件，无法在页面预览差异" };
  }
  const content = buffer.toString("utf8").replace(/\r\n/g, "\n");
  const lines = content.split("\n");
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  const text = `diff --git a/${filePath} b/${filePath}\nnew file\n--- /dev/null\n+++ b/${filePath}\n@@ -0,0 +1,${lines.length} @@\n${lines.map((line) => "+" + line).join("\n")}`;
  return { path: filePath, ...makeDiffResult(text), notice: null };
}

// 页面不区分暂存区：统一展示“工作区相对 HEAD”的完整文件改动。
async function getDiff(workspaceRoot, repoId, args = {}) {
  const repo = await resolveRepo(workspaceRoot, repoId);
  const [filePath] = normalizeRelPaths([args.path]);
  const state = await readStatus(repo.path);
  const file = state.files.find((entry) => entry.path === filePath);
  if (!file) fail("该文件当前没有未提交的改动，请刷新后重试", 404);

  if (file.untracked || !state.hasHead) {
    return previewWorktreeFile(repo.path, filePath);
  }

  if (file.conflict) {
    const text = await readDiffText(repo.path, ["diff", "--no-color", "--no-ext-diff", "--no-textconv", "--unified=3", "--", filePath]);
    return { path: filePath, ...makeDiffResult(text, "文件存在冲突；这里只读展示，请到 VSCode 或终端处理") };
  }
  const paths = file.origPath ? [file.origPath, filePath] : [filePath];
  const text = await readDiffText(repo.path, ["diff", "--no-color", "--no-ext-diff", "--no-textconv", "-M", "--unified=3", "HEAD", "--", ...paths]);
  const result = makeDiffResult(text);
  if (result.text) return { path: filePath, ...result };
  return { path: filePath, ...result, notice: "没有可显示的文本差异（可能是文件模式变化、纯重命名或子模块指针变化）" };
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

function normalizeCommitHash(value) {
  const hash = cleanText(value, 64).toLowerCase();
  if (!/^[0-9a-f]{4,64}$/.test(hash)) fail("提交标识不合法", 400);
  return hash;
}

function parseNameStatusZ(output) {
  const tokens = String(output || "").split("\0");
  const files = [];
  let index = 0;
  while (index < tokens.length) {
    const rawStatus = tokens[index++];
    if (!rawStatus) continue;
    const status = (rawStatus[0] || "M").toUpperCase();
    if (status === "R" || status === "C") {
      const origPath = tokens[index++] || "";
      const filePath = tokens[index++] || "";
      if (filePath) files.push({ path: filePath, origPath: origPath || null, status, statusLabel: status });
    } else {
      const filePath = tokens[index++] || "";
      if (filePath) files.push({ path: filePath, origPath: null, status, statusLabel: status });
    }
  }
  return files;
}

async function readCommitMeta(repoPath, hash) {
  const result = await runGit(repoPath, ["show", "-s", "--no-color", "--format=%H%x1f%h%x1f%an%x1f%aI%x1f%s%x1f%P", hash], { label: "读取提交内容" });
  const [full, shortHash, author, date, subject, parentsRaw] = result.stdout.trim().split("\x1f");
  if (!full) fail("未找到该提交，请刷新提交记录后重试", 404);
  return {
    hash: full,
    shortHash: shortHash || full.slice(0, 7),
    author: author || "",
    date: date || "",
    subject: subject || "",
    parents: (parentsRaw || "").split(/\s+/).filter(Boolean)
  };
}

async function listCommitFiles(repoPath, meta) {
  const args = ["diff-tree", "--no-commit-id", "--name-status", "-r", "-M", "-z"];
  if (meta.parents.length) args.push(meta.parents[0], meta.hash);
  else args.push("--root", meta.hash);
  const result = await runGit(repoPath, args, { maxBuffer: 8 * 1024 * 1024, label: "读取提交文件" });
  return parseNameStatusZ(result.stdout);
}

// 提交详情分两级：先返回本次提交改动的文件清单，再按文件读取该文件在本次提交里的 diff。
// 合并提交按第一父提交比较，避免 merge commit 默认不显示文件改动。
async function showCommit(workspaceRoot, repoId, args = {}) {
  const repo = await resolveRepo(workspaceRoot, repoId);
  const hash = normalizeCommitHash(args.hash);
  const meta = await readCommitMeta(repo.path, hash);
  const files = await listCommitFiles(repo.path, meta);
  return { ...meta, files: files.slice(0, 500), filesTruncated: files.length > 500 };
}

async function getCommitDiff(workspaceRoot, repoId, args = {}) {
  const repo = await resolveRepo(workspaceRoot, repoId);
  const hash = normalizeCommitHash(args.hash);
  const [filePath] = normalizeRelPaths([args.path]);
  const meta = await readCommitMeta(repo.path, hash);
  const files = await listCommitFiles(repo.path, meta);
  const file = files.find((entry) => entry.path === filePath);
  if (!file) fail("该文件不在这次提交的改动中，请刷新提交详情后重试", 404);
  const paths = file.origPath ? [file.origPath, file.path] : [file.path];
  const common = ["--no-color", "--no-ext-diff", "--no-textconv", "-M", "--unified=3"];
  const text = meta.parents.length
    ? await readDiffText(repo.path, ["diff", ...common, meta.parents[0], meta.hash, "--", ...paths])
    : await readDiffText(repo.path, ["show", ...common, "--format=", meta.hash, "--", ...paths]);
  const result = makeDiffResult(text);
  return {
    hash: meta.hash,
    path: file.path,
    origPath: file.origPath,
    statusLabel: file.statusLabel,
    ...result,
    notice: result.text ? null : "该文件在本次提交中没有可显示的文本差异（可能是纯重命名、文件模式或子模块指针变化）"
  };
}

async function readBranches(repoPath) {
  const result = await runGit(repoPath, [
    "for-each-ref",
    "--format=%(refname)%1f%(refname:short)%1f%(objectname:short)%1f%(committerdate:iso-strict)%1f%(upstream:short)%1f%(HEAD)%1f%(symref)",
    "refs/heads",
    "refs/remotes"
  ], { label: "读取分支列表" });
  const local = [];
  const remote = [];
  for (const line of result.stdout.split(/\r?\n/)) {
    if (!line) continue;
    const [ref, name, commit, date, upstream, head, symref] = line.split("\x1f");
    if (!ref || !name) continue;
    if (ref.startsWith("refs/heads/")) {
      local.push({
        ref, name, kind: "local", commit: commit || "", date: date || "",
        upstream: upstream || null, current: String(head || "").trim() === "*"
      });
    } else if (ref.startsWith("refs/remotes/")) {
      // origin/HEAD 之类符号引用不是可合并分支
      if (symref) continue;
      remote.push({ ref, name, kind: "remote", commit: commit || "", date: date || "", upstream: null, current: false });
    }
  }
  const byName = (a, b) => a.name.localeCompare(b.name);
  local.sort((a, b) => Number(b.current) - Number(a.current) || byName(a, b));
  remote.sort(byName);
  return { local, remote };
}

async function listBranches(workspaceRoot, repoId) {
  const repo = await resolveRepo(workspaceRoot, repoId);
  const state = await readStatus(repo.path);
  const branches = await readBranches(repo.path);
  return { current: state.branch, detached: state.detached, ...branches };
}

function requireCleanWorktree(state, action) {
  const counts = state.counts || {};
  if (Number(counts.staged) || Number(counts.unstaged) || Number(counts.untracked)) {
    fail(`工作区有未提交改动（含未跟踪文件），请先提交或到 VSCode / 终端处理后再${action}`, 409);
  }
}

async function switchBranch(workspaceRoot, repoId, args = {}) {
  const repo = await resolveRepo(workspaceRoot, repoId);
  const branch = cleanText(args.branch, 255);
  if (!branch || branch.startsWith("-")) fail("请选择要切换的本地分支", 422);
  return withRepoOperation(repo, async () => {
    const state = await readStatus(repo.path);
    if (state.blockReason) fail(state.blockReason, 409);
    requireCleanWorktree(state, "切换分支");
    const { local } = await readBranches(repo.path);
    const target = local.find((entry) => entry.name === branch);
    if (!target) fail("目标本地分支不存在，请刷新分支列表后重试", 409);
    if (target.current) fail(`当前已经在分支「${branch}」`, 409);
    await runGit(repo.path, ["switch", "--no-guess", branch], { label: "切换分支", timeout: WRITE_TIMEOUT_MS });
    const fresh = await readStatus(repo.path);
    return {
      ok: true,
      message: `已切换到分支「${branch}」`,
      status: await fullStatus(repo, fresh, await readRemotes(repo.path))
    };
  });
}

async function ensureMergeTreeSupported(repoPath) {
  const result = await runGit(repoPath, ["--version"], { label: "检查 Git 版本" });
  const match = String(result.stdout || "").match(/git version (\d+)\.(\d+)/i);
  if (!match) return;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  if (major < 2 || (major === 2 && minor < 38)) {
    fail("当前 Git 版本过旧：合并冲突预检需要 Git 2.38 及以上，请升级 Git 后再使用合并功能", 409);
  }
}

async function mergeBranch(workspaceRoot, repoId, args = {}) {
  const repo = await resolveRepo(workspaceRoot, repoId);
  const ref = cleanText(args.ref, 500);
  if (!ref || ref !== String(args.ref ?? "").trim() || !/^refs\/(heads|remotes)\/\S+$/.test(ref)) {
    fail("请选择要合并的分支", 422);
  }
  return withRepoOperation(repo, async () => {
    const state = await readStatus(repo.path);
    if (state.blockReason) fail(state.blockReason, 409);
    if (!state.hasHead) fail("当前仓库还没有提交，无法合并其他分支", 409);
    if (!state.branch || state.detached) fail("当前处于分离 HEAD 状态，请先切换到本地分支后再合并", 409);
    requireCleanWorktree(state, "合并分支");
    const branches = await readBranches(repo.path);
    const source = [...branches.local, ...branches.remote].find((entry) => entry.ref === ref);
    if (!source) fail("要合并的分支不存在，请刷新分支列表后重试", 409);
    if (source.kind === "local" && source.ref === `refs/heads/${state.branch}`) {
      fail("不能把当前分支合并到自己", 409);
    }
    await ensureMergeTreeSupported(repo.path);
    // 预检只计算合并结果并写入对象库，不改工作区、索引和分支引用；退出码 1 表示有冲突。
    const check = await runGit(repo.path, ["merge-tree", "--write-tree", "--name-only", "--no-messages", "-z", "HEAD", source.ref], {
      label: "合并冲突预检", maxBuffer: 8 * 1024 * 1024, acceptExitCodes: [1]
    });
    if (check.code === 1) {
      const conflictPaths = check.stdout.split("\0").map((item) => item.trim()).filter(Boolean).slice(1);
      const shown = conflictPaths.slice(0, 5).join("、");
      const more = conflictPaths.length > 5 ? ` 等 ${conflictPaths.length} 个文件` : "";
      fail(`合并会产生冲突，已拒绝：${shown || "存在需手动合并的内容"}${more}。请先到 VSCode 或终端手动合并`, 409);
    }
    let merged = null;
    let mergeError = null;
    try {
      merged = await runGit(repo.path, ["merge", "--no-edit", "--no-autostash", source.ref], {
        label: "merge", timeout: WRITE_TIMEOUT_MS, maxBuffer: 8 * 1024 * 1024
      });
    } catch (error) {
      mergeError = error;
    }
    if (mergeError) {
      // 预检之后仍出现冲突（例如外部同时改了仓库）时，尽量撤销，不在页面留下冲突现场。
      let abortNote = "";
      const operation = await detectOperation(repo.path).catch(() => null);
      if (operation) {
        try {
          await runGit(repo.path, ["merge", "--abort"], { label: "撤销合并", timeout: WRITE_TIMEOUT_MS });
          abortNote = "已撤销未完成的合并，仓库保持合并前状态。";
        } catch {
          abortNote = "自动撤销合并失败，请立即到 VSCode 或终端检查仓库状态。";
        }
      }
      const message = mergeError instanceof Error ? mergeError.message : String(mergeError);
      fail(`合并失败：${message}${abortNote ? `。${abortNote}` : ""}`, 409);
    }
    const fresh = await readStatus(repo.path);
    const upToDate = /Already up to date/i.test((merged && merged.stdout) || "") || /Already up to date/i.test((merged && merged.stderr) || "");
    return {
      ok: true,
      message: upToDate ? `已是最新，无需合并「${source.name}」` : `已合并「${source.name}」到当前分支「${state.branch}」`,
      status: await fullStatus(repo, fresh, await readRemotes(repo.path))
    };
  });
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
    commitDiff: getCommitDiff, branches: listBranches, switchBranch, mergeBranch,
    commit, push, fetch,
    discover: async (workspaceRoot) => (await discoverCandidates(workspaceRoot)).repos.map((repo) => ({ id: repo.id, path: repo.path, isRoot: repo.isRoot }))
  };
}

export { parsePorcelainV2 };
