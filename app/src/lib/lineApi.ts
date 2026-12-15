import { supabase, fixtureRequested } from "./supabase";

const LINE_API_TIMEOUT_MS = 50_000;

export class LineApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 0,
    public readonly payload: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "LineApiError";
  }
}

export async function lineApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (import.meta.env.DEV && fixtureRequested && location.pathname === "/dev/line-messaging-preview") {
    const { requestLineFixture } = await import("../pages/dev/lineMessagingFixture");
    return requestLineFixture(path, init) as Promise<T>;
  }
  if (!supabase) throw new LineApiError("not_configured", "網站尚未設定登入服務。");
  const url = new URL(path, window.location.origin);
  if (url.origin !== window.location.origin || !url.pathname.startsWith("/api/line/")) {
    throw new LineApiError("invalid_endpoint", "LINE 控制請求位置不正確。");
  }
  const { data, error } = await supabase.auth.getSession();
  const accessToken = data.session?.access_token;
  if (error || !accessToken) throw new LineApiError("unauthorized", "請重新登入老師帳號。");

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), LINE_API_TIMEOUT_MS);
  try {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${accessToken}`);
    if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    const response = await fetch(url, {
      ...init,
      headers,
      credentials: "same-origin",
      redirect: "error",
      signal: controller.signal,
    });
    let payload: unknown;
    try { payload = JSON.parse(await response.text()); }
    catch { throw new LineApiError("invalid_response", "LINE 控制服務回應格式不正確。"); }
    if (!response.ok || !payload || typeof payload !== "object" || (payload as { ok?: unknown }).ok !== true) {
      const code = payload && typeof payload === "object" && typeof (payload as { code?: unknown }).code === "string"
        ? (payload as { code: string }).code
        : `http_${response.status}`;
      const message = payload && typeof payload === "object" && typeof (payload as { error?: unknown }).error === "string"
        ? (payload as { error: string }).error
        : "LINE 控制服務暫時無法完成，請稍後重試。";
      throw new LineApiError(code, message, response.status,
        payload && typeof payload === "object" ? payload as Record<string, unknown> : {});
    }
    return payload as T;
  } catch (error) {
    if (error instanceof LineApiError) throw error;
    if (controller.signal.aborted) throw new LineApiError("request_timeout", "LINE 控制請求逾時，請稍後重試。");
    throw new LineApiError("network_error", "無法連線到 LINE 控制服務，請檢查網路後重試。");
  } finally {
    window.clearTimeout(timer);
  }
}
