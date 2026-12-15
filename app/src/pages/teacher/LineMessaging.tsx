import { useCallback, useEffect, useRef, useState } from "react";
import { LineApiError, lineApi } from "../../lib/lineApi";

type Notice = { kind: "success" | "error" | "info"; text: string } | null;
type Props = { classId: string; className: string; preview?: boolean };
type BroadcastQuota = {
  type: "limited" | "none";
  limit: number | null;
  used: number | null;
  remaining: number | null;
  estimatedRecipients: number | null;
  estimateDate: string | null;
  estimatedBroadcastsRemaining: number | null;
  estimateWarning: string | null;
};
type HistoryItem = {
  id: string;
  idempotencyKey: string;
  text: string;
  notificationDisabled: boolean;
  status: "queued" | "sending" | "accepted" | "retryable" | "failed" | "unknown" | "expired" | "resolved";
  estimatedRecipients: number | null;
  quotaRemainingBefore: number | null;
  createdAt: string;
};
type BroadcastState = { ok: true; quota: BroadcastQuota | null; quotaError?: string; history: HistoryItem[] };
type SendResult = { ok: true; accepted: boolean; alreadyAccepted?: boolean };
type Pending = { idempotencyKey: string; text: string; notificationDisabled: boolean; createdAt: number };
type Keyword = { id: string; keyword: string; replyText: string; enabled: boolean };
type KeywordState = { ok: true; keywords: Keyword[]; revision: number };

const MAX_TEXT = 5000;
const panel = "rounded-2xl border border-ink/10 bg-white p-4 shadow-sm sm:p-5";
const input = "mt-1 min-h-11 w-full rounded-xl border-2 border-ink/15 bg-white px-3 py-2 text-sm text-ink disabled:bg-ink/5";
const button = "min-h-11 rounded-xl border border-ink/20 px-4 py-2 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-40";
const primary = `${button} border-transparent bg-tale text-white`;
const number = (value: number | null | undefined) => value == null ? "—" : value.toLocaleString("zh-TW");
const storageKey = (classId: string) => `line-broadcast-pending:${classId}`;
const normalizeKeyword = (value: string) => value.normalize("NFKC").trim().toLowerCase();
const historyLabels: Record<HistoryItem["status"], string> = {
  queued: "等待確認", sending: "送出中", accepted: "LINE 已接受", retryable: "可安全重試",
  failed: "未送出", unknown: "需人工確認", expired: "重試期限已過", resolved: "人工核對結案",
};

function Feedback({ notice }: { notice: Notice }) {
  if (!notice) return null;
  return <p role={notice.kind === "error" ? "alert" : "status"} className={`rounded-xl px-4 py-3 text-sm font-bold ${notice.kind === "error" ? "bg-danger/10 text-danger" : notice.kind === "success" ? "bg-teal/10 text-teal" : "bg-sun/20 text-ink"}`}>{notice.text}</p>;
}

function readPending(classId: string): Pending | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(storageKey(classId)) || "null");
    return value && typeof value.idempotencyKey === "string" && typeof value.text === "string"
      && value.text.length <= MAX_TEXT && typeof value.notificationDisabled === "boolean"
      && typeof value.createdAt === "number" ? value : null;
  } catch { return null; }
}

