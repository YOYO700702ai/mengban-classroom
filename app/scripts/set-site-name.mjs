// 設定網站名稱：npm run set-site-name -- mengban-3a
// 只改 app/wrangler.jsonc 的 "name"。網址會是 https://<名稱>.<你的子網域>.workers.dev
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { validateSiteName, setSiteNameInConfig } from "./setup-lib.mjs";

const name = (process.argv[2] ?? "").trim();
const problem = validateSiteName(name);
if (!name || problem) {
  console.log(`❌ ${problem ?? "請在指令後面加上名稱，例如：npm run set-site-name -- mengban-3a"}`);
  process.exitCode = 1;
} else {
  const file = join(process.cwd(), "wrangler.jsonc");
  writeFileSync(file, setSiteNameInConfig(readFileSync(file, "utf8"), name));
  console.log(`✅ 網站名稱改成「${name}」。上架後網址會是 https://${name}.（你的子網域）.workers.dev`);
}
