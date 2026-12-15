export type UpstreamStage = "database" | "bot_info" | "reply";
export type UpstreamCode = "upstream_timeout" | "upstream_http" | "upstream_invalid_json" | "upstream_network";

export class UpstreamError extends Error {
  constructor(
    public readonly stage: UpstreamStage,
    public readonly code: UpstreamCode,
    public readonly upstreamStatus?: number,
  ) {
    // Never include request URLs, headers, response bodies or raw exceptions.
    super(code);
  }
}

/** The deadline covers both response headers and body, not just fetch(). */
export async function upstreamJson<T>(
  stage: UpstreamStage,
  url: string,
  init: RequestInit,
  timeoutMs = stage === "database" ? 6000 : 8000,
): Promise<T> {
  const started = Date.now();
  const controller = new AbortController();
  let status: number | undefined;
  let code: UpstreamCode | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new UpstreamError(stage, "upstream_timeout"));
      controller.abort();
    }, timeoutMs);
  });
  try {
    return await Promise.race([
      (async () => {
        // Workers supports manual/follow, not error. A manual 3xx is rejected
        // by response.ok below, so Authorization never follows a redirect.
        const response = await fetch(url, { ...init, signal: controller.signal, redirect: "manual" });
        status = response.status;
        if (!response.ok) {
          void response.body?.cancel().catch(() => undefined);
          throw new UpstreamError(stage, "upstream_http", status);
        }
        const body = await response.text();
        try { return (body ? JSON.parse(body) : null) as T; }
        catch { throw new UpstreamError(stage, "upstream_invalid_json", status); }
      })(),
      deadline,
    ]);
  } catch (error) {
    const safe = error instanceof UpstreamError ? error : new UpstreamError(stage, "upstream_network", status);
    code = safe.code;
    throw safe;
  } finally {
    clearTimeout(timer);
    // Fixed metadata only: no credentials, class IDs, URLs or message content.
    console.info(JSON.stringify({ event: "line_upstream", stage, duration_ms: Date.now() - started, status, code }));
  }
}

export const validClassId = (value: string | null): value is string =>
  !!value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
