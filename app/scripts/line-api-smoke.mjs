// Offline only: API modules run in an isolated VM with synthetic environment,
// fetch responses and credentials. No .env file or real network is accessed.
import assert from "node:assert/strict";
import { createHmac, webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createContext, Script } from "node:vm";
import ts from "typescript";

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CLASS_ID = "00000000-0000-4000-8000-000000000001";
const SECRET = "synthetic-smoke-channel-secret-not-a-real-credential";
const TOKEN = "synthetic-smoke-channel-token-not-a-real-credential";
const DB_KEY = "synthetic-smoke-service-key-not-a-real-credential";
const REPLY_TOKEN = "synthetic-smoke-reply-token";
const DATABASE_URL = "https://database.invalid";
const ENV = { SUPABASE_URL: DATABASE_URL, SUPABASE_SERVICE_ROLE_KEY: DB_KEY };
const channel = { channel_secret: SECRET, channel_token: TOKEN };
const bot = {
  displayName: "離線測試官方帳號",
  basicId: "@offline-test",
  pictureUrl: "https://images.invalid/bot.png",
};
const compiled = new Map();
const results = [];

function compile(relativePath) {
  if (compiled.has(relativePath)) return compiled.get(relativePath);
  const path = resolve(appRoot, relativePath);
  const result = ts.transpileModule(readFileSync(path, "utf8"), {
    fileName: path,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  assert.equal(
    result.diagnostics?.filter(
      (item) => item.category === ts.DiagnosticCategory.Error,
    ).length ?? 0,
    0,
    "API TypeScript transpiles",
  );
  compiled.set(relativePath, result.outputText);
  return result.outputText;
}

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function never() {
  return new Promise(() => {});
}

function stalledBody() {
  return { ok: true, status: 200, text: never };
}

function sandbox(steps = [], env = ENV) {
  const pending = [...steps];
  const calls = [];
  const logs = [];
  const timerBudgets = [];
  const context = createContext({
    // Never expose the host process or host fetch to the module under test.
    process: { env: { ...env } },
    Request,
    Response,
    Headers,
    URL,
    AbortController,
    TextEncoder,
    crypto: webcrypto,
    btoa: (value) => Buffer.from(value, "binary").toString("base64"),
    setTimeout: (callback, milliseconds) => {
      timerBudgets.push(milliseconds);
      return setTimeout(callback, Math.min(milliseconds, 25));
    },
    clearTimeout,
    console: Object.fromEntries(
      ["info", "warn", "error", "log", "debug"].map((level) => [
        level,
        (...args) => logs.push({ level, args }),
      ]),
    ),
    fetch: async (url, init) => {
      // New controls have their own full stateful tests in line-features-smoke.mjs.
      // Keep this legacy upstream suite focused on its ordered auth/reply fixtures.
      if (url.includes("select=id,archived_at&limit=1")) return json([{ id: CLASS_ID, archived_at: null }]);
      if (url.includes("rpc/line_claim_webhook_event")) return json({ ok: true, leaseToken: "00000000-0000-4000-8000-000000000099" });
      if (url.includes("rpc/line_finish_webhook_event")) return json({ ok: true });
      if (url.includes("line_keyword_replies?")) return json([]);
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
    const execute = new Script(
      `(function(module, exports, require) {\n${compile(relativePath)}\n})`,
      { filename: relativePath },
    ).runInContext(context);
    execute(module, module.exports, (specifier) => {
      assert.equal(
        specifier,
        "../../server/line/upstream.js",
        "only known local helper can be imported",
      );
      return load("server/line/upstream.ts");
    });
    cache.set(relativePath, module.exports);
    return module.exports;
  }
  return {
    calls,
    logs,
    timerBudgets,
    info: load("api/line/info.ts"),
    webhook: load("api/line/webhook.ts"),
    upstream: load("server/line/upstream.ts"),
    finished() {
      assert.equal(pending.length, 0, "all expected offline fetches were used");
    },
  };
}

function infoRequest(query = `?c=${CLASS_ID}`, method = "GET") {
  return new Request(`https://application.invalid/api/line/info${query}`, {
    method,
  });
}

function signature(body, secret = SECRET) {
  return createHmac("sha256", secret).update(body).digest("base64");
}

function webhookRequest(
  body = JSON.stringify({ events: [] }),
  signed = true,
  query = `?c=${CLASS_ID}`,
) {
  try {
    const parsed = JSON.parse(body);
    if (Array.isArray(parsed.events) && parsed.events.length) {
      parsed.events = parsed.events.map(event => event && typeof event === "object" ? { source: { type: "user" }, ...event } : event);
      body = JSON.stringify(parsed);
    }
  } catch { /* Preserve intentionally malformed fixtures. */ }
  return new Request(`https://application.invalid/api/line/webhook${query}`, {
    method: "POST",
    body,
    headers: signed
      ? {
          "x-line-signature":
            typeof signed === "string" ? signed : signature(body),
        }
      : {},
  });
}

function safeLogs(instance) {
  const serialized = JSON.stringify(instance.logs);
  for (const forbidden of [
    SECRET,
    TOKEN,
    DB_KEY,
    CLASS_ID,
    REPLY_TOKEN,
    DATABASE_URL,
    "api.line.me",
    "private-upstream-body",
    "private-error-message",
    "private-announcement",
  ]) {
    assert.ok(
      !serialized.includes(forbidden),
      "diagnostic logs omit credentials, IDs, URLs and content",
    );
  }
  for (const entry of instance.logs) {
    assert.equal(
      entry.level,
      "info",
      "upstream logging is a fixed structured info event",
    );
    assert.equal(entry.args.length, 1);
    const event = JSON.parse(entry.args[0]);
    assert.equal(event.event, "line_upstream");
    assert.ok(["database", "bot_info", "reply"].includes(event.stage));
    assert.ok(Number.isFinite(event.duration_ms));
    assert.ok(
      Object.keys(event).every((key) =>
        ["event", "stage", "duration_ms", "status", "code"].includes(key),
      ),
      "only approved metadata fields are logged",
    );
  }
}

async function inspectInfo(
  instance,
  expectedStatus,
  expectedCode,
  expectedStage,
) {
  const response = await instance.info.handler(infoRequest());
  assert.equal(response.status, expectedStatus);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const data = await response.json();
  if (expectedCode) assert.equal(data.code, expectedCode);
  if (expectedStage) assert.equal(data.stage, expectedStage);
  const serialized = JSON.stringify(data);
  for (const forbidden of [
    SECRET,
    TOKEN,
    DB_KEY,
    "private-upstream-body",
    "private-error-message",
  ]) {
    assert.ok(
      !serialized.includes(forbidden),
      "API error/output never includes upstream credential data",
    );
  }
  instance.finished();
  safeLogs(instance);
  return data;
}

async function inspectWebhook(instance, request, status, body) {
  const response = await instance.webhook.handler(request);
  assert.equal(response.status, status);
  const text = await response.text();
  if (body) assert.equal(text, body);
  for (const forbidden of [
    SECRET,
    TOKEN,
    DB_KEY,
    "private-upstream-body",
    "private-error-message",
  ]) {
    assert.ok(!text.includes(forbidden), "webhook error is safe");
  }
  instance.finished();
  safeLogs(instance);
}

async function test(name, run) {
  try {
    await run();
    results.push({ name, ok: true });
    console.log(`PASS ${name}`);
  } catch (error) {
    results.push({ name, ok: false });
    // Assertion messages are fixed test descriptions, not captured API data.
    console.error(`FAIL ${name}: ${String(error.message).split("\n")[0]}`);
  }
}

await test("class UUID validation and invalid info queries never fetch", async () => {
  const instance = sandbox();
  for (const value of [
    null,
    "",
    "not-a-uuid",
    `${CLASS_ID}&select=*`,
    `${CLASS_ID}x`,
  ])
    assert.equal(instance.upstream.validClassId(value), false);
  assert.equal(instance.upstream.validClassId(CLASS_ID.toUpperCase()), true);
  for (const query of ["", "?c=", "?c=bad", `?c=${CLASS_ID}x`])
    assert.equal((await instance.info.handler(infoRequest(query))).status, 400);
  assert.equal(
    (await instance.info.handler(infoRequest(`?c=${CLASS_ID}`, "POST"))).status,
    405,
  );
  assert.equal(instance.calls.length, 0);
});

await test("missing server environment is reported without outbound requests", async () => {
  const instance = sandbox([], {});
  await inspectInfo(instance, 503, "server_env_missing");
  await inspectWebhook(instance, webhookRequest(), 503, "server env missing");
  assert.equal(instance.calls.length, 0);
});

await test("empty channel database returns not_connected", async () => {
  const instance = sandbox([json([])]);
  assert.equal((await inspectInfo(instance, 200, "not_connected")).ok, false);
  assert.equal(instance.calls.length, 1);
});

await test("info rejects non-array database JSON instead of calling it disconnected", async () => {
  for (const value of [null, {}, "unexpected result", 42]) {
    await inspectInfo(
      sandbox([json(value)]),
      502,
      "upstream_invalid_json",
      "database",
    );
  }
});

await test("info rejects a non-string stored token before any LINE request", async () => {
  const instance = sandbox([json([{ channel_token: { invalid: true } }])]);
  await inspectInfo(instance, 502, "upstream_invalid_json", "database");
  assert.equal(instance.calls.length, 1);
});

await test("Vercel Web Standard exports retain the tested Request handler", async () => {
  const instance = sandbox();
  assert.equal(instance.info.default.fetch, instance.info.handler);
  assert.equal(instance.webhook.default.fetch, instance.webhook.handler);
});

await test("info success returns only public bot fields and no-store", async () => {
  const instance = sandbox([
    json([channel]),
    json({ ...bot, channel_token: TOKEN, extra: "discarded" }),
  ]);
  assert.deepEqual(await inspectInfo(instance, 200), { ok: true, ...bot });
  assert.equal(
    instance.calls[0].init.headers.Authorization,
    `Bearer ${DB_KEY}`,
  );
  assert.equal(instance.calls[1].init.headers.Authorization, `Bearer ${TOKEN}`);
  assert.deepEqual(instance.timerBudgets, [6000, 8000]);
  assert.ok(
    instance.calls.every(
      (call) => call.init.redirect === "manual" && call.init.signal,
    ),
    "outbound calls block redirects and have abort signals",
  );
});

await test("info success tolerates no public picture URL", async () => {
  const instance = sandbox([
    json([channel]),
    json({ displayName: bot.displayName, basicId: bot.basicId }),
  ]);
  assert.equal((await inspectInfo(instance, 200)).pictureUrl, null);
});

await test("database redirects are refused without following or forwarding credentials", async () => {
  const instance = sandbox([new Response(null, {status:302,headers:{Location:'https://untrusted.invalid'}})]);
  await inspectInfo(instance, 502, "upstream_http", "database");
  assert.equal(instance.calls.length,1);
  assert.equal(instance.calls[0].init.redirect,'manual');
});

for (const [name, response, code] of [
  [
    "HTTP failure",
    json({ message: `private-upstream-body ${DB_KEY}` }, 500),
    "upstream_http",
  ],
  [
    "network failure",
    () => {
      throw new Error(`private-error-message ${DB_KEY}`);
    },
    "upstream_network",
  ],
  [
    "malformed JSON",
    new Response(`private-upstream-body ${TOKEN}`),
    "upstream_invalid_json",
  ],
]) {
  await test(`database ${name} has a safe staged error`, async () => {
    await inspectInfo(sandbox([response]), 502, code, "database");
  });
}

await test("LINE bot identity requires non-empty string name and Basic ID", async () => {
  for (const invalidBot of [
    { displayName: " ", basicId: bot.basicId },
    { displayName: 99, basicId: bot.basicId },
    { displayName: bot.displayName, basicId: {} },
    null,
  ]) {
    await inspectInfo(
      sandbox([json([channel]), json(invalidBot)]),
      502,
      "upstream_invalid_json",
      "bot_info",
    );
  }
});

await test("LINE 401 is diagnosed without revealing response or rotating token", async () => {
  const instance = sandbox([
    json([channel]),
    json({ message: `private-upstream-body ${TOKEN}` }, 401),
  ]);
  const data = await inspectInfo(instance, 502, "upstream_http", "bot_info");
  assert.ok(data.error.includes("請勿自行重發 token"));
  assert.equal(instance.calls.length, 2);
});

for (const [name, response, code] of [
  [
    "network failure",
    () => {
      throw new Error(`private-error-message ${TOKEN}`);
    },
    "upstream_network",
  ],
  ["malformed JSON", new Response("not valid JSON"), "upstream_invalid_json"],
  [
    "missing required fields",
    json({ message: "unexpected shape" }),
    "upstream_invalid_json",
  ],
]) {
  await test(`LINE ${name} has a safe staged error`, async () => {
    await inspectInfo(
      sandbox([json([channel]), response]),
      502,
      code,
      "bot_info",
    );
  });
}

for (const stage of ["database", "bot_info"]) {
  for (const [name, response] of [
    ["response headers stall", never],
    ["response body stalls", stalledBody],
  ]) {
    await test(`${stage} timeout covers ${name} and aborts`, async () => {
      const instance = sandbox(
        stage === "database" ? [response] : [json([channel]), response],
      );
      const data = await inspectInfo(instance, 504, "upstream_timeout", stage);
      assert.ok(data.error.includes("不需要重新貼上金鑰"));
      assert.equal(instance.calls.at(-1).init.signal.aborted, true);
    });
  }
}

await test("webhook GET health check and invalid method/class never fetch", async () => {
  const instance = sandbox();
  assert.equal(
    (
      await instance.webhook.handler(
        new Request("https://application.invalid/api/line/webhook"),
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await instance.webhook.handler(
        new Request("https://application.invalid/api/line/webhook", {
          method: "PUT",
        }),
      )
    ).status,
    400,
  );
  await inspectWebhook(
    instance,
    webhookRequest(undefined, true, "?c=bad"),
    400,
    "bad request",
  );
  assert.equal(instance.calls.length, 0);
});

await test("missing webhook signature returns 401 before database access", async () => {
  const instance = sandbox();
  await inspectWebhook(
    instance,
    webhookRequest(undefined, false),
    401,
    "bad signature",
  );
  assert.equal(instance.calls.length, 0);
});

for (const [name, header] of [
  ["wrong same-length signature", signature("different body")],
  ["malformed short signature", "not-base64"],
]) {
  await test(`${name} returns 401 and sends no reply`, async () => {
    const instance = sandbox([json([channel])]);
    await inspectWebhook(
      instance,
      webhookRequest(undefined, header),
      401,
      "bad signature",
    );
    assert.equal(instance.calls.length, 1);
  });
}

await test("unconfigured channel is 404, not false-positive Verify success", async () => {
  await inspectWebhook(
    sandbox([json([])]),
    webhookRequest(),
    404,
    "channel not configured",
  );
});

await test("webhook rejects a malformed database response", async () => {
  for (const value of [null, {}, "unexpected result"]) {
    await inspectWebhook(
      sandbox([json(value)]),
      webhookRequest(),
      502,
      "upstream unavailable",
    );
  }
});

await test("incomplete webhook credentials are 503 without signature work or replies", async () => {
  for (const value of [
    { channel_token: TOKEN },
    { channel_secret: SECRET },
    { ...channel, channel_secret: "" },
    { ...channel, channel_token: 123 },
  ]) {
    const instance = sandbox([json([value])]);
    await inspectWebhook(
      instance,
      webhookRequest(),
      503,
      "channel configuration incomplete",
    );
    assert.equal(instance.calls.length, 1);
  }
});

await test("valid raw-body signature with empty events returns 200 and no reply", async () => {
  const instance = sandbox([json([channel])]);
  await inspectWebhook(instance, webhookRequest('{ "events": [] }'), 200, "ok");
  assert.equal(instance.calls.length, 1);
});

await test("changing whitespace after signing invalidates webhook signature", async () => {
  await inspectWebhook(
    sandbox([json([channel])]),
    webhookRequest('{ "events": [] }', signature('{"events":[]}')),
    401,
    "bad signature",
  );
});

await test("signed malformed JSON returns 400", async () => {
  await inspectWebhook(
    sandbox([json([channel])]),
    webhookRequest('{"events":['),
    400,
    "bad json",
  );
});

for (const [name, payload] of [
  ["missing events", {}],
  ["non-array events", { events: {} }],
]) {
  await test(`signed ${name} returns 400`, async () => {
    await inspectWebhook(
      sandbox([json([channel])]),
      webhookRequest(JSON.stringify(payload)),
      400,
      "bad events",
    );
  });
}

await test("events without reply token and unsupported event types do not reply", async () => {
  const instance = sandbox([json([channel])]);
  const events = [
    { type: "follow" },
    { type: "unfollow", replyToken: REPLY_TOKEN },
    { type: "message", replyToken: REPLY_TOKEN, message: { type: "image" } },
  ];
  await inspectWebhook(
    instance,
    webhookRequest(JSON.stringify({ events })),
    200,
    "ok",
  );
  assert.equal(instance.calls.length, 1);
});

for (const [name, event, expectedText] of [
  [
    "follow",
    { type: "follow", replyToken: REPLY_TOKEN },
    "歡迎加入班級官方帳號",
  ],
  [
    "help",
    {
      type: "message",
      replyToken: REPLY_TOKEN,
      message: { type: "text", text: "你好" },
    },
    "輸入「今日聯絡簿」",
  ],
]) {
  await test(`${name} event replies through fake LINE only`, async () => {
    const instance = sandbox([json([channel]), json({})]);
    await inspectWebhook(
      instance,
      webhookRequest(JSON.stringify({ events: [event] })),
      200,
      "ok",
    );
    assert.equal(instance.calls.length, 2);
    const reply = instance.calls[1];
    assert.equal(reply.url, "https://api.line.me/v2/bot/message/reply");
    assert.equal(reply.init.method, "POST");
    assert.equal(reply.init.headers.Authorization, `Bearer ${TOKEN}`);
    const payload = JSON.parse(reply.init.body);
    assert.equal(payload.replyToken, REPLY_TOKEN);
    assert.equal(payload.messages[0].type, "text");
    assert.ok(payload.messages[0].text.includes(expectedText));
  });
}

await test("announcement event reads only class-scoped fake data and replies", async () => {
  const instance = sandbox([
    json([channel]),
    json([{ name: "離線測試班" }]),
    json([{ title: "private-announcement", pinned: true }]),
    json({}),
  ]);
  const events = [
    {
      type: "message",
      replyToken: REPLY_TOKEN,
      message: { type: "text", text: " 公告 " },
    },
  ];
  await inspectWebhook(
    instance,
    webhookRequest(JSON.stringify({ events })),
    200,
    "ok",
  );
  assert.ok(instance.calls[1].url.includes(`classes?id=eq.${CLASS_ID}`));
  assert.ok(
    instance.calls[2].url.includes(`announcements?class_id=eq.${CLASS_ID}`),
  );
  assert.ok(
    JSON.parse(instance.calls[3].init.body).messages[0].text.includes(
      "private-announcement",
    ),
  );
});

for (const [name, failure, status] of [
  [
    "database HTTP error",
    json({ error: `private-upstream-body ${SECRET}` }, 403),
    502,
  ],
  [
    "database network error",
    () => {
      throw new Error(`private-error-message ${SECRET}`);
    },
    502,
  ],
  ["database timeout", never, 504],
  ["database body stall", stalledBody, 504],
]) {
  await test(`webhook ${name} is safe and not acknowledged as success`, async () => {
    await inspectWebhook(
      sandbox([failure]),
      webhookRequest(),
      status,
      "upstream unavailable",
    );
  });
}

for (const [name, failure, status] of [
  [
    "HTTP failure",
    json({ message: `private-upstream-body ${TOKEN}` }, 401),
    502,
  ],
  ["body timeout", stalledBody, 504],
]) {
  await test(`first LINE reply ${name} is reported safely`, async () => {
    const instance = sandbox([json([channel]), failure]);
    await inspectWebhook(
      instance,
      webhookRequest(
        JSON.stringify({
          events: [{ type: "follow", replyToken: REPLY_TOKEN }],
        }),
      ),
      status,
      "upstream unavailable",
    );
  });
}

await test("failure after one successful reply requests safe per-event redelivery", async () => {
  const instance = sandbox([
    json([channel]),
    json({}),
    json({ message: "private-upstream-body" }, 500),
  ]);
  const events = [
    { type: "follow", replyToken: REPLY_TOKEN },
    { type: "follow", replyToken: "synthetic-second-reply-token" },
  ];
  await inspectWebhook(
    instance,
    webhookRequest(JSON.stringify({ events })),
    502,
    "upstream unavailable",
  );
  assert.equal(instance.calls.length, 3);
});

await test("A succeeds, B fails, C still replies and batch requests per-event redelivery", async () => {
  const instance = sandbox([
    json([channel]),
    json({}),
    json({ message: "private-upstream-body" }, 500),
    json({}),
  ]);
  const replyTokens = [
    REPLY_TOKEN,
    "synthetic-second-reply-token",
    "synthetic-third-reply-token",
  ];
  const events = replyTokens.map((replyToken) => ({
    type: "follow",
    replyToken,
  }));
  await inspectWebhook(
    instance,
    webhookRequest(JSON.stringify({ events })),
    502,
    "upstream unavailable",
  );
  const replies = instance.calls.filter(
    (call) => call.url === "https://api.line.me/v2/bot/message/reply",
  );
  assert.equal(
    replies.length,
    3,
    "all three event replies are attempted despite the middle failure",
  );
  assert.deepEqual(
    replies.map((call) => JSON.parse(call.init.body).replyToken),
    replyTokens,
  );
  assert.equal(
    instance.calls.length,
    4,
    "one channel lookup and three reply requests only",
  );
});

await test("upstream accepts an empty success response without parsing failure", async () => {
  const instance = sandbox([new Response(null, { status: 204 })]);
  assert.equal(
    await instance.upstream.upstreamJson(
      "reply",
      "https://api.invalid/offline",
      {},
      50,
    ),
    null,
  );
  instance.finished();
  safeLogs(instance);
});

await test("daily journal uses Taipei date and published-only scope", async () => {
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const instance = sandbox([
    json([channel]),
    json([{ name: "Fixture class", archived_at: null }]),
    json([{ title: "Today fixture", body: "Shared homework", pinned: false }]),
    json({}),
  ]);
  await inspectWebhook(
    instance,
    webhookRequest(
      JSON.stringify({
        events: [
          {
            type: "message",
            replyToken: REPLY_TOKEN,
            message: { type: "text", text: "今日聯絡簿" },
          },
        ],
      }),
    ),
    200,
    "ok",
  );
  assert.ok(instance.calls[2].url.includes(`content_date=eq.${day}`));
  assert.ok(
    instance.calls[2].url.includes("status=eq.published&kind=eq.journal"),
  );
  const reply = JSON.parse(instance.calls[3].init.body).messages[0].text;
  assert.ok(reply.includes(day) && reply.includes("Shared homework"));
});
await test("board alias includes both validity boundaries and body", async () => {
  const instance = sandbox([
    json([channel]),
    json([{ name: "Fixture class" }]),
    json([{ title: "Shared notice", body: "Shared body" }]),
    json({}),
  ]);
  await inspectWebhook(
    instance,
    webhookRequest(
      JSON.stringify({
        events: [
          {
            type: "message",
            replyToken: REPLY_TOKEN,
            message: { type: "text", text: "班級布告欄" },
          },
        ],
      }),
    ),
    200,
    "ok",
  );
  assert.ok(instance.calls[2].url.includes("kind=eq.board"));
  assert.ok(
    instance.calls[2].url.includes("starts_on.lte.") &&
      instance.calls[2].url.includes("ends_on.gte."),
  );
  assert.ok(
    JSON.parse(instance.calls[3].init.body).messages[0].text.includes(
      "Shared body",
    ),
  );
});
await test("missing today journal does not fall back to yesterday", async () => {
  const instance = sandbox([
    json([channel]),
    json([{ name: "Fixture class" }]),
    json([]),
    json({}),
  ]);
  await inspectWebhook(
    instance,
    webhookRequest(
      JSON.stringify({
        events: [
          {
            type: "message",
            replyToken: REPLY_TOKEN,
            message: { type: "text", text: "聯絡簿" },
          },
        ],
      }),
    ),
    200,
    "ok",
  );
  assert.ok(
    JSON.parse(instance.calls[3].init.body).messages[0].text.includes(
      "尚未發布今天",
    ),
  );
});
await test("archived class never exposes its previous announcements", async () => {
  const instance = sandbox([
    json([channel]),
    json([{ name: "Fixture class", archived_at: "2026-01-01" }]),
    json({}),
  ]);
  await inspectWebhook(
    instance,
    webhookRequest(
      JSON.stringify({
        events: [
          {
            type: "message",
            replyToken: REPLY_TOKEN,
            message: { type: "text", text: "今日聯絡簿" },
          },
        ],
      }),
    ),
    200,
    "ok",
  );
  assert.equal(instance.calls.length, 3);
  assert.ok(
    JSON.parse(instance.calls[2].init.body).messages[0].text.includes("已封存"),
  );
});
const failures = results.filter((result) => !result.ok);
console.log(
  `\nLINE API offline smoke: ${results.length - failures.length}/${results.length} passed; no network, real environment or credentials used.`,
);
if (failures.length) process.exitCode = 1;
