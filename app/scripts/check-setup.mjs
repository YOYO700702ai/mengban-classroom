// 上架前檢查：npm run check-setup
// 逐項檢查電腦、三把鑰匙、資料庫、網站名稱，每項印 ✅ 或 ❌ 加下一步。全部通過 exit 0。
// 只說「有沒有填、對不對」，任何情況都不印出鑰匙或網址。
import { existsSync, readFileSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { parseEnvText, checkEnv, checkDatabase, nodeVersionOk, validateSiteName, readSiteName, redact } from "./setup-lib.mjs";

const DB_MESSAGES = {
  ok: ["✅", "資料庫已經建好了。"],
  "not-built": [
    "❌",
    "資料庫還沒建好：到 Supabase 後台左邊的 SQL Editor，開新的查詢，把 database/建置資料庫.sql 整份貼上、按 Run，看到 Success 後再重跑這個檢查。",
  ],
  "bad-key": ["❌", "Supabase 不接受第 2 格的公開鑰匙：請確認是這個專案的鑰匙、而且整串都有複製到。"],
  "no-grants": [
    "❌",
    "資料庫建好了，但網站打不開資料表（新的 Supabase 專案預設不開放）。這通常是貼了舊版的建置檔：請確認 database/建置資料庫.sql 開頭有「資料表權限」那一段；已經貼過舊版的話，請開一個全新的 Supabase 專案，貼最新的建置檔。",
  ],
  unreachable: [
    "❌",
    "連不到 Supabase：可能是網址打錯、網路沒通，或專案睡著了（免費版一週沒人用會暫停）。請登入 Supabase 後台，打開這個專案，有「Restore（恢復）」就按下去，等幾分鐘再重跑。",
  ],
};

/** 跑全部檢查，回傳 { ok, lines, env }。lines 是要印給老師看的文字。 */
export async function runChecks(appDir, { fakeDb } = {}) {
  const lines = [];
  let ok = true;
  const mark = (pass, text) => {
    lines.push(`${pass ? "✅" : "❌"} ${text}`);
    if (!pass) ok = false;
  };

  const nodeVer = process.versions.node;
  mark(
    nodeVersionOk(nodeVer),
    nodeVersionOk(nodeVer)
      ? `Node.js ${nodeVer} 版，可以用。`
      : `Node.js 版本太舊（${nodeVer} 版），上架工具需要 22.12 以上：請安裝最新的 LTS 版本（照 docs/上架說明.md 第 1 步），裝完重開 Codex。`,
  );

  const git = spawnSync("git --version", { encoding: "utf8", shell: true });
  mark(git.status === 0, git.status === 0 ? "電腦有 git，可以存版本。" : "電腦還沒裝 git：照 docs/上架說明.md 第 1 步安裝，裝完重開 Codex。");

  const envFile = join(appDir, ".env.local");
  const env = parseEnvText(readFileSync(envFile, "utf8"));
  const result = checkEnv(env);
  if (result.ok) mark(true, "三把鑰匙都填了，格子也放對了。");
  for (const p of result.problems) mark(false, p);

  if (result.ok) {
    const state = fakeDb || (await checkDatabase(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY));
    const [icon, text] = DB_MESSAGES[state] ?? DB_MESSAGES.unreachable;
    mark(icon === "✅", text);
  } else {
    mark(false, "先把鑰匙填好，才能檢查資料庫。");
  }

  const configFile = join(appDir, "wrangler.jsonc");
  const name = existsSync(configFile) ? readSiteName(readFileSync(configFile, "utf8")) : "";
  const nameProblem = validateSiteName(name);
  mark(!nameProblem, nameProblem ? `網站名稱有問題：${nameProblem}` : `網站名稱是「${name}」。`);

  const secrets = Object.values(env);
  return { ok, lines: lines.map((l) => redact(l, secrets)), env };
}

async function main() {
  const appDir = process.cwd();
  const envFile = join(appDir, ".env.local");
  if (!existsSync(envFile)) {
    copyFileSync(join(appDir, ".env.example"), envFile);
    console.log("📝 已經建好鑰匙檔：app/.env.local");
    console.log("   請用記事本（Mac 用「文字編輯」）打開這個檔，把三個「你的_…」換成 Supabase 後台複製來的值，存檔。");
    console.log("   鑰匙只貼進這個檔，不要貼進和 Codex 的對話。填好後跟 Codex 說「填好了」，它會再檢查一次。");
    return 1;
  }
  const { ok, lines } = await runChecks(appDir, { fakeDb: process.env.MENGBAN_FAKE_DB || undefined });
  for (const line of lines) console.log(line);
  console.log(ok ? "\n全部通過，可以上架了（npm run deploy-site）。" : "\n還有 ❌ 的項目，照上面的說明處理後再跑一次 npm run check-setup。");
  return ok ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main();
}
