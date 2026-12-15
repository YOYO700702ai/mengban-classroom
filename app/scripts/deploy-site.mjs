// 一鍵上架：npm run deploy-site
// 1) 跑上架前檢查 2) 建置網站 3) 上架到 Cloudflare 4) 上傳伺服器要用的兩把金鑰
// 所有輸出都先遮蔽鑰匙再印；失敗時印出白話的下一步。
import { spawn } from "node:child_process";
import { runChecks } from "./check-setup.mjs";
import { redact, extractWorkersUrl, explainWranglerError, secretsJson } from "./setup-lib.mjs";

// 整行指令交給系統的 shell 執行（Windows 與 Mac 都可以找到 npm、npx）
function run(command, { input, secrets }) {
  return new Promise((resolve) => {
    const child = spawn(command, { shell: true, stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, CI: "1" } });
    let output = "";
    let pending = "";
    // 一整行收齊才遮蔽、印出，免得鑰匙剛好被切成兩段而漏網
    const emit = (text) => {
      const safe = redact(text, secrets);
      output += safe;
      process.stdout.write(safe);
    };
    const onData = (chunk) => {
      pending += chunk.toString();
      const cut = pending.lastIndexOf("\n");
      if (cut === -1) return;
      emit(pending.slice(0, cut + 1));
      pending = pending.slice(cut + 1);
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("error", (err) => {
      emit(pending + String(err));
      resolve({ code: 1, output });
    });
    child.on("close", (code) => {
      if (pending) emit(pending);
      resolve({ code, output });
    });
    if (input) child.stdin.write(input);
    child.stdin.end();
  });
}

async function main() {
  const appDir = process.cwd();
  console.log("【1/4】上架前檢查");
  let checks;
  try {
    checks = await runChecks(appDir);
  } catch {
    console.log("❌ 找不到鑰匙檔，請先執行 npm run check-setup。");
    return 1;
  }
  for (const line of checks.lines) console.log(line);
  if (!checks.ok) {
    console.log("\n還有 ❌ 的項目，先處理好再上架。");
    return 1;
  }
  const secrets = Object.values(checks.env);

  console.log("\n【2/4】建置網站");
  const build = await run("npm run build", { secrets });
  if (build.code !== 0) {
    console.log("\n❌ 建置失敗：通常是程式改壞了。請把上面的錯誤訊息給 Codex 看，請它修好再上架。");
    return 1;
  }

  console.log("\n【3/4】上架到 Cloudflare");
  const deploy = await run("npx wrangler deploy", { secrets });
  if (deploy.code !== 0) {
    console.log(`\n❌ ${explainWranglerError(deploy.output)}`);
    return 1;
  }
  const url = extractWorkersUrl(deploy.output);

  console.log("\n【4/4】上傳伺服器金鑰（LINE 功能要用）");
  const upload = await run("npx wrangler secret bulk", { input: secretsJson(checks.env), secrets });
  if (upload.code !== 0) {
    console.log(`\n❌ 網站已經上架，但伺服器金鑰沒上傳成功。${explainWranglerError(upload.output)}`);
    return 1;
  }

  console.log("\n🎉 上架完成！");
  console.log(url ? `網址：${url}` : "網址：請看上面 wrangler 印出的 https://….workers.dev");
  console.log("下一步：回到 Supabase 後台 → Authentication → URL Configuration，");
  console.log("  Site URL 填上面的網址；Redirect URLs 加一行「網址/**」。第一次上架才需要做。");
  return 0;
}

process.exitCode = await main();
