import { useEffect, useRef, useState } from "react";
import Panel from "../../components/Panel";
import TeacherHelp from "../../components/TeacherHelp";
import { useStore, store, COIN_NAME, type PointRecord } from "../../lib/store";
import WorkflowFeedback, { useAction } from "../../components/WorkflowFeedback";
import { isValidTeacherPoints, TEACHER_POINTS_MAX } from "../../lib/workflow";

const reasons = [
  "上課發言",
  "認真打掃",
  "作業準時",
  "幫助同學",
  "熱心服務",
  "表現優良",
];
type Pending = {
  ids: string[];
  delta: number;
  reason: string;
  requestId: string;
};
export default function Points() {
  const s = useStore((s) => s);
  const classId = s.currentClassId!;
  const students = s.students
    .filter((st) => st.active)
    .sort((a, b) => a.seat - b.seat);
  const storageKey = `pending-points:${s.teacher?.id}:${classId}`;
  const [pending, setPending] = useState<Pending | null>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(storageKey) || "null");
    } catch {
      return null;
    }
  });
  const [selected, setSelected] = useState<string[]>(pending?.ids ?? []);
  const [delta, setDelta] = useState(pending?.delta ?? 10);
  const validDelta = isValidTeacherPoints(delta);
  const [reason, setReason] = useState(pending?.reason ?? "");
  const [filter, setFilter] = useState("");
  const [history, setHistory] = useState<PointRecord[]>(s.records);
  const [historyError, setHistoryError] = useState("");
  const [more, setMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [reverse, setReverse] = useState<{
    operationId: string;
    requestId: string;
  } | null>(null);
  const [correctionReason, setCorrectionReason] = useState("");
  const action = useAction();
  const correction = useAction();
  const historySeq = useRef(0);
  const load = async (offset = 0) => {
    const seq = ++historySeq.current;
    setLoading(true);
    const r = await store.pointHistory(classId, filter, offset);
    if (seq !== historySeq.current) return;
    setLoading(false);
    setHistoryError(r.error ?? "");
    if (!r.error) {
      setHistory((prev) => (offset ? [...prev, ...r.records] : r.records));
      setMore(r.records.length === 100);
    }
  };
  useEffect(() => {
    void load();
    return () => {
      historySeq.current++;
    };
  }, [classId, filter, s.classLoadedAt]);
  const apply = async () => {
    if (
      !selected.length ||
      !validDelta ||
      (pending && !isValidTeacherPoints(pending.delta))
    )
      return;
    const request = pending ?? {
      ids: selected,
      delta,
      reason: reason.trim() || "加分",
      requestId: crypto.randomUUID(),
    };
    setPending(request);
    sessionStorage.setItem(storageKey, JSON.stringify(request));
    if (
      await action.run(
        () =>
          store.addPoints(
            classId,
            request.ids,
            request.delta,
            request.reason,
            request.requestId,
          ),
        `已為 ${request.ids.length} 位學生各加 ${request.delta} ${COIN_NAME}`,
      )
    ) {
      setPending(null);
      sessionStorage.removeItem(storageKey);
      setSelected([]);
      setReason("");
    }
  };
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Panel
          title={`選擇學生（已選 ${selected.length}／${students.length}）`}
        >
          <fieldset
            disabled={action.busy || Boolean(pending)}
            className="min-w-0"
          >
            <button
              onClick={() =>
                setSelected(
                  selected.length === students.length
                    ? []
                    : students.map((st) => st.id),
                )
              }
              className="mb-3 rounded-lg border border-tale/40 px-3"
            >
              {selected.length === students.length ? "取消全選" : "全選"}
            </button>
            <div className="grid gap-2 sm:grid-cols-2">
              {students.map((st) => (
                <button
                  key={st.id}
                  aria-pressed={selected.includes(st.id)}
                  onClick={() =>
                    setSelected((prev) =>
                      prev.includes(st.id)
                        ? prev.filter((id) => id !== st.id)
                        : [...prev, st.id],
                    )
                  }
                  className={`flex min-w-0 items-center gap-2 rounded-xl border-2 p-3 text-left ${selected.includes(st.id) ? "border-teal bg-teal/15" : "border-ink/10 bg-white/70"}`}
                >
                  <span>{selected.includes(st.id) ? "✓" : "○"}</span>
                  <span className="min-w-0 flex-1 break-words font-bold">
                    {st.seat} 號 {st.name}
                  </span>
                  <span className="text-sm">{st.coins} 幣</span>
                </button>
              ))}
            </div>
            {!students.length && <p>先到「學生名冊」新增學生。</p>}
          </fieldset>
        </Panel>
        <Panel title="快速加分">
          <fieldset disabled={action.busy || Boolean(pending)}>
            <label>
              每人加分
              <input
                aria-label="每人加分"
                type="number"
                min={1}
                max={TEACHER_POINTS_MAX}
                step={1}
                aria-describedby="points-limit"
                aria-invalid={!validDelta}
                value={delta}
                onChange={(e) => setDelta(Number(e.target.value))}
                className="workflow-input"
              />
            </label>
            <p id="points-limit" className="mt-1 text-sm text-ink/65">
              每人每次最多 {TEACHER_POINTS_MAX} 分。
            </p>
            <div className="my-2 flex flex-wrap gap-2">
              {[5, 10, TEACHER_POINTS_MAX].map((n) => (
                <button
                  key={n}
                  onClick={() => setDelta(n)}
                  className="rounded-lg bg-sun/40 px-3"
                >
                  +{n}
                </button>
              ))}
            </div>
            <label>
              理由
              <input
                value={reason}
                maxLength={300}
                onChange={(e) => setReason(e.target.value)}
                placeholder="可選下方常用理由"
                className="workflow-input"
              />
            </label>
            <div className="my-3 flex flex-wrap gap-2">
              {reasons.map((r) => (
                <button
                  key={r}
                  onClick={() => setReason(r)}
                  className="rounded-full bg-sun/30 px-3 text-sm"
                >
                  {r}
                </button>
              ))}
            </div>
          </fieldset>
          <button
            disabled={
              action.busy ||
              !selected.length ||
              !validDelta ||
              Boolean(pending && !isValidTeacherPoints(pending.delta))
            }
            onClick={apply}
            className="w-full rounded-xl bg-teal px-4 py-3 font-bold text-white"
          >
            {action.busy
              ? "正在確認入帳…"
              : pending
                ? "重試同一筆加分"
                : `為 ${selected.length} 人加分`}
          </button>
          {!validDelta && (
            <p role="alert" className="mt-2 text-sm text-danger">
              請輸入 1～{TEACHER_POINTS_MAX} 的整數，不能超過上限。
            </p>
          )}
          <WorkflowFeedback notice={action.notice} />
          {pending && !action.busy && (
            <div className="text-sm">
              <p>
                {!isValidTeacherPoints(pending.delta)
                  ? "這筆舊草稿超過目前上限，不能再送出。請核對帳本後取消草稿，再重新設定加分。"
                  : "這筆結果尚待確認。重試不會重複加分；請先確認結果再換一筆。"}
              </p>
              <button
                className="mt-2 underline"
                onClick={() => {
                  if (
                    window.confirm(
                      "取消只會清除這份本機草稿，不會撤銷可能已成功的加分。已核對下方帳本，確定要取消嗎？",
                    )
                  ) {
                    setPending(null);
                    sessionStorage.removeItem(storageKey);
                  }
                }}
              >
                核對帳本後取消草稿
              </button>
            </div>
          )}
        </Panel>
      </div>
      <details
        className="teacher-first-steps"
        open={Boolean(historyError || pending)}
      >
        <summary>查看加分與獎勵帳本</summary>
        <Panel>
          <TeacherHelp title="如何核對與更正？">
            每位學生獨立記帳；更正會追加反向紀錄，不刪原始紀錄。舊版多人摘要無法還原到個人，不能直接撤銷。
          </TeacherHelp>
          <label className="flex flex-wrap items-center gap-2">
            查看學生
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="max-w-full rounded-lg border bg-white px-3"
            >
              <option value="">全班（含舊版摘要）</option>
              {s.students.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.seat} 號 {st.name}
                </option>
              ))}
            </select>
          </label>
          {historyError && (
            <p role="alert" className="my-3 text-danger">
              {historyError}{" "}
              <button onClick={() => load()} className="underline">
                重試
              </button>
            </p>
          )}
          <ul className="mt-3 divide-y divide-ink/10">
            {history.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="break-words font-bold">
                    {r.studentName}{" "}
                    <span
                      className={r.delta >= 0 ? "text-teal" : "text-danger"}
                    >
                      {r.delta >= 0 ? "+" : ""}
                      {r.delta}
                    </span>
                  </p>
                  <p className="break-words text-sm">{r.reason}</p>
                  <time className="text-xs text-ink/60">
                    {new Date(r.createdAt).toLocaleString("zh-TW")}
                    {!r.studentId ? "・舊版多人摘要" : ""}
                    {r.reversesId ? "・更正紀錄" : ""}
                    {r.actorId
                      ? `・操作者：${r.actorId === s.teacher?.id ? s.teacher.name : "其他老師"}`
                      : "・舊版／學生領取／系統紀錄"}
                  </time>
                </div>
                {r.operationId && r.type === "bonus" && (
                  <button
                    className="rounded-lg border border-tale/40 px-3 text-sm"
                    onClick={() => {
                      setReverse({
                        operationId: r.operationId!,
                        requestId: crypto.randomUUID(),
                      });
                      setCorrectionReason("");
                    }}
                  >
                    更正所屬整批
                  </button>
                )}
              </li>
            ))}
          </ul>
          {!history.length && !loading && !historyError && (
            <p className="py-5 text-ink/60">尚無紀錄</p>
          )}
          {more && (
            <button
              className="mt-3 rounded-xl border px-4"
              disabled={loading}
              onClick={() => load(history.length)}
            >
              {loading ? "載入中…" : "載入更早紀錄"}
            </button>
          )}
        </Panel>
      </details>
      {reverse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="reverse-title"
            className="w-full max-w-md rounded-2xl bg-paper p-5"
          >
            <h2 id="reverse-title" className="text-xl font-black">
              更正這筆所屬的整批加分
            </h2>
            <p className="my-3">
              包含同一批其他學生。會全額追加反向紀錄；任何學生餘額不足，整批不執行。
            </p>
            <label>
              更正原因
              <input
                maxLength={300}
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                className="workflow-input"
              />
            </label>
            <WorkflowFeedback notice={correction.notice} />
            <div className="mt-3 flex gap-2">
              <button
                disabled={correction.busy || !correctionReason.trim()}
                className="rounded-xl bg-danger px-4 text-white"
                onClick={async () => {
                  if (
                    await correction.run(
                      () =>
                        store.reversePoints(
                          classId,
                          reverse.operationId,
                          correctionReason,
                          reverse.requestId,
                        ),
                      "整批更正已入帳",
                    )
                  )
                    setReverse(null);
                }}
              >
                確認更正
              </button>
              <button
                disabled={correction.busy}
                onClick={() => setReverse(null)}
                className="rounded-xl border px-4"
              >
                取消
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
