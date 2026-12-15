// Offline stateful API tests. VM receives synthetic credentials and a fake fetch only.
import assert from "node:assert/strict";
import { createHash, createHmac, webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { createContext, Script } from "node:vm";
import ts from "typescript";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ID = "00000000-0000-4000-8000-000000000001", USER = "00000000-0000-4000-8000-000000000002";
const KEY = "00000000-0000-4000-8000-000000000003", JOB = "00000000-0000-4000-8000-000000000004";
const LEASE = "00000000-0000-4000-8000-000000000005", RETRY = "00000000-0000-4000-8000-000000000006";
const RULE = "00000000-0000-4000-8000-000000000007", BOT = `U${"1".repeat(32)}`;
const DB = "https://synthetic.invalid", SECRET = "synthetic-secret-keep-private", TOKEN = "synthetic-token-keep-private";
const SERVICE = "synthetic-service-keep-private", AUTH = "synthetic-auth-session-token";
const MESSAGE = "星期五請帶圖畫紙。";
const hash = value => createHash("sha256").update(value).digest("hex");
const asJson = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", ...headers } });
const compiled = new Map();

function sandbox(options = {}) {
  const calls = [], logs = [], timers = [], events = new Map();
  let savedJob = options.existing ? { ...jobFixture(), ...options.existing } : null;
  let revision = options.revision ?? 0;
  let rules = options.rules ?? [];
  let sendCount = 0, finishCount = 0, quotaCount = 0;
  const fetch = async (input, init = {}) => {
    const url = String(input), path = new URL(url).pathname;
    const body = init.body ? JSON.parse(String(init.body)) : null;
    const call = { url, init, body }; calls.push(call);
    assert.equal(init.redirect, "manual", "credentials never follow redirects");
    assert.ok(init.signal, "all upstream requests have an abort deadline");
    if (options.intercept) {
      const intercepted = await options.intercept(call, { sendCount, finishCount, quotaCount });
      if (intercepted !== undefined) return intercepted;
    }
    if (url === `${DB}/auth/v1/user`) return options.authStatus ? asJson({ error: SECRET }, options.authStatus) : asJson({ id: USER });
    if (path === "/rest/v1/classes") {
      if (url.includes("teacher_id=")) assert.ok(url.includes(`teacher_id=eq.${USER}`));
      return asJson(options.notOwner ? [] : [{ id: ID, name: "測試班", archived_at: options.archived ? "2026-01-01" : null }]);
    }
    if (path === "/rest/v1/line_channels") return asJson(options.noChannel ? [] : [{ channel_token: TOKEN, channel_secret: SECRET }]);
    if (path === "/v2/bot/info") return asJson({ userId: options.bot ?? BOT });
    if (path === "/v2/bot/message/quota") { quotaCount++; return asJson(options.quota ?? { type: "limited", value: 200 }); }
    if (path === "/v2/bot/message/quota/consumption") return asJson({ totalUsage: options.used ?? 10 });
    if (path === "/v2/bot/insight/followers") return asJson(options.audience ?? { status: "ready", followers: 35, blocks: 5, targetedReaches: 12 });
    if (path === "/v2/bot/message/validate/broadcast") return asJson({}, options.validationStatus ?? 200);
    if (path === "/v2/bot/message/broadcast") { sendCount++; return asJson({}, options.sendStatus ?? 200, options.sendHeaders ?? { "x-line-request-id": "request-test" }); }
    if (path === "/rest/v1/line_broadcast_jobs") {
      assert.ok(url.includes(`class_id=eq.${ID}`));
      return asJson(savedJob ? [savedJob] : []);
    }
    if (path === "/rest/v1/rpc/line_find_broadcast_job") {
      assert.equal(body.p_class_id, ID); assert.equal(body.p_idempotency_key, KEY);
      return asJson(savedJob);
    }
    if (path === "/rest/v1/rpc/line_resolve_broadcast_job") {
      assert.equal(body.p_class_id, ID); assert.equal(body.p_actor_id, USER); assert.equal(body.p_job_id, JOB);
      if (options.resolveBusy || !savedJob || !["unknown", "expired", "resolved"].includes(savedJob.status)) return asJson({ ok: false, code: "LINE_RESOLVE_NOT_ALLOWED" });
      savedJob.status = "resolved"; savedJob.resolved_at ??= new Date().toISOString(); return asJson({ ok: true, status: "resolved" });
    }
    if (path === "/rest/v1/rpc/line_verify_bot_identity") return asJson({ ok: !options.identityConflict });
    if (path === "/rest/v1/rpc/line_enqueue_broadcast_job") {
      assert.equal(body.p_created_by, USER);
      if (options.enqueueBusy) return asJson({ ok: false, code: "LINE_BROADCAST_IN_PROGRESS", jobId: JOB });
      savedJob = { ...jobFixture(), idempotency_key: body.p_idempotency_key, content_fingerprint: body.p_content_fingerprint,
        message_text: body.p_message_text, notification_disabled: body.p_notification_disabled, status: "queued", attempt_count: 0 };
      return asJson({ ok: true, jobId: JOB });
    }
    if (path === "/rest/v1/rpc/line_claim_broadcast_job") {
      if (options.claim) return asJson(options.claim);
      if (savedJob.status === "accepted") return asJson({ ok: true, action: "accepted" });
      savedJob.attempt_count++;
      return asJson({ ok: true, action: "claimed", jobId: JOB, botUserId: BOT, messageText: savedJob.message_text,
        notificationDisabled: savedJob.notification_disabled, lineRetryKey: RETRY, leaseToken: LEASE, attemptCount: savedJob.attempt_count, retryKeyExpiresAt: new Date(Date.now() + 3600000).toISOString() });
    }
    if (path === "/rest/v1/rpc/line_finish_broadcast_job") {
      finishCount++;
      if (options.finishFail) return asJson({ ok: false });
      savedJob.status = body.p_status;
      return asJson({ ok: true });
    }
    if (path === "/rest/v1/line_keyword_sets") return asJson([{ revision }]);
    if (path === "/rest/v1/line_keyword_replies") {
      if (url.includes("normalized_keyword=")) {
        const normalized = new URL(url).searchParams.get("normalized_keyword").slice(3);
        return asJson(rules.filter(r => r.normalized_keyword === normalized && r.is_enabled));
      }
      return asJson(rules);
    }
    if (path === "/rest/v1/rpc/line_save_keyword_replies") {
      if (options.keywordConflict || body.p_expected_revision !== revision) return asJson({ ok: false, code: "LINE_KEYWORD_CONFLICT", revision });
      rules = body.p_replies; revision++; return asJson({ ok: true, revision });
    }
    if (path === "/rest/v1/rpc/line_claim_webhook_event") {
      const previous = events.get(body.p_event_id);
      if (previous === "processed") return asJson({ ok: false, code: "LINE_EVENT_PROCESSED" });
      if (options.eventBusy) return asJson({ ok: false, code: "LINE_EVENT_BUSY" });
      events.set(body.p_event_id, "claimed"); return asJson({ ok: true, leaseToken: LEASE });
    }
    if (path === "/rest/v1/rpc/line_finish_webhook_event") {
      if (events.get(body.p_event_id) !== "processed") events.set(body.p_event_id, body.p_processed ? "processed" : "pending");
      return asJson({ ok: true });
    }
    if (path === "/rest/v1/announcements") return asJson([{ title: "今天共同作業", body: "畫一片葉子", pinned: true }]);
    if (path === "/v2/bot/message/reply") return asJson({});
    throw new Error(`unexpected synthetic path ${path}`);
  };
  const context = createContext({ process: { env: { SUPABASE_URL: DB, SUPABASE_SERVICE_ROLE_KEY: SERVICE } },
    Request, Response, Headers, URL, AbortController, TextEncoder, TextDecoder, crypto: webcrypto,
    btoa: value => Buffer.from(value, "binary").toString("base64"),
    setTimeout: (callback, ms) => { timers.push(ms); return setTimeout(callback, Math.min(ms, 40)); }, clearTimeout,
    console: Object.fromEntries(["info", "warn", "error", "log"].map(level => [level, (...args) => logs.push(args)])), fetch });
  const loaded = new Map();
  function load(file) {
    if (loaded.has(file)) return loaded.get(file);
    if (!compiled.has(file)) {
      compiled.set(file, ts.transpileModule(readFileSync(resolve(root, file), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText);
    }
    const module = { exports: {} }; loaded.set(file, module.exports);
    const execute = new Script(`(function(module,exports,require){${compiled.get(file)}\n})`, { filename: file }).runInContext(context);
    execute(module, module.exports, specifier => {
      assert.ok(specifier.startsWith("."), "only local helpers are allowed");
      const dependency = posix.normalize(posix.join(posix.dirname(file), specifier)).replace(/\.js$/, ".ts");
      assert.ok(dependency.startsWith("server/line/"), "no filesystem/environment module imports");
      return load(dependency);
    });
    return module.exports;
  }
  return { calls, logs, timers, events, broadcast: load("api/line/broadcast.ts"), keywords: load("api/line/keywords.ts"), webhook: load("api/line/webhook.ts"),
    job: () => savedJob,
    sent: () => calls.filter(c => new URL(c.url).pathname === "/v2/bot/message/broadcast"),
    replies: () => calls.filter(c => new URL(c.url).pathname === "/v2/bot/message/reply"),
  };
}

function jobFixture() {
  return { id: JOB, idempotency_key: KEY, content_fingerprint: hash(`${MESSAGE}\u00000`), bot_user_id: BOT, message_text: MESSAGE,
    notification_disabled: false, status: "retryable", estimated_recipient_count: 30, quota_limit: 200,
    quota_usage_before: 10, quota_remaining_before: 190, line_request_id: null, accepted_request_id: null,
    last_http_status: null, accepted_at: null, resolved_at: null, attempt_count: 1, created_at: new Date().toISOString() };
}
function requestFor(endpoint, method = "GET", body, overrides = {}) {
  return new Request(`https://app.invalid/api/line/${endpoint}?c=${ID}`, { method,
    headers: { Authorization: `Bearer ${AUTH}`, "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}), ...overrides });
}
const sendBody = (changes = {}) => ({ intent: "send", text: MESSAGE, notificationDisabled: false, idempotencyKey: KEY, ...changes });
const ruleBody = (changes = {}) => ({ id: RULE, keyword: " 上課時間 ", replyText: "每週五下午兩點", enabled: true, ...changes });
function webhookRequest(events, signed = true) {
  const body = JSON.stringify({ events });
  return new Request(`https://app.invalid/api/line/webhook?c=${ID}`, { method: "POST", body,
    headers: { "x-line-signature": signed ? createHmac("sha256", SECRET).update(body).digest("base64") : "invalid" } });
}
const event = (id = "event-1", text = "上課時間", source = "user") => ({ type: "message", webhookEventId: id, source: { type: source }, replyToken: `reply-${id}`, message: { type: "text", text } });
async function response(api, req) { const result = await api.handler(req); return { status: result.status, data: await result.json(), headers: result.headers }; }
function noLeaks(data, instance) {
  const output = JSON.stringify([data, instance.logs]);
  for (const privateText of [SECRET, TOKEN, SERVICE, AUTH]) assert.ok(!output.includes(privateText));
}
const results = [];
async function test(name, run) {
  try { await run(); results.push(true); console.log(`PASS ${name}`); }
  catch (error) { results.push(false); console.error(`FAIL ${name}: ${error.stack}`); }
}

await test("missing auth is rejected without network", async () => {
  const s = sandbox(), r = await response(s.broadcast, requestFor("broadcast", "GET", null, { headers: {} }));
  assert.equal(r.status, 401); assert.equal(s.calls.length, 0);
});
for (const [name, options, status] of [["nonowner", { notOwner: true }, 403], ["archived class", { archived: true }, 409], ["expired session", { authStatus: 401 }, 401], ["missing channel", { noChannel: true }, 409]]) {
  await test(`${name} cannot broadcast or see rules`, async () => {
    for (const endpoint of ["broadcast", "keywords"]) {
      const s = sandbox(options), r = await response(s[endpoint], requestFor(endpoint));
      assert.equal(r.status, status); assert.equal(s.sent().length, 0); noLeaks(r.data, s);
    }
  });
}
await test("GET quota/history is readonly, correctly estimates audience, and hides credentials", async () => {
  const s = sandbox({ existing: { status: "accepted" } }), r = await response(s.broadcast, requestFor("broadcast"));
  assert.equal(r.status, 200); assert.equal(r.data.quota.estimatedRecipients, 30); assert.equal(r.data.quota.estimatedBroadcastsRemaining, 6);
  assert.equal(r.data.history[0].idempotencyKey, KEY); assert.equal(r.headers.get("cache-control"), "no-store");
  assert.ok(!s.calls.some(c => c.init.method === "POST")); noLeaks(r.data, s);
});
await test("quota outage does not hide existing history", async () => {
  const s = sandbox({ existing: { status: "retryable" }, intercept: ({ url }) => url.endsWith("/message/quota") ? asJson({}, 503) : undefined });
  const r = await response(s.broadcast, requestFor("broadcast"));
  assert.equal(r.status, 200); assert.equal(r.data.quota, null); assert.equal(r.data.history[0].id, JOB); assert.ok(r.data.quotaError);
});
for (const [name, options, code] of [
  ["unbounded quota", { quota: { type: "none" } }, "quota_unbounded"],
  ["exhausted quota", { used: 200 }, "quota_exhausted"],
  ["insufficient quota", { used: 180 }, "quota_insufficient"],
  ["unready audience", { audience: { status: "unready" } }, "audience_unavailable"],
  ["missing blocks", { audience: { status: "ready", followers: 35 } }, "audience_unavailable"],
  ["zero audience", { audience: { status: "ready", followers: 5, blocks: 5 } }, "audience_unavailable"],
  ["cross-class bot", { identityConflict: true }, "bot_identity_conflict"],
]) {
  await test(`${name} fails before sending`, async () => {
    const s = sandbox(options), r = await response(s.broadcast, requestFor("broadcast", "POST", sendBody()));
    assert.equal(r.data.code, code); assert.equal(s.sent().length, 0); assert.ok(!s.calls.some(c => c.url.includes("line_enqueue_broadcast_job")));
  });
}
await test("new broadcast uses an immutable database retry key and original content", async () => {
  const s = sandbox(), r = await response(s.broadcast, requestFor("broadcast", "POST", sendBody()));
  assert.equal(r.status, 200); assert.equal(r.data.accepted, true); assert.equal(s.sent().length, 1);
  assert.equal(s.sent()[0].init.headers["X-Line-Retry-Key"], RETRY); assert.equal(s.sent()[0].body.messages[0].text, MESSAGE);
  assert.equal(s.job().status, "accepted"); noLeaks(r.data, s);
});
await test("retry succeeds even when quota is now consumed and never creates a new job", async () => {
  const s = sandbox({ existing: {}, used: 200, sendStatus: 409, sendHeaders: { "x-line-accepted-request-id": "original-request" } });
  const r = await response(s.broadcast, requestFor("broadcast", "POST", sendBody()));
  assert.equal(r.data.alreadyAccepted, true); assert.equal(s.sent().length, 1);
  assert.ok(!s.calls.some(c => c.url.includes("/message/quota") || c.url.includes("line_enqueue_broadcast_job")));
});
await test("a bare 409 is not falsely acknowledged as accepted", async () => {
  const s = sandbox({ sendStatus: 409, sendHeaders: {} }), r = await response(s.broadcast, requestFor("broadcast", "POST", sendBody()));
  assert.equal(r.data.code, "result_unknown"); assert.equal(s.job().status, "unknown");
});
await test("a first attempt rejection is failed but a retry rejection preserves prior uncertainty", async () => {
  for (const status of [400, 401, 403]) {
    const first = sandbox({ sendStatus: status });
    assert.equal((await response(first.broadcast, requestFor("broadcast", "POST", sendBody()))).data.code, "send_rejected");
    assert.equal(first.job().status, "failed");
    const retried = sandbox({ existing: {}, sendStatus: status });
    assert.equal((await response(retried.broadcast, requestFor("broadcast", "POST", sendBody()))).data.code, "result_unknown");
    assert.equal(retried.job().status, "unknown");
  }
});
await test("credentials changing during a retry preserves uncertain prior acceptance", async () => {
  let channelReads = 0;
  const s = sandbox({ existing: {}, intercept: ({ url }) => {
    if (url.includes("/line_channels") && ++channelReads === 2) return asJson([{ channel_token: "synthetic-replacement" }]);
  } });
  const r = await response(s.broadcast, requestFor("broadcast", "POST", sendBody()));
  assert.equal(r.data.code, "result_unknown"); assert.equal(s.job().status, "unknown"); assert.equal(s.sent().length, 0);
});
for (const status of [429, 500, 503]) await test(`LINE ${status} keeps the same retryable job`, async () => {
  const s = sandbox({ sendStatus: status }), r = await response(s.broadcast, requestFor("broadcast", "POST", sendBody()));
  assert.equal(r.data.retryable, true); assert.equal(s.job().status, "retryable"); assert.equal(s.sent().length, 1);
});
await test("transport timeout is bounded and keeps the job retryable", async () => {
  const s = sandbox({ intercept: ({ url }) => url.endsWith("/message/broadcast") ? new Promise(() => {}) : undefined });
  const r = await response(s.broadcast, requestFor("broadcast", "POST", sendBody()));
  assert.equal(r.data.retryable, true); assert.equal(s.job().status, "retryable"); assert.ok(s.timers.includes(8000));
});
await test("failed receipt persistence retains safe retry rather than claiming delivery", async () => {
  const s = sandbox({ finishFail: true }), r = await response(s.broadcast, requestFor("broadcast", "POST", sendBody()));
  assert.equal(r.data.code, "record_pending"); assert.equal(r.data.retryable, true); assert.equal(r.data.accepted, undefined);
});
await test("same key with modified text is rejected before any LINE call", async () => {
  const s = sandbox({ existing: {} }), r = await response(s.broadcast, requestFor("broadcast", "POST", sendBody({ text: "另一段" })));
  assert.equal(r.data.code, "idempotency_conflict"); assert.ok(!s.calls.some(c => c.url.startsWith("https://api.line.me")));
});
await test("deduplicated alias key resolves to original accepted job after the content window", async () => {
  const s = sandbox({ existing: { idempotency_key: RULE, status: "accepted", created_at: new Date(Date.now() - 86400000).toISOString() } });
  const r = await response(s.broadcast, requestFor("broadcast", "POST", sendBody()));
  assert.equal(r.data.alreadyAccepted, true); assert.equal(s.sent().length, 0); assert.equal(r.data.jobId, JOB);
  assert.ok(!s.calls.some(c => c.url.includes("line_enqueue_broadcast_job")));
});
for (const status of ["unknown", "expired", "failed", "accepted", "resolved"]) await test(`${status} existing job is never resent`, async () => {
  const s = sandbox({ existing: { status } }), r = await response(s.broadcast, requestFor("broadcast", "POST", sendBody()));
  assert.equal(s.sent().length, 0); assert.equal(r.data.accepted === true, status === "accepted");
  if (status === "expired") assert.equal(r.data.code, "job_expired");
});
await test("manual review requires explicit confirmation and never contacts LINE", async () => {
  const s = sandbox({ existing: { status: "unknown" } });
  const missing = await response(s.broadcast, requestFor("broadcast", "POST", { intent: "resolve", idempotencyKey: KEY }));
  assert.equal(missing.status, 400); assert.equal(s.job().status, "unknown");
  const resolved = await response(s.broadcast, requestFor("broadcast", "POST", { intent: "resolve", idempotencyKey: KEY, confirmed: true }));
  assert.equal(resolved.data.resolved, true); assert.equal(resolved.data.accepted, undefined); assert.equal(s.job().status, "resolved");
  assert.ok(!s.calls.some(c => c.url.startsWith("https://api.line.me")));
});
await test("repeated manual review is idempotent, and disconnected credentials do not block owner review", async () => {
  const s = sandbox({ existing: { status: "expired" }, noChannel: true });
  const body = { intent: "resolve", idempotencyKey: KEY, confirmed: true };
  assert.equal((await response(s.broadcast, requestFor("broadcast", "POST", body))).data.resolved, true);
  assert.equal((await response(s.broadcast, requestFor("broadcast", "POST", body))).data.resolved, true);
  assert.ok(!s.calls.some(c => c.url.includes("line_channels")));
});
for (const status of ["sending", "retryable", "accepted", "failed"]) await test(`manual review cannot release ${status} job`, async () => {
  const s = sandbox({ existing: { status } }), r = await response(s.broadcast, requestFor("broadcast", "POST", { intent: "resolve", idempotencyKey: KEY, confirmed: true }));
  assert.equal(r.status, 409); assert.equal(s.job().status, status); assert.equal(s.sent().length, 0);
});
await test("manual review rejects a nonowner and respects a live lease", async () => {
  const body = { intent: "resolve", idempotencyKey: KEY, confirmed: true };
  const stranger = sandbox({ existing: { status: "unknown" }, notOwner: true });
  assert.equal((await response(stranger.broadcast, requestFor("broadcast", "POST", body))).status, 403);
  assert.ok(!stranger.calls.some(c => c.url.includes("line_resolve_broadcast_job")));
  const busy = sandbox({ existing: { status: "unknown" }, resolveBusy: true });
  assert.equal((await response(busy.broadcast, requestFor("broadcast", "POST", body))).status, 409); assert.equal(busy.job().status, "unknown");
});
await test("old job cannot migrate to a different official account", async () => {
  const s = sandbox({ existing: {}, bot: `U${"2".repeat(32)}` }), r = await response(s.broadcast, requestFor("broadcast", "POST", sendBody()));
  assert.equal(r.data.code, "bot_changed"); assert.equal(s.sent().length, 0);
});
await test("busy claim never sends", async () => {
  const s = sandbox({ existing: {}, claim: { action: "busy" } }), r = await response(s.broadcast, requestFor("broadcast", "POST", sendBody()));
  assert.equal(r.data.retryable, true); assert.equal(s.sent().length, 0);
});
await test("concurrent manual resolution is returned as resolved rather than a new draft", async () => {
  const s = sandbox({ existing: {}, claim: { action: "terminal", status: "resolved" } });
  const r = await response(s.broadcast, requestFor("broadcast", "POST", sendBody()));
  assert.equal(r.data.code, "job_resolved"); assert.equal(s.sent().length, 0);
});
await test("a claim too close to expiry never sends", async () => {
  const s = sandbox({ existing: {}, claim: { action: "claimed", leaseToken: LEASE, lineRetryKey: RETRY, botUserId: BOT, messageText: MESSAGE, notificationDisabled: false, retryKeyExpiresAt: new Date(Date.now() + 2000).toISOString() } });
  const r = await response(s.broadcast, requestFor("broadcast", "POST", sendBody()));
  assert.equal(r.data.code, "result_unknown"); assert.equal(s.sent().length, 0);
});
await test("redirects are rejected and upstream error text never leaks", async () => {
  const s = sandbox({ intercept: ({ url }) => url.endsWith("/auth/v1/user") ? new Response(SECRET, { status: 302, headers: { location: "https://evil.invalid" } }) : undefined });
  const r = await response(s.broadcast, requestFor("broadcast"));
  assert.equal(r.status, 502); assert.equal(s.calls.length, 1); noLeaks(r.data, s);
});
await test("keywords save normalizes NFKC and returns current revision", async () => {
  const s = sandbox(), r = await response(s.keywords, requestFor("keywords", "PUT", { expectedRevision: 0, keywords: [ruleBody({ keyword: " ＡＢＣ " })] }));
  assert.equal(r.status, 200); assert.equal(r.data.revision, 1);
  const saved = s.calls.find(c => c.url.includes("line_save_keyword_replies")).body;
  assert.equal(saved.p_replies[0].normalized_keyword, "abc"); assert.equal(r.data.keywords[0].replyText, "每週五下午兩點");
});
for (const keyword of ["公告", "看公告", "班級布告欄", "今日聯絡簿", "聯絡簿", "說明", "ＨＥＬＰ"]) await test(`reserved keyword ${keyword} is rejected`, async () => {
  const s = sandbox(), r = await response(s.keywords, requestFor("keywords", "PUT", { expectedRevision: 0, keywords: [ruleBody({ keyword })] }));
  assert.equal(r.status, 400); assert.ok(!s.calls.some(c => c.url.includes("line_save_keyword_replies")));
});
await test("normalized duplicate keywords are rejected", async () => {
  const s = sandbox(), r = await response(s.keywords, requestFor("keywords", "PUT", { expectedRevision: 0, keywords: [ruleBody({ keyword: "ABC" }), ruleBody({ id: KEY, keyword: "ａｂｃ" })] }));
  assert.equal(r.data.code, "keyword_duplicate");
});
await test("stale editor revision returns a real conflict", async () => {
  const s = sandbox({ keywordConflict: true }), r = await response(s.keywords, requestFor("keywords", "PUT", { expectedRevision: 0, keywords: [ruleBody()] }));
  assert.equal(r.status, 409); assert.equal(r.data.code, "revision_conflict");
});
const customRules = [{ id: RULE, keyword: "ABC", normalized_keyword: "abc", reply_text: "自訂回覆內容", is_enabled: true }];
await test("signed one-to-one custom reply matches fullwidth/case normalization and deduplicates", async () => {
  const s = sandbox({ rules: customRules }), events = [event("same", " ＡｂＣ ")];
  assert.equal((await s.webhook.handler(webhookRequest(events))).status, 200);
  assert.equal((await s.webhook.handler(webhookRequest(events))).status, 200);
  assert.equal(s.replies().length, 1); assert.equal(s.replies()[0].body.messages[0].text, "自訂回覆內容");
});
await test("disabled rule falls back to help", async () => {
  const s = sandbox({ rules: customRules.map(r => ({ ...r, is_enabled: false })) });
  assert.equal((await s.webhook.handler(webhookRequest([event("off", "abc")]))).status, 200);
  assert.ok(s.replies()[0].body.messages[0].text.includes("今日聯絡簿"));
});
for (const source of ["group", "room"]) await test(`${source} messages never invoke commands or custom replies`, async () => {
  const s = sandbox({ rules: customRules });
  assert.equal((await s.webhook.handler(webhookRequest([event("group", "公告", source)]))).status, 200);
  assert.equal(s.calls.length, 1); assert.equal(s.replies().length, 0);
});
await test("standby messages and follows never claim events, read commands, or reply", async () => {
  const s = sandbox({ rules: customRules });
  const batch = [{ ...event("standby-custom", "abc"), mode: "standby" },
    { ...event("standby-board", "公告"), mode: "standby" },
    { ...event("standby-follow"), type: "follow", mode: "standby" }];
  assert.equal((await s.webhook.handler(webhookRequest(batch))).status, 200);
  assert.equal(s.calls.length, 1); assert.equal(s.events.size, 0); assert.equal(s.replies().length, 0);
});
await test("mixed standby and active events handle only the active event", async () => {
  const s = sandbox({ rules: customRules });
  const batch = [{ ...event("standby", "abc"), mode: "standby" }, { ...event("active", "abc"), mode: "active" }];
  assert.equal((await s.webhook.handler(webhookRequest(batch))).status, 200);
  assert.deepEqual(s.replies().map(c => c.body.replyToken), ["reply-active"]);
  assert.equal(s.events.size, 1); assert.equal(s.calls.filter(c => c.url.includes("line_keyword_replies")).length, 1);
});
await test("archived class sends no follow or custom response", async () => {
  const s = sandbox({ archived: true });
  assert.equal((await s.webhook.handler(webhookRequest([event()]))).status, 200);
  assert.equal(s.replies().length, 0); assert.ok(!s.calls.some(c => c.url.includes("line_claim_webhook_event")));
});
await test("bad signatures never reach rules or event claims", async () => {
  const s = sandbox(); assert.equal((await s.webhook.handler(webhookRequest([event()], false))).status, 401); assert.equal(s.calls.length, 1);
});
await test("fixed journal and announcement commands retain priority", async () => {
  const s = sandbox(); assert.equal((await s.webhook.handler(webhookRequest([event("journal", "今日聯絡簿"), event("board", "公告")]))).status, 200);
  assert.equal(s.replies().length, 2); assert.ok(!s.calls.some(c => c.url.includes("line_keyword_replies")));
  assert.ok(s.calls.some(c => c.url.includes("content_date=eq.")));
});
await test("busy webhook lease requests redelivery without replying", async () => {
  const s = sandbox({ eventBusy: true }); assert.equal((await s.webhook.handler(webhookRequest([event()]))).status, 502); assert.equal(s.replies().length, 0);
});
await test("mixed batch retries only failed events and does not repeat successful replies", async () => {
  let failOnce = true;
  const s = sandbox({ intercept: ({ url, body }) => {
    if (url.endsWith("/message/reply") && body.replyToken === "reply-b" && failOnce) { failOnce = false; return asJson({}, 500); }
  } });
  const batch = [event("a", "help"), event("b", "help"), event("c", "help")];
  assert.equal((await s.webhook.handler(webhookRequest(batch))).status, 502);
  assert.equal((await s.webhook.handler(webhookRequest(batch))).status, 200);
  assert.deepEqual(s.replies().map(c => c.body.replyToken), ["reply-a", "reply-b", "reply-c", "reply-b"]);
});
const passed = results.filter(Boolean).length;
console.log(`\nLINE features offline smoke: ${passed}/${results.length} passed; no real credentials, network or messages.`);
if (passed !== results.length) process.exitCode = 1;
