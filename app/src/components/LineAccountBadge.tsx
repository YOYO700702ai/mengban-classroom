import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useStore } from "../lib/store";
import {
  LINE_INFO_NETWORK_MESSAGE,
  LINE_INFO_TIMEOUT_MESSAGE,
  LINE_INFO_TIMEOUT_MS,
  parseLineInfoResponse,
  type LineBotInfo,
} from "../lib/lineConnectionStatus";

// 顯示目前連動中的 LINE 官方帳號（頭像/名稱/ID），透過 /api/line/info 即時查詢，兼作連線測試。
export default function LineAccountBadge({ refreshKey = 0 }: { refreshKey?: number }) {
  const classId = useStore((s) => s.currentClassId);
  const className = useStore((s) => s.classes.find((c) => c.id === s.currentClassId)?.name ?? "");
  const lineConnected = useStore((s) => s.lineConnected);
  const [retryKey, setRetryKey] = useState(0);
  const [lookup, setLookup] = useState<{ key: string; bot: LineBotInfo | null; loading: boolean } | null>(null);
  const lookupKey = JSON.stringify([classId, lineConnected, refreshKey, retryKey]);
  // 切班／重新儲存的那次 render 就停止顯示舊結果，不等 effect 執行才清掉。
  const currentLookup = lookup?.key === lookupKey ? lookup : null;
  const bot = currentLookup?.bot ?? null;
  const loading = Boolean(lineConnected && classId && (!currentLookup || currentLookup.loading));

  useEffect(() => {
    setLookup(null);
    if (!lineConnected || !classId) return;
    const controller = new AbortController();
    let cancelled = false;
    let timedOut = false;
    const timer = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, LINE_INFO_TIMEOUT_MS);

    const finish = (result: LineBotInfo) => {
      if (!cancelled) setLookup({ key: lookupKey, bot: result, loading: false });
    };

    void (async () => {
      try {
        const response = await fetch(`/api/line/info?c=${encodeURIComponent(classId)}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        // 伺服器的 504 可能是 HTML／純文字，不可把 JSON 解析失敗誤稱為本地環境。
        const payload: unknown = await response.json().catch(() => null);
        if (!cancelled) finish(timedOut
          ? { ok: false, error: LINE_INFO_TIMEOUT_MESSAGE }
          : parseLineInfoResponse(response.status, payload));
      } catch {
        finish({ ok: false, error: timedOut ? LINE_INFO_TIMEOUT_MESSAGE : LINE_INFO_NETWORK_MESSAGE });
      } finally {
        window.clearTimeout(timer);
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [lineConnected, classId, lookupKey]);

  if (!lineConnected || !classId) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-ink/15 bg-white/70 px-4 py-3">
        <span className="text-2xl">🔌</span>
        <div className="flex-1">
          <p className="text-sm font-black text-ink/60">「{className}」尚未連動 LINE 官方帳號</p>
          <p className="text-xs text-ink/45">
            一個班級接一個官方帳號。到 <Link to="/teacher/line" className="font-bold text-teal underline">連動 LINE</Link> 完成串接後，這裡會顯示本班的官方帳號。
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-teal/30 bg-teal/5 px-4 py-3" aria-busy={loading}>
      {bot?.ok && bot.pictureUrl ? (
        <img src={bot.pictureUrl} alt="" className="h-11 w-11 shrink-0 rounded-full border border-ink/10 object-cover" />
      ) : (
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-teal/15 text-xl">💬</span>
      )}
      <div className="min-w-0 flex-1" role="status" aria-live="polite">
        {loading ? (
          <p className="text-sm font-bold text-ink/50">查詢帳號資訊中…</p>
        ) : bot?.ok ? (
          <>
            <p className="truncate text-sm font-black text-board">{bot.displayName}</p>
            <p className="text-xs text-ink/50">{bot.basicId}</p>
          </>
        ) : (
          <>
            <p className="text-sm font-black text-ink/70">金鑰已儲存</p>
            <p className="break-words text-xs leading-relaxed text-ink/60">帳號資訊暫時取不到{bot?.error ? `：${bot.error}` : ""}</p>
          </>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className={`rounded-full px-2.5 py-1 text-xs font-black ${bot?.ok ? "bg-teal text-white" : "bg-sun/40 text-ink/60"}`}>
          {loading ? "● 查詢中" : bot?.ok ? "● 連線正常" : "● 已儲存金鑰"}
        </span>
        <button type="button" disabled={loading} onClick={() => setRetryKey((key) => key + 1)}
          className="min-h-10 rounded-xl border border-teal/30 px-3 text-xs font-bold text-teal disabled:cursor-wait disabled:opacity-50">
          {loading ? "查詢中…" : "重新查詢"}
        </button>
      </div>
    </div>
  );
}
