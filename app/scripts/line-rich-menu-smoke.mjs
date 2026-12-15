// Offline only: endpoint modules run with synthetic environment, fetch and credentials.
import assert from "node:assert/strict";
import { File } from "node:buffer";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createContext, Script } from "node:vm";
import ts from "typescript";

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CLASS_ID = "00000000-0000-4000-8000-000000000001";
const USER_ID = "00000000-0000-4000-8000-000000000002";
const SESSION = "synthetic-session-token-not-real";
const TOKEN = "synthetic-line-channel-token-not-real";
const DB_KEY = "synthetic-service-key-not-real";
const DB_URL = "https://database.invalid";
const OLD_MENU = "richmenu-old-synthetic";
const NEW_MENU = "richmenu-new-synthetic";
const ENV = { SUPABASE_URL: DB_URL, SUPABASE_SERVICE_ROLE_KEY: DB_KEY };
const compiled = new Map();
const results = [];

function compile(relativePath) {
  if (compiled.has(relativePath)) return compiled.get(relativePath);
  const path = resolve(appRoot, relativePath);
  const output = ts.transpileModule(readFileSync(path, "utf8"), {
    fileName: path,
    reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  assert.equal(output.diagnostics?.filter((item) => item.category === ts.DiagnosticCategory.Error).length ?? 0, 0);
  compiled.set(relativePath, output.outputText);
  return output.outputText;
}

function json(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
}

function sandbox(steps = [], env = ENV) {
  const pending = [...steps];
  const calls = [];
  const logs = [];
  const timerBudgets = [];
  const context = createContext({
    process: { env: { ...env } }, Request, Response, Headers, URL, AbortController, TextEncoder,
    Blob, FormData, File, Uint8Array, Set, Array, JSON, Math, Date, Error, String,
    setTimeout: (callback, milliseconds) => {
      timerBudgets.push(milliseconds);
      return setTimeout(callback, Math.min(milliseconds, 25));
    },
    clearTimeout,
    console: Object.fromEntries(["info", "warn", "error", "log"].map((level) => [level, (...args) => logs.push({ level, args })])),
    fetch: async (url, init) => {
      calls.push({ url, init });
      if (!pending.length) throw new Error("unexpected offline fetch");
      const step = pending.shift();
      return typeof step === "function" ? step(url, init) : step;
    },
  });
  const cache = new Map();
  function load(relativePath) {
    if (cache.has(relativePath)) return cache.get(relativePath);
    const module = { exports: {} };
    cache.set(relativePath, module.exports);
    const execute = new Script(`(function(module, exports, require) {\n${compile(relativePath)}\n})`, { filename: relativePath }).runInContext(context);
    execute(module, module.exports, (specifier) => {
      const paths = {
        "../../server/line/richMenu.js": "server/line/richMenu.ts",
        "../../server/line/upstream.js": "server/line/upstream.ts",
      };
      assert.ok(paths[specifier], `known local import: ${specifier}`);
      return load(paths[specifier]);
    });
    cache.set(relativePath, module.exports);
    return module.exports;
  }
  return {
    api: load("api/line/rich-menu.ts"), helper: load("server/line/richMenu.ts"), calls, logs, timerBudgets,
    finished() { assert.equal(pending.length, 0, "all fake fetch responses consumed"); },
  };
}

function png(width = 2500, height = 843) {
  const bytes = new Uint8Array(45);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  bytes.set([0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52], 8);
  new DataView(bytes.buffer).setUint32(16, width);
  new DataView(bytes.buffer).setUint32(20, height);
  bytes.set([8, 6, 0, 0, 0], 24);
  bytes.set([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0, 0, 0, 0], 33);
  return bytes;
}

function formRequest({ bytes = png(), mime = "image/png", actions, menuName = "離線選單", chatBarText = "開啟選單", expectedDefaultId = OLD_MENU } = {}) {
  const form = new FormData();
  form.set("image", new File([bytes], "menu.png", { type: mime }));
  form.set("actions", JSON.stringify(actions ?? [
    { label: "今日聯絡簿", type: "message", value: "聯絡簿" },
    { label: "班級布告欄", type: "uri", value: "https://application.invalid/board" },
    { label: "愛心", type: "none", value: "" },
  ]));
  form.set("menuName", menuName);
  form.set("chatBarText", chatBarText);
  form.set("expectedDefaultId", expectedDefaultId);
  return new Request(`https://application.invalid/api/line/rich-menu?c=${CLASS_ID}`, {
    method: "POST", headers: { Authorization: `Bearer ${SESSION}` }, body: form,
  });
}

function getRequest(auth = true) {
  return new Request(`https://application.invalid/api/line/rich-menu?c=${CLASS_ID}`, {
    headers: auth ? { Authorization: `Bearer ${SESSION}` } : {},
  });
}

function authenticatedPrefix(owner = true) {
  return [json({ id: USER_ID }), json(owner ? [{ id: CLASS_ID, name: "離線測試班" }] : []), ...(owner ? [json([{ channel_token: TOKEN }])] : [])];
}

function assertSafe(instance, responseText = "") {
  const serialized = `${JSON.stringify(instance.logs)}${responseText}`;
  for (const forbidden of [TOKEN, DB_KEY, SESSION, CLASS_ID, USER_ID, DB_URL, "api.line.me", "api-data.line.me", "private-upstream-body"]) {
    assert.ok(!serialized.includes(forbidden), `output/log omits ${forbidden}`);
  }
  for (const entry of instance.logs) {
    assert.equal(entry.level, "info");
    const event = JSON.parse(entry.args[0]);
    assert.equal(event.event, "line_rich_menu_upstream");
    assert.ok(Object.keys(event).every((key) => ["event", "stage", "duration_ms", "status", "code"].includes(key)));
  }
}

async function test(name, run) {
  try { await run(); results.push(true); console.log(`PASS ${name}`); }
  catch (error) { results.push(false); console.error(`FAIL ${name}: ${String(error?.message).split("\n")[0]}`); }
}

await test("image parser sniffs PNG and rejects extensions without a real image", async () => {
  const instance = sandbox();
  assert.deepEqual(JSON.parse(JSON.stringify(instance.helper.inspectRichMenuImage(png()))), { mime: "image/png", width: 2500, height: 843 });
  assert.equal(instance.helper.inspectRichMenuImage(new TextEncoder().encode("not an image")), null);
});

await test("three-column bounds cover every pixel and preserve empty tiles", async () => {
  const instance = sandbox();
  const actions = instance.helper.parseRichMenuActions([
    { label: "一", type: "message", value: "今天" },
    { label: "二", type: "none", value: "ignored" },
    { label: "三", type: "uri", value: "https://application.invalid/three" },
  ]);
  const menu = instance.helper.buildThreeColumnRichMenu(2500, 843, actions, "menu", "open");
  assert.equal(menu.selected, true, "new menu opens by default when the chat is reopened");
  assert.deepEqual(JSON.parse(JSON.stringify(menu.areas.map((area) => area.bounds))), [
    { x: 0, y: 0, width: 833, height: 843 },
    { x: 1666, y: 0, width: 834, height: 843 },
  ]);
});

await test("URI actions allow LINE-supported schemes and reject executable schemes", async () => {
  const instance = sandbox();
  for (const uri of ["https://application.invalid/path", "http://application.invalid/path", "line://app/example", "tel:0400000000"]) {
    const action = instance.helper.parseRichMenuActions([
      { type: "uri", value: uri }, { type: "none" }, { type: "none" },
    ])[0];
    assert.equal(action.type, "uri");
  }
  assert.throws(() => instance.helper.parseRichMenuActions([
    { type: "uri", value: "javascript:alert(1)" }, { type: "none" }, { type: "none" },
  ]), /uri_invalid/);
});

await test("GET requires login before any outbound request", async () => {
  const instance = sandbox();
  const response = await instance.api.handler(getRequest(false));
  assert.equal(response.status, 401);
  assert.equal(instance.calls.length, 0);
  assertSafe(instance, await response.text());
});

await test("GET permits only the class owner", async () => {
  const instance = sandbox(authenticatedPrefix(false));
  const response = await instance.api.handler(getRequest());
  assert.equal(response.status, 403);
  instance.finished();
  assert.equal(instance.calls.length, 2);
  assertSafe(instance, await response.text());
});

await test("GET returns a non-secret default menu summary", async () => {
  const instance = sandbox([
    ...authenticatedPrefix(), json({ richMenuId: OLD_MENU }), json({ name: "目前選單", chatBarText: "開啟" }),
  ]);
  const response = await instance.api.handler(getRequest());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, hasDefault: true, defaultId: OLD_MENU, name: "目前選單", chatBarText: "開啟" });
  instance.finished();
  assertSafe(instance);
});