export function LineBroadcast({ classId, className, preview = false }: Props) {
  const [initial] = useState(() => readPending(classId));
  const [pending, setPending] = useState<Pending | null>(initial);
  const [text, setText] = useState(initial?.text ?? "");
  const [notifications, setNotifications] = useState(!(initial?.notificationDisabled ?? false));
  const [quota, setQuota] = useState<BroadcastQuota | null>(null);
  const [quotaError, setQuotaError] = useState("");
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [notice, setNotice] = useState<Notice>(initial ? { kind: "info", text: "上次發送尚待確認，已保留原內容。" } : null);
  const alive = useRef(true);
  const request = useRef(0);
  const inFlight = useRef(false);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  useEffect(() => { alive.current = true; return () => { alive.current = false; request.current++; }; }, []);

  const clearPending = useCallback(() => {
    try { sessionStorage.removeItem(storageKey(classId)); } catch { /* Remote history remains authoritative. */ }
    pendingRef.current = null;
    setPending(null);
    setBlocked(false);
  }, [classId]);

  const load = useCallback(async () => {
    if (preview) return;
    const current = ++request.current;
    setLoading(true);
    setLoaded(false);
    try {
      const state = await lineApi<BroadcastState>(`/api/line/broadcast?c=${encodeURIComponent(classId)}`);
      if (!alive.current || current !== request.current) return;
      setQuota(state.quota);
      setQuotaError(state.quotaError ?? "");
      setHistory(state.history);
      setLoaded(true);
      const saved = pendingRef.current;
      const previous = saved && state.history.find(item => item.idempotencyKey === saved.idempotencyKey);
      if (previous?.status === "accepted") {
        clearPending(); setText("");
        setNotice({ kind: "success", text: "LINE 已接受上一則公告，沒有重複發送。" });
      } else if (previous?.status === "failed") {
        clearPending();
        setNotice({ kind: "error", text: "上一則公告未送出，可修改後重新發送。" });
      } else if (previous?.status === "resolved") {
        clearPending(); setText("");
        setNotice({ kind: "info", text: "上一則公告已人工核對結案，不會再重試。" });
      } else if (previous && ["unknown", "expired"].includes(previous.status)) {
        setBlocked(true);
        setNotice({ kind: "error", text: "無法確認這則公告的接收結果，請先到 LINE 後台核對。" });
      }
    } catch (error) {
      if (alive.current && current === request.current)
        setNotice({ kind: "error", text: error instanceof Error ? error.message : "無法讀取額度，請重試。" });
    } finally {
      if (alive.current && current === request.current) setLoading(false);
    }
  }, [classId, clearPending, preview]);
  useEffect(() => { void load(); }, [load]);

  const quotaIssue = !loaded || !quota ? "請先更新額度。"
    : quota.type !== "limited" ? "請先在 LINE 後台設定訊息上限。"
    : quota.remaining == null || quota.remaining <= 0 ? "本月額度已用完。"
    : quota.estimatedRecipients == null || quota.estimatedRecipients <= 0 ? "LINE 暫無可用的收件人估算。"
    : quota.estimatedRecipients > quota.remaining ? "剩餘額度不足以發送給全部好友。" : null;
  const canSend = !preview && !sending && !loading && !blocked && loaded && text.trim().length > 0
    && text.trim().length <= MAX_TEXT && (Boolean(pending) || !quotaIssue);

  const savePending = (value: Pending) => {
    try { sessionStorage.setItem(storageKey(classId), JSON.stringify(value)); }
    catch { setNotice({ kind: "error", text: "無法保存發送狀態；請開啟瀏覽器儲存功能後再試。" }); return false; }
    pendingRef.current = value; setPending(value); return true;
  };

  const send = async () => {
    if (!canSend || inFlight.current) return;
    const draft = pending ?? { idempotencyKey: crypto.randomUUID(), text: text.trim(), notificationDisabled: !notifications, createdAt: Date.now() };
    const confirmText = pending
      ? `確認繼續核對「${className}」的這則公告？\n會沿用原發送紀錄，避免重複發送。`
      : `將立即發送給「${className}」LINE 官方帳號所有可接收訊息的好友。\n預估 ${number(quota?.estimatedRecipients)} 人，剩餘 ${number(quota?.remaining)} 則；依實際人數扣量。\n送出後無法收回，也不會自動張貼到站內布告欄。\n\n確認發送？`;
    if (!window.confirm(confirmText) || !savePending(draft)) return;
    inFlight.current = true; setSending(true); setNotice(null);
    try {
      const result = await lineApi<SendResult>(`/api/line/broadcast?c=${encodeURIComponent(classId)}`, {
        method: "POST", body: JSON.stringify({ intent: "send", text: draft.text, idempotencyKey: draft.idempotencyKey, notificationDisabled: draft.notificationDisabled }),
      });
      if (!alive.current) return;
      if (!result.accepted) throw new LineApiError("invalid_response", "發送結果尚未確認，請核對紀錄。");
      clearPending(); setText("");
      setNotice({ kind: "success", text: result.alreadyAccepted ? "LINE 先前已接受這則公告，沒有重複發送。" : "LINE 已接受公告；不代表每位家長都已讀。" });
      await load();
    } catch (error) {
      if (!alive.current) return;
      const api = error instanceof LineApiError ? error : null;
      const code = api?.code ?? "network_error";
      const unknown = /unknown|expired/i.test(code);
      if (unknown) setBlocked(true);
      else if (api?.payload.terminal === true) {
        clearPending();
        if (/resolved/i.test(code)) setText("");
      }
      setNotice({ kind: "error", text: error instanceof Error ? error.message : "發送結果尚未確認，請使用同一則公告重試。" });
      await load();
    } finally {
      inFlight.current = false;
      if (alive.current) setSending(false);
    }
  };

  const resume = (item: HistoryItem) => {
    if (sending || pending || (text.trim() && !window.confirm("以這筆待確認公告取代目前草稿？"))) return;
    const draft = { idempotencyKey: item.idempotencyKey, text: item.text, notificationDisabled: item.notificationDisabled, createdAt: new Date(item.createdAt).getTime() };
    if (!savePending(draft)) return;
    setText(item.text); setNotifications(!item.notificationDisabled);
    setBlocked(["unknown", "expired"].includes(item.status));
    setNotice({ kind: "info", text: "已帶回原公告，將沿用原發送紀錄。" });
  };

  const resolvePending = async () => {
    if (!pending || !blocked || preview || inFlight.current || sending || loading) return;
    if (!window.confirm("請先到 LINE 官方帳號後台核對這則公告。\n結案只停止舊公告的重試，不代表訊息已送達。\n\n已完成核對，確定結案？")) return;
    inFlight.current = true; setSending(true); setResolving(true); setNotice(null);
    try {
      const result = await lineApi<{ ok: true; resolved: boolean }>(`/api/line/broadcast?c=${encodeURIComponent(classId)}`, {
        method: "POST", body: JSON.stringify({ intent: "resolve", idempotencyKey: pending.idempotencyKey, confirmed: true }),
      });
      if (!alive.current) return;
      if (!result.resolved) throw new LineApiError("invalid_response", "結案結果尚未確認，請重試核對。");
      clearPending(); setText("");
      setNotice({ kind: "success", text: "已人工核對結案，舊公告不會再重試；這不代表訊息已送達。" });
      await load();
    } catch (error) {
      if (!alive.current) return;
      setNotice({ kind: "error", text: error instanceof Error ? error.message : "結案失敗，原公告仍保留，請重試核對。" });
    } finally {
      inFlight.current = false;
      if (alive.current) { setSending(false); setResolving(false); }
    }
  };

  return <div className="space-y-4">
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-black text-board">本月訊息額度</h2><button className={button} disabled={loading || sending || preview} onClick={() => void load()}>{loading ? "更新中…" : "更新額度"}</button></div>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[["訊息上限", quota?.type === "none" ? "未設定" : number(quota?.limit)], ["已使用", number(quota?.used)], ["預估剩餘", number(quota?.remaining)], ["還可全體發送", quota?.estimatedBroadcastsRemaining == null ? "—" : `約 ${number(quota.estimatedBroadcastsRemaining)} 次`]].map(([label, value]) => <div key={label} className="min-w-0 rounded-xl bg-paper/70 p-3"><p className="text-xs text-ink/60">{label}</p><p className="mt-1 break-words text-xl font-black text-board">{value}</p></div>)}
      </div>
      <p className="mt-3 text-xs text-ink/60">依 LINE 目前訊息上限；用量可能延遲。預估收件人 {number(quota?.estimatedRecipients)} 人{quota?.estimateDate ? `（${quota.estimateDate}）` : ""}。</p>
      {quota?.estimateWarning && <p className="mt-1 text-xs text-ink/60">{quota.estimateWarning}</p>}
      {quotaError && <p role="status" className="mt-2 text-sm text-danger">{quotaError}</p>}
    </section>
    <Feedback notice={notice} />
    <section className={panel}>
      <div className="flex items-center justify-between gap-2"><label htmlFor="line-broadcast-text" className="font-black text-board">公告內容</label><span className="text-xs text-ink/60">{text.length} / {MAX_TEXT}</span></div>
      <textarea id="line-broadcast-text" className={input} rows={6} maxLength={MAX_TEXT} value={text} disabled={sending || Boolean(pending)} onChange={event => setText(event.target.value)} placeholder="例如：明天請帶美勞用具。" />
      <label className="my-3 flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={notifications} disabled={sending || Boolean(pending)} onChange={event => setNotifications(event.target.checked)} />顯示 LINE 手機通知</label>
      <div className="flex flex-wrap gap-2">
        <button className={primary} disabled={!canSend} onClick={() => void send()}>{resolving ? "核對中…" : sending ? "送出中…" : pending ? "安全重試／確認這則公告" : "發送給所有 LINE 好友"}</button>
        {pending && blocked && <button className={button} disabled={sending || loading} onClick={() => void resolvePending()}>{resolving ? "正在結案…" : "已核對，結案此公告"}</button>}
      </div>
      {!pending && quotaIssue && <p className="mt-2 text-sm text-danger">{quotaIssue}</p>}
      {blocked && <a href="https://manager.line.biz/" target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-bold text-teal underline">前往 LINE 後台核對</a>}
    </section>
    <section className={panel}>
      <h2 className="font-black text-board">最近發送紀錄</h2>
      {!history.length && <p className="mt-3 text-sm text-ink/60">{loaded ? "尚無發送紀錄。" : "尚未取得發送紀錄。"}</p>}
      <ul className="mt-3 space-y-3">{history.map(item => <li key={item.id} className="rounded-xl bg-paper/60 p-3">
        <div className="flex flex-wrap items-center gap-2 text-xs"><strong className={item.status === "accepted" ? "text-teal" : "text-tale"}>{historyLabels[item.status]}</strong><time className="text-ink/55">{new Date(item.createdAt).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", dateStyle: "short", timeStyle: "short" })}</time></div>
        <p className="mt-2 whitespace-pre-wrap break-words text-sm">{item.text}</p>
        {!["accepted", "failed", "resolved"].includes(item.status) && <button className={`${button} mt-2`} disabled={sending || Boolean(pending)} onClick={() => resume(item)}>帶回核對</button>}
      </li>)}</ul>
    </section>
  </div>;
}

export function LineKeywords({ classId, preview = false }: Props) {
  const [keywords, setKeywords] = useState<Keyword[]>([]);
  const [revision, setRevision] = useState<number | null>(preview ? 0 : null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const alive = useRef(true);
  const inFlight = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const load = useCallback(async () => {
    if (preview) return;
    setLoading(true);
    try {
      const data = await lineApi<KeywordState>(`/api/line/keywords?c=${encodeURIComponent(classId)}`);
      if (!alive.current) return;
      setKeywords(data.keywords); setRevision(data.revision); setDirty(false); setConflict(false); setNotice(null);
    } catch (error) {
      if (alive.current) setNotice({ kind: "error", text: error instanceof Error ? error.message : "無法讀取自訂回覆。" });
    } finally { if (alive.current) setLoading(false); }
  }, [classId, preview]);
  useEffect(() => { void load(); }, [load]);

  const validation = (() => {
    const seen = new Set<string>();
    for (let i = 0; i < keywords.length; i++) {
      const keyword = normalizeKeyword(keywords[i].keyword);
      if (!keyword || keyword.length > 40) return `第 ${i + 1} 組關鍵字需為 1～40 字。`;
      if (/公告|布告欄/.test(keyword) || ["今日聯絡簿", "聯絡簿", "說明", "help"].includes(keyword)) return `「${keywords[i].keyword}」為系統保留關鍵字。`;
      if (seen.has(keyword)) return `「${keywords[i].keyword}」重複了。`;
      seen.add(keyword);
      if (!keywords[i].replyText.trim() || keywords[i].replyText.trim().length > 4900) return `第 ${i + 1} 組回覆需為 1～4900 字。`;
    }
    return null;
  })();
  const patch = (id: string, changes: Partial<Keyword>) => { setKeywords(rows => rows.map(row => row.id === id ? { ...row, ...changes } : row)); setDirty(true); };
  const save = async () => {
    if (inFlight.current || revision == null || validation || conflict || preview) return;
    inFlight.current = true; setSaving(true); setNotice(null);
    try {
      const data = await lineApi<KeywordState>(`/api/line/keywords?c=${encodeURIComponent(classId)}`, {
        method: "PUT", body: JSON.stringify({ expectedRevision: revision, keywords: keywords.map(row => ({ ...row, keyword: row.keyword.trim(), replyText: row.replyText.trim() })) }),
      });
      if (!alive.current) return;
      setKeywords(data.keywords); setRevision(data.revision); setDirty(false);
      setNotice({ kind: "success", text: "自訂回覆已儲存並生效。" });
    } catch (error) {
      if (!alive.current) return;
      if (error instanceof LineApiError && error.status === 409) setConflict(true);
      setNotice({ kind: "error", text: error instanceof Error ? error.message : "儲存失敗，內容已保留。" });
    } finally { inFlight.current = false; if (alive.current) setSaving(false); }
  };

  return <section className={`${panel} space-y-4`}>
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-black text-board">自訂回覆</h2><button className={button} disabled={saving || loading || preview} onClick={() => { if (!dirty || window.confirm("重新載入將捨棄未儲存修改，確定繼續？")) void load(); }}>{loading ? "載入中…" : "重新載入"}</button></div>
    <p className="text-xs text-ink/60">完整輸入關鍵字才會回覆；最多 20 組。聯絡簿與公告保留原功能。</p>
    <Feedback notice={notice} />
    {conflict && <p className="text-sm text-danger">其他人已更新，請先複製要保留的內容，再重新載入。</p>}
    <fieldset disabled={saving || loading || revision == null} className="space-y-4">
      {keywords.map((row, index) => <div key={row.id} className="rounded-xl border border-ink/10 bg-paper/40 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><label className="flex min-h-11 items-center gap-2 text-sm font-bold"><input type="checkbox" checked={row.enabled} onChange={event => patch(row.id, { enabled: event.target.checked })} />啟用第 {index + 1} 組</label><button type="button" className={button} onClick={() => { if (window.confirm(`刪除「${row.keyword || `第 ${index + 1} 組`}」？儲存後生效。`)) { setKeywords(rows => rows.filter(item => item.id !== row.id)); setDirty(true); } }}>刪除</button></div>
        <label className="mt-2 block text-sm font-bold">關鍵字<input aria-label={`第 ${index + 1} 組關鍵字`} className={input} value={row.keyword} maxLength={40} onChange={event => patch(row.id, { keyword: event.target.value })} placeholder="例如：接送規則" /></label>
        <label className="mt-3 block text-sm font-bold">回覆內容<textarea aria-label={`第 ${index + 1} 組回覆內容`} className={input} rows={4} value={row.replyText} maxLength={4900} onChange={event => patch(row.id, { replyText: event.target.value })} placeholder="輸入家長會收到的文字" /></label>
      </div>)}
      {!loading && revision != null && !keywords.length && <p className="text-sm text-ink/60">尚無自訂回覆。</p>}
      <button type="button" className={button} disabled={keywords.length >= 20} onClick={() => { setKeywords(rows => [...rows, { id: crypto.randomUUID(), keyword: "", replyText: "", enabled: true }]); setDirty(true); }}>新增回覆（{keywords.length} / 20）</button>
    </fieldset>
    {dirty && validation && <p className="text-sm text-danger">{validation}</p>}
    <button className={primary} disabled={!dirty || saving || loading || revision == null || Boolean(validation) || conflict || preview} onClick={() => void save()}>{saving ? "儲存中…" : "儲存自訂回覆"}</button>
  </section>;
}
