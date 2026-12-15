/** Pure, shared daily-workflow rules. Never stores credentials. */
export const TEACHER_POINTS_MAX = 20;
export const isValidTeacherPoints = (value: number) =>
  Number.isInteger(value) && value >= 1 && value <= TEACHER_POINTS_MAX;
export const todayTaipei = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export const isPastDue = (due?: string | null) =>
  Boolean(due && due < todayTaipei());
export const reportLabel: Record<string, string> = {
  missing: "未回報",
  pending: "待審核",
  approved: "已核准・待領取",
  claimed: "已領取",
  rejected: "已退回",
};
export const taskTemplates = [
  {
    title: "準時完成今日作業",
    desc: "確認作業完成後回報，老師核准後記得領取。",
    reward: 20,
  },
  {
    title: "一起整理教室",
    desc: "完成自己的打掃工作，並協助同學檢查。",
    reward: 10,
  },
  {
    title: "今天的一次勇敢發言",
    desc: "提出問題、分享想法，或給同學有幫助的回饋。",
    reward: 10,
  },
];
export function workflowError(error: unknown): string {
  const message =
    typeof error === "string"
      ? error
      : ((error as { message?: string })?.message ?? "");
  const known: [RegExp, string][] = [
    [/CLASS_ARCHIVED/, "班級已封存，請先到班級設定恢復。"],
    [/NOT_TEACHER|NOT_SIGNED_IN/, "登入或班級權限已變更，請重新登入。"],
    [/CLASS_CHANGED/, "目前班級已切換，請在新班級重新選擇。"],
    [/CLASS_LOADING/, "班級資料尚未載入完成，請稍候或重試。"],
    [
      /REQUEST_CONFLICT/,
      "這筆操作已送出，內容不能變更；請重新整理後再新增另一筆。",
    ],
    [
      /STUDENT_CLASS_MISMATCH|REPORT_CLASS_MISMATCH/,
      "選取名單已變更，請重新整理後再選擇。",
    ],
    [
      /INSUFFICIENT_BALANCE_FOR_REVERSAL/,
      "有學生已使用這筆楓葉幣，餘額不足；整批未扣款，請先核對帳本。",
    ],
    [/ALREADY_REVERSED/, "這批加分已更正，沒有再次扣款。"],
    [/NOT_REVERSIBLE/, "舊版摘要或任務獎勵不能在這裡整批撤銷。"],
    [/TASK_REWARD_LOCKED/, "已有學生回報，不能改獎勵；請複製成新任務。"],
    [/tasks_reward_range/, "一般任務積分只能設定為 5～20 的整數。"],
    [/QUIZ_HAS_ATTEMPTS/, "已有學生作答，請複製為新題組，保留原始成績。"],
    [/TASK_PAST_DUE/, "已超過截止日，請請老師協助記錄完成。"],
    [
      /LOGIN_RATE_LIMITED/,
      "登入錯誤次數過多，請 15 分鐘後重試，或請老師重設 PIN。",
    ],
    [/INVALID_LOGIN/, "登入已過期或資料不符，請確認班級代碼、座號與 PIN。"],
    [/23505|duplicate key/, "資料已存在，請檢查座號或該日期已發布的聯絡簿。"],
    [/INVALID_POINTS/, `每人每次加分請輸入 1～${TEACHER_POINTS_MAX} 的整數。`],
    [/TASK_NOT_FOUND|QUIZ_NOT_FOUND/, "任務已封存或不在目前班級，請重新整理。"],
    [/NOT_CLAIMABLE/, "尚未核准或已領取，請重新整理確認。"],
  ];
  return (
    known.find(([pattern]) => pattern.test(message))?.[1] ??
    "操作未能確認完成。資料已保留，請檢查連線後重試。"
  );
}

export interface ImportRow {
  id: string;
  raw: string;
  name: string;
  seat: number;
  error: string;
}
export function previewRoster(
  text: string,
  existingSeats: number[],
): ImportRow[] {
  const used = new Set(existingSeats);
  let next = Math.max(0, ...existingSeats) + 1;
  return text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((raw) => {
      const fields = raw.split(/[,，\t]/).map((s) => s.trim());
      const name = fields[0];
      const seat = fields[1] ? Number(fields[1]) : next;
      const error =
        fields.length > 2 || !name || name.length > 50
          ? "請用「姓名,座號」格式，姓名最多 50 字"
          : !Number.isInteger(seat) || seat < 1 || seat > 999
            ? "座號須為 1～999 的整數"
            : used.has(seat)
              ? "座號重複"
              : "";
      if (!error) {
        used.add(seat);
        next = Math.max(next, seat + 1);
      }
      return { id: crypto.randomUUID(), raw, name, seat, error };
    });
}

/** A failed request retains its identity, so a retry cannot double-pay. */
export function retryIdentity() {
  let pending: { id: string; fingerprint: string } | null = null;
  return {
    forPayload(payload: unknown) {
      const fingerprint = JSON.stringify(payload);
      if (!pending || pending.fingerprint !== fingerprint)
        pending = { id: crypto.randomUUID(), fingerprint };
      return pending.id;
    },
    clear() {
      pending = null;
    },
  };
}
