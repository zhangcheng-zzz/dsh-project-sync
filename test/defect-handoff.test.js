import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// 把 client.js 里「缺陷 → DSH 会话」一段（hostService / sessionInput / sendHandleDraft / sendHandleImmediate）
// 取出来，用模拟 DSH 宿主客户端语义的假服务驱动真实实现：
// - sessions.create 只创建会话（不 retain）→ 此时 sessions.binding() 取不到、conversation.input.shell() 会抛错；
// - sessions.retain 才建立会话作用域；uiWorkspace.openSession 模拟主视图接管（再 retain 一份）。
// 回归点：修复前「草稿」在打开会话前就取输入框，shell 为 null → 草稿写不进去；「处理」同样取不到 binding。
const client = await readFile(new URL("../client.js", import.meta.url), "utf8");
const start = client.indexOf("function hostService(name)");
const end = client.indexOf("function openNotifiedDefects(");
assert.ok(start > 0 && end > start, "defect handoff section markers");
const section = client.slice(start, end);

function createHarness(options = {}) {
  const events = [];
  const records = new Map();
  const shells = new Map();
  let seq = 0;

  function recordOf(id) {
    const record = records.get(id);
    if (!record) throw new Error("unknown session " + id);
    return record;
  }

  const sessions = {
    create(opts) {
      const id = "sess-" + (++seq);
      const record = { id, workspaceId: opts.workspaceId, held: 0, mainHeld: 0, prompts: [] };
      record.binding = {
        sessionId: id,
        session: {
          sessionId: id,
          prompt(content, mode) {
            events.push(["prompt", id]);
            record.prompts.push({ content, mode });
            return Promise.resolve(options.promptResult || { ok: true, value: { accepted: true } });
          }
        }
      };
      records.set(id, record);
      events.push(["create", id, opts.workspaceId]);
      return Promise.resolve(id);
    },
    retain(id, opts) {
      const record = recordOf(id);
      record.held += 1;
      events.push(["retain", id, opts && opts.source]);
      let released = false;
      return {
        sessionId: id,
        binding: record.binding,
        ready: Promise.resolve(record.binding),
        release() {
          if (released) return;
          released = true;
          record.held -= 1;
          events.push(["release", id, opts && opts.source]);
        }
      };
    },
    binding(id) {
      const record = records.get(id);
      return record && record.held > 0 ? record.binding : undefined;
    },
    scope() { return undefined; }
  };

  const conversation = {
    input: {
      shell(id) {
        const record = recordOf(id);
        if (record.held <= 0) throw new Error('conversation.input: session "' + id + '" resolved no binding');
        events.push(["shell", id]);
        let shell = shells.get(id);
        if (!shell) {
          shell = {
            draft: "",
            attachments: [],
            setDraft(text) {
              this.draft = text;
              record.draftWhileHeld = record.held;
              events.push(["setDraft", id]);
            },
            addAttachments(ids) {
              this.attachments.push(...ids);
              events.push(["addAttachments", id, [...ids]]);
              return true;
            }
          };
          shells.set(id, shell);
        }
        return shell;
      },
      for() { throw new Error("conversation.input.for requires a retained Session scope"); }
    },
    createDrafts(sessionId, files, uploadImages) {
      const record = recordOf(sessionId);
      if (record.held <= 0) throw new Error("createDrafts requires a retained Session");
      events.push(["createDrafts", sessionId, uploadImages]);
      return files.map((file, index) => ({ kind: "image", id: "att-" + index, file }));
    },
    releaseDraftAttachments() { events.push(["releaseDraftAttachments"]); }
  };

  const uiWorkspace = options.noOpen ? {} : {
    openSession(id) {
      const record = recordOf(id);
      record.held += 1; // 主视图的 mainView retain
      record.mainHeld += 1;
      events.push(["open", id]);
    }
  };

  const hostServices = { sessions, conversation, uiWorkspace };
  const factory = new Function(
    "hostServices", "base64ToFile", "yxHost", "selectedAccount", "yxToast", "setBusy", "main",
    "yxRpc", "rpcArgs", "buildHandleText", "imageCandidates",
    section + "\nreturn { sendHandleDraft, sendHandleImmediate };"
  );
  const api = factory(
    hostServices,
    (image) => ({ name: image.name, type: image.mediaType }),
    {},
    () => null,
    () => {},
    () => {},
    {},
    () => Promise.reject(new Error("unexpected rpc")),
    (value) => value,
    () => "",
    () => []
  );
  return { ...api, events, records, shells, sessions, conversation, uiWorkspace };
}

