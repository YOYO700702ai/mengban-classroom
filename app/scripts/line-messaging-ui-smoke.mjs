// Executes the real components with isolated hooks and fake API responses.
// No browser, credentials, network, or LINE delivery is used.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createContext, Script } from "node:vm";
import { webcrypto } from "node:crypto";
import ts from "typescript";

const root = resolve(import.meta.dirname, "..");
class FakeApiError extends Error {
  constructor(code, message, status = 0, payload = {}) { super(message); Object.assign(this, { code, status, payload }); }
}
const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
function harness(componentName, api, options = {}) {
  const slots = [], effects = [], data = new Map();
  const calls = [], confirmations = [];
  let position = 0, dirty = true, tree, component;
  const state = { confirm: true };
  const hooks = {
    useState(initial) {
      const i = position++;
      if (!(i in slots)) slots[i] = { value: typeof initial === "function" ? initial() : initial };
      return [slots[i].value, value => { slots[i].value = typeof value === "function" ? value(slots[i].value) : value; dirty = true; }];
    },
    useRef(initial) { const i = position++; return slots[i] ??= { current: initial }; },
    useCallback(fn, deps) {
      const i = position++;
      if (!slots[i] || !same(slots[i].deps, deps)) slots[i] = { value: fn, deps };
      return slots[i].value;
    },
    useEffect(fn, deps) {
      const i = position++;
      if (!slots[i] || !same(slots[i].deps, deps)) {
        const old = slots[i]; slots[i] = { deps, cleanup: old?.cleanup };
        effects.push(() => { old?.cleanup?.(); slots[i].cleanup = fn(); });
      }
    },
  };
  const context = createContext({
    crypto: webcrypto, Date, Intl,
    sessionStorage: { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k) },
    window: { confirm: message => { confirmations.push(message); return state.confirm; } },
  });
  const module = { exports: {} };
  const compiled = ts.transpileModule(readFileSync(resolve(root, "src/pages/teacher/LineMessaging.tsx"), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const jsx = (type, props) => ({ type, props: props || {} });
  new Script(`(function(module,exports,require){${compiled}\n})`).runInContext(context)(module, module.exports, spec => {
    if (spec === "react") return hooks;
    if (spec === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "fragment" };
    if (spec === "../../lib/lineApi") return { LineApiError: FakeApiError, lineApi: async (path, init = {}) => { calls.push({ path, init }); return api(path, init); } };
    throw new Error(`Unexpected import ${spec}`);
  });
  component = module.exports[componentName];
  const render = () => {
    while (dirty) {
      dirty = false; position = 0;
      tree = component({ classId: "fixture-class", className: "測試班", ...options });
      while (effects.length) effects.shift()();
    }
    return tree;
  };
  const walk = (node, result = []) => {
    if (Array.isArray(node)) { node.forEach(n => walk(n, result)); return result; }
    if (!node || typeof node !== "object") return result;
    if (typeof node.type === "function") return walk(node.type(node.props), result);
    result.push(node); walk(node.props.children, result); return result;
  };
  const text = node => Array.isArray(node) ? node.map(text).join("") : typeof node === "object" && node ? text(node.props?.children) : node == null || typeof node === "boolean" ? "" : String(node);
  const all = () => walk(render());
  const find = (type, label) => all().find(n => n.type === type && (typeof label === "function" ? label(n.props) : text(n.props.children).includes(label)));
  const settle = async () => { for (let i = 0; i < 12; i++) { render(); await Promise.resolve(); } render(); };
  render();
  return { find, all, settle, calls, confirmations, data, state, render, text: () => text(render()), unmount: () => slots.forEach(slot => slot.cleanup?.()) };
}
const quota = { type: "limited", limit: 200, used: 10, remaining: 190, estimatedRecipients: 30, estimatedBroadcastsRemaining: 6, estimateDate: "20261107", estimateWarning: "" };
const getState = (patch = {}) => ({ ok: true, quota: { ...quota, ...patch }, history: [] });
const tests = [];
async function test(name, fn) { await fn(); tests.push(name); console.log(`PASS ${name}`); }

await test("confirmation cancellation sends no message", async () => {
  const ui = harness("LineBroadcast", async () => getState()); await ui.settle();
  ui.find("textarea", p => p.id === "line-broadcast-text").props.onChange({ target: { value: "測試公告" } });
  ui.state.confirm = false;
  await ui.find("button", "發送給所有").props.onClick(); await ui.settle();
  assert.equal(ui.calls.filter(c => c.init.method === "POST").length, 0);
  assert.equal(ui.data.size, 0); ui.unmount();
});
await test("unknown network result locks content and retries the same key", async () => {
  const bodies = [];
  const ui = harness("LineBroadcast", async (_path, init) => {
    if (init.method !== "POST") return getState();
    bodies.push(JSON.parse(init.body));
    if (bodies.length === 1) throw new FakeApiError("network_error", "連線中斷");
    return { ok: true, accepted: true, alreadyAccepted: true };
  }); await ui.settle();
  ui.find("textarea", p => p.id === "line-broadcast-text").props.onChange({ target: { value: "同一則公告" } });
  const send = ui.find("button", "發送給所有").props.onClick;
  send(); send(); await ui.settle();
  assert.equal(bodies.length, 1, "double click cannot create another request");
  assert.equal(ui.find("textarea", p => p.id === "line-broadcast-text").props.disabled, true);
  ui.find("button", "安全重試").props.onClick(); await ui.settle();
  assert.equal(bodies.length, 2);
  assert.deepEqual(bodies[0], bodies[1]);
  assert.equal(ui.find("textarea", p => p.id === "line-broadcast-text").props.value, "");
  assert.equal(ui.data.size, 0); ui.unmount();
});
await test("empty quota or unavailable recipient estimate prevents new sends", async () => {
  for (const patch of [{ remaining: 0 }, { estimatedRecipients: null }, { estimatedRecipients: 0 }, { estimatedRecipients: 300 }, { type: "none" }]) {
    const ui = harness("LineBroadcast", async () => getState(patch)); await ui.settle();
    ui.find("textarea", p => p.id === "line-broadcast-text").props.onChange({ target: { value: "公告" } });
    assert.equal(ui.find("button", "發送給所有").props.disabled, true);
    ui.unmount();
  }
});
await test("quota outage blocks new messages but keeps same-key history retry available", async () => {
  const bodies = [];
  const item = { id: "history-1", idempotencyKey: webcrypto.randomUUID(), text: "原公告", notificationDisabled: false, status: "retryable", estimatedRecipients: 30, quotaRemainingBefore: 190, createdAt: "2026-11-08T04:00:00Z" };
  const ui = harness("LineBroadcast", async (_path, init) => {
    if (init.method !== "POST") return { ok: true, quota: null, quotaError: "LINE 額度暫時無法更新。", history: [item] };
    bodies.push(JSON.parse(init.body));
    return { ok: true, accepted: true };
  }); await ui.settle();
  assert.ok(ui.find("p", "LINE 額度暫時無法更新"));
  ui.find("textarea", p => p.id === "line-broadcast-text").props.onChange({ target: { value: "新公告" } });
  assert.equal(ui.find("button", "發送給所有").props.disabled, true);
  ui.find("button", "帶回核對").props.onClick();
  assert.equal(ui.find("button", "安全重試").props.disabled, false);
  ui.find("button", "安全重試").props.onClick(); await ui.settle();
  assert.equal(bodies.length, 1);
  assert.equal(bodies[0].idempotencyKey, item.idempotencyKey);
  assert.equal(bodies[0].text, item.text);
  ui.unmount();
});
await test("unknown delivery result blocks retry and retains pending content", async () => {
  const ui = harness("LineBroadcast", async (_path, init) => {
    if (init.method !== "POST") return getState();
    throw new FakeApiError("DELIVERY_UNKNOWN", "請先核對", 409, { terminal: true });
  }); await ui.settle();
  ui.find("textarea", p => p.id === "line-broadcast-text").props.onChange({ target: { value: "待核對" } });
  ui.find("button", "發送給所有").props.onClick(); await ui.settle();
  assert.equal(ui.find("button", "安全重試").props.disabled, true);
  assert.equal(ui.find("textarea", p => p.id === "line-broadcast-text").props.value, "待核對");
  assert.equal(ui.data.size, 1); ui.unmount();
});
await test("manual closure waits for server success and failure retains the original pending message", async () => {
  const item = { id: "unknown-1", idempotencyKey: webcrypto.randomUUID(), text: "結果未知的公告", notificationDisabled: false, status: "unknown", estimatedRecipients: 30, quotaRemainingBefore: 190, createdAt: "2026-11-08T04:00:00Z" };
  const bodies = [];
  const ui = harness("LineBroadcast", async (_path, init) => {
    if (init.method !== "POST") return { ...getState(), history: [item] };
    bodies.push(JSON.parse(init.body));
    if (bodies.length === 1) throw new FakeApiError("job_busy", "仍有發送作業進行中", 409);
    item.status = "resolved";
    return { ok: true, resolved: true, jobId: item.id };
  }); await ui.settle();
  ui.find("button", "帶回核對").props.onClick();
  ui.state.confirm = false;
  ui.find("button", "已核對，結案").props.onClick(); await ui.settle();
  assert.equal(bodies.length, 0, "cancelling closure must not call the API");
  ui.state.confirm = true;
  ui.find("button", "已核對，結案").props.onClick(); await ui.settle();
  assert.equal(ui.data.size, 1);
  assert.equal(ui.find("textarea", p => p.id === "line-broadcast-text").props.value, item.text);
  assert.equal(ui.find("textarea", p => p.id === "line-broadcast-text").props.disabled, true);
  assert.equal(ui.find("button", "安全重試").props.disabled, true);
  ui.find("button", "已核對，結案").props.onClick(); await ui.settle();
  assert.equal(bodies.length, 2);
  assert.deepEqual(bodies[0], { intent: "resolve", idempotencyKey: item.idempotencyKey, confirmed: true });
  assert.deepEqual(bodies[0], bodies[1]);
  assert.equal(ui.data.size, 0);
  assert.equal(ui.find("textarea", p => p.id === "line-broadcast-text").props.value, "");
  assert.equal(ui.find("button", "發送給所有").props.disabled, true, "old content must not become an immediate new send");
  assert.ok(ui.find("strong", "人工核對結案"));
  assert.equal(ui.find("button", "帶回核對"), undefined);
  assert.match(ui.confirmations[0], /不代表訊息已送達/);
  ui.unmount();
});
await test("in-flight and retryable jobs cannot be discarded through manual closure", async () => {
  for (const status of ["queued", "sending", "retryable"]) {
    const item = { id: "active-1", idempotencyKey: webcrypto.randomUUID(), text: "待確認公告", notificationDisabled: false, status, estimatedRecipients: 30, quotaRemainingBefore: 190, createdAt: "2026-11-08T04:00:00Z" };
    const ui = harness("LineBroadcast", async () => ({ ...getState(), history: [item] })); await ui.settle();
    ui.find("button", "帶回核對").props.onClick();
    assert.equal(ui.find("button", "已核對，結案"), undefined);
    assert.equal(ui.find("button", "核對後另寫"), undefined);
    ui.unmount();
  }
});
await test("keyword conflict preserves edits and prevents blind overwrite", async () => {
  const bodies = [];
  const ui = harness("LineKeywords", async (_path, init) => {
    if (init.method !== "PUT") return { ok: true, keywords: [], revision: 7 };
    bodies.push(JSON.parse(init.body)); throw new FakeApiError("conflict", "其他人已更新", 409);
  }); await ui.settle();
  ui.find("button", "新增回覆").props.onClick();
  ui.find("input", p => p["aria-label"] === "第 1 組關鍵字").props.onChange({ target: { value: "接送" } });
  ui.find("textarea", p => p["aria-label"] === "第 1 組回覆內容").props.onChange({ target: { value: "四點接送" } });
  ui.find("button", "儲存自訂回覆").props.onClick(); await ui.settle();
  assert.equal(bodies[0].expectedRevision, 7);
  assert.equal(ui.find("button", "儲存自訂回覆").props.disabled, true);
  assert.equal(ui.find("textarea", p => p["aria-label"] === "第 1 組回覆內容").props.value, "四點接送");
  ui.state.confirm = false; ui.find("button", "重新載入").props.onClick(); await ui.settle();
  assert.equal(ui.calls.length, 2); ui.unmount();
});
await test("reserved and normalized duplicate keywords cannot be saved", async () => {
  const ui = harness("LineKeywords", async () => ({ ok: true, keywords: [], revision: 0 })); await ui.settle();
  ui.find("button", "新增回覆").props.onClick();
  const change = value => ui.find("input", p => p["aria-label"] === "第 1 組關鍵字").props.onChange({ target: { value } });
  ui.find("textarea", p => p["aria-label"] === "第 1 組回覆內容").props.onChange({ target: { value: "回覆" } });
  for (const keyword of ["公告", "聯絡簿", "ＨＥＬＰ", "班級布告欄"]) {
    change(keyword); assert.equal(ui.find("button", "儲存自訂回覆").props.disabled, true);
  }
  change("HELLO");
  ui.find("button", "新增回覆").props.onClick();
  ui.find("input", p => p["aria-label"] === "第 2 組關鍵字").props.onChange({ target: { value: "hello" } });
  ui.find("textarea", p => p["aria-label"] === "第 2 組回覆內容").props.onChange({ target: { value: "第二個回覆" } });
  assert.equal(ui.find("button", "儲存自訂回覆").props.disabled, true); ui.unmount();
});
console.log(`LINE messaging UI: ${tests.length} runtime checks passed.`);
