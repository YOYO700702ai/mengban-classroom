import { useState } from "react";
import TeacherTasks from "../teacher/Tasks";
import StudentBank from "../student/Bank";

type PreviewView = "tasks" | "bank";

export default function EconomyPreview() {
  const [view, setView] = useState<PreviewView>("tasks");

  return (
    <div className="min-h-screen bg-[#efe3cd] text-ink">
      <header className="sticky top-0 z-50 border-b border-[#67401f]/20 bg-[#fff9ed]/95 px-4 py-3 shadow-sm backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-black text-board">任務與銀行規則預覽</p>
            <p className="text-xs font-bold text-ink/50">只供本機檢查，不會修改老師或學生資料</p>
          </div>
          <nav aria-label="預覽畫面" className="flex gap-2">
            <button type="button" onClick={() => setView("tasks")} className={`rounded-full px-4 py-2 text-sm font-black ${view === "tasks" ? "bg-board text-white" : "bg-white text-ink/65"}`}>
              一般任務
            </button>
            <button type="button" onClick={() => setView("bank")} className={`rounded-full px-4 py-2 text-sm font-black ${view === "bank" ? "bg-board text-white" : "bg-white text-ink/65"}`}>
              楓葉銀行
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-8">
        {view === "tasks" ? <TeacherTasks preview /> : <StudentBank preview />}
      </main>
    </div>
  );
}
