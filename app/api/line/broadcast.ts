import { ControlError, bodyJson, classIdFrom, database, failure, integer, json, record, request, requireOwner, rpc, text } from "../../server/line/control.js";
import { validClassId } from "../../server/line/upstream.js";

const LINE = "https://api.line.me";
type Quota = { type: "limited" | "none"; limit: number | null; used: number; remaining: number | null; estimatedRecipients: number | null; estimateDate: string | null; estimatedBroadcastsRemaining: number | null; estimateWarning: string };
type Job = { id: string; idempotency_key: string; content_fingerprint: string; bot_user_id: string; message_text: string; notification_disabled: boolean; status: string; estimated_recipient_count: number | null; quota_limit: number | null; quota_usage_before: number | null; quota_remaining_before: number | null; line_request_id: string | null; accepted_request_id: string | null; last_http_status: number | null; accepted_at: string | null; resolved_at: string | null; created_at: string };
type Claim = { ok?: boolean; action?: string; status?: string; jobId?: string; botUserId?: string; messageText?: string; notificationDisabled?: boolean; lineRetryKey?: string; leaseToken?: string; retryKeyExpiresAt?: string; attemptCount?: number };

const lineHeaders = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
const lineRead = async (token: string, path: string) => {
  const result = await request("line_read", `${LINE}${path}`, { headers: lineHeaders(token) });
  if (result.status !== 200) throw new ControlError(503, "line_read_failed", "LINE 暫時無法提供帳號或額度資料，請稍後重試。");
  const data = record(result.data);
  if (!data) throw new ControlError(503, "line_data_invalid", "LINE 回傳資料不完整，請稍後重試。");
  return data;
};

function insightDate(): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(Date.now() - 2 * 86400000));
  return ["year", "month", "day"].map(type => parts.find(p => p.type === type)?.value ?? "").join("");
}

async function quotaState(token: string): Promise<Quota> {
  const date = insightDate();
  const [limitData, usageData, audience] = await Promise.all([
    lineRead(token, "/v2/bot/message/quota"),
    lineRead(token, "/v2/bot/message/quota/consumption"),
    lineRead(token, `/v2/bot/insight/followers?date=${date}`).catch(() => null),
  ]);
  const type = limitData.type;
  const limit = integer(limitData.value), used = integer(usageData.totalUsage);
  if ((type !== "limited" && type !== "none") || used === null || (type === "limited" && limit === null)) throw new ControlError(503, "quota_invalid", "LINE 額度資訊不完整，暫時不能發送。");
  // target reach is a demographic subset, not the broadcast audience. Estimate all friends minus blockers.
  const followers = audience?.status === "ready" ? integer(audience.followers) : null;
  const blocks = audience?.status === "ready" ? integer(audience.blocks) : null;
  const estimatedRecipients = followers !== null && blocks !== null && blocks <= followers ? followers - blocks : null;
  const remaining = type === "limited" && limit !== null ? Math.max(0, limit - used) : null;
  return { type, limit: type === "limited" ? limit : null, used, remaining, estimatedRecipients,
    estimateDate: estimatedRecipients === null ? null : date,
    estimatedBroadcastsRemaining: remaining !== null && estimatedRecipients !== null && estimatedRecipients > 0 ? Math.floor(remaining / estimatedRecipients) : null,
    estimateWarning: estimatedRecipients === null
      ? "LINE 尚無可用好友統計，暫時不能估算或群發。訊息上限可能包含付費額度，請以 LINE 官方帳號後台為準。"
      : "人數與可發次數是兩日前統計的估算；實際扣量以 LINE 為準。訊息上限可能包含付費額度，本功能不會變更方案或加購。",
  };
}

