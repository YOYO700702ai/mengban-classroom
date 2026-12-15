import { useState } from "react";
import { Link } from "react-router-dom";
export const guideArt = "/assets/teacher/leaf-guide.webp";
export const teacherGuides: Record<
  string,
  { title: string; intro: string; steps: [string, string][] }
> = {
  today: {
    title: "今天，從一件小事開始",
    intro: "加分、看任務、寫聯絡簿，先選你要做的事。",
    steps: [
      ["先鼓勵", "看到好表現，選學生送出楓葉幣。"],
      ["再看進度", "查看待審任務，核准孩子的努力。"],
      ["放學前", "把今天作業寫進聯絡簿。"],
    ],
  },
  students: {
    title: "先把孩子帶進班級",
    intro: "PIN 直接看名冊；勾選學生就能列印登入卡。",
    steps: [
      ["加入名冊", "少量直接新增；整班可貼上姓名、座號匯入。"],
      ["直接看 PIN", "名冊會顯示 PIN，不必編輯。投影前記得隱藏。"],
      [
        "列印發放",
        "勾選後可反覆列印。舊版 PIN 等學生用原 PIN 登入一次後，就能查看。",
      ],
    ],
  },
  points: {
    title: "把鼓勵送給孩子",
    intro: "選學生、填分數，再送出；不用逐人加分。",
    steps: [
      ["選對象", "勾選一位或多位學生，也可以全選。"],
      ["給鼓勵", "填每人楓葉幣與原因，核對人數再送出。"],
      ["查紀錄", "需要核對或更正時，展開下方帳本。"],
    ],
  },
  tasks: {
    title: "孩子完成，老師確認",
    intro: "先發布任務，再核准回報；獎勵由孩子自己領。",
    steps: [
      ["發布任務", "可以用範本，設定內容、期限與獎勵。"],
      ["看完成表", "點選任務，查看誰完成、誰需要提醒。"],
      ["核准回報", "孩子領取時才入帳，不用再手動加一次。"],
    ],
  },
  quiz: {
    title: "讓練習變成小挑戰",
    intro: "出一份小測驗，讓孩子作答並領取獎勵。",
    steps: [
      ["出題", "填題目、選項與正確答案。"],
      ["選班發布", "確認班級與獎勵；科任題組由導師審核。"],
      ["看成果", "展開題組看完成狀況；已有作答時用複製保留歷史。"],
    ],
  },
  board: {
    title: "作業和公告，各有自己的家",
    intro: "每天作業放聯絡簿；重要通知放班級布告欄。",
    steps: [
      ["選對分類", "每日聯絡簿：當天作業。班級布告欄：重要公告。"],
      ["設定日期", "聯絡簿選作業日期；公告可以設定有效期限。"],
      ["確認發布", "先存草稿也可以。發布後，LINE 依兩個不同按鈕讀取。"],
    ],
  },
  line: {
    title: "把班級消息帶到 LINE",
    intro: "連動通常只做一次，完成後就回到日常帶班。",
    steps: [
      ["準備帳號", "使用班級專用的 LINE 官方帳號。"],
      ["完成連動", "填好金鑰與 Webhook；也可用下方的 AI 協助提示詞。"],
      ["確認連線", "確認帳號資訊與驗證結果，再用私人 LINE 實測。"],
    ],
  },
  "line-control": {
    title: "做一張家長看得懂的選單",
    intro: "上傳圖片，設定三格用途，再檢查並發布。",
    steps: [
      ["選圖片", "用黑板範本，或上傳自己的三格圖。"],
      ["設用途", "第一格聯絡簿、第二格重要公告；愛心可純裝飾。"],
      ["最後確認", "發布會變更預設選單，先確認班級與三格設定。"],
    ],
  },
  settings: {
    title: "照顧班級的小設定",
    intro: "更改班名、學期；學期結束時再封存。",
    steps: [
      ["確認班級", "先核對上方的目前班級。"],
      ["更新名稱", "改班名或學期後，按儲存。"],
      ["期末封存", "保留成果，但暫停學生登入；之後可恢復。"],
    ],
  },
};
export function TeacherIcon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    today: "M3 11 12 3l9 8M5 10v10h14V10M9 20v-7h6v7",
    points:
      "m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z",
    tasks: "M9 4H5v17h14V4h-4M9 2h6v4H9ZM8 12l2 2 6-5M8 18h8",
    students:
      "M15 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM5 21v-4a7 7 0 0 1 14 0v4M2 12h3m14 0h3",
    quiz: "M4 3h16v18H4ZM8 8h8M8 12h4M8 16h7",
    board: "M3 4h18v14H3ZM7 22l2-4m8 4-2-4M7 8h10M7 12h6",
    line: "M4 4h16v13h-7l-5 4v-4H4ZM8 8h8M8 12h5",
    "line-control": "M3 4h18v16H3ZM3 12h18M9 12v8m6-8v8M7 8h3",
    settings: "M4 6h16M4 12h16M4 18h16M8 3v6m8 0v6m-6 0v6",
  };
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="teacher-icon"
    >
      <path d={paths[name] ?? paths.today} />
    </svg>
  );
}
export default function TeacherGuide({ page }: { page: string }) {
  const [open, setOpen] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const guide = teacherGuides[page] ?? teacherGuides.today;
  return (
    <aside
      className={`teacher-guide ${quiet ? "is-quiet" : ""}`}
      aria-label="小葉功能導覽"
    >
      <div className="teacher-guide-intro">
        <img
          src={guideArt}
          alt="導覽小幫手小葉"
          width="128"
          height="128"
          className="teacher-guide-portrait"
        />
        <div className="min-w-0 flex-1">
          <p className="teacher-guide-name">小葉陪你帶班</p>
          {!quiet && <p className="teacher-guide-message">{guide.intro}</p>}
          <div className="flex flex-wrap gap-x-3">
            <button
              type="button"
              onClick={() => {
                setOpen(!open);
                setQuiet(false);
              }}
              aria-expanded={open}
              aria-controls="teacher-guide-steps"
              className="teacher-guide-toggle"
            >
              {open ? "收起圖解" : "看 3 步圖解"}
            </button>
            <button
              type="button"
              onClick={() => {
                setQuiet(!quiet);
                setOpen(false);
              }}
              className="teacher-guide-quiet"
            >
              {quiet ? "顯示提醒" : "收起提醒"}
            </button>
          </div>
        </div>
      </div>
      {open && (
        <div id="teacher-guide-steps" className="teacher-guide-comic">
          <h2>{guide.title}</h2>
          <ol>
            {guide.steps.map(([title, body], i) => (
              <li key={title}>
                <span className="teacher-step-number">{i + 1}</span>
                <div>
                  <strong>{title}</strong>
                  <p>{body}</p>
                </div>
              </li>
            ))}
          </ol>
          {page !== "today" && (
            <Link to="/teacher/today" className="teacher-guide-toggle">
              回今日班級
            </Link>
          )}
        </div>
      )}
    </aside>
  );
}
