// 查詢某班目前連動的 LINE 官方帳號資訊（bot 名稱/ID/頭像），同時可當連線測試。
// GET /api/line/info?c=<class_id>
// 需要 Cloudflare 金鑰 SUPABASE_URL、SUPABASE_SERVICE_ROLE_KEY（上架腳本會自動上傳）
// Node.js uses a different outbound network path from the former Edge function.
import { UpstreamError, upstreamJson, validClassId } from "../../server/line/upstream.js";

const SB_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

const json = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export async function handler(req: Request): Promise<Response> {
  if (req.method !== "GET") return json({ ok: false, error: "method not allowed" }, 405);
  const url = new URL(req.url);
  const classId = url.searchParams.get("c");
  if (!validClassId(classId)) return json({ ok: false, error: "missing or invalid c" }, 400);
  if (!SB_URL || !SB_KEY) return json({ ok: false, code: "server_env_missing", error: "網站伺服器尚未完成連線設定，請聯絡管理員。" }, 503);

  try {
    const rows = await upstreamJson<Array<{ channel_token: string }>>("database",
      `${SB_URL}/rest/v1/line_channels?class_id=eq.${classId}&select=channel_token`,
      { headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` } });
    if (!Array.isArray(rows)) throw new UpstreamError("database", "upstream_invalid_json");
    const token = rows?.[0]?.channel_token;
    if (!token) return json({ ok: false, code: "not_connected", error: "本班尚未儲存 LINE 連線設定。" });
    if (typeof token !== "string") throw new UpstreamError("database", "upstream_invalid_json");
    const bot = await upstreamJson<{ displayName: string; basicId: string; pictureUrl?: string }>(
      "bot_info", "https://api.line.me/v2/bot/info", { headers: { Authorization: `Bearer ${token}` } });
    if (typeof bot?.displayName !== "string" || !bot.displayName.trim()
      || typeof bot?.basicId !== "string" || !bot.basicId.trim()) {
      throw new UpstreamError("bot_info", "upstream_invalid_json");
    }
    return json({ ok: true, displayName: bot.displayName, basicId: bot.basicId, pictureUrl: bot.pictureUrl ?? null });
  } catch (error) {
    if (error instanceof UpstreamError) {
      const source = error.stage === "database" ? "班級資料庫" : "LINE 帳號查詢";
      const message = error.code === "upstream_timeout"
        ? `${source}回應逾時，請稍後重試；不需要重新貼上金鑰。`
        : error.stage === "bot_info" && error.upstreamStatus === 401
          ? "LINE 未接受目前的連線憑證，請由管理員檢查；請勿自行重發 token。"
          : `${source}暫時無法完成，請稍後重試。`;
      return json({ ok: false, code: error.code, stage: error.stage, error: message }, error.code === "upstream_timeout" ? 504 : 502);
    }
    return json({ ok: false, error: "網站帳號查詢暫時無法完成，請稍後重試。" }, 500);
  }
}

// Web Standard handler keeps the raw Request body for signatures.
export default { fetch: handler };
