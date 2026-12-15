// Authenticated LINE controls. Credentials and upstream bodies never leave the server.
import { validClassId } from "./upstream.js";

export const SB_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
export const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

export class ControlError extends Error {
  constructor(public readonly status: number, public readonly code: string, public readonly userMessage: string) {
    super(code);
  }
}

export const json = (payload: unknown, status = 200) => new Response(JSON.stringify(payload), {
  status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
});
export const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
export const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
export const integer = (value: unknown): number | null =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
export const normalizeKeyword = (value: string) => value.normalize("NFKC").trim().toLowerCase();
export const reservedKeyword = (value: string) =>
  /公告|布告欄/.test(value) || ["今日聯絡簿", "聯絡簿", "說明", "help"].includes(value);

type Stage = "auth" | "database" | "line_read" | "line_validate" | "line_send";
export type UpstreamResult = { status: number; data: unknown; requestId: string | null; acceptedRequestId: string | null };

/** Deadline includes body consumption; manual redirects never forward Authorization. */
export async function request(stage: Stage, url: string, init: RequestInit = {}, timeoutMs = 6000): Promise<UpstreamResult> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new ControlError(504, "upstream_timeout", "服務回應逾時，請稍後重試。"));
    }, timeoutMs);
  });
  try {
    return await Promise.race([
      (async () => {
        const response = await fetch(url, { ...init, redirect: "manual", signal: controller.signal });
        if (response.status >= 300 && response.status < 400) {
          void response.body?.cancel().catch(() => undefined);
          throw new ControlError(502, "upstream_redirect", "服務拒絕非預期轉址，請稍後重試。");
        }
        const raw = await response.text();
        // Error bodies can contain echoed message content. Never expose or log them.
        let data: unknown = null;
        if (raw) {
          try { data = JSON.parse(raw); }
          catch {
            if (response.ok && stage !== "line_send") throw new ControlError(502, "upstream_invalid_json", "服務回傳資料不完整，請稍後重試。");
          }
        }
        return { status: response.status, data, requestId: response.headers.get("x-line-request-id"), acceptedRequestId: response.headers.get("x-line-accepted-request-id") };
      })(), deadline,
    ]);
  } catch (error) {
    if (error instanceof ControlError) throw error;
    throw new ControlError(502, "upstream_network", "服務暫時無法連線，請稍後重試。");
  } finally { clearTimeout(timer); }
}

export function dbHeaders(authorization = `Bearer ${SB_KEY}`) {
  return { apikey: SB_KEY, Authorization: authorization, "Content-Type": "application/json" };
}

export async function database<T>(path: string, init: RequestInit = {}): Promise<T> {
  const result = await request("database", `${SB_URL}/rest/v1/${path}`, { ...init, headers: { ...dbHeaders(), ...(init.headers as Record<string, string>) } });
  if (result.status < 200 || result.status >= 300) throw new ControlError(503, "database_unavailable", "LINE 功能資料暫時無法讀取，請稍後再試。");
  return result.data as T;
}
export const rpc = <T>(name: string, args: Record<string, unknown>) => database<T>(`rpc/${name}`, { method: "POST", body: JSON.stringify(args) });

export async function bodyJson(req: Request): Promise<Record<string, unknown>> {
  if (!/^application\/json(?:;|$)/i.test(req.headers.get("content-type") ?? "")) throw new ControlError(415, "json_required", "請使用 JSON 格式送出。");
  const contentLength = Number(req.headers.get("content-length") ?? 0);
  if (contentLength > 400000) throw new ControlError(413, "body_too_large", "送出內容過長。");
  // Reader bounds memory even when Content-Length is absent or incorrect.
  const reader = req.body?.getReader();
  if (!reader) throw new ControlError(400, "body_invalid", "送出內容格式不正確。");
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 400000) { await reader.cancel(); throw new ControlError(413, "body_too_large", "送出內容過長。"); }
      chunks.push(chunk.value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let parsed: unknown;
  try { parsed = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new ControlError(400, "body_invalid", "送出內容格式不正確。"); }
  const result = record(parsed);
  if (!result) throw new ControlError(400, "body_invalid", "送出內容格式不正確。");
  return result;
}

export function classIdFrom(req: Request): string {
  const id = new URL(req.url).searchParams.get("c");
  if (!validClassId(id)) throw new ControlError(400, "class_invalid", "班級識別碼不正確。");
  if (!SB_URL || !SB_KEY) throw new ControlError(503, "server_env_missing", "網站伺服器尚未完成 LINE 功能設定。");
  return id;
}

export async function requireOwner(req: Request, classId: string, includeChannel = true): Promise<{ userId: string; token: string }> {
  const authorization = req.headers.get("authorization") ?? "";
  if (!/^Bearer [^\s]{20,8192}$/i.test(authorization)) throw new ControlError(401, "unauthorized", "請先登入老師帳號。");
  const auth = await request("auth", `${SB_URL}/auth/v1/user`, { headers: dbHeaders(authorization) });
  if (auth.status === 401 || auth.status === 403) throw new ControlError(401, "unauthorized", "登入已失效，請重新登入。");
  if (auth.status !== 200) throw new ControlError(503, "auth_unavailable", "暫時無法確認登入狀態。");
  const userId = text(record(auth.data)?.id);
  if (!validClassId(userId)) throw new ControlError(401, "unauthorized", "登入已失效，請重新登入。");
  const classes = await database<Array<{ id: string; archived_at: string | null }>>(`classes?id=eq.${classId}&teacher_id=eq.${userId}&select=id,archived_at&limit=1`);
  if (!Array.isArray(classes)) throw new ControlError(503, "database_invalid", "班級資料格式不完整。");
  if (!classes[0] || classes[0].id !== classId) throw new ControlError(403, "not_owner", "只有班級建立者能管理本班 LINE 功能。");
  if (classes[0].archived_at) throw new ControlError(409, "class_archived", "班級已封存，不能管理 LINE 功能。");
  if (!includeChannel) return { userId, token: "" };
  const rows = await database<Array<{ channel_token: string }>>(`line_channels?class_id=eq.${classId}&select=channel_token&limit=1`);
  if (!Array.isArray(rows) || !rows[0] || typeof rows[0].channel_token !== "string" || !rows[0].channel_token) throw new ControlError(409, "not_connected", "請先完成本班 LINE 連動。");
  return { userId, token: rows[0].channel_token };
}

export function failure(error: unknown): Response {
  const safe = error instanceof ControlError ? error : new ControlError(500, "internal_error", "LINE 功能暫時無法完成，請稍後重試。");
  return json({ ok: false, code: safe.code, error: safe.userMessage, retryable: safe.status >= 500, terminal: safe.status < 500 }, safe.status);
}
