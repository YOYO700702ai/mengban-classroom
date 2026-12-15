import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import Panel from "../../components/Panel";
import { useStore, store, type Announcement } from "../../lib/store";
import { assets } from "../../lib/assets";
import { todayTaipei } from "../../lib/workflow";
import WorkflowFeedback, { useAction } from "../../components/WorkflowFeedback";

export default function Board() {
  const [params, setParams] = useSearchParams();
  const kind = params.get("kind") === "board" ? "board" : "journal";
  return (
    <BoardEditor
      key={kind}
      kind={kind}
      onKindChange={(next) => {
        const updated = new URLSearchParams(params);
        updated.set("kind", next);
        setParams(updated);
      }}
    />
  );
}

function BoardEditor({
  kind,
  onKindChange,
}: {
  kind: "journal" | "board";
  onKindChange: (next: "journal" | "board") => void;
}) {
  const s = useStore((s) => s);
  const classId = s.currentClassId!;
  const today = todayTaipei();
  const legacyKey = `board-draft:${s.teacher?.id}:${classId}`;
  const key = `${legacyKey}:${kind}`;
  const [saved] = useState(() => {
    try {
      const draft = JSON.parse(
        sessionStorage.getItem(key) ||
          sessionStorage.getItem(legacyKey) ||
          "null",
      );
      return draft?.kind === kind ? draft : null;
    } catch {
      return null;
    }
  });
  const [date, setDate] = useState<string>(saved?.date ?? today);
  const [title, setTitle] = useState<string>(
    saved?.title ?? (kind === "journal" ? "今日作業與提醒" : ""),
  );
  const [body, setBody] = useState<string>(saved?.body ?? "");
  const [start, setStart] = useState<string>(saved?.start ?? "");
  const [end, setEnd] = useState<string>(saved?.end ?? "");
  const [editing, setEditing] = useState<string | null>(saved?.editing ?? null);
  const [id, setId] = useState<string>(saved?.id ?? crypto.randomUUID());
  const [pendingStatus, setPendingStatus] = useState<
    "draft" | "published" | null
  >(saved?.pendingStatus ?? null);
  const [showArchived, setShowArchived] = useState(false);
  const action = useAction();
  const manage = useAction();
  useEffect(() => {
    sessionStorage.setItem(
      key,
      JSON.stringify({
        kind,
        date,
        title,
        body,
        start,
        end,
        editing,
        id,
        pendingStatus,
      }),
    );
  }, [key, kind, date, title, body, start, end, editing, id, pendingStatus]);
  const reset = () => {
    setEditing(null);
    setId(crypto.randomUUID());
    setTitle(kind === "journal" ? "今日作業與提醒" : "");
    setBody("");
    setStart("");
    setEnd("");
    setPendingStatus(null);
  };
  const edit = (a: Announcement) => {
    if (
      pendingStatus &&
      !window.confirm("請先核對上一次送出結果，確定改為編輯這一則？")
    )
      return;
    setEditing(a.id);
    setId(a.id);
    setDate(a.contentDate ?? today);
    setTitle(a.title);
    setBody(a.body);
    setStart(a.startsOn ?? "");
    setEnd(a.endsOn ?? "");
    setPendingStatus(null);
  };
  const submit = async (status: "draft" | "published") => {
    if (
      !title.trim() ||
      (kind === "journal" && !date) ||
      (start && end && end < start)
    )
      return;
    const target = pendingStatus ?? status;
    setPendingStatus(target);
    if (
      await action.run(
        () =>
          store.saveAnnouncement(
            classId,
            id,
            {
              title: title.trim(),
              body: body.trim(),
              kind,
              content_date: kind === "journal" ? date : null,
              starts_on: kind === "board" ? start || null : null,
              ends_on: kind === "board" ? end || null : null,
              status: target,
            },
            Boolean(editing),
          ),
        target === "draft"
          ? "草稿已儲存，家長與學生尚不可見"
          : "內容已發布，可由學生頁與 LINE 查閱",
      )
    )
      reset();
  };
  const list = s.announcements
    .filter((a) => a.kind === kind && (showArchived || a.status !== "archived"))
    .sort((a, b) => (b.contentDate ?? "").localeCompare(a.contentDate ?? ""));
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <h1 className="text-2xl font-black text-board">聯絡簿與班級布告欄</h1>
      <p>
        {kind === "journal"
          ? "每天作業與攜帶物品，寫在這裡。"
          : "重要通知放這裡；每日作業請用聯絡簿。"}
        不要放個人隱私資料。
      </p>
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["journal", "每日聯絡簿"],
            ["board", "班級布告欄"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            aria-pressed={kind === k}
            disabled={Boolean(pendingStatus)}
            onClick={() => {
              onKindChange(k);
            }}
            className={`rounded-xl px-4 ${kind === k ? "bg-tale text-white" : "border bg-white/70"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="grid min-w-0 gap-5 lg:grid-cols-2">
        <Panel
          title={
            editing
              ? "編輯內容"
              : kind === "journal"
                ? "整理一天的作業與提醒"
                : "新增重要公告"
          }
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit("published");
            }}
          >
            <fieldset
              disabled={action.busy || Boolean(pendingStatus)}
              className="space-y-3"
            >
              {kind === "journal" && (
                <label className="block">
                  聯絡簿日期
                  <input
                    required
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="workflow-input"
                  />
                </label>
              )}
              <label className="block">
                標題
                <input
                  required
                  maxLength={500}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="workflow-input"
                />
              </label>
              <label className="block">
                {kind === "journal" ? "今日作業與提醒" : "重要公告內容"}
                <textarea
                  rows={9}
                  maxLength={4000}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder={
                    kind === "journal"
                      ? "今日作業：\n\n攜帶物品：\n\n給家長的提醒："
                      : "重要事項：\n\n活動時間：\n\n需要家長配合的事："
                  }
                  className="workflow-input"
                />
              </label>
              {kind === "board" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label>
                    開始顯示
                    <input
                      type="date"
                      value={start}
                      onChange={(e) => setStart(e.target.value)}
                      className="workflow-input"
                    />
                  </label>
                  <label>
                    最後有效日
                    <input
                      type="date"
                      min={start}
                      value={end}
                      onChange={(e) => setEnd(e.target.value)}
                      className="workflow-input"
                    />
                  </label>
                </div>
              )}
            </fieldset>
            <WorkflowFeedback notice={action.notice} />
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={action.busy || !title.trim()}
                className="rounded-xl bg-teal px-4 text-white"
              >
                {action.busy
                  ? "儲存中…"
                  : pendingStatus
                    ? "重試同一份內容"
                    : "發布內容"}
              </button>
              <button
                type="button"
                disabled={
                  action.busy || Boolean(pendingStatus) || !title.trim()
                }
                onClick={() => submit("draft")}
                className="rounded-xl border px-4"
              >
                儲存草稿
              </button>
              <button
                type="button"
                disabled={action.busy}
                onClick={() => {
                  if (
                    !pendingStatus ||
                    window.confirm(
                      "清除草稿不會撤銷可能已成功的發布。已核對右方列表，確定清除？",
                    )
                  )
                    reset();
                }}
                className="rounded-xl border px-4"
              >
                清除／取消編輯
              </button>
            </div>
          </form>
          <p className="mt-3 text-sm text-ink/65">
            {kind === "journal"
              ? "每天一份。LINE「今日聯絡簿」只顯示當天已發布的內容。"
              : "LINE「班級布告欄」只顯示有效的重要公告。"}
          </p>
        </Panel>
        <div className="space-y-5">
          <section className="gold-frame min-h-80">
            <div className="gold-frame-inner">
              <img
                src={assets.home.announce}
                alt=""
                className="absolute inset-0 h-full w-full object-cover"
              />
              <div className="absolute left-[8%] top-[12%] h-[75%] w-[72%] overflow-auto p-2 text-paper">
                <p className="text-xs">
                  黑板預覽 · {kind === "journal" ? date : "共同公告"}
                </p>
                <h2 className="my-3 break-words text-xl font-black">
                  {title || "標題預覽"}
                </h2>
                <p className="whitespace-pre-wrap break-words leading-relaxed">
                  {body || "輸入後可以在這裡預覽，尚未發布。"}
                </p>
              </div>
            </div>
          </section>
          <Panel title={kind === "journal" ? "聯絡簿紀錄" : "公告管理"}>
            <label className="mb-3 flex items-center gap-2">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
              />
              顯示已封存
            </label>
            <ul className="space-y-3">
              {list.map((a) => (
                <li
                  key={a.id}
                  className="rounded-xl border border-ink/15 bg-white/70 p-3"
                >
                  <p className="text-sm text-tale">
                    {a.contentDate ??
                      `${a.startsOn ?? "即日起"} ～ ${a.endsOn ?? "持續有效"}`}{" "}
                    ·{" "}
                    {a.status === "draft"
                      ? "草稿"
                      : a.status === "archived"
                        ? "已封存"
                        : "已發布"}
                  </p>
                  <p className="mt-1 break-words font-bold">
                    {a.pinned ? "置頂 · " : ""}
                    {a.title}
                  </p>
                  <p className="mt-1 line-clamp-3 whitespace-pre-wrap break-words text-sm">
                    {a.body}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      onClick={() => edit(a)}
                      className="rounded-lg border px-3"
                    >
                      編輯
                    </button>
                    {kind === "board" && (
                      <button
                        disabled={manage.busy}
                        onClick={() =>
                          manage.run(
                            () => store.togglePin(a.id),
                            a.pinned ? "已取消置頂" : "已置頂",
                          )
                        }
                        className="rounded-lg border px-3"
                      >
                        {a.pinned ? "取消置頂" : "置頂"}
                      </button>
                    )}
                    {a.status !== "archived" && (
                      <button
                        disabled={manage.busy}
                        onClick={() =>
                          manage.run(
                            () => store.removeAnnouncement(a.id),
                            "內容已封存，不再公開顯示",
                          )
                        }
                        className="rounded-lg border px-3"
                      >
                        封存
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            {!list.length && <p className="py-3 text-ink/65">尚無內容。</p>}
            <WorkflowFeedback notice={manage.notice} />
          </Panel>
        </div>
      </div>
    </div>
  );
}