const names = (h) => h.events.map((event) => event[0]);
const firstRecord = (h) => [...h.records.values()][0];

test("草稿：在绑定工作区新建并 retain 会话，写入输入框后打开且不发送", async () => {
  const h = createHarness();
  const skipped = await h.sendHandleDraft("ws-distribution", { text: "缺陷标题\n\n缺陷描述：内容", images: [] });
  assert.equal(skipped, false);
  const record = firstRecord(h);
  assert.equal(record.workspaceId, "ws-distribution");
  assert.equal(record.prompts.length, 0, "草稿不发送");
  assert.equal(h.shells.get(record.id).draft, "缺陷标题\n\n缺陷描述：内容");
  assert.equal(record.draftWhileHeld, 1, "取输入框写草稿时仍持有会话引用");
  assert.equal(record.mainHeld, 1, "打开新会话交给主视图");
  assert.equal(record.held, 1, "只保留主视图引用，临时引用已释放");
  const list = names(h);
  assert.ok(list.indexOf("retain") < list.indexOf("shell"), "retain 必须在取输入框之前");
  assert.ok(list.indexOf("setDraft") < list.indexOf("open"), "写入草稿后再打开会话");
  assert.ok(list.indexOf("open") < list.lastIndexOf("release"), "先打开会话，再释放临时引用");
});

test("草稿：图片注册为草稿附件，不随消息发送", async () => {
  const h = createHarness();
  const skipped = await h.sendHandleDraft("ws", {
    text: "带图的缺陷",
    images: [{ name: "a.png", mediaType: "image/png", data: Buffer.from([1, 2, 3]).toString("base64") }]
  });
  assert.equal(skipped, false, "图片成功带入草稿");
  const record = firstRecord(h);
  assert.deepEqual(h.shells.get(record.id).attachments, ["att-0"]);
  assert.equal(record.prompts.length, 0, "不发送");
  const draftsCall = h.events.find((event) => event[0] === "createDrafts");
  assert.deepEqual(draftsCall, ["createDrafts", record.id, false]);
  assert.ok(names(h).indexOf("createDrafts") < names(h).indexOf("setDraft"));
});

test("处理：在绑定工作区新建会话并直接发送文本与图片，成功后打开", async () => {
  const h = createHarness();
  const out = await h.sendHandleImmediate("ws-1", {
    text: "缺陷标题",
    images: [{ name: "a.png", mediaType: "image/png", data: "AQID" }]
  });
  assert.equal(out, false);
  const record = firstRecord(h);
  assert.equal(record.workspaceId, "ws-1");
  assert.equal(record.prompts.length, 1);
  assert.equal(record.prompts[0].mode, "queue");
  assert.deepEqual(record.prompts[0].content, [
    { type: "image", mediaType: "image/png", data: "AQID", name: "a.png" },
    { type: "text", text: "缺陷标题" }
  ]);
  assert.equal(record.mainHeld, 1);
  assert.equal(record.held, 1);
  assert.deepEqual(names(h), ["create", "retain", "prompt", "open", "release"]);
});

test("处理：发送失败时释放临时引用且不打开空会话", async () => {
  const h = createHarness({ promptResult: { ok: false, error: { code: "session/busy", message: "忙" } } });
  await assert.rejects(() => h.sendHandleImmediate("ws", { text: "x", images: [] }), /发送失败：session\/busy: 忙/);
  const record = firstRecord(h);
  assert.equal(record.held, 0, "临时引用已释放，不泄漏");
  assert.equal(record.mainHeld, 0, "失败不切到空会话");
  assert.equal(record.prompts.length, 1);
  assert.ok(!names(h).includes("open"));
});

test("草稿：无法导航到新会话时报错并释放临时引用（不再静默无效果）", async () => {
  const h = createHarness({ noOpen: true });
  await assert.rejects(() => h.sendHandleDraft("ws", { text: "x", images: [] }), /无法打开新建会话/);
  const record = firstRecord(h);
  assert.equal(record.held, 0);
  assert.equal(record.prompts.length, 0);
  assert.equal(h.shells.get(record.id).draft, "x");
});
