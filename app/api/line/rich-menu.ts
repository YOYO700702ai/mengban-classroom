import { buildThreeColumnRichMenu, inspectRichMenuImage, parseRichMenuActions } from "../../server/line/richMenu.js";
import { validClassId } from "../../server/line/upstream.js";

const SB_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const MAX_IMAGE_BYTES = 1024 * 1024;

type Stage = "auth" | "database" | "line_read" | "line_validate" | "line_create" | "line_upload" | "line_default" | "line_cleanup";

class SafeApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, public readonly messageForUser: string) {
    super(code);
  }
}

const json = (obj: unknown, status = 200) => new Response(JSON.stringify(obj), {
  status,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
});

async function safeRequest<T>(
  stage: Stage,
  url: string,
  init: RequestInit,
  consume: (response: Response) => Promise<T>,
  timeoutMs = 4000,
): Promise<T> {
  const started = Date.now();
  const controller = new AbortController();
  let status: number | undefined;
  let code: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new SafeApiError(504, "upstream_timeout", "LINE 控制服務暫時無法完成，請稍後重試。"));
    }, timeoutMs);
  });
  try {
    return await Promise.race([
      (async () => {
        const response = await fetch(url, { ...init, redirect: "manual", signal: controller.signal });
        status = response.status;
        if (status >= 300 && status < 400) {
          void response.body?.cancel().catch(() => undefined);
          throw new SafeApiError(502, "upstream_http", "LINE 控制服務拒絕非預期轉址，請稍後重試。");
        }
        return consume(response);
      })(),
      deadline,
    ]);
  } catch (error) {
    const safe = error instanceof SafeApiError
      ? error
      : new SafeApiError(502, "upstream_network", "LINE 控制服務暫時無法完成，請稍後重試。");
    code = safe.code;
    throw safe;
  } finally {
    clearTimeout(timer);
    // Fixed metadata only: never log URLs, IDs, response bodies, images or credentials.
    console.info(JSON.stringify({ event: "line_rich_menu_upstream", stage, duration_ms: Date.now() - started, status, code }));
  }
}

async function readJson<T>(stage: Stage, url: string, init: RequestInit, allowed = [200]): Promise<T> {
  return safeRequest(stage, url, init, async (response) => {
    if (!allowed.includes(response.status)) {
      void response.body?.cancel().catch(() => undefined);
      if (stage === "auth" && response.status === 401) {
        throw new SafeApiError(401, "unauthorized", "登入狀態已失效，請重新登入。");
      }
      throw new SafeApiError(502, "upstream_http", "LINE 控制服務暫時無法完成，請稍後重試。");
    }
    let text: string;
    try { text = await response.text(); }
    catch { throw new SafeApiError(502, "upstream_network", "LINE 控制服務暫時無法完成，請稍後重試。"); }
    try { return JSON.parse(text) as T; }
    catch { throw new SafeApiError(502, "upstream_invalid_json", "LINE 控制服務暫時無法完成，請稍後重試。"); }
  });
}

async function expectEmpty(stage: Stage, url: string, init: RequestInit, allowed = [200]): Promise<Response> {
  return safeRequest(stage, url, init, async (response) => {
    if (!allowed.includes(response.status)) {
      void response.body?.cancel().catch(() => undefined);
      if (stage === "line_validate" && response.status === 400) {
        throw new SafeApiError(422, "line_validation_failed", "LINE 拒絕這組圖文選單設定，請檢查圖片與三格動作。");
      }
      throw new SafeApiError(502, "upstream_http", "LINE 控制服務暫時無法完成，請稍後重試。");
    }
    void response.body?.cancel().catch(() => undefined);
    return response;
  }, stage === "line_upload" ? 8000 : 4000);
}

function bearer(req: Request): string {
  const value = req.headers.get("authorization") ?? "";
  const match = /^Bearer ([^\s]+)$/i.exec(value);
  if (!match || match[1].length < 20 || match[1].length > 8192) {
    throw new SafeApiError(401, "unauthorized", "請先登入老師帳號。");
  }
  return match[1];
}

function dbHeaders(authorization = `Bearer ${SB_KEY}`): Record<string, string> {
  return { apikey: SB_KEY, Authorization: authorization, "Content-Type": "application/json" };
}

