import type { ReactNode } from "react";

// 學生子頁外殼：標題（導覽在側欄，不需回主頁鈕）
export default function PageShell({ title, children, wide = false }: { title: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={`mx-auto flex w-full flex-col gap-4 ${wide ? "max-w-6xl" : "max-w-4xl"}`}>
      <h1 className="text-2xl font-black text-board">{title}</h1>
      {children}
    </div>
  );
}
