import { Link } from "react-router-dom";
import Panel from "../../components/Panel";
import { store, useStore } from "../../lib/store";
import { isPastDue, todayTaipei } from "../../lib/workflow";
import { TeacherIcon } from "../../components/TeacherGuide";

export default function Today() {
  const s = useStore((s) => s);
  const today = todayTaipei();
  const cls = s.classes.find((c) => c.id === s.currentClassId);
  const students = s.students.filter((st) => st.active);
  const pending = s.reports.filter((r) => r.status === "pending");
  const open = s.tasks.filter((t) => t.status === "open");
  const incomplete = (taskId: string) =>
    students.filter(
      (st) =>
        !s.reports.some(
          (r) =>
            r.taskId === taskId &&
            r.studentId === st.id &&
            ["approved", "claimed"].includes(r.status),
        ),
    );
  const due = open.filter((t) => t.dueOn === today || isPastDue(t.dueOn));
  const journal = s.announcements.find(
    (a) =>
      a.kind === "journal" &&
      a.contentDate === today &&
      a.status === "published",
  );
  const announcements = s.announcements.filter(
    (a) =>
      a.kind !== "journal" &&
      a.status === "published" &&
      (!a.startsOn || a.startsOn <= today) &&
      (!a.endsOn || a.endsOn >= today),
  );
  const steps = [
    { label: "匯入學生名冊", done: students.length > 0, to: "students" },
    {
      label: "準備學生登入卡",
      done:
        sessionStorage.getItem(`cards-opened:${s.currentClassId}`) === "yes",
      to: "students",
    },
    { label: "發布第一個任務", done: s.tasks.length > 0, to: "tasks" },
    {
      label: "學生完成並領取獎勵",
      done: s.reports.some((r) => r.status === "claimed"),
      to: "tasks",
    },
  ];
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <section className="flex flex-wrap items-center justify-between gap-4 px-1 py-2">
        <div>
          <p className="text-sm font-bold text-tale">
            {today} · {cls?.term || "一起累積今天的進步"}
          </p>
          <h1 className="mt-1 text-3xl font-black text-board">
            今天想先做什麼？
          </h1>
          <p className="mt-2 text-ink/70">
            {cls?.name} · {students.length} 位孩子
          </p>
        </div>
      </section>
      <div className="teacher-action-cards">
        <Link to="/teacher/points" className="teacher-action-card">
          <TeacherIcon name="points" />
          <h2>給孩子加分</h2>
          <p>好表現，馬上鼓勵</p>
          <span>開始加分 →</span>
        </Link>
        <Link to="/teacher/tasks" className="teacher-action-card">
          <TeacherIcon name="tasks" />
          <h2>看任務進度</h2>
          <p>發布、核准、看完成表</p>
          <span>
            {pending.length ? `${pending.length} 筆待審` : "查看任務 →"}
          </span>
        </Link>
        <Link to="/teacher/board?kind=journal" className="teacher-action-card">
          <TeacherIcon name="board" />
          <h2>寫今日聯絡簿</h2>
          <p>整理作業與攜帶物品</p>
          <span>{journal ? "今天已發布" : "今天待整理"}</span>
        </Link>
      </div>
      {!steps.every((x) => x.done) && (
        <details className="teacher-first-steps" open={students.length === 0}>
          <summary>第一次使用？從這裡開始</summary>
          <ol className="grid gap-2 sm:grid-cols-2">
            {steps.map((step, i) => (
              <li key={step.label}>
                <Link
                  to={`/teacher/${step.to}`}
                  className="flex min-h-12 items-center gap-2 rounded-xl bg-sun/20 p-3"
                >
                  <span>{step.done ? "✓" : `${i + 1}.`}</span>
                  {step.label}
                </Link>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs text-ink/60">
            登入卡要含 PIN，並由老師個別發給孩子。LINE 可稍後設定。
          </p>
        </details>
      )}
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="今天需要提醒誰？">
          {due.length ? (
            due.map((t) => {
              const missing = incomplete(t.id);
              return (
                <div key={t.id} className="border-b border-ink/10 py-3">
                  <Link
                    to={`/teacher/tasks?task=${t.id}`}
                    className="font-bold text-board underline"
                  >
                    {t.title}
                  </Link>
                  <p className="text-sm text-tale">
                    {isPastDue(t.dueOn) ? "已過期" : "今日截止"} ·{" "}
                    {missing.length} 人尚未完成
                  </p>
                  <details className="mt-1 break-words text-sm">
                    <summary className="min-h-11 cursor-pointer py-2">
                      {missing.length ? "查看提醒名單" : "全班完成！"}
                    </summary>
                    <p>
                      {missing.length
                        ? missing
                            .map((st) => `${st.seat} 號 ${st.name}`)
                            .join("、")
                        : "全班完成！"}
                    </p>
                  </details>
                </div>
              );
            })
          ) : (
            <p>
              今天沒有到期任務。
              <Link to="/teacher/tasks" className="ml-2 underline">
                查看所有任務
              </Link>
            </p>
          )}
        </Panel>
        <Panel title="今日共同聯絡簿">
          <p className="whitespace-pre-wrap break-words">
            {journal
              ? `${journal.title}\n${journal.body}`
              : "今天還沒有作業與提醒。"}
          </p>
          <Link
            to="/teacher/board?kind=journal"
            className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-sun/35 px-4 font-bold"
          >
            整理今日內容
          </Link>
        </Panel>
      </div>
      {announcements.length > 0 && (
        <Panel title="班級重要公告">
          {announcements.length ? (
            announcements.slice(0, 5).map((a) => (
              <p key={a.id} className="my-2 break-words">
                {a.pinned ? "置頂 · " : ""}
                {a.title}
              </p>
            ))
          ) : (
            <p>目前沒有有效公告。</p>
          )}
        </Panel>
      )}
      <div className="flex flex-wrap items-center gap-3 text-sm text-ink/65">
        <span>
          更新於
          {s.classLoadedAt
            ? new Date(s.classLoadedAt).toLocaleTimeString("zh-TW")
            : "尚未完成"}
          （待審自動更新）
        </span>
        <button
          className="rounded-lg border px-3"
          onClick={() => store.refreshClass()}
        >
          重新載入
        </button>
      </div>
    </div>
  );
}
