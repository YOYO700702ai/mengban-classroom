import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { assets } from "../lib/assets";

export default function AuthShell({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children: ReactNode;
}) {
  return (
    <main
      className="workflow-ui art-bg flex min-h-screen items-center justify-center bg-paper p-4 sm:p-8"
      style={{ backgroundImage: `url(${assets.bg.pastelSoft})` }}
    >
      <div className="grid w-full max-w-5xl overflow-hidden rounded-[28px] border-2 border-tale/20 bg-paper/95 shadow-xl lg:grid-cols-2">
        <section className="relative flex flex-col justify-center bg-sun/15 px-6 py-5 text-center sm:p-10">
          <Link to="/" className="text-xl font-black tracking-widest text-tale">
            萌伴物語
          </Link>
          <div className="relative mx-auto hidden h-72 w-full max-w-sm sm:block">
            <img
              src={assets.pets.art["珍皮巴拉"]}
              alt="陪伴學習的珍皮巴拉"
              className="absolute left-0 top-0 h-full w-3/4 object-contain"
            />
            <img
              src={assets.pets.art["棉花糖羊"]}
              alt="棉花糖羊"
              className="absolute bottom-0 right-0 h-1/2 w-1/2 object-contain"
            />
          </div>
          <h1 className="mt-3 text-3xl font-black text-board">{title}</h1>
          <p className="mx-auto mt-3 max-w-sm text-ink/75">{intro}</p>
        </section>
        <section className="min-w-0 p-5 sm:p-9">
          {children}
          <Link
            to="/"
            className="mt-5 inline-flex min-h-11 items-center text-sm text-ink/70 underline"
          >
            回萌伴物語首頁
          </Link>
        </section>
      </div>
    </main>
  );
}
