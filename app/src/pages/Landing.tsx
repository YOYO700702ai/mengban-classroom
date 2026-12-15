import { useNavigate } from "react-router-dom";
import { assets } from "../lib/assets";

// 入口頁：選擇進入老師版或學生版
export default function Landing() {
  const nav = useNavigate();
  return (
    <div className="art-bg flex min-h-screen flex-col items-center justify-end px-6 pb-24 pt-10 md:pb-28" style={{ backgroundImage: `url(${assets.bg.landing})` }}>
      <div className="flex flex-col items-center gap-3 sm:flex-row">
        <button className="transition hover:-translate-y-1 active:translate-y-0" onClick={() => nav("/teacher/login")} aria-label="我是老師">
          <img className="w-[min(310px,74vw)]" src={assets.buttons.teacher} alt="我是老師" />
        </button>
        <button className="transition hover:-translate-y-1 active:translate-y-0" onClick={() => nav("/student/login")} aria-label="我是學生">
          <img className="w-[min(310px,74vw)]" src={assets.buttons.student} alt="我是學生" />
        </button>
      </div>
    </div>
  );
}
