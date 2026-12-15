import { useState } from "react";
import Home from "../student/Home";
import Mall from "../student/Mall";
import Adventure from "../student/Adventure";
import PetHome from "../student/PetHome";

const previewViews = [
  { id: "home", label: "首頁入口" },
  { id: "mall", label: "空商城" },
  { id: "adventure", label: "冒險封鎖頁" },
  { id: "pethome", label: "寵物之家封鎖頁" },
] as const;

type PreviewView = (typeof previewViews)[number]["id"];

export default function ClosuresPreview() {
  const [view, setView] = useState<PreviewView>("home");

  return (
    <div className="min-h-screen bg-[#efe3cd] text-ink">
      <header className="sticky top-0 z-50 border-b border-[#67401f]/20 bg-[#fff9ed]/95 px-4 py-3 shadow-sm backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-black text-board">商城與施工封鎖預覽</p>
            <p className="text-xs font-bold text-ink/50">只供本機檢查，不需學生登入</p>
          </div>
          <nav aria-label="預覽畫面" className="flex flex-wrap gap-2">
            {previewViews.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`rounded-full px-4 py-2 text-sm font-black transition ${
                  view === item.id ? "bg-board text-white shadow-sm" : "bg-white text-ink/65 hover:bg-white/75"
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto flex min-h-[calc(100vh-82px)] w-full max-w-7xl items-center px-4 py-8 sm:px-8">
        {view === "home" && <Home />}
        {view === "mall" && <Mall />}
        {view === "adventure" && <Adventure />}
        {view === "pethome" && <PetHome />}
      </main>
    </div>
  );
}