async function requireOwner(req: Request, classId: string): Promise<{ token: string; className: string }> {
  const sessionToken = bearer(req);
  const user = await readJson<{ id?: unknown }>("auth", `${SB_URL}/auth/v1/user`, {
    headers: dbHeaders(`Bearer ${sessionToken}`),
  });
  if (typeof user?.id !== "string" || !validClassId(user.id)) {
    throw new SafeApiError(401, "unauthorized", "登入狀態已失效，請重新登入。");
  }
  const classes = await readJson<Array<{ id?: unknown; name?: unknown }>>(
    "database",
    `${SB_URL}/rest/v1/classes?id=eq.${classId}&teacher_id=eq.${user.id}&select=id,name&limit=1`,
    { headers: dbHeaders() },
  );
  if (!Array.isArray(classes)) throw new SafeApiError(502, "database_invalid", "班級資料暫時無法確認。");
  if (!classes[0]) throw new SafeApiError(403, "not_owner", "只有班級建立者可以控制 LINE 圖文選單。");
  if (classes[0].id !== classId) throw new SafeApiError(502, "database_invalid", "班級資料暫時無法確認。");
  const channels = await readJson<Array<{ channel_token?: unknown }>>(
    "database",
    `${SB_URL}/rest/v1/line_channels?class_id=eq.${classId}&select=channel_token&limit=1`,
    { headers: dbHeaders() },
  );
  if (!Array.isArray(channels)) throw new SafeApiError(502, "database_invalid", "班級資料暫時無法確認。");
  if (!channels[0]) throw new SafeApiError(409, "not_connected", "請先完成本班的 LINE 連動。");
  const token = channels[0]?.channel_token;
  if (typeof token !== "string" || !token) throw new SafeApiError(502, "database_invalid", "班級 LINE 連線資料格式不正確。");
  return { token, className: typeof classes[0].name === "string" ? classes[0].name : "班級" };
}

const lineHeaders = (token: string, contentType?: string): Record<string, string> => ({
  Authorization: `Bearer ${token}`,
  ...(contentType ? { "Content-Type": contentType } : {}),
});

async function defaultMenuId(token: string): Promise<string | null> {
  return safeRequest("line_read", "https://api.line.me/v2/bot/user/all/richmenu", { headers: lineHeaders(token) }, async (response) => {
    if (response.status === 404) {
      void response.body?.cancel().catch(() => undefined);
      return null;
    }
    if (response.status !== 200) {
      void response.body?.cancel().catch(() => undefined);
      throw new SafeApiError(502, "upstream_http", "無法讀取 LINE 目前的圖文選單。");
    }
    let text: string;
    try { text = await response.text(); }
    catch { throw new SafeApiError(502, "upstream_network", "無法讀取 LINE 目前的圖文選單。"); }
    let data: unknown;
    try { data = JSON.parse(text); }
    catch { throw new SafeApiError(502, "upstream_invalid_json", "無法讀取 LINE 目前的圖文選單。"); }
    const id = (data as { richMenuId?: unknown } | null)?.richMenuId;
    if (typeof id !== "string" || !id) throw new SafeApiError(502, "upstream_invalid_json", "無法讀取 LINE 目前的圖文選單。");
    return id;
  });
}

function safeMenuText(value: FormDataEntryValue | null, fallback: string, max: number, code: string): string {
  const text = typeof value === "string" ? value.trim() : "";
  const result = text || fallback;
  if (Array.from(result).length > max) throw new SafeApiError(400, code, "圖文選單名稱或選單列文字太長。");
  return result;
}

async function handleGet(token: string): Promise<Response> {
  const id = await defaultMenuId(token);
  if (!id) return json({ ok: true, hasDefault: false, defaultId: null, name: null, chatBarText: null });
  const menu = await readJson<{ name?: unknown; chatBarText?: unknown }>(
    "line_read",
    `https://api.line.me/v2/bot/richmenu/${encodeURIComponent(id)}`,
    { headers: lineHeaders(token) },
  );
  if (typeof menu?.name !== "string" || typeof menu?.chatBarText !== "string") {
    throw new SafeApiError(502, "upstream_invalid_json", "無法讀取 LINE 目前的圖文選單。");
  }
  return json({
    ok: true,
    hasDefault: true,
    defaultId: id,
    name: menu.name,
    chatBarText: menu.chatBarText,
  });
}

async function cleanupNewMenu(token: string, richMenuId: string): Promise<void> {
  try {
    await expectEmpty(
      "line_cleanup",
      `https://api.line.me/v2/bot/richmenu/${encodeURIComponent(richMenuId)}`,
      { method: "DELETE", headers: lineHeaders(token) },
      [200, 404],
    );
  } catch {
    // Best effort only. Never hide the original publish failure or delete an old menu.
  }
}