function publicJob(row: Job) {
  return { id: row.id, idempotencyKey: row.idempotency_key, text: row.message_text, notificationDisabled: row.notification_disabled, status: row.status,
    estimatedRecipients: row.estimated_recipient_count, quotaLimit: row.quota_limit, quotaUsedBefore: row.quota_usage_before, quotaRemainingBefore: row.quota_remaining_before,
    lineRequestId: row.line_request_id, acceptedRequestId: row.accepted_request_id, lastHttpStatus: row.last_http_status, acceptedAt: row.accepted_at, resolvedAt: row.resolved_at, createdAt: row.created_at };
}
const JOB_FIELDS = "id,idempotency_key,content_fingerprint,bot_user_id,message_text,notification_disabled,status,estimated_recipient_count,quota_limit,quota_usage_before,quota_remaining_before,line_request_id,accepted_request_id,last_http_status,accepted_at,resolved_at,created_at";
async function jobs(classId: string): Promise<Job[]> {
  const rows = await database<Job[]>(`line_broadcast_jobs?class_id=eq.${classId}&select=${JOB_FIELDS}&order=created_at.desc&limit=8`);
  if (!Array.isArray(rows)) throw new ControlError(503, "database_invalid", "群發紀錄格式不完整，請稍後重試。");
  return rows;
}
async function findJob(classId: string, key: string): Promise<Job | null> {
  // Every submitted key stays mapped to its canonical job, including content-deduplicated requests.
  const row = await rpc<Job | null>("line_find_broadcast_job", { p_class_id: classId, p_idempotency_key: key });
  if (row !== null && (!record(row) || !validClassId(row.id))) throw new ControlError(503, "database_invalid", "無法確認原公告紀錄，請稍後安全重試。");
  return row;
}
async function fingerprint(message: string, silent: boolean) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${message}\u0000${silent ? "1" : "0"}`));
  return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, "0")).join("");
}

const blocked = (code: string, error: string, status = 409, extra: Record<string, unknown> = {}) => json({ ok: false, code, error, retryable: false, terminal: true, ...extra }, status);
const retry = (code: string, error: string, jobId?: string, extra: Record<string, unknown> = {}) => json({ ok: false, code, error, retryable: true, terminal: false, ...(jobId ? { jobId } : {}), ...extra }, 503);

async function send(body: Record<string, unknown>, classId: string, userId: string, token: string, requestStarted: number): Promise<Response> {
  if (body.intent !== "send") return blocked("intent_invalid", "群發操作不正確。", 400);
  const message = text(body.text), key = text(body.idempotencyKey);
  if (!message || message.length > 5000 || !validClassId(key) || typeof body.notificationDisabled !== "boolean") return blocked("request_invalid", "公告須為 1～5,000 字，並附上有效操作識別碼與通知設定。", 400);
  const silent = body.notificationDisabled;
  const contentHash = await fingerprint(message, silent);
  const existing = await findJob(classId, key);
  if (existing && (existing.content_fingerprint !== contentHash || existing.message_text !== message || existing.notification_disabled !== silent)) return blocked("idempotency_conflict", "這次操作已有不同內容，請保留原公告並重新載入紀錄。", 409);

  const bot = await lineRead(token, "/v2/bot/info");
  const botUserId = text(bot.userId);
  if (!/^U[0-9a-f]{32}$/.test(botUserId)) throw new ControlError(503, "bot_identity_invalid", "LINE 沒有回傳有效帳號身分，暫時不能群發。");
  if (existing && existing.bot_user_id !== botUserId) return blocked("bot_changed", "本班官方帳號已更換，不能把舊公告重送到新帳號。請先核對原帳號紀錄。", 409, { jobId: existing.id });
  if (existing?.status === "accepted") return json({ ok: true, accepted: true, alreadyAccepted: true, jobId: existing.id });
  if (existing && ["unknown", "expired", "failed", "resolved"].includes(existing.status)) return blocked(existing.status === "unknown" ? "result_unknown" : existing.status === "expired" ? "job_expired" : existing.status === "resolved" ? "job_resolved" : "send_rejected", "這則公告已停止安全重試。請先在 LINE 官方帳號後台核對結果，系統不會重新發送。", 409, { jobId: existing.id });
  const identity = await rpc<{ ok?: boolean; code?: string }>("line_verify_bot_identity", { p_class_id: classId, p_bot_user_id: botUserId });
  if (!identity?.ok) return blocked("bot_identity_conflict", "這個官方帳號已屬於其他班級，或仍有待確認公告。請先核對連動與紀錄。");

  let jobId: string | undefined = existing?.id;
  if (!jobId) {
    const quota = await quotaState(token);
    if (quota.type !== "limited" || quota.remaining === null) return blocked("quota_unbounded", "LINE 尚未設定有限訊息上限。請先在官方帳號後台確認方案與上限，系統沒有發送。", 409, { quota });
    if (quota.remaining <= 0) return blocked("quota_exhausted", "本月訊息額度已用完，系統沒有發送。", 409, { quota });
    if (quota.estimatedRecipients === null || quota.estimatedRecipients <= 0) return blocked("audience_unavailable", "目前沒有可用的可觸及人數估算，系統沒有發送。請稍後更新額度。", 409, { quota });
    if (quota.estimatedRecipients > quota.remaining) return blocked("quota_insufficient", "估計人數超過本月剩餘額度，系統沒有發送。", 409, { quota });
    const valid = await request("line_validate", `${LINE}/v2/bot/message/validate/broadcast`, { method: "POST", headers: lineHeaders(token), body: JSON.stringify({ messages: [{ type: "text", text: message }] }) });
    if (valid.status !== 200) {
      if (valid.status >= 500 || valid.status === 429) throw new ControlError(503, "line_validate_unavailable", "LINE 暫時無法驗證公告內容，尚未發送，請稍後重試。");
      return blocked("message_invalid", "LINE 不接受這段公告，請調整內容。", 422);
    }
    const enqueued = await rpc<{ ok?: boolean; code?: string; jobId?: string }>("line_enqueue_broadcast_job", {
      p_class_id: classId, p_created_by: userId, p_bot_user_id: botUserId, p_idempotency_key: key, p_content_fingerprint: contentHash,
      p_message_text: message, p_notification_disabled: silent, p_quota_limit: quota.limit, p_quota_usage_before: quota.used,
      p_quota_remaining_before: quota.remaining, p_estimated_recipient_count: quota.estimatedRecipients,
    });
    if (!enqueued?.ok || !validClassId(enqueued.jobId ?? null)) {
      if (enqueued?.code === "LINE_BROADCAST_IN_PROGRESS") return retry("broadcast_busy", "已有公告等待 LINE 結果，請先處理該筆紀錄。", enqueued.jobId, { quota });
      return blocked(enqueued?.code ?? "enqueue_failed", "無法建立這則公告，請先核對發送紀錄。", 409, { quota });
    }
    jobId = enqueued.jobId;
  }
  if (!jobId) throw new ControlError(503, "job_missing", "暫時無法確認公告識別碼，請稍後安全重試。");
  const claim = await rpc<Claim>("line_claim_broadcast_job", { p_job_id: jobId });
  if (claim?.action === "accepted") return json({ ok: true, accepted: true, alreadyAccepted: true, jobId });
  if (claim?.action === "busy") return retry("broadcast_busy", "這則公告正在處理，請稍後使用同一則公告安全重試。", jobId);
  if (claim?.action !== "claimed") return blocked(claim?.status === "unknown" ? "result_unknown" : claim?.status === "expired" ? "job_expired" : claim?.status === "resolved" ? "job_resolved" : "job_terminal", "這則公告已停止安全重試，請先在 LINE 後台核對結果。", 409, { jobId });
  const deadline = Date.parse(claim.retryKeyExpiresAt ?? "");
  if (!validClassId(claim.leaseToken ?? null) || !validClassId(claim.lineRetryKey ?? null) || claim.botUserId !== botUserId || claim.messageText !== message || claim.notificationDisabled !== silent || !Number.isFinite(deadline) || deadline - Date.now() < 15000) {
    // A malformed/stale lease never results in an outbound message.
    return blocked("result_unknown", "公告的安全發送資料已失效，請先核對紀錄。", 409, { jobId });
  }

  let outcome: "accepted" | "retryable" | "failed" | "unknown" = "retryable";
  // A refusal on a later attempt cannot disprove acceptance of an earlier timed-out attempt.
  const previouslyAttempted = claim.attemptCount !== 1;
  let httpStatus: number | null = null, requestId: string | null = null, acceptedRequestId: string | null = null;
  let errorCode: string | null = null;
  try {
    // Last read prevents a stored-token replacement from redirecting an in-flight job.
    const current = await database<Array<{ channel_token: string }>>(`line_channels?class_id=eq.${classId}&select=channel_token&limit=1`);
    if (!Array.isArray(current) || current[0]?.channel_token !== token) {
      outcome = previouslyAttempted ? "unknown" : "failed"; errorCode = "credentials_changed";
    } else if (Date.now() - requestStarted > 30000) {
      // Leave room for the send deadline and receipt before the UI's 50-second deadline.
      outcome = "retryable"; errorCode = "request_budget_exceeded";
    } else {
      const result = await request("line_send", `${LINE}/v2/bot/message/broadcast`, {
        method: "POST", headers: { ...lineHeaders(token), "X-Line-Retry-Key": claim.lineRetryKey! },
        body: JSON.stringify({ messages: [{ type: "text", text: claim.messageText }], notificationDisabled: claim.notificationDisabled }),
      }, 8000);
      httpStatus = result.status; requestId = result.requestId; acceptedRequestId = result.acceptedRequestId;
      if (result.status === 200 || (result.status === 409 && !!result.acceptedRequestId)) outcome = "accepted";
      else if (result.status === 429 || result.status >= 500) { outcome = Date.now() < deadline ? "retryable" : "unknown"; errorCode = `line_http_${result.status}`; }
      else { outcome = result.status === 409 || previouslyAttempted ? "unknown" : "failed"; errorCode = `line_http_${result.status}`; }
    }
  } catch (error) {
    outcome = Date.now() < deadline ? "retryable" : "unknown";
    errorCode = error instanceof ControlError ? error.code : "upstream_network";
  }
  let saved = false;
  try {
    const result = await rpc<{ ok?: boolean }>("line_finish_broadcast_job", { p_job_id: jobId, p_lease_token: claim.leaseToken!, p_status: outcome,
      p_line_request_id: requestId, p_accepted_request_id: acceptedRequestId, p_last_http_status: httpStatus, p_last_error: errorCode });
    saved = result?.ok === true;
  } catch { /* Keep the immutable job/key; a future claim reconciles LINE's accepted request. */ }
  if (!saved) return retry("record_pending", "尚未確認紀錄是否保存；請使用同一則公告安全重試，不要建立新公告。", jobId);
  if (outcome === "accepted") return json({ ok: true, accepted: true, alreadyAccepted: httpStatus === 409, jobId });
  if (outcome === "retryable") return retry("send_result_pending", "LINE 尚未確認結果；請稍後安全重試同一則公告，系統會保留同一重試鍵。", jobId);
  return blocked(outcome === "unknown" ? "result_unknown" : "send_rejected", outcome === "unknown" ? "無法確認這則公告是否已被 LINE 接受；請在 LINE 後台核對，系統不會重送。" : "LINE 未接受本次發送，請核對連動設定與公告紀錄。", 409, { jobId });
}

async function resolveJob(body: Record<string, unknown>, classId: string, userId: string): Promise<Response> {
  const key = text(body.idempotencyKey);
  if (body.confirmed !== true || !validClassId(key)) return blocked("confirmation_required", "請先確認已到 LINE 後台核對；結案後這則公告不會再重試。", 400);
  const job = await findJob(classId, key);
  if (!job) return blocked("job_missing", "找不到這則公告紀錄，請更新歷史後再核對。", 404);
  const result = await rpc<{ ok?: boolean; status?: string; code?: string }>("line_resolve_broadcast_job", { p_class_id: classId, p_actor_id: userId, p_job_id: job.id });
  if (!result?.ok || result.status !== "resolved") return blocked("resolution_not_allowed", "這則公告仍在處理或尚未到安全結案時間；請更新紀錄，稍後再核對。", 409, { jobId: job.id });
  // Human review closes the retry lifecycle; it is not evidence that LINE delivered the message.
  return json({ ok: true, resolved: true, jobId: job.id });
}

export async function handler(req: Request): Promise<Response> {
  const requestStarted = Date.now();
  if (!["GET", "POST"].includes(req.method)) return json({ ok: false, code: "method_not_allowed", error: "method not allowed" }, 405);
  try {
    const classId = classIdFrom(req);
    if (req.method === "POST") {
      const body = await bodyJson(req);
      const { userId, token } = await requireOwner(req, classId, body.intent !== "resolve");
      return body.intent === "resolve" ? await resolveJob(body, classId, userId) : await send(body, classId, userId, token, requestStarted);
    }
    const { token } = await requireOwner(req, classId);
    const [quota, history] = await Promise.all([quotaState(token).catch(() => null), jobs(classId)]);
    return json({ ok: true, quota, ...(quota ? {} : { quotaError: "LINE 額度暫時無法更新；仍可核對紀錄與安全重試原公告，新公告暫停發送。" }), history: history.map(publicJob) });
  } catch (error) { return failure(error); }
}

export default { fetch: handler };
