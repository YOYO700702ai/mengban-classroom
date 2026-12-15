import { useState } from "react";
import { NavLink, Outlet, Navigate, useLocation } from "react-router-dom";
import { useStore, store } from "../../lib/store";
import TeacherGuide, { TeacherIcon } from "../../components/TeacherGuide";
import "../../teacher-friendly.css";
import WorkflowFeedback, { useAction } from "../../components/WorkflowFeedback";

const navItems = [
  ["today", "今日班級"],
  ["points", "快速加分"],
  ["tasks", "任務追蹤"],
  ["students", "學生名冊"],
  ["quiz", "題庫任務"],
  ["board", "聯絡簿／布告欄"],
  ["line", "連動 LINE"],
  ["line-control", "LINE 控制"],
  ["settings", "班級設定"],
];

export default function TeacherLayout() {
  const s = useStore((s) => s);
  const location = useLocation();
  const [menu, setMenu] = useState(false);
  const [adding, setAdding] = useState<"new" | "join" | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [subject, setSubject] = useState("");
  const action = useAction();
  const cls = s.classes.find((c) => c.id === s.currentClassId);
  if (!s.ready)
    return (
      <p className="p-8" role="status">
        載入萌伴物語…
      </p>
    );
  if (!s.teacher)
    return (
      <Navigate
        to={`/teacher/login?next=${encodeURIComponent(location.pathname)}`}
        replace
      />
    );
  if (cls?.role === "subject" && !location.pathname.startsWith("/teacher/quiz"))
    return <Navigate to="/teacher/quiz" replace />;
  const visible =
    cls?.role === "subject"
      ? navItems.filter(([path]) => path === "quiz")
      : navItems;
  const submit = async () => {
    const ok = await action.run(
      () =>
        adding === "new"
          ? store.addClass(name.trim())
          : store.joinClass(code.trim(), subject.trim()),
      adding === "new" ? "班級已建立" : "已加入班級",
    );
    if (ok) {
      setAdding(null);
      setName("");
      setCode("");
      setSubject("");
    }
  };
  return (
    <div className="teacher-clean teacher-friendly workflow-ui flex min-h-screen min-w-0 flex-col md:flex-row">
      <aside className="teacher-sidebar shrink-0 p-3 md:w-52 md:p-4">
        <div className="flex items-center justify-between gap-2">
          <NavLink
            to="/teacher/today"
            className="rounded-xl bg-tale px-3 py-3 text-lg font-black text-white"
          >
            萌伴物語
          </NavLink>
          <button
            className="rounded-lg border px-3 md:hidden"
            aria-expanded={menu}
            aria-controls="teacher-menu"
            onClick={() => setMenu(!menu)}
          >
            班級選單
          </button>
        </div>
        <nav
          id="teacher-menu"
          aria-label="教師功能"
          className={`${menu ? "grid" : "hidden"} mt-3 grid-cols-2 gap-2 md:grid md:grid-cols-1`}
        >
          {visible
            .filter(
              ([path]) => !["line", "line-control", "settings"].includes(path),
            )
            .map(([path, label]) => (
              <NavLink
                key={path}
                to={`/teacher/${path}`}
                onClick={() => setMenu(false)}
                className={({ isActive }) =>
                  `flex min-h-11 items-center rounded-xl px-3 py-2 font-bold ${isActive ? "bg-tale text-white" : "bg-white/80 text-ink hover:bg-sun/40"}`
                }
              >
                <TeacherIcon name={path} />
                {label}
              </NavLink>
            ))}
          {cls?.role !== "subject" && (
            <details
              key={location.pathname.split("/")[2]}
              className="teacher-nav-more col-span-full"
              open={["line", "line-control", "settings"].includes(
                location.pathname.split("/")[2],
              )}
            >
              <summary>LINE 與班級設定</summary>
              <div className="grid gap-2 pt-2">
                {visible
                  .filter(([path]) =>
                    ["line", "line-control", "settings"].includes(path),
                  )
                  .map(([path, label]) => (
                    <NavLink
                      key={path}
                      to={`/teacher/${path}`}
                      onClick={() => setMenu(false)}
                      className={({ isActive }) =>
                        `flex min-h-11 items-center rounded-xl px-3 py-2 font-bold ${isActive ? "bg-tale text-white" : "bg-white/80 text-ink hover:bg-sun/40"}`
                      }
                    >
                      <TeacherIcon name={path} />
                      {label}
                    </NavLink>
                  ))}
              </div>
            </details>
          )}
          <button
            onClick={() => store.signOutTeacher()}
            className="rounded-xl border border-ink/20 px-3 text-ink/70"
          >
            登出老師帳號
          </button>
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-3 border-b border-tale/20 bg-paper/90 p-3 sm:px-6">
          <span className="font-bold text-board">
            {s.teacher.name || "老師"}
          </span>
          {s.classes.length > 0 && (
            <label className="flex min-w-40 max-w-full flex-1 items-center gap-2 sm:flex-none">
              <span className="sr-only">目前班級</span>
              <select
                aria-label="目前班級"
                value={s.currentClassId ?? ""}
                onChange={(e) => store.setCurrentClass(e.target.value)}
                className="w-full min-w-0 max-w-full rounded-xl border-2 border-tale/30 bg-white px-3 font-bold"
              >
                {s.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.archived_at ? "（已封存）" : ""}
                    {c.role === "subject" ? "（協作）" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          <details className="teacher-class-actions sm:ml-auto">
            <summary>管理班級</summary>
            <div className="flex flex-wrap gap-2 pt-2">
              <button
                onClick={() => setAdding("new")}
                className="rounded-lg border border-teal/50 px-3 text-teal"
              >
                新增班級
              </button>
              <button
                onClick={() => setAdding("join")}
                className="rounded-lg border border-tale/40 px-3"
              >
                用邀請碼加入
              </button>
            </div>
          </details>
        </header>
        <main className="min-w-0 flex-1 p-3 sm:p-6">
          {s.classError && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-danger/30 bg-paper p-3 text-danger"
            >
              {s.classError}{" "}
              <button
                onClick={() => store.refreshClass()}
                className="rounded-lg border px-3"
              >
                重新載入
              </button>
            </div>
          )}
          {cls?.archived_at && (
            <p className="mb-4 rounded-xl bg-sun/40 p-3">
              此班級已封存，目前只供查閱；學生暫停登入。可在「班級設定」恢復。
            </p>
          )}
          {s.classLoading && (
            <p role="status" className="mb-3">
              正在載入目前班級…
            </p>
          )}
          {!s.classes.length ? (
            <section className="art-panel mx-auto max-w-xl p-6 text-center">
              <h1 className="text-2xl font-black text-board">
                開始你的第一個班級
              </h1>
              <p className="my-4">
                建立班級 → 匯入名冊 → 發登入卡 → 發布第一個任務
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  className="rounded-xl bg-teal px-5 text-white"
                  onClick={() => setAdding("new")}
                >
                  我是導師，建立班級
                </button>
                <button
                  className="rounded-xl border border-tale px-5"
                  onClick={() => setAdding("join")}
                >
                  我是科任，輸入邀請碼
                </button>
              </div>
            </section>
          ) : (
            <fieldset
              className="min-w-0"
              disabled={
                s.classLoading ||
                Boolean(s.classError) ||
                (Boolean(cls?.archived_at) &&
                  !location.pathname.endsWith("/settings"))
              }
            >
              <div className="teacher-workspace">
                <div className="teacher-workspace-content">
                  <Outlet key={s.currentClassId} />
                </div>
                <TeacherGuide
                  key={`${s.currentClassId}:${location.pathname}`}
                  page={location.pathname.split("/")[2] ?? "today"}
                />
              </div>
            </fieldset>
          )}
        </main>
      </div>
      {adding && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="class-dialog-title"
            className="w-full max-w-md rounded-2xl bg-paper p-5 shadow-xl"
          >
            <h2 id="class-dialog-title" className="text-xl font-black">
              {adding === "new" ? "建立新班級" : "加入協作班級"}
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
              className="mt-4 grid gap-3"
            >
              {adding === "new" ? (
                <label>
                  班級名稱
                  <input
                    autoFocus
                    required
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="workflow-input"
                  />
                </label>
              ) : (
                <>
                  <label>
                    導師提供的邀請碼
                    <input
                      required
                      value={code}
                      onChange={(e) => setCode(e.target.value.toUpperCase())}
                      className="workflow-input"
                    />
                  </label>
                  <label>
                    科目
                    <input
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      className="workflow-input"
                    />
                  </label>
                </>
              )}
              <WorkflowFeedback notice={action.notice} />
              <button
                disabled={action.busy}
                className="rounded-xl bg-teal py-2 text-white"
              >
                {action.busy ? "處理中…" : "確認"}
              </button>
              <button
                type="button"
                disabled={action.busy}
                onClick={() => setAdding(null)}
              >
                取消
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
