import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const client = await readFile(new URL("../client.js", import.meta.url), "utf8");

test("client styles follow host theme tokens instead of a self-drawn dark theme", () => {
  assert.doesNotMatch(client, /prefers-color-scheme/, "no self-managed light/dark palette");
  const usedThemeTokens = [
    "--dsw-alias-bg-base",
    "--dsw-alias-bg-layer-1",
    "--dsw-alias-bg-layer-2",
    "--dsw-alias-border-l1",
    "--dsw-alias-border-l2",
    "--dsw-alias-brand-primary",
    "--dsw-alias-label-primary",
    "--dsw-alias-label-secondary",
    "--dsw-alias-state-error-primary",
    "--dsw-alias-state-success-primary",
    "--dsw-alias-state-warn-primary"
  ];
  for (const token of usedThemeTokens) {
    assert.ok(client.includes("var(" + token), "theme alias should resolve through " + token);
  }
});

test("client overlays stay inside the workbench root instead of document.body", () => {
  assert.equal(client.includes("document.body.append"), false);
  assert.equal(client.includes("(container || document.body)"), false);
  assert.ok(client.includes("dps-global-layer"));
  assert.ok(client.includes("function overlayHost()"));
});

test("client locale dictionaries are symmetric and cover every tr() key", () => {
  const start = client.indexOf("const LOCALE_DICTS = ");
  const end = client.indexOf(";\n    let localeT", start);
  assert.ok(start > 0 && end > start, "dictionary literal");
  const dicts = Function(`return (${client.slice(start + "const LOCALE_DICTS = ".length, end)})`)();
  const zh = Object.keys(dicts.zh).sort();
  const en = Object.keys(dicts.en).sort();
  assert.deepEqual(zh, en);
  assert.ok(zh.length >= 25);
  for (const [, key] of client.matchAll(/\btr\("([^"]+)"/g)) {
    assert.ok(key in dicts.zh, "zh dictionary should contain " + key);
    assert.ok(key in dicts.en, "en dictionary should contain " + key);
  }
  assert.ok(client.includes("scope.locale.register(LOCALE_NS, LOCALE_DICTS)"));
});