await test("GET reports no default menu without treating LINE 404 as failure", async () => {
  const instance = sandbox([...authenticatedPrefix(), new Response(null, { status: 404 })]);
  const response = await instance.api.handler(getRequest());
  assert.deepEqual(await response.json(), { ok: true, hasDefault: false, defaultId: null, name: null, chatBarText: null });
  instance.finished();
  assertSafe(instance);
});

await test("GET timeout covers a stalled LINE response body", async () => {
  const stalled = { status: 200, body: { cancel: async () => undefined }, text: () => new Promise(() => {}) };
  const instance = sandbox([...authenticatedPrefix(), stalled]);
  const response = await instance.api.handler(getRequest());
  assert.equal(response.status, 504);
  assert.equal((await response.json()).code, "upstream_timeout");
  assert.ok(instance.calls.at(-1).init.signal.aborted);
  assert.ok(instance.timerBudgets.every((budget) => budget === 4000));
  instance.finished();
  assertSafe(instance);
});

await test("POST validates, creates, uploads and sets default without deleting the old menu", async () => {
  const instance = sandbox([
    ...authenticatedPrefix(), json({ richMenuId: OLD_MENU }), new Response(null), json({ richMenuId: NEW_MENU }),
    new Response(null), json({ richMenuId: OLD_MENU }), new Response(null),
  ]);
  const response = await instance.api.handler(formRequest());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, name: "離線選單", chatBarText: "開啟選單", replacedExisting: true });
  instance.finished();
  const lineCalls = instance.calls.slice(3);
  assert.ok(lineCalls[1].url.endsWith("/richmenu/validate"));
  assert.ok(lineCalls[2].url.endsWith("/v2/bot/richmenu"));
  assert.ok(lineCalls[3].url.includes(`${NEW_MENU}/content`));
  assert.ok(lineCalls[4].url.endsWith("/v2/bot/user/all/richmenu"));
  assert.ok(lineCalls[5].url.endsWith(`/user/all/richmenu/${NEW_MENU}`));
  assert.equal(instance.calls.some((call) => call.init?.method === "DELETE" && call.url.includes(OLD_MENU)), false);
  const richMenu = JSON.parse(lineCalls[1].init.body);
  assert.deepEqual(richMenu.areas.map((area) => area.bounds), [
    { x: 0, y: 0, width: 833, height: 843 },
    { x: 833, y: 0, width: 833, height: 843 },
  ]);
  assert.equal(lineCalls[3].init.headers.Authorization, `Bearer ${TOKEN}`);
  assertSafe(instance);
});

