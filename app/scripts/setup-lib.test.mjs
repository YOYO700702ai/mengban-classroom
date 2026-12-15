// 上架工具的測試：npm run test:setup
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  parseEnvText,
  classifyKey,
  checkEnv,
  validateSiteName,
  redact,
  extractWorkersUrl,
  explainWranglerError,
  checkDatabase,
  nodeVersionOk,
  setSiteNameInConfig,
  secretsJson,
} from "./setup-lib.mjs";

const here = dirname(fileURLToPath(import.meta.url));

// 自己組假的 JWT（簽章隨便），只用來測分類
const b64url = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const fakeJwt = (role) => `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({ iss: "supabase", ref: "abcdefghijklmnopqrst", role })}.ZmFrZXNpZ25hdHVyZXBhcnQ`;
const ANON = fakeJwt("anon");
const SERVICE = fakeJwt("service_role");
// 假鑰匙在執行時才組起來，免得檔案本身長得像真的鑰匙
const PUB = ["sb", "publishable", "FAKEfakeFAKEfake1234"].join("_");
const SECRET = ["sb", "secret", "FAKEfakeFAKEfake5678"].join("_");
const URL_OK = "https://abcdefghijklmnopqrst.supabase.co";

test("parseEnvText reads keys, skips comments, strips quotes and BOM", () => {
  const env = parseEnvText('﻿# 註解\nA=1\n\nB = "two" \nC=\'3\'\r\nD=x=y\n');
  assert.deepEqual(env, { A: "1", B: "two", C: "3", D: "x=y" });
});

test("classifyKey recognises four key kinds", () => {
  assert.deepEqual(
    [ANON, SERVICE, PUB, SECRET, "", "你的_公開鑰匙"].map(classifyKey),
    ["legacy-anon", "legacy-service", "publishable", "secret", "empty", "empty"],
  );
  assert.equal(classifyKey("hello world"), "unknown");
});

test("checkEnv rejects secret key in public slot", () => {
  for (const wrong of [SECRET, SERVICE]) {
    const r = checkEnv({ VITE_SUPABASE_URL: URL_OK, VITE_SUPABASE_ANON_KEY: wrong, SUPABASE_SERVICE_ROLE_KEY: SECRET });
    assert.equal(r.ok, false);
    assert.ok(r.problems.some((p) => p.includes("秘密")), r.problems.join("\n"));
    assert.ok(!r.problems.join("").includes(wrong), "問題說明不可含鑰匙原文");
  }
});

test("checkEnv rejects public key in secret slot", () => {
  const r = checkEnv({ VITE_SUPABASE_URL: URL_OK, VITE_SUPABASE_ANON_KEY: PUB, SUPABASE_SERVICE_ROLE_KEY: ANON });
  assert.equal(r.ok, false);
  assert.ok(r.problems.some((p) => p.includes("第 3 格")));
});

test("checkEnv accepts mixed formats", () => {
  assert.equal(checkEnv({ VITE_SUPABASE_URL: URL_OK, VITE_SUPABASE_ANON_KEY: PUB, SUPABASE_SERVICE_ROLE_KEY: SERVICE }).ok, true);
  assert.equal(checkEnv({ VITE_SUPABASE_URL: URL_OK + "/", VITE_SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SECRET }).ok, true);
});

test("checkEnv rejects bad url and empty slots", () => {
  const bad = checkEnv({ VITE_SUPABASE_URL: "https://example.com", VITE_SUPABASE_ANON_KEY: PUB, SUPABASE_SERVICE_ROLE_KEY: SECRET });
  assert.equal(bad.ok, false);
  const empty = checkEnv({ VITE_SUPABASE_URL: "你的_Project_URL", VITE_SUPABASE_ANON_KEY: "", SUPABASE_SERVICE_ROLE_KEY: "你的_秘密鑰匙" });
  assert.equal(empty.ok, false);
  assert.equal(empty.problems.length, 3);
});

test("validateSiteName", () => {
  assert.equal(validateSiteName("my-class-3a"), null);
  for (const bad of ["MyClass", "三年甲班", "a b", "-abc", "abc-", "", "classroom-pet-quest", "a".repeat(64)]) {
    assert.equal(typeof validateSiteName(bad), "string", bad);
  }
});