async function handlePost(req: Request, token: string, className: string): Promise<Response> {
  if (!/^multipart\/form-data(?:;|$)/i.test(req.headers.get("content-type") ?? "")) {
    throw new SafeApiError(415, "multipart_required", "請使用圖檔上傳表單。");
  }
  let form: FormData;
  try { form = await req.formData(); }
  catch { throw new SafeApiError(400, "multipart_invalid", "無法讀取上傳內容。"); }
  const image = form.get("image");
  if (!image || typeof image === "string" || typeof image.arrayBuffer !== "function") {
    throw new SafeApiError(400, "image_required", "請選擇 PNG 或 JPEG 圖檔。");
  }
  if (image.size <= 0 || image.size > MAX_IMAGE_BYTES) {
    throw new SafeApiError(400, "image_size_invalid", "圖檔必須小於或等於 1 MB。");
  }
  const imageBytes = new Uint8Array(await image.arrayBuffer());
  const metadata = inspectRichMenuImage(imageBytes);
  if (!metadata || (image.type && image.type !== metadata.mime)) {
    throw new SafeApiError(400, "image_format_invalid", "圖檔內容必須是真正的 PNG 或 JPEG。");
  }
  if (metadata.width < 800 || metadata.width > 2500 || metadata.height < 250
    || metadata.width / metadata.height < 1.45) {
    throw new SafeApiError(400, "image_dimensions_invalid", "圖檔尺寸不符合 LINE 圖文選單規格。");
  }
  let rawActions: unknown;
  try { rawActions = JSON.parse(String(form.get("actions") ?? "")); }
  catch { throw new SafeApiError(400, "actions_invalid", "三格動作設定格式不正確。"); }
  let actions;
  try { actions = parseRichMenuActions(rawActions); }
  catch (error) {
    const code = error instanceof Error ? error.message : "actions_invalid";
    throw new SafeApiError(400, code, code === "action_required" ? "三格中至少要設定一個動作。" : "三格動作設定不正確。");
  }
  const fallbackName = `${className || "班級"}三格圖文選單`;
  const menuName = safeMenuText(form.get("menuName"), fallbackName, 300, "menu_name_too_long");
  const chatBarText = safeMenuText(form.get("chatBarText"), "開啟班級選單", 14, "chat_bar_text_too_long");
  const richMenu = buildThreeColumnRichMenu(metadata.width, metadata.height, actions, menuName, chatBarText);
  const expectedDefaultId = form.get("expectedDefaultId");
  if (typeof expectedDefaultId !== "string") {
    throw new SafeApiError(400, "expected_default_required", "請先重新讀取 LINE 目前的圖文選單狀態。");
  }
  const previousId = await defaultMenuId(token);
  if ((previousId ?? "") !== expectedDefaultId) {
    throw new SafeApiError(409, "default_changed", "LINE 預設選單已在其他地方變更。請重新整理控制頁，確認後再發布。");
  }

  await expectEmpty("line_validate", "https://api.line.me/v2/bot/richmenu/validate", {
    method: "POST",
    headers: lineHeaders(token, "application/json"),
    body: JSON.stringify(richMenu),
  });

  const created = await readJson<{ richMenuId?: unknown }>("line_create", "https://api.line.me/v2/bot/richmenu", {
    method: "POST",
    headers: lineHeaders(token, "application/json"),
    body: JSON.stringify(richMenu),
  });
  if (typeof created?.richMenuId !== "string" || !created.richMenuId) {
    throw new SafeApiError(502, "upstream_invalid_json", "LINE 沒有回傳新圖文選單識別碼。");
  }
  const richMenuId = created.richMenuId;
  try {
    await expectEmpty("line_upload", `https://api-data.line.me/v2/bot/richmenu/${encodeURIComponent(richMenuId)}/content`, {
      method: "POST",
      headers: lineHeaders(token, metadata.mime),
      body: new Blob([imageBytes], { type: metadata.mime }),
    });
  } catch (error) {
    await cleanupNewMenu(token, richMenuId);
    throw error;
  }
  const latestDefaultId = await defaultMenuId(token);
  if ((latestDefaultId ?? "") !== expectedDefaultId) {
    await cleanupNewMenu(token, richMenuId);
    throw new SafeApiError(409, "default_changed", "LINE 預設選單已在其他地方變更。請重新整理控制頁，確認後再發布。");
  }
  try {
    await expectEmpty("line_default", `https://api.line.me/v2/bot/user/all/richmenu/${encodeURIComponent(richMenuId)}`, {
      method: "POST",
      headers: lineHeaders(token),
    });
  } catch (error) {
    if (error instanceof SafeApiError && ["upstream_timeout", "upstream_network"].includes(error.code)) {
      // LINE may have accepted the switch before the connection failed. Deleting the new menu here
      // could remove the now-active default, so keep both menus and require a fresh status check.
      throw new SafeApiError(error.status, "publish_result_unknown", "LINE 是否完成切換目前無法確認。請先重新整理控制頁查看狀態，不要立刻重複發布。");
    }
    await cleanupNewMenu(token, richMenuId);
    throw error;
  }
  return json({ ok: true, name: menuName, chatBarText, replacedExisting: previousId !== null });
}

export async function handler(req: Request): Promise<Response> {
  if (req.method !== "GET" && req.method !== "POST") return json({ ok: false, code: "method_not_allowed", error: "method not allowed" }, 405);
  const classId = new URL(req.url).searchParams.get("c");
  if (!validClassId(classId)) return json({ ok: false, code: "class_invalid", error: "missing or invalid c" }, 400);
  if (!SB_URL || !SB_KEY) return json({ ok: false, code: "server_env_missing", error: "網站伺服器尚未完成連線設定。" }, 503);
  try {
    const { token, className } = await requireOwner(req, classId);
    return req.method === "GET" ? await handleGet(token) : await handlePost(req, token, className);
  } catch (error) {
    const safe = error instanceof SafeApiError
      ? error
      : new SafeApiError(500, "internal_error", "LINE 控制服務暫時無法完成，請稍後重試。");
    return json({ ok: false, code: safe.code, error: safe.messageForUser }, safe.status);
  }
}

export default { fetch: handler };
