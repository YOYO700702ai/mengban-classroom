import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  LINE_INFO_TIMEOUT_MS,
  LINE_INFO_TIMEOUT_MESSAGE,
  parseLineInfoResponse,
} from "../src/lib/lineConnectionStatus.ts";

assert.equal(LINE_INFO_TIMEOUT_MS, 20_000);
for (const payload of [null, "<html>Gateway Timeout</html>", { error: "not for display" }]) {
  assert.deepEqual(parseLineInfoResponse(504, payload), { ok: false, error: LINE_INFO_TIMEOUT_MESSAGE });
}
assert.match(parseLineInfoResponse(200, null).error, /回應格式異常/);
assert.match(parseLineInfoResponse(502, null).error, /HTTP 502/);
assert.equal(parseLineInfoResponse(500, { ok: true, displayName: "測試帳號", basicId: "@test" }).ok, false);
assert.equal(parseLineInfoResponse(200, { ok: true }).ok, false);
assert.equal(parseLineInfoResponse(200, { ok: true, displayName: " ", basicId: "@test" }).ok, false);
assert.deepEqual(parseLineInfoResponse(200, {
  ok: true, displayName: "測試帳號", basicId: "@test", pictureUrl: "https://example.com/avatar.png", error: "not for display", extra: "ignored",
}), { ok: true, displayName: "測試帳號", basicId: "@test", pictureUrl: "https://example.com/avatar.png" });
assert.equal(parseLineInfoResponse(200, {
  ok: true, displayName: "測試帳號", basicId: "@test", pictureUrl: "javascript:invalid",
}).pictureUrl, null);

for (const stage of ["database", "bot_info"]) {
  for (const code of ["upstream_timeout", "upstream_http", "upstream_invalid_json", "upstream_network", "server_env_missing", "not_connected"]) {
    const result = parseLineInfoResponse(502, { ok: false, code, stage, error: "not for display" });
    assert.equal(result.ok, false);
    assert.ok(result.error);
    assert.doesNotMatch(result.error, /not for display|本地|localhost/);
  }
}
assert.match(parseLineInfoResponse(504, { code: "upstream_timeout", stage: "database" }).error, /班級連動資料逾時/);
assert.match(parseLineInfoResponse(504, { code: "upstream_timeout", stage: "bot_info" }).error, /LINE 帳號查詢逾時/);

const badge = await readFile(new URL("../src/components/LineAccountBadge.tsx", import.meta.url), "utf8");
assert.match(badge, /lookup\?\.key === lookupKey/);
assert.match(badge, /if \(!cancelled\) setLookup/);
assert.match(badge, /cancelled = true;[\s\S]*controller\.abort\(\)/);
assert.match(badge, /cache: "no-store"/);
assert.match(badge, /重新查詢/);
assert.doesNotMatch(badge, /本地開發環境沒有 API/);
console.log("LINE account status smoke passed: HTTP failures, safe messages, public metadata, and stale-response guards.");