await test("POST rejects invalid image dimensions before contacting LINE", async () => {
  const instance = sandbox(authenticatedPrefix());
  const response = await instance.api.handler(formRequest({ bytes: png(799, 400) }));
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, "image_dimensions_invalid");
  instance.finished();
  assert.equal(instance.calls.length, 3);
  assertSafe(instance);
});

await test("POST requires at least one action", async () => {
  const instance = sandbox(authenticatedPrefix());
  const response = await instance.api.handler(formRequest({ actions: [0, 1, 2].map(() => ({ type: "none" })) }));
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, "action_required");
  instance.finished();
  assertSafe(instance);
});

await test("failed content upload cleans only the newly-created menu", async () => {
  const instance = sandbox([
    ...authenticatedPrefix(), json({ richMenuId: OLD_MENU }), new Response(null), json({ richMenuId: NEW_MENU }),
    json({ message: "private-upstream-body" }, 500), new Response(null),
  ]);
  const response = await instance.api.handler(formRequest());
  assert.equal(response.status, 502);
  instance.finished();
  const deletes = instance.calls.filter((call) => call.init?.method === "DELETE");
  assert.equal(deletes.length, 1);
  assert.ok(deletes[0].url.endsWith(`/richmenu/${NEW_MENU}`));
  assert.equal(deletes[0].url.includes(OLD_MENU), false);
  assertSafe(instance, await response.text());
});

await test("uncertain default switch keeps the new menu for status reconciliation", async () => {
  const never = new Promise(() => {});
  const instance = sandbox([
    ...authenticatedPrefix(), json({ richMenuId: OLD_MENU }), new Response(null), json({ richMenuId: NEW_MENU }),
    new Response(null), json({ richMenuId: OLD_MENU }), () => never,
  ]);
  const response = await instance.api.handler(formRequest());
  assert.equal(response.status, 504);
  assert.equal((await response.json()).code, "publish_result_unknown");
  instance.finished();
  assert.equal(instance.calls.some((call) => call.init?.method === "DELETE"), false);
  assertSafe(instance);
});

await test("POST refuses a changed default before creating a new menu", async () => {
  const instance = sandbox([
    ...authenticatedPrefix(), json({ richMenuId: "richmenu-changed-synthetic" }),
  ]);
  const response = await instance.api.handler(formRequest());
  assert.equal(response.status, 409);
  assert.equal((await response.json()).code, "default_changed");
  instance.finished();
  assert.equal(instance.calls.some((call) => call.url.endsWith("/v2/bot/richmenu") && call.init?.method === "POST"), false);
  assertSafe(instance);
});

await test("POST refuses a default changed while the image was uploading", async () => {
  const changed = "richmenu-changed-synthetic";
  const instance = sandbox([
    ...authenticatedPrefix(), json({ richMenuId: OLD_MENU }), new Response(null), json({ richMenuId: NEW_MENU }),
    new Response(null), json({ richMenuId: changed }), new Response(null),
  ]);
  const response = await instance.api.handler(formRequest());
  assert.equal(response.status, 409);
  assert.equal((await response.json()).code, "default_changed");
  instance.finished();
  const deletes = instance.calls.filter((call) => call.init?.method === "DELETE");
  assert.equal(deletes.length, 1);
  assert.ok(deletes[0].url.endsWith(`/richmenu/${NEW_MENU}`));
  assert.equal(instance.calls.some((call) => call.url.endsWith(`/user/all/richmenu/${NEW_MENU}`)), false);
  assertSafe(instance);
});

const passed = results.filter(Boolean).length;
console.log(`\nLINE Rich Menu offline smoke: ${passed}/${results.length} passed; no network, real environment or credentials used.`);
if (passed !== results.length) process.exitCode = 1;
