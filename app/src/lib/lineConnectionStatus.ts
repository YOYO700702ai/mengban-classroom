export type LineBotInfo = {
  ok: boolean;
  displayName?: string;
  basicId?: string;
  pictureUrl?: string | null;
  error?: string;
};

export const LINE_INFO_TIMEOUT_MS = 20_000;
export const LINE_INFO_TIMEOUT_MESSAGE = "帳號查詢逾時，請稍後重新查詢；目前尚未確認連線正常。";
export const LINE_INFO_NETWORK_MESSAGE = "無法連線到網站的帳號查詢服務，請檢查網路後重新查詢。";

// 只採用公開帳號欄位與固定錯誤訊息，不把伺服器原始 error 或回應內容顯示在畫面上。
export function parseLineInfoResponse(status: number, payload: unknown): LineBotInfo {
  const body = payload && typeof payload === "object" && !Array.isArray(payload)
    ? payload as Record<string, unknown>
    : null;

  if (status >= 200 && status < 300 && body?.ok === true) {
    if (typeof body.displayName !== "string" || !body.displayName.trim()
      || typeof body.basicId !== "string" || !body.basicId.trim()) {
      return { ok: false, error: "網站回傳的帳號資訊不完整，請重新查詢。" };
    }
    return {
      ok: true,
      displayName: body.displayName,
      basicId: body.basicId,
      pictureUrl: typeof body.pictureUrl === "string" && body.pictureUrl.startsWith("https://")
        ? body.pictureUrl : null,
    };
  }

  const database = body?.stage === "database";
  switch (body?.code) {
    case "upstream_timeout":
      return { ok: false, error: database
        ? "讀取班級連動資料逾時，請稍後重新查詢。"
        : "LINE 帳號查詢逾時，請稍後重新查詢；目前尚未確認連線正常。" };
    case "upstream_http":
      return { ok: false, error: database
        ? "網站無法讀取班級連動資料，請稍後重新查詢。"
        : "LINE 帳號查詢未成功，請稍後重新查詢；若持續失敗，再檢查連動設定。" };
    case "upstream_invalid_json":
      return { ok: false, error: database
        ? "班級連動資料服務回應格式異常，請稍後重新查詢。"
        : "LINE 帳號查詢回應格式異常，請稍後重新查詢。" };
    case "upstream_network":
      return { ok: false, error: database
        ? "網站暫時無法連線到班級資料服務，請稍後重新查詢。"
        : "網站暫時無法連線到 LINE，請稍後重新查詢。" };
    case "server_env_missing":
      return { ok: false, error: "網站的伺服器連動設定尚未完成，請聯絡管理者檢查。" };
    case "not_connected":
      return { ok: false, error: "本班尚未儲存完整的 LINE 連動金鑰。" };
  }

  if (status === 504 || status === 408) return { ok: false, error: LINE_INFO_TIMEOUT_MESSAGE };
  if (status < 200 || status >= 300) {
    return { ok: false, error: `網站帳號查詢服務暫時無法使用（HTTP ${status}），請稍後重新查詢。` };
  }
  return { ok: false, error: "網站帳號查詢回應格式異常，請稍後重新查詢。" };
}
