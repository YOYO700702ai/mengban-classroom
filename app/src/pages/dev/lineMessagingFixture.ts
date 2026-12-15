// Development-only in-memory transport. Never calls fetch or a database.
import { LineApiError } from "../../lib/lineApi";

type Job = { id: string; idempotencyKey: string; text: string; notificationDisabled: boolean; status: string; estimatedRecipients: number; quotaRemainingBefore: number; createdAt: string };
type Keyword = { id: string; keyword: string; replyText: string; enabled: boolean };
export const LINE_FIXTURE_CLASS = "line-fixture-class";
export const lineFixtureControls = { quotaDown: false, failSendOnce: false, failResolveOnce: false, conflictOnce: false };
let used = 24;
let revision = 3;
let history: Job[] = [];
let keywords: Keyword[] = [];
export function resetLineFixture() {
  Object.assign(lineFixtureControls, { quotaDown: false, failSendOnce: false, failResolveOnce: false, conflictOnce: false });
  used = 24; revision = 3;
  keywords = [
    { id: "a1000000-0000-4000-8000-000000000001", keyword: "接送規則", replyText: "請在下午四點到校門口等候，謝謝。", enabled: true },
    { id: "a1000000-0000-4000-8000-000000000002", keyword: "美勞用品", replyText: "請準備彩色筆、剪刀與膠水。", enabled: false },
  ];
  history = [
    { id: "fixture-unknown", idempotencyKey: "b1000000-0000-4000-8000-000000000001", text: "這是一則接收結果未知的測試公告，可演練人工核對結案。", notificationDisabled: true, status: "unknown", estimatedRecipients: 24, quotaRemainingBefore: 176, createdAt: "2026-11-08T03:30:00Z" },
    { id: "fixture-accepted", idempotencyKey: "b1000000-0000-4000-8000-000000000002", text: "明天請帶美勞用具，放學時間照常。", notificationDisabled: false, status: "accepted", estimatedRecipients: 24, quotaRemainingBefore: 200, createdAt: "2026-11-08T03:00:00Z" },
  ];
  sessionStorage.removeItem(`line-broadcast-pending:${LINE_FIXTURE_CLASS}`);
}
resetLineFixture();

const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const error = (code: string, message: string, status = 409, payload: Record<string, unknown> = {}): never => {
  throw new LineApiError(code, message, status, { ok: false, ...payload });
};
export async function requestLineFixture(path: string, init: RequestInit = {}): Promise<unknown> {
  if (!import.meta.env.DEV || !["localhost", "127.0.0.1"].includes(location.hostname)
    || location.pathname !== "/dev/line-messaging-preview" || new URLSearchParams(location.search).get("fixture") !== "workflow") {
    return error("fixture_disabled", "本機測試未啟用。", 403);
  }
  const url = new URL(path, location.origin);
  if (url.origin !== location.origin || url.searchParams.get("c") !== LINE_FIXTURE_CLASS)
    return error("fixture_class", "測試班級不符。", 400);
  const body = typeof init.body === "string" ? JSON.parse(init.body) : {};
  const method = init.method ?? "GET";
  if (url.pathname === "/api/line/keywords") {
    if (method === "GET") return copy({ ok: true, keywords, revision });
    if (method !== "PUT") return error("fixture_method", "測試方法不符。", 405);
    if (lineFixtureControls.conflictOnce) { lineFixtureControls.conflictOnce = false; revision++; }
    if (body.expectedRevision !== revision) return error("revision_conflict", "其他人已更新自訂回覆，請重新載入。", 409);
    keywords = copy(body.keywords); revision++;
    return copy({ ok: true, keywords, revision });
  }
  if (url.pathname !== "/api/line/broadcast") return error("fixture_route", "此操作不在本機測試範圍。", 404);
  if (method === "GET") return copy({ ok: true, quota: lineFixtureControls.quotaDown ? null : {
    type: "limited", limit: 200, used, remaining: Math.max(0, 200 - used), estimatedRecipients: 24,
    estimateDate: "2026-11-07", estimatedBroadcastsRemaining: Math.floor(Math.max(0, 200 - used) / 24), estimateWarning: "",
  }, quotaError: lineFixtureControls.quotaDown ? "測試：額度暫時無法更新，僅可核對與重試原公告。" : "", history });
  if (method !== "POST") return error("fixture_method", "測試方法不符。", 405);
  let job = history.find(item => item.idempotencyKey === body.idempotencyKey);
  if (body.intent === "resolve") {
    if (!job || body.confirmed !== true) return error("job_missing", "查無待核對的測試公告。");
    if (lineFixtureControls.failResolveOnce) { lineFixtureControls.failResolveOnce = false; return error("job_busy", "測試：結案暫時失敗，請重試。"); }
    if (!["unknown", "expired", "resolved"].includes(job.status)) return error("not_resolvable", "此公告不能人工結案。");
    job.status = "resolved";
    return { ok: true, resolved: true, jobId: job.id };
  }
  if (body.intent !== "send") return error("fixture_intent", "測試操作不符。", 400);
  if (job?.status === "accepted") return { ok: true, accepted: true, alreadyAccepted: true };
  if (job?.status === "resolved") return error("job_resolved", "此公告已人工核對結案。", 409, { terminal: true });
  if (job?.status === "unknown") return error("result_unknown", "請先到 LINE 後台核對。", 409, { terminal: true });
  if (!job) {
    if (lineFixtureControls.quotaDown) return error("quota_unavailable", "測試：無法取得額度。", 503, { retryable: true });
    if (used + 24 > 200) return error("quota_insufficient", "測試額度不足。", 409, { terminal: true });
    job = { id: crypto.randomUUID(), idempotencyKey: body.idempotencyKey, text: body.text, notificationDisabled: body.notificationDisabled, status: "retryable", estimatedRecipients: 24, quotaRemainingBefore: 200 - used, createdAt: new Date().toISOString() };
    history.unshift(job);
  }
  if (lineFixtureControls.failSendOnce) { lineFixtureControls.failSendOnce = false; return error("network_error", "測試：連線中斷，請安全重試同一則公告。", 503, { retryable: true }); }
  job.status = "accepted"; used += 24;
  return { ok: true, accepted: true };
}