test("setSiteNameInConfig only changes the name line", () => {
  const cfg = '{\n  "$schema": "x",\n  "name": "mengban-my-class",\n  "main": "worker.ts",\n  "assets": { "binding": "ASSETS" }\n}\n';
  const out = setSiteNameInConfig(cfg, "mengban-3a");
  assert.equal(out, cfg.replace('"name": "mengban-my-class"', '"name": "mengban-3a"'));
});

test("redact hides every secret", () => {
  const text = `url ${URL_OK} key ${SECRET} and ${SERVICE} short abc`;
  const out = redact(text, [URL_OK, SECRET, SERVICE, "abc"]);
  for (const v of [URL_OK, SECRET, SERVICE]) assert.ok(!out.includes(v));
  assert.match(out, /\[已遮蔽\]/);
  assert.match(out, /short abc/, "短於 8 個字的值不遮");
});

test("redact also hides key-shaped strings not in the list", () => {
  const other = ["sb", "secret", "OTHERotherOTHER99"].join("_");
  const out = redact(`leak ${fakeJwt("anon")} and ${other}`, []);
  assert.ok(!out.includes("eyJ"));
  assert.ok(!out.includes(other));
});

test("extractWorkersUrl", () => {
  assert.equal(
    extractWorkersUrl("Deployed mengban-3a triggers\n  https://mengban-3a.teacher-wang.workers.dev\nCurrent Version ID: x"),
    "https://mengban-3a.teacher-wang.workers.dev",
  );
  assert.equal(extractWorkersUrl("no url here"), null);
});

test("explainWranglerError", () => {
  assert.match(explainWranglerError("✘ [ERROR] You are not authenticated. Please run `wrangler login`."), /wrangler login/);
  assert.match(explainWranglerError("In a non-interactive environment, it's necessary to set a CLOUDFLARE_API_TOKEN"), /wrangler login/);
  assert.match(explainWranglerError("You need to register a workers.dev subdomain before publishing"), /Workers & Pages/);
  assert.match(explainWranglerError("More than one account available but unable to select one"), /account_id/);
  assert.match(explainWranglerError("something odd"), /錯誤訊息/);
});

test("secretsJson carries the two server secrets only", () => {
  const json = JSON.parse(secretsJson({ VITE_SUPABASE_URL: URL_OK + "/", VITE_SUPABASE_ANON_KEY: PUB, SUPABASE_SERVICE_ROLE_KEY: SECRET }));
  assert.deepEqual(json, { SUPABASE_URL: URL_OK, SUPABASE_SERVICE_ROLE_KEY: SECRET });
});

function fakeFetch(status, body, capture = {}) {
  return async (url, init) => {
    capture.url = url;
    capture.init = init;
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  };
}

// 依網址回應：版本函式一個答案、資料表探測一個答案
function routedFetch(versionReply, tableReply, calls = []) {
  return async (url, init) => {
    calls.push({ url, init });
    const [status, body] = url.includes("/rpc/") ? versionReply : tableReply;
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  };
}

test("checkDatabase maps responses", async () => {
  const calls = [];
  assert.equal(await checkDatabase(URL_OK, PUB, routedFetch([200, "v1"], [200, []], calls)), "ok");
  assert.equal(calls[0].url, `${URL_OK}/rest/v1/rpc/mengban_kit_version`);
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.headers.apikey, PUB);
  assert.equal(calls[0].init.headers.Authorization, undefined, "新版鑰匙不放 Authorization");
  assert.equal(calls[1].url, `${URL_OK}/rest/v1/classes?select=id&limit=1`);
  assert.equal(calls[1].init.headers.apikey, PUB);
  const anonCalls = [];
  await checkDatabase(URL_OK, ANON, routedFetch([200, "v1"], [200, []], anonCalls));
  assert.equal(anonCalls[0].init.headers.Authorization, `Bearer ${ANON}`);
  assert.equal(await checkDatabase(URL_OK, PUB, fakeFetch(404, { code: "PGRST202" })), "not-built");
  assert.equal(await checkDatabase(URL_OK, PUB, fakeFetch(401, { message: "Invalid API key" })), "bad-key");
  assert.equal(await checkDatabase(URL_OK, PUB, fakeFetch(503, "paused")), "unreachable");
  assert.equal(
    await checkDatabase(URL_OK, PUB, async () => {
      throw new Error("ENOTFOUND");
    }),
    "unreachable",
  );
});

