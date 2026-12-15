import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import Panel from "../../components/Panel";
import { useStore, store, type Task } from "../../lib/store";
import {
  isValidTaskReward,
  TASK_REWARD_DEFAULT,
  TASK_REWARD_MAX,
  TASK_REWARD_MIN,
} from "../../lib/economy";
import { isPastDue, reportLabel, taskTemplates } from "../../lib/workflow";
import WorkflowFeedback, { useAction } from "../../components/WorkflowFeedback";

export default function Tasks({ preview = false }: { preview?: boolean }) {
  const s = useStore((s) => s);
  const classId = s.currentClassId!;
  const [params] = useSearchParams();
  const [active, setActive] = useState(params.get("task") ?? "");
  const [archived, setArchived] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [requestId, setRequestId] = useState(crypto.randomUUID());
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [reward, setReward] = useState(TASK_REWARD_DEFAULT);
  const [due, setDue] = useState("");
  const [pendingForm, setPendingForm] = useState(false);
  const action = useAction();
  const formAction = useAction();
  const students = preview ? [] : s.students.filter((st) => st.active);
  const tasks = preview
    ? []
    : s.tasks.filter((t) =>
        archived ? t.status !== "open" : t.status === "open",
      );
  const reports = preview ? [] : s.reports;
  const pending = reports.filter((r) => r.status === "pending");
  const chosen = tasks.find((t) => t.id === active);
  const status = (sid: string, tid = active) =>
    reports.find((r) => r.taskId === tid && r.studentId === sid)?.status ??
    "missing";
  const rewardValid = isValidTaskReward(reward);
  const fill = (
    task: Pick<Task, "title" | "desc" | "reward"> & {
      id?: string;
      dueOn?: string | null;
    },
    edit = false,
  ) => {
    if (
      pendingForm &&
      !window.confirm(
        "目前有結果未確認的送出。請先核對任務列表，再建立其他內容。確定離開這份草稿？",
      )
    )
      return;
    setEditing(edit ? task.id! : null);
    setTitle(task.title);
    setDesc(task.desc);
    setReward(task.reward);
    setDue(task.dueOn ?? "");
    setRequestId(crypto.randomUUID());
    setPendingForm(false);
    formAction.setNotice({
      text: edit
        ? "正在編輯任務；已有回報時不能修改獎勵。"
        : "已帶入內容，修改後再發布。",
      error: false,
    });
  };
  const publish = async () => {
    if (preview) {
      formAction.setNotice({ text: "預覽模式不會新增任務", error: true });
      return;
    }
    if (!title.trim() || !rewardValid) return;
    setPendingForm(true);
    const ok = await formAction.run(
      () =>
        editing
          ? store.updateTask(editing, {
              title: title.trim(),
              body: desc.trim(),
              reward,
              due_on: due || null,
            })
          : store.addTask(
              classId,
              { title: title.trim(), desc: desc.trim(), reward, due },
              requestId,
            ),
      editing ? "任務已更新" : "任務已發布",
    );
    if (ok) {
      setTitle("");
      setDesc("");
      setDue("");
      setEditing(null);
      setRequestId(crypto.randomUUID());
      setPendingForm(false);
    }
  };
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Panel title={`待審核回報（${pending.length}）`}>
        <p className="mb-3 text-sm">老師核准 → 學生領取 → 楓葉幣入帳。</p>
        {pending.length > 0 ? (
          <>
            <button
              disabled={action.busy}
              className="mb-3 rounded-xl bg-teal px-4 text-white"
              onClick={() => {
                if (
                  window.confirm(
                    `核准目前 ${pending.length} 筆待審回報？學生之後可領取獎勵。`,
                  )
                )
                  void action.run(
                    () =>
                      store.reviewTasks(
                        classId,
                        pending.map((r) => r.id),
                        true,
                      ),
                    "待審回報已核准",
                  );
              }}
            >
              一次核准全部 {pending.length} 筆
            </button>
            <ul className="space-y-2">
              {pending.map((r) => (
                <li
                  key={r.id}
                  className="flex flex-wrap items-center gap-2 rounded-xl bg-sun/15 p-3"
                >
                  <span className="min-w-0 flex-1 break-words">
                    {r.studentName} · {r.taskTitle}
                  </span>
                  <button
                    disabled={action.busy}
                    onClick={() =>
                      action.run(
                        () => store.reviewTask(r.id, true),
                        "已核准，等待學生領取",
                      )
                    }
                    className="rounded-lg bg-teal px-3 text-white"
                  >
                    核准
                  </button>
                  <button
                    disabled={action.busy}
                    onClick={() =>
                      action.run(
                        () => store.reviewTask(r.id, false),
                        "已退回，可重新回報",
                      )
                    }
                    className="rounded-lg border px-3"
                  >
                    退回
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-ink/65">目前沒有待審核的回報。</p>
        )}
        <WorkflowFeedback notice={action.notice} />
      </Panel>
      <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <Panel title="任務列表與完成追蹤">
            <div className="mb-4 flex gap-2">
              <button
                aria-pressed={!archived}
                className={`rounded-xl px-4 ${!archived ? "bg-tale text-white" : "border"}`}
                onClick={() => {
                  setArchived(false);
                  setActive("");
                  setSelected([]);
                }}
              >
                進行中
              </button>
              <button
                aria-pressed={archived}
                className={`rounded-xl px-4 ${archived ? "bg-tale text-white" : "border"}`}
                onClick={() => {
                  setArchived(true);
                  setActive("");
                  setSelected([]);
                }}
              >
                已封存
              </button>
            </div>
            <ul className="space-y-3">
              {tasks.map((t) => {
                const completed = students.filter((st) =>
                  ["approved", "claimed"].includes(status(st.id, t.id)),
                ).length;
                return (
                  <li
                    key={t.id}
                    className={`rounded-xl border-2 p-3 ${active === t.id ? "border-teal bg-teal/5" : "border-ink/10 bg-white/65"}`}
                  >
                    <button
                      onClick={() => {
                        setActive(active === t.id ? "" : t.id);
                        setSelected([]);
                      }}
                      className="w-full text-left"
                    >
                      <strong className="block break-words text-lg">
                        {t.title}
                      </strong>
                      <span className="text-sm text-ink/70">
                        完成 {completed}／{students.length} 人 · {t.reward} 分 ·{" "}
                        {t.dueOn
                          ? `${t.dueOn}${isPastDue(t.dueOn) ? "（已過期）" : ""}`
                          : t.due !== "未定"
                            ? `${t.due}（舊文字，請補完整日期）`
                            : "未設截止日"}
                      </span>
                    </button>
                    {t.desc && (
                      <p className="my-2 whitespace-pre-wrap break-words text-sm">
                        {t.desc}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        className="rounded-lg border px-3 text-sm"
                        onClick={() => fill(t, true)}
                      >
                        編輯
                      </button>
                      <button
                        className="rounded-lg border px-3 text-sm"
                        onClick={() => fill(t)}
                      >
                        複製
                      </button>
                      <button
                        disabled={action.busy}
                        className="rounded-lg border px-3 text-sm"
                        onClick={() =>
                          action.run(
                            () =>
                              store.updateTask(t.id, {
                                status: t.status === "open" ? "closed" : "open",
                              }),
                            t.status === "open"
                              ? "任務已封存，成果與待領獎勵保留"
                              : "任務已重新開放",
                          )
                        }
                      >
                        {t.status === "open" ? "封存" : "重新開放"}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
            {!tasks.length && (
              <p className="py-4 text-ink/65">
                這裡尚無任務，可使用下方範本建立。
              </p>
            )}
          </Panel>
          {chosen && (
            <Panel title={`${chosen.title} · 全班完成表`}>
              <p className="mb-3 text-sm">
                勾選學生後可直接記錄完成，學生再自行領取；老師可協助補記逾期任務。
              </p>
              <div className="mb-3 flex flex-wrap gap-2">
                <button
                  className="rounded-lg border px-3"
                  onClick={() =>
                    setSelected(
                      students
                        .filter(
                          (st) =>
                            !["approved", "claimed"].includes(status(st.id)),
                        )
                        .map((st) => st.id),
                    )
                  }
                >
                  選取尚未完成
                </button>
                <button
                  className="rounded-lg border px-3"
                  onClick={() => setSelected([])}
                >
                  清除選取
                </button>
              </div>
              <ul className="divide-y divide-ink/10">
                {students.map((st) => (
                  <li key={st.id}>
                    <label className="flex min-h-12 items-center gap-3 py-2">
                      <input
                        type="checkbox"
                        checked={selected.includes(st.id)}
                        onChange={() =>
                          setSelected((prev) =>
                            prev.includes(st.id)
                              ? prev.filter((id) => id !== st.id)
                              : [...prev, st.id],
                          )
                        }
                      />
                      <span className="min-w-0 flex-1 break-words">
                        {st.seat} 號 {st.name}
                      </span>
                      <span className="text-sm">
                        {reportLabel[status(st.id)]}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <button
                disabled={
                  action.busy || !selected.length || chosen.status !== "open"
                }
                className="mt-3 rounded-xl bg-teal px-4 text-white"
                onClick={async () => {
                  if (
                    await action.run(
                      () => store.completeTask(classId, chosen.id, selected),
                      "已記錄完成，學生可領取獎勵",
                    )
                  )
                    setSelected([]);
                }}
              >
                記錄 {selected.length} 人完成（學生自領）
              </button>
            </Panel>
          )}
        </div>
        <Panel title={editing ? "編輯任務" : "發布任務"}>
          <div className="mb-4 grid gap-2">
            {taskTemplates.map((t) => (
              <button
                key={t.title}
                className="rounded-xl bg-sun/25 p-2 text-left text-sm"
                onClick={() => fill(t)}
              >
                套用範本：{t.title}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void publish();
            }}
          >
            <fieldset
              disabled={formAction.busy || pendingForm}
              className="space-y-3"
            >
              <label className="block">
                任務標題
                <input
                  required
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="workflow-input"
                />
              </label>
              <label className="block">
                任務說明
                <textarea
                  rows={4}
                  maxLength={4000}
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  className="workflow-input"
                />
              </label>
              <label className="block">
                積分
                <input
                  id="task-reward"
                  type="number"
                  min={TASK_REWARD_MIN}
                  max={TASK_REWARD_MAX}
                  step={1}
                  value={reward}
                  aria-invalid={!rewardValid}
                  aria-describedby="task-reward-help"
                  onChange={(e) => setReward(Number(e.target.value))}
                  className="workflow-input"
                />
              </label>
              <p id="task-reward-help" className="text-sm">
                一般任務每次可設定 {TASK_REWARD_MIN}～{TASK_REWARD_MAX} 分。
              </p>
              <label className="block">
                截止日期（台灣時間當日 23:59）
                <input
                  id="task-due"
                  type="date"
                  value={due}
                  onChange={(e) => setDue(e.target.value)}
                  className="workflow-input"
                />
              </label>
            </fieldset>
            <WorkflowFeedback notice={formAction.notice} />
            <button
              disabled={formAction.busy || !title.trim() || !rewardValid}
              className="mt-4 w-full rounded-xl bg-teal px-4 text-white"
            >
              {formAction.busy
                ? "儲存中…"
                : pendingForm
                  ? "重試同一份內容"
                  : editing
                    ? "儲存修改"
                    : "發布任務"}
            </button>
            {pendingForm && !formAction.busy && (
              <button
                type="button"
                className="mt-2 w-full rounded-xl border px-4"
                onClick={() => {
                  if (
                    window.confirm(
                      "請先核對任務列表。取消只會清除本機送出狀態，不會撤銷可能已成功的任務。確定返回編輯？",
                    )
                  ) {
                    setPendingForm(false);
                    setRequestId(crypto.randomUUID());
                  }
                }}
              >
                核對列表後返回編輯
              </button>
            )}
            {editing && !pendingForm && (
              <button
                type="button"
                className="mt-2 w-full rounded-xl border px-4"
                onClick={() => {
                  setEditing(null);
                  setTitle("");
                  setDesc("");
                }}
              >
                取消編輯
              </button>
            )}
          </form>
        </Panel>
      </div>
    </div>
  );
}
