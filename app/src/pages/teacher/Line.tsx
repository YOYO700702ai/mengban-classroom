import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import LineAccountBadge from "../../components/LineAccountBadge";
import { store, useStore } from "../../lib/store";

interface LinePreviewState {
  classId: string;
  className: string;
  lineConnected?: boolean;
}

interface TeacherLineProps {
  preview?: LinePreviewState;
}

export default function TeacherLine({ preview }: TeacherLineProps) {
  const liveClassId = useStore((state) => state.currentClassId);
  const liveClassName = useStore(
    (state) => state.classes.find((item) => item.id === state.currentClassId)?.name ?? "",
  );
  const liveLineConnected = useStore((state) => state.lineConnected);
  const liveRole = useStore(
    (state) => state.classes.find((item) => item.id === state.currentClassId)?.role ?? "owner",
  );

  const classId = preview?.classId ?? liveClassId ?? "";
  const className = preview?.className ?? liveClassName;
  const lineConnected = preview?.lineConnected ?? liveLineConnected;
  const role = preview ? "owner" : liveRole;

  const [secret, setSecret] = useState("");
  const [token, setToken] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; kind: "info" | "error" }>({
    text: "",
    kind: "info",
  });
  const [savedAt, setSavedAt] = useState(0);

  const webhookUrl = `${window.location.origin}/api/line/webhook?c=${classId}`;

  useEffect(() => {
    setSecret("");
    setToken("");
    setSaving(false);
    setFeedback({ text: "", kind: "info" });
    setSavedAt(0);
  }, [classId]);

  const copyText = async (text: string, successMessage: string) => {
    try {
      if (!navigator.clipboard) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(text);
      setFeedback({ text: successMessage, kind: "info" });
    } catch {
      setFeedback({ text: "無法自動複製，請選取內容後手動複製。", kind: "error" });
    }
  };

  const save = async () => {
    if (!secret.trim() || !token.trim()) {
      setFeedback({ text: "請先把兩組 LINE 金鑰都填好。", kind: "error" });
      return;
    }

    setSaving(true);
    const targetClassId = classId;

    if (preview) {
      await new Promise((resolve) => window.setTimeout(resolve, 250));
      setSaving(false);
      setSecret("");
      setToken("");
      setFeedback({ text: "預覽模式：兩組欄位已填入。", kind: "info" });
      return;
    }

    const error = await store.saveLineKeys(targetClassId, secret.trim(), token.trim());
    if (store.getState().currentClassId !== targetClassId) {
      setSaving(false);
      return;
    }

    setSaving(false);
    if (error) {
      setFeedback({ text: `儲存失敗：${error}`, kind: "error" });
      return;
    }

    setSecret("");
    setToken("");
    setSavedAt(Date.now());
    setFeedback({ text: "金鑰已儲存。", kind: "info" });
  };

  if (role !== "owner") {
    return (
      <p className="mx-auto mt-16 max-w-md rounded-2xl bg-white/70 p-6 text-center text-ink/55">
        LINE 連動由導師設定，協作老師不需要操作這一頁。
      </p>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-black text-board">連動 LINE</h1>
        <span className="text-sm font-bold text-ink/60">{className} · {lineConnected ? "已儲存金鑰" : "尚未連動"}</span>
      </header>
      {lineConnected && !preview && <LineAccountBadge refreshKey={savedAt} />}
      <section className="rounded-2xl border border-ink/10 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap gap-3 text-sm font-bold text-teal">
          <a href="https://developers.line.biz/console/" target="_blank" rel="noreferrer" className="underline">LINE Developers ↗</a>
          <a href="https://manager.line.biz/" target="_blank" rel="noreferrer" className="underline">LINE 官方帳號後台 ↗</a>
        </div>
        <form onSubmit={event => { event.preventDefault(); void save(); }}>
          <fieldset disabled={saving} className="space-y-4">
            <label className="block text-sm font-bold">Channel secret
              <input id="line-channel-secret" type="password" autoComplete="off" autoCapitalize="none" spellCheck={false} value={secret} onChange={event => setSecret(event.target.value)} placeholder="Basic settings → Channel secret" className="workflow-input" />
            </label>
            <label className="block text-sm font-bold">Channel access token
              <input id="line-channel-token" type="password" autoComplete="off" autoCapitalize="none" spellCheck={false} value={token} onChange={event => setToken(event.target.value)} placeholder="Messaging API → Channel access token" className="workflow-input" />
            </label>
            <button disabled={!secret.trim() || !token.trim()} className="min-h-12 rounded-xl bg-tale px-5 font-black text-white disabled:opacity-40">{saving ? "儲存中…" : lineConnected ? "更新金鑰" : "儲存金鑰"}</button>
          </fieldset>
        </form>
      </section>
      <section className="rounded-2xl border border-ink/10 bg-white p-5 shadow-sm">
        <label htmlFor="line-webhook-url" className="text-sm font-bold">Webhook URL</label>
        <input id="line-webhook-url" readOnly value={webhookUrl} onFocus={event => event.currentTarget.select()} className="workflow-input font-mono text-xs" />
        <p className="mt-2 text-xs text-ink/60">貼至 Messaging API → Webhook URL，按 Verify 並開啟 Use webhook。</p>
        <button type="button" onClick={() => copyText(webhookUrl, "Webhook URL 已複製。")} className="mt-3 min-h-11 rounded-xl border border-ink/20 px-4 text-sm font-bold">複製網址</button>
      </section>
      {feedback.text && <p role={feedback.kind === "error" ? "alert" : "status"} className={`rounded-xl p-3 text-sm font-bold ${feedback.kind === "error" ? "bg-danger/10 text-danger" : "bg-teal/10 text-teal"}`}>{feedback.text}</p>}
      {lineConnected && <Link to="/teacher/line-control" className="inline-flex min-h-12 items-center rounded-xl bg-teal px-5 font-black text-white">前往 LINE 控制</Link>}
    </div>
  );
}