test("checkDatabase reports tables the website cannot open", async () => {
  const denied = { code: "42501", message: "permission denied for table classes" };
  assert.equal(await checkDatabase(URL_OK, PUB, routedFetch([200, "v1"], [401, denied])), "no-grants");
  assert.equal(await checkDatabase(URL_OK, PUB, routedFetch([200, "v1"], [403, denied])), "no-grants");
  assert.equal(await checkDatabase(URL_OK, PUB, routedFetch([200, "v1"], [503, "paused"])), "unreachable");
  const versionOnly = [];
  assert.equal(await checkDatabase(URL_OK, PUB, routedFetch([404, { code: "PGRST202" }], [200, []], versionOnly)), "not-built");
  assert.equal(versionOnly.length, 1, "還沒建好就不必再探測資料表");
});

test("nodeVersionOk needs 22.12 or newer", () => {
  assert.equal(nodeVersionOk("20.19.0"), false);
  assert.equal(nodeVersionOk("22.11.0"), false);
  assert.equal(nodeVersionOk("22.12.0"), true);
  assert.equal(nodeVersionOk("23.0.0"), true);
  assert.equal(nodeVersionOk("24.18.0"), true);
});

// ---- 指令層：用子程序真的跑 check-setup.mjs ----
function tempApp({ env, withExample = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "mengban-setup-"));
  writeFileSync(join(dir, "wrangler.jsonc"), '{\n  "name": "mengban-my-class",\n  "main": "worker.ts"\n}\n');
  if (withExample) writeFileSync(join(dir, ".env.example"), "VITE_SUPABASE_URL=你的_Project_URL\nVITE_SUPABASE_ANON_KEY=你的_公開鑰匙\nSUPABASE_SERVICE_ROLE_KEY=你的_秘密鑰匙\n");
  if (env) writeFileSync(join(dir, ".env.local"), Object.entries(env).map(([k, v]) => `${k}=${v}`).join("\n") + "\n");
  return dir;
}

function runCheck(dir, fakeDb) {
  const r = spawnSync(process.execPath, [join(here, "check-setup.mjs")], {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, MENGBAN_FAKE_DB: fakeDb ?? "" },
  });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
}

test("check-setup output never contains env values", () => {
  const env = { VITE_SUPABASE_URL: URL_OK, VITE_SUPABASE_ANON_KEY: PUB, SUPABASE_SERVICE_ROLE_KEY: SECRET };
  for (const fakeDb of ["not-built", "ok", "bad-key", "unreachable", "no-grants"]) {
    const { out } = runCheck(tempApp({ env }), fakeDb);
    for (const v of Object.values(env)) assert.ok(!out.includes(v), `${fakeDb} 的輸出含有鑰匙或網址`);
    assert.ok(!out.includes("abcdefghijklmnopqrst"), "專案代號也不能出現");
  }
  const wrongSlot = { ...env, VITE_SUPABASE_ANON_KEY: SECRET };
  const { out, code } = runCheck(tempApp({ env: wrongSlot }), "ok");
  assert.equal(code, 1);
  assert.ok(!out.includes(SECRET));
  assert.match(out, /秘密/);
});

test("check-setup passes when everything is ready", () => {
  const { code, out } = runCheck(tempApp({ env: { VITE_SUPABASE_URL: URL_OK, VITE_SUPABASE_ANON_KEY: PUB, SUPABASE_SERVICE_ROLE_KEY: SECRET } }), "ok");
  assert.equal(code, 0, out);
  assert.match(out, /✅/);
  assert.doesNotMatch(out, /❌/);
});

test("check-setup prints no node warnings", () => {
  const { out } = runCheck(tempApp({ env: { VITE_SUPABASE_URL: URL_OK, VITE_SUPABASE_ANON_KEY: PUB, SUPABASE_SERVICE_ROLE_KEY: SECRET } }), "ok");
  assert.doesNotMatch(out, /Warning/);
});

test("check-setup explains a database that is not built", () => {
  const { code, out } = runCheck(tempApp({ env: { VITE_SUPABASE_URL: URL_OK, VITE_SUPABASE_ANON_KEY: PUB, SUPABASE_SERVICE_ROLE_KEY: SECRET } }), "not-built");
  assert.equal(code, 1);
  assert.match(out, /建置資料庫\.sql/);
});

test("check-setup creates .env.local from the example when missing", () => {
  const dir = tempApp();
  const { code, out } = runCheck(dir, "ok");
  assert.equal(code, 1);
  assert.ok(existsSync(join(dir, ".env.local")));
  assert.equal(readFileSync(join(dir, ".env.local"), "utf8"), readFileSync(join(dir, ".env.example"), "utf8"));
  assert.match(out, /記事本/);
});
