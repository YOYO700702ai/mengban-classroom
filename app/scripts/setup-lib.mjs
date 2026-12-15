// 上架工具共用的小函式（check-setup、deploy-site、set-site-name 都用這裡的）。
// 原則：任何要印出來的文字都不能含有鑰匙或專案網址。

const PLACEHOLDER = /^你的/;
const URL_RE = /^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/;
const SITE_NAME_RE = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
// 這個名字是萌伴物語原作者的正式網站，發放版一律不准用，免得蓋到別人的網站。
const RESERVED_NAMES = new Set(["classroom-pet-quest"]);

/** 讀 .env 檔的文字，回傳 { 鍵: 值 }。忽略註解與空行，去掉值兩邊的引號。 */
export function parseEnvText(text) {
  const env = {};
  for (const raw of text.replace(/^﻿/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (value.length >= 2 && (value[0] === '"' || value[0] === "'") && value.at(-1) === value[0]) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}

function jwtRole(value) {
  const parts = value.split(".");
  if (parts.length !== 3 || !value.startsWith("eyJ")) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")).role ?? null;
  } catch {
    return null;
  }
}

/** 判斷鑰匙種類："legacy-anon" | "legacy-service" | "publishable" | "secret" | "empty" | "unknown" */
export function classifyKey(value) {
  const v = (value ?? "").trim();
  if (!v || PLACEHOLDER.test(v)) return "empty";
  if (v.startsWith("sb_publishable_")) return "publishable";
  if (v.startsWith("sb_secret_")) return "secret";
  const role = jwtRole(v);
  if (role === "anon") return "legacy-anon";
  if (role === "service_role") return "legacy-service";
  return "unknown";
}

const isPublic = (kind) => kind === "publishable" || kind === "legacy-anon";
const isSecret = (kind) => kind === "secret" || kind === "legacy-service";

/** 檢查三把鑰匙填得對不對。problems 是給老師看的中文句子，不含任何鑰匙內容。 */
export function checkEnv(env) {
  const problems = [];
  const url = (env.VITE_SUPABASE_URL ?? "").trim();
  if (!url || PLACEHOLDER.test(url)) {
    problems.push("第 1 格（VITE_SUPABASE_URL）還沒填：到 Supabase 後台複製 Project URL 貼進去。");
  } else if (!URL_RE.test(url)) {
    problems.push(
      "第 1 格的網址格式不對：應該長得像 https://（20 個英文小寫和數字）.supabase.co，前後不要多空白或其他字。",
    );
  }

  const pub = classifyKey(env.VITE_SUPABASE_ANON_KEY);
  if (pub === "empty") {
    problems.push("第 2 格（VITE_SUPABASE_ANON_KEY）還沒填：貼 Publishable key（sb_publishable_ 開頭）或舊版的 anon key。");
  } else if (isSecret(pub)) {
    problems.push(
      "第 2 格放到了秘密鑰匙！這一格會跟著網站公開，秘密鑰匙放這裡等於把資料庫的萬能鑰匙交給所有人。請換成 Publishable key（sb_publishable_ 開頭）或 anon key，秘密那把放第 3 格。",
    );
  } else if (!isPublic(pub)) {
    problems.push("第 2 格看起來不像 Supabase 的鑰匙：請重新複製完整的 Publishable key 或 anon key。");
  }

  const sec = classifyKey(env.SUPABASE_SERVICE_ROLE_KEY);
  if (sec === "empty") {
    problems.push("第 3 格（SUPABASE_SERVICE_ROLE_KEY）還沒填：貼 Secret key（sb_secret_ 開頭）或舊版的 service_role key。");
  } else if (isPublic(sec)) {
    problems.push("第 3 格放的是公開鑰匙：這格要放 Secret key（sb_secret_ 開頭）或 service_role key。");
  } else if (!isSecret(sec)) {
    problems.push("第 3 格看起來不像 Supabase 的鑰匙：請重新複製完整的 Secret key 或 service_role key。");
  }
  return { ok: problems.length === 0, problems };
}

/** 網站名稱合法回 null，不合法回中文理由。 */
export function validateSiteName(name) {
  if (RESERVED_NAMES.has(name)) return "這個名字是萌伴物語原作者的網站在用的，請換一個自己的名字（例：mengban-3a）。";
  if (!SITE_NAME_RE.test(name ?? "")) {
    return "網站名稱只能用英文小寫、數字和減號（-），開頭結尾不能是減號，最多 63 個字（例：mengban-3a）。";
  }
  return null;
}

/** 只換掉 wrangler.jsonc 第一個 "name" 的值，其他字元原封不動。 */
export function setSiteNameInConfig(configText, name) {
  return configText.replace(/("name"\s*:\s*")[^"]*(")/, `$1${name}$2`);
}

/** 讀 wrangler.jsonc 的網站名稱。 */
export function readSiteName(configText) {
  return configText.match(/"name"\s*:\s*"([^"]*)"/)?.[1] ?? "";
}

const KEY_SHAPES = [/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]*/g, /sb_(secret|publishable)_[A-Za-z0-9_-]{8,}/g];

/** 把文字裡的鑰匙（長度 ≥ 8 的值，以及任何長得像鑰匙的字串）換成 [已遮蔽]。 */
export function redact(text, secrets) {
  let out = String(text);
  for (const s of [...secrets].filter((v) => v && v.length >= 8).sort((a, b) => b.length - a.length)) {
    out = out.split(s).join("[已遮蔽]");
    const trimmed = s.replace(/\/$/, "");
    if (trimmed !== s && trimmed.length >= 8) out = out.split(trimmed).join("[已遮蔽]");
  }
  for (const re of KEY_SHAPES) out = out.replace(re, "[已遮蔽]");
  return out;
}

/** 從 wrangler deploy 的輸出抓出 workers.dev 網址。 */
export function extractWorkersUrl(output) {
  return String(output).match(/https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev/i)?.[0] ?? null;
}

/** 把 wrangler 的錯誤翻成老師看得懂的下一步。 */
export function explainWranglerError(output) {
  const o = String(output);
  if (/not authenticated|not logged in|wrangler login|CLOUDFLARE_API_TOKEN|Authentication error/i.test(o)) {
    return "還沒登入 Cloudflare：請 Codex 執行 npx wrangler login，瀏覽器會跳出 Cloudflare 頁面，登入後按「Allow（允許）」，再重新上架。";
  }
  if (/workers\.dev subdomain/i.test(o)) {
    return "這個 Cloudflare 帳號還沒有 workers.dev 網址：請用瀏覽器登入 Cloudflare 後台，左邊選「Workers & Pages」（或「Compute」底下的 Workers），打開一次那一頁讓它建好網址，再重新上架。";
  }
  if (/more than one account/i.test(o)) {
    return "你登入的 Cloudflare 有好幾個帳號：請 Codex 執行 npx wrangler whoami 看帳號編號，把要用的那個寫進 app/wrangler.jsonc 的 \"account_id\"，再重新上架。";
  }
  if (/already (exists|taken|in use)/i.test(o)) {
    return "這個網站名稱已經被用了：請 Codex 執行 npm run set-site-name -- 新名字，換一個名字再上架。";
  }
  return "上架沒有成功。請把上面的錯誤訊息給 Codex 看，請它說明原因和下一步。";
}

/** 上傳到 Cloudflare 伺服器的兩把金鑰（JSON 文字，只透過 stdin 交給 wrangler，不寫檔、不印出）。 */
export function secretsJson(env) {
  return JSON.stringify({
    SUPABASE_URL: (env.VITE_SUPABASE_URL ?? "").trim().replace(/\/$/, ""),
    SUPABASE_SERVICE_ROLE_KEY: (env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim(),
  });
}

/** 上架工具（wrangler、vite）需要 Node.js 22.12 以上 */
export function nodeVersionOk(version) {
  const [major, minor] = String(version).replace(/^v/, "").split(".").map(Number);
  return major > 22 || (major === 22 && minor >= 12);
}

/** 確認資料庫建置檔貼過沒、網站打不打得開資料表：
 *  "ok" | "not-built" | "unreachable" | "bad-key" | "no-grants" */
export async function checkDatabase(url, publicKey, fetchImpl = fetch) {
  const base = url.trim().replace(/\/$/, "");
  const key = publicKey.trim();
  const headers = { apikey: key, "Content-Type": "application/json" };
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  let res;
  try {
    res = await fetchImpl(`${base}/rest/v1/rpc/mengban_kit_version`, {
      method: "POST",
      headers,
      body: "{}",
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    return "unreachable";
  }
  const body = await res.text().catch(() => "");
  if (res.status === 401 || res.status === 403) return "bad-key";
  if (res.status === 404 || body.includes("PGRST202")) return "not-built";
  if (!res.ok) return "unreachable";
  let version;
  try {
    version = JSON.parse(body);
  } catch {
    version = body.trim();
  }
  if (version !== "v1") return "not-built";

  // 新的 Supabase 專案預設不開放資料表；探一張老師端會讀的表，權限沒開會回 42501
  let probe;
  try {
    probe = await fetchImpl(`${base}/rest/v1/classes?select=id&limit=1`, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    return "unreachable";
  }
  const probeBody = await probe.text().catch(() => "");
  if (probe.ok) return "ok";
  if (probe.status === 401 || probe.status === 403 || probeBody.includes("42501")) return "no-grants";
  return "unreachable";
}
