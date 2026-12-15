// 全域資料層：老師走 Auth + RLS；學生以班級／座號／PIN 換取可撤銷 session。
// 仍用 useSyncExternalStore 維持元件反應式；state 為記憶體快取，動作完成後更新並重繪。
import { useSyncExternalStore } from "react";
import type { Rarity } from "./assets";
import {
  BANK_DEPOSIT_COST,
  BANK_FRUIT_LIMIT,
  BANK_WEEKLY_PROFIT_LIMIT,
  isValidTaskReward,
  TASK_REWARD_MAX,
  TASK_REWARD_MIN,
} from "./economy";
import { supabase, hasSupabase, fixtureRequested } from "./supabase";
import { isValidTeacherPoints, workflowError } from "./workflow";

export const COIN_NAME = "楓葉幣";
export const backendReady = hasSupabase;

export type ItemType = "food" | "toy" | "clean" | "ticket";
export interface ShopItem {
  name: string;
  type: ItemType;
  price: number;
  note?: string; // 顯示用小標（如優惠說明）
}
export interface ItemOwned {
  itemId: string;
  qty: number;
}

export interface ClassInfo {
  id: string;
  name: string;
  role: "owner" | "subject"; // owner=導師（全權）；subject=科任（只有題庫任務）
  term?: string;
  archived_at?: string | null;
  login_code?: string;
}
export interface Student {
  id: string;
  class_id: string;
  seat: number;
  name: string;
  active: boolean;
  coins: number;
}
export interface PointRecord {
  id: string;
  studentName: string;
  delta: number;
  type: string;
  reason: string;
  at: string;
  studentId: string | null;
  operationId: string | null;
  reversesId: string | null;
  createdAt: string;
  actorId?: string | null;
}
export interface Task {
  id: string;
  title: string;
  desc: string;
  reward: number;
  due: string;
  status: string;
  dueOn?: string | null;
}
export interface Announcement {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  kind?: "board" | "journal";
  contentDate?: string | null;
  startsOn?: string | null;
  endsOn?: string | null;
  status?: string;
}
export interface TaskReport {
  id: string;
  taskId: string;
  taskTitle: string;
  reward: number;
  studentName: string;
  status: string; // pending / approved / rejected
  at: string;
  studentId: string;
  rewardGranted: boolean;
}
// 題庫任務（學生視角：不含正解）
export interface QuizQuestionSafe {
  id: string;
  body: string;
  options: string[];
}
export interface ClassQuiz {
  id: string;
  title: string;
  reward: number;
  questions: QuizQuestionSafe[];
  status?: string;
}
// 題庫任務（老師視角：含正解與作答統計）
export interface TeacherQuizQuestion {
  id: string;
  idx: number;
  body: string;
  options: string[];
  correct: number;
}
export interface QuizAttemptRow {
  id: string;
  studentName: string;
  correct: number;
  total: number;
  earned: number;
  at: string;
  claimed: boolean;
}
export interface TeacherQuiz {
  id: string;
  title: string;
  reward: number;
  status: string;
  creatorName: string;
  approval: string; // approved / pending
  questions: TeacherQuizQuestion[];
  attempts: QuizAttemptRow[];
}
export interface QuizDraftQuestion {
  body: string;
  options: string[]; // 2~4 個
  correct: number; // 正解索引
}
export interface CoTeacher {
  id: string;
  name: string;
  subject: string;
  at: string;
}
// 楓葉銀行
export interface BankPrice {
  fruit: string;
  label: string;
  fmin: number;
  fmax: number;
  price: number;
}
export interface BankHolding {
  fruit: string;
  qty: number;
  total_cost: number;
  bought_market_saturday: string;
  settles_on: string;
  settlement_price: number | null;
  can_settle: boolean;
}
export interface BankState {
  rules_version: number;
  market_open: boolean;
  sat_date: string;
  server_now: string;
  weekly_profit: number;
  weekly_profit_limit: number;
  deposit: {
    id: string;
    cost: number;
    payout: number;
    matures_at: string;
    created_at: string;
  } | null;
  prices: BankPrice[];
  holdings: BankHolding[];
}

// 閱卷：每題「你的答案」與「正解」（選項索引；your=null 表示沒作答到）
export interface QuizReviewItem {
  q: string;
  your: number | null;
  correct: number;
}
export interface QuizScore {
  correct: number;
  total: number;
  earned: number;
  review: QuizReviewItem[];
}
export interface Pet {
  id: string;
  name: string;
  rarity: Rarity;
  level: number;
  isRepresentative: boolean;
}
export interface StudentSelf {
  id: string;
  class_id: string;
  seat: number;
  name: string;
  coins: number;
}
export interface Classmate {
  id: string;
  seat: number;
  name: string;
  coins: number;
  rep: { name: string; rarity: Rarity; level: number } | null;
}

interface State {
  ready: boolean;
  // 老師
  teacher: { id: string; name: string } | null;
  classes: ClassInfo[];
  currentClassId: string | null;
  classLoading: boolean;
  classError: string;
  classLoadedAt: string | null;
  studentError: string;
  students: Student[]; // 目前班級
  records: PointRecord[];
  tasks: Task[];
  announcements: Announcement[];
  reports: TaskReport[]; // 待審核回報（目前班級）
  quizzes: TeacherQuiz[]; // 題庫任務（目前班級）
  inviteCode: string | null; // 目前班級的科任邀請碼（導師才看得到）
  coTeachers: CoTeacher[]; // 目前班級的協作老師名單（導師才看得到）
  lineConnected: boolean; // 目前班級是否已連動 LINE（一班一官方帳號）
  // 學生
  me: StudentSelf | null;
  pets: Pet[];
  inventory: ItemOwned[];
  fruits: { fruit: string; qty: number }[]; // 水果攤持倉（顯示在包包）
  classmates: Classmate[];
  classTasks: Task[];
  classAnnouncements: Announcement[];
  myReports: Record<string, string>; // taskId → 回報狀態
  myRewardGranted: Record<string, boolean>;
  classQuizzes: ClassQuiz[];
  myQuizAttempts: Record<
    string,
    { correct: number; total: number; earned: number; claimed: boolean }
  >; // quizId → 成績
}

const EMPTY: State = {
  ready: false,
  teacher: null,
  classes: [],
  currentClassId: null,
  classLoading: false,
  classError: "",
  classLoadedAt: null,
  studentError: "",
  students: [],
  records: [],
  tasks: [],
  announcements: [],
  reports: [],
  quizzes: [],
  inviteCode: null,
  coTeachers: [],
  lineConnected: false,
  me: null,
  pets: [],
  inventory: [],
  fruits: [],
  classmates: [],
  classTasks: [],
  classAnnouncements: [],
  myReports: {},
  myRewardGranted: {},
  classQuizzes: [],
  myQuizAttempts: {},
};

let state: State = { ...EMPTY };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  emit();
}

let previewClient: typeof supabase = null;
function sb() {
  if (previewClient) return previewClient;
  if (!supabase) throw new Error("Supabase 未設定（缺 .env.local）");
  return supabase;
}

const STUDENT_KEY = "pet-academy-session-v2";
const LEGACY_STUDENT_KEY = "pet-academy-student";
const fmt = (iso: string) =>
  new Date(iso).toLocaleString("zh-TW", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
let classRequest = 0;
let teacherRequest = 0;
let studentRequest = 0;
const classEmpty = {
  students: [],
  records: [],
  tasks: [],
  announcements: [],
  reports: [],
  quizzes: [],
  inviteCode: null,
  coTeachers: [],
  lineConnected: false,
};
function classGuard(classId: string, owner = true) {
  if (state.currentClassId !== classId) throw new Error("CLASS_CHANGED");
  if (state.classLoading || state.classError) throw new Error("CLASS_LOADING");
  const cls = state.classes.find((c) => c.id === classId);
  if (!state.teacher || !cls || (owner && cls.role !== "owner"))
    throw new Error("NOT_TEACHER");
  if (cls.archived_at) throw new Error("CLASS_ARCHIVED");
}
async function classMutation(
  classId: string,
  run: () => PromiseLike<{ error: any }>,
  owner = true,
): Promise<string | null> {
  try {
    classGuard(classId, owner);
    const { error } = await run();
    if (error) return workflowError(error);
    if (state.currentClassId === classId) await loadClass(classId);
    return null;
  } catch (error) {
    return workflowError(error);
  }
}

// ---- 映射 DB 列 → 前端型別 ----
const mapTask = (t: any): Task => ({
  id: t.id,
  title: t.title,
  desc: t.body ?? "",
  reward: t.reward,
  due: t.due_on ?? t.due ?? "未定",
  dueOn: t.due_on,
  status: t.status,
});
const mapAnn = (a: any): Announcement => ({
  id: a.id,
  title: a.title,
  body: a.body ?? "",
  pinned: a.pinned,
  kind: a.kind,
  contentDate: a.content_date,
  startsOn: a.starts_on,
  endsOn: a.ends_on,
  status: a.status,
});
const mapRecord = (r: any): PointRecord => ({
  id: r.id,
  studentName: r.student_label ?? "—",
  delta: r.delta,
  type: r.type,
  reason: r.reason ?? "",
  at: fmt(r.created_at),
  studentId: r.student_id,
  operationId: r.operation_id,
  reversesId: r.reverses_id,
  createdAt: r.created_at,
  actorId: r.actor_id,
});
const mapPet = (p: any): Pet => ({
  id: p.id,
  name: p.species,
  rarity: p.rarity,
  level: p.level,
  isRepresentative: p.is_representative,
});
const mapReport = (r: any): TaskReport => ({
  id: r.id,
  taskId: r.task_id,
  taskTitle: r.tasks?.title ?? "任務",
  reward: r.tasks?.reward ?? 0,
  studentName: r.student_label ?? "—",
  status: r.status,
  at: fmt(r.created_at),
  studentId: r.student_id,
  rewardGranted: Boolean(r.reward_granted),
});

export const store = {
  getState: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },

  // ===== 啟動：還原老師 session / 學生登入 =====
  async init() {
    if (import.meta.env.DEV && fixtureRequested) {
      const { createWorkflowFixture } =
        await import("../pages/dev/workflowFixture");
      const fixture = createWorkflowFixture();
      previewClient = fixture.client;
      await loadTeacher();
      if (new URLSearchParams(location.search).get("fixture") === "student")
        await store.studentLogin("QA000001", 1, "123456");
      set({ ready: true });
      return;
    }
    if (!hasSupabase) {
      set({ ready: true });
      return;
    }
    try {
      const { data } = await sb().auth.getSession();
      if (data.session) await loadTeacher();
      // 監聽登入狀態（Google OAuth 跳轉回來後會觸發）
      sb().auth.onAuthStateChange((event, session) => {
        if (event === "SIGNED_IN" && session && !state.teacher) loadTeacher();
        if (event === "SIGNED_OUT") {
          teacherRequest++;
          classRequest++;
          set({
            teacher: null,
            classes: [],
            currentClassId: null,
            ...classEmpty,
            classLoading: false,
            classError: "",
          });
        }
      });
      // Upgrade removes stored PINs; shared devices default to tab-only session storage.
      localStorage.removeItem(LEGACY_STUDENT_KEY);
      sessionStorage.removeItem(LEGACY_STUDENT_KEY);
      await refetchStudent();
    } catch (e) {
      set({ classError: "連線暫時失敗，請重新整理。" });
    } finally {
      set({ ready: true });
    }
    // 每 30 秒背景刷新：學生看得到新任務/公告/審核結果，老師看得到新回報
    setInterval(() => {
      if (document.hidden) return; // 分頁在背景就不打
      if (state.me) refetchStudent();
      if (
        state.teacher &&
        state.currentClassId &&
        /\/teacher\/(today|tasks)$/.test(location.pathname)
      )
        refreshActivity(state.currentClassId);
    }, 30_000);
  },

  // ===== 老師 Auth =====
  async signUp(
    email: string,
    password: string,
    name: string,
  ): Promise<string | null> {
    const { data, error } = await sb().auth.signUp({
      email,
      password,
      options: { data: { name } },
    });
    if (error) return error.message;
    if (!data.session) return "CONFIRM_EMAIL";
    await loadTeacher();
    return null;
  },
  async signIn(email: string, password: string): Promise<string | null> {
    const { error } = await sb().auth.signInWithPassword({ email, password });
    if (error) return error.message;
    await loadTeacher();
    return null;
  },
  async signInWithGoogle(): Promise<string | null> {
    const { error } = await sb().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/teacher/today` },
    });
    return error ? error.message : null; // 成功會直接跳轉到 Google
  },
  async signOutTeacher() {
    classRequest++;
    teacherRequest++;
    await sb().auth.signOut();
    set({
      teacher: null,
      classes: [],
      currentClassId: null,
      students: [],
      records: [],
      tasks: [],
      announcements: [],
      reports: [],
      quizzes: [],
      inviteCode: null,
      coTeachers: [],
      lineConnected: false,
    });
  },

  // ===== 老師：班級 =====
  async addClass(name: string) {
    const t = state.teacher;
    if (!t) return "尚未登入";
    const { data, error } = await sb()
      .from("classes")
      .insert({ teacher_id: t.id, name })
      .select()
      .single();
    if (error || !data) return workflowError(error);
    const classes: ClassInfo[] = [...state.classes, { ...data, role: "owner" }];
    set({ classes });
    await store.setCurrentClass(data.id);
    return null;
  },
  async setCurrentClass(id: string) {
    if (!state.classes.some((c) => c.id === id)) return;
    if (state.teacher)
      localStorage.setItem(`last-class:${state.teacher.id}`, id);
    set({
      currentClassId: id,
      ...classEmpty,
      classLoading: true,
      classError: "",
      classLoadedAt: null,
    });
    await loadClass(id);
  },
  refreshClass: async () => {
    if (state.currentClassId) await loadClass(state.currentClassId);
    else await loadTeacher();
  },
  async updateClass(
    id: string,
    changes: { name: string; term: string; archived_at: string | null },
  ) {
    if (!state.classes.some((c) => c.id === id && c.role === "owner"))
      return "沒有導師權限";
    try {
      const { data, error } = await sb()
        .from("classes")
        .update(changes)
        .eq("id", id)
        .select("id")
        .single();
      if (error || !data) return workflowError(error);
      set({
        classes: state.classes.map((c) =>
          c.id === id ? { ...c, ...changes } : c,
        ),
      });
      return null;
    } catch (e) {
      return workflowError(e);
    }
  },

  // ===== 老師：學生 =====
  // Sensitive data is returned only to the mounted roster, never global state/storage.
  async getStudentPins(
    classId: string,
  ): Promise<Record<string, string | null>> {
    classGuard(classId);
    const teacherId = state.teacher?.id;
    const { data, error } = await sb().rpc("teacher_student_pins", {
      p_class_id: classId,
    });
    if (error) throw new Error("PIN_LOAD_FAILED");
    if (state.currentClassId !== classId || state.teacher?.id !== teacherId)
      throw new Error("CLASS_CHANGED");
    classGuard(classId);
    if (!Array.isArray(data)) throw new Error("PIN_LOAD_FAILED");
    const allowed = new Set(
      state.students.filter((st) => st.class_id === classId).map((st) => st.id),
    );
    const pins: Record<string, string | null> = {};
    for (const row of data) {
      if (
        !allowed.has(row.student_id) ||
        Object.prototype.hasOwnProperty.call(pins, row.student_id) ||
        (row.pin !== null &&
          (typeof row.pin !== "string" || !/^[0-9]{4,8}$/.test(row.pin)))
      )
        throw new Error("PIN_LOAD_FAILED");
      pins[row.student_id] = row.pin;
    }
    if (Object.keys(pins).length !== allowed.size)
      throw new Error("PIN_LOAD_FAILED");
    return pins;
  },
  // seat 可指定；不指定則自動接續。回傳 null=成功，字串=錯誤訊息（如座號重複）
  async addStudent(
    classId: string,
    name: string,
    seat: number,
    pin: string,
    id: string,
  ): Promise<string | null> {
    if (
      !name.trim() ||
      name.length > 50 ||
      !Number.isInteger(seat) ||
      seat < 1 ||
      seat > 999 ||
      !/^[0-9]{4,8}$/.test(pin)
    )
      return "姓名、座號或 PIN 格式不正確，請修正預覽內容。";
    try {
      classGuard(classId);
      let s = seat;
      if (s == null || Number.isNaN(s)) {
        const seats = state.students
          .filter((st) => st.class_id === classId)
          .map((st) => st.seat);
        s = seats.length ? Math.max(...seats) + 1 : 1;
      }
      const { data, error } = await sb()
        .from("students")
        .insert({ id, class_id: classId, name, seat: s, pin, coins: 0 })
        .select("id,class_id,name,seat,coins,active")
        .single();
      if (error) {
        if (error.code === "23505") {
          const { data: existing } = await sb()
            .from("students")
            .select("id,name,seat")
            .eq("id", id)
            .eq("class_id", classId)
            .maybeSingle();
          if (existing?.name === name && existing?.seat === s) {
            if (state.currentClassId === classId) await loadClass(classId);
            return null;
          }
        }
        return workflowError(error);
      }
      if (!data) return "新增失敗";
      if (state.currentClassId === classId)
        set({
          students: [
            ...state.students.filter((st) => st.id !== id),
            data as Student,
          ],
        });
      return null;
    } catch (e) {
      return workflowError(e);
    }
  },
  async removeStudent(id: string) {
    return store.updateStudent(id, { active: false });
  },
  async updateStudent(
    id: string,
    changes: { name?: string; seat?: number; pin?: string; active?: boolean },
  ) {
    const cid = state.currentClassId!;
    return classMutation(cid, () =>
      sb()
        .from("students")
        .update(changes)
        .eq("id", id)
        .eq("class_id", cid)
        .select("id")
        .single(),
    );
  },

  // ===== 老師：加分（原子化 RPC：資料庫端 coins = coins + delta，不會覆寫學生最新餘額）=====
  async addPoints(
    classId: string,
    studentIds: string[],
    delta: number,
    reason: string,
    requestId: string,
  ) {
    if (!isValidTeacherPoints(delta)) return workflowError("INVALID_POINTS");
    return classMutation(classId, () =>
      sb().rpc("teacher_add_points_v2", {
        p_class_id: classId,
        p_student_ids: studentIds,
        p_delta: delta,
        p_reason: reason,
        p_request_id: requestId,
      }),
    );
  },
  async reversePoints(
    classId: string,
    operationId: string,
    reason: string,
    requestId: string,
  ) {
    return classMutation(classId, () =>
      sb().rpc("teacher_reverse_points", {
        p_class_id: classId,
        p_operation_id: operationId,
        p_reason: reason,
        p_request_id: requestId,
      }),
    );
  },
  async pointHistory(classId: string, studentId: string, offset: number) {
    try {
      let query = sb()
        .from("point_ledger")
        .select("*")
        .eq("class_id", classId)
        .order("created_at", { ascending: false })
        .order("id")
        .range(offset, offset + 99);
      if (studentId) query = query.eq("student_id", studentId);
      const { data, error } = await query;
      return {
        records: error ? [] : (data ?? []).map(mapRecord),
        error: error ? workflowError(error) : null,
      };
    } catch (e) {
      return { records: [], error: workflowError(e) };
    }
  },

  // ===== 老師：任務 =====
  async addTask(
    classId: string,
    t: { title: string; desc: string; reward: number; due: string },
    id = crypto.randomUUID(),
  ): Promise<string | null> {
    if (!isValidTaskReward(t.reward))
      return `一般任務積分只能設定為 ${TASK_REWARD_MIN}～${TASK_REWARD_MAX} 的整數`;
    return classMutation(classId, () =>
      sb()
        .from("tasks")
        .upsert(
          {
            id,
            class_id: classId,
            title: t.title,
            body: t.desc,
            reward: t.reward,
            due: t.due || null,
            due_on: /^\d{4}-\d{2}-\d{2}$/.test(t.due) ? t.due : null,
          },
          { onConflict: "id", ignoreDuplicates: true },
        ),
    );
  },
  async removeTask(id: string) {
    return store.updateTask(id, { status: "closed" });
  },
  async updateTask(
    id: string,
    changes: {
      title?: string;
      body?: string;
      reward?: number;
      due_on?: string | null;
      status?: string;
    },
  ) {
    const cid = state.currentClassId!;
    return classMutation(cid, () =>
      sb()
        .from("tasks")
        .update(changes)
        .eq("id", id)
        .eq("class_id", cid)
        .select("id")
        .single(),
    );
  },
  async reviewTasks(classId: string, ids: string[], approve: boolean) {
    return classMutation(classId, () =>
      sb().rpc("teacher_review_tasks", {
        p_class_id: classId,
        p_report_ids: ids,
        p_approve: approve,
      }),
    );
  },
  async completeTask(classId: string, taskId: string, ids: string[]) {
    return classMutation(classId, () =>
      sb().rpc("teacher_complete_task", {
        p_class_id: classId,
        p_task_id: taskId,
        p_student_ids: ids,
      }),
    );
  },

  // ===== 老師：題庫任務（可一次發布到多個班）=====
  async addQuiz(
    classIds: string[],
    title: string,
    reward: number,
    questions: QuizDraftQuestion[],
    requestId: string = crypto.randomUUID(),
  ): Promise<string | null> {
    const cid = state.currentClassId!;
    return classMutation(
      cid,
      () =>
        sb().rpc("teacher_publish_quiz", {
          p_class_ids: classIds,
          p_title: title,
          p_reward: reward,
          p_questions: questions,
          p_request_id: requestId,
        }),
      false,
    );
  },
  async removeQuiz(id: string) {
    return store.archiveQuiz(id, true);
  },
  async archiveQuiz(id: string, archive: boolean) {
    const cid = state.currentClassId!;
    return classMutation(
      cid,
      () =>
        sb().rpc("teacher_archive_quiz", { p_quiz_id: id, p_archive: archive }),
      false,
    );
  },
  async editQuiz(
    id: string,
    title: string,
    reward: number,
    questions: QuizDraftQuestion[],
  ) {
    const cid = state.currentClassId!;
    return classMutation(
      cid,
      () =>
        sb().rpc("teacher_edit_quiz", {
          p_quiz_id: id,
          p_title: title,
          p_reward: reward,
          p_questions: questions,
        }),
      false,
    );
  },
  // 導師審核科任題組：上架
  async approveQuiz(id: string) {
    const cid = state.currentClassId!;
    return classMutation(cid, () =>
      sb()
        .from("quizzes")
        .update({ approval: "approved" })
        .eq("id", id)
        .eq("class_id", cid)
        .select("id")
        .single(),
    );
  },
  // 導師：產生／重置科任邀請碼
  async regenInviteCode(classId: string) {
    const code = Math.random().toString(36).slice(2, 8).toUpperCase();
    return classMutation(classId, () =>
      sb().from("class_invites").upsert({ class_id: classId, code }),
    );
  },
  // ===== 老師：LINE 連動（一班一官方帳號）=====
  async saveLineKeys(
    classId: string,
    secret: string,
    token: string,
  ): Promise<string | null> {
    const { error } = await sb().from("line_channels").upsert({
      class_id: classId,
      channel_secret: secret,
      channel_token: token,
      updated_at: new Date().toISOString(),
    });
    if (error) return error.message;
    if (state.currentClassId === classId) set({ lineConnected: true });
    return null;
  },
  // 導師：移除協作老師（他出過的題組保留，仍由導師管理）
  async removeCoTeacher(id: string) {
    const cid = state.currentClassId!;
    return classMutation(cid, () =>
      sb()
        .from("class_teachers")
        .delete()
        .eq("id", id)
        .eq("class_id", cid)
        .select("id")
        .single(),
    );
  },
  // 科任：用邀請碼加入班級
  async joinClass(code: string, subject: string): Promise<string | null> {
    const { data, error } = await sb().rpc("teacher_join_class", {
      p_code: code,
      p_subject: subject,
    });
    if (error) {
      if (/BAD_CODE/.test(error.message)) return "邀請碼不正確";
      if (/OWN_CLASS/.test(error.message)) return "這是你自己當導師的班級";
      return error.message;
    }
    await loadTeacher();
    if (data?.class_id) await store.setCurrentClass(data.class_id);
    return null;
  },

  // ===== 老師：公告 =====
  async addAnnouncement(
    classId: string,
    a: { title: string; body: string },
    id = crypto.randomUUID(),
  ) {
    return store.saveAnnouncement(classId, id, a, false);
  },
  async saveAnnouncement(
    classId: string,
    id: string,
    a: {
      title: string;
      body: string;
      kind?: string;
      content_date?: string | null;
      starts_on?: string | null;
      ends_on?: string | null;
      status?: string;
    },
    editing: boolean,
  ) {
    return classMutation(classId, () =>
      editing
        ? sb()
            .from("announcements")
            .update(a)
            .eq("id", id)
            .eq("class_id", classId)
            .select("id")
            .single()
        : sb()
            .from("announcements")
            .upsert(
              { id, class_id: classId, ...a },
              { onConflict: "id", ignoreDuplicates: true },
            ),
    );
  },
  async togglePin(id: string) {
    const cur = state.announcements.find((a) => a.id === id);
    if (!cur) return;
    const cid = state.currentClassId!;
    return classMutation(cid, () =>
      sb()
        .from("announcements")
        .update({ pinned: !cur.pinned })
        .eq("id", id)
        .eq("class_id", cid)
        .select("id")
        .single(),
    );
  },
  async updateAnnouncement(id: string, title: string, body: string) {
    return store.saveAnnouncement(
      state.currentClassId!,
      id,
      { title, body },
      true,
    );
  },
  async removeAnnouncement(id: string) {
    const cid = state.currentClassId!;
    return classMutation(cid, () =>
      sb()
        .from("announcements")
        .update({ status: "archived" })
        .eq("id", id)
        .eq("class_id", cid)
        .select("id")
        .single(),
    );
  },

  // ===== 學生 =====
  async studentLogin(
    classCode: string,
    seat: number,
    pin: string,
    remember = false,
  ): Promise<boolean> {
    const seq = ++studentRequest;
    try {
      const { data, error } = await sb().rpc("student_start_session", {
        p_class_code: classCode,
        p_seat: seat,
        p_pin: pin,
        p_remember: remember,
      });
      if (seq !== studentRequest) return false;
      if (error || data?.error || !data?.session_token) {
        set({ studentError: workflowError(error ?? data?.error) });
        return false;
      }
      localStorage.removeItem(STUDENT_KEY);
      sessionStorage.removeItem(STUDENT_KEY);
      const session = {
        name: data.data.student.name,
        seat: data.data.student.seat,
        token: data.session_token,
        expiresAt: data.expires_at,
      };
      (remember ? localStorage : sessionStorage).setItem(
        STUDENT_KEY,
        JSON.stringify(session),
      );
      applyStudentData(data.data);
      return true;
    } catch (e) {
      if (seq === studentRequest) set({ studentError: workflowError(e) });
      return false;
    }
  },
  async logoutStudent() {
    const c = creds();
    studentRequest++;
    localStorage.removeItem(STUDENT_KEY);
    sessionStorage.removeItem(STUDENT_KEY);
    set({
      me: null,
      pets: [],
      inventory: [],
      fruits: [],
      classmates: [],
      classTasks: [],
      classAnnouncements: [],
      myReports: {},
      myRewardGranted: {},
      classQuizzes: [],
      myQuizAttempts: {},
      studentError: "",
    });
    if (c) {
      try {
        await sb().rpc("student_end_session", { p_token: c.p_pin });
      } catch {
        /* Local logout must still complete offline. */
      }
    }
  },
  refreshStudent: refetchStudent,
  async reportTask(taskId: string) {
    const c = creds();
    if (!c) return "尚未登入";
    const { error } = await sb().rpc("student_report_task", {
      ...c,
      p_task_id: taskId,
    });
    if (error) {
      set({ studentError: workflowError(error) });
      return workflowError(error);
    }
    await refetchStudent();
    return null;
  },
  async claimTask(taskId: string) {
    const c = creds();
    if (!c) return "尚未登入";
    const { error } = await sb().rpc("student_claim_task", {
      ...c,
      p_task_id: taskId,
    });
    if (error) {
      set({ studentError: workflowError(error) });
      return workflowError(error);
    }
    await refetchStudent();
    return null;
  },
  // 交卷：answers = { 題目id: 選項索引 }。伺服器端對答案，回傳成績＋逐題閱卷（尚未入帳）
  async submitQuiz(
    quizId: string,
    answers: Record<string, number>,
  ): Promise<QuizScore | null> {
    try {
      const c = creds();
      if (!c) return null;
      const payload = Object.entries(answers).map(([q, a]) => ({ q, a }));
      const { data, error } = await sb().rpc("student_submit_quiz", {
        ...c,
        p_quiz_id: quizId,
        p_answers: payload,
      });
      if (error || !data) {
        set({ studentError: workflowError(error) });
        return null;
      }
      await refetchStudent();
      return data as QuizScore;
    } catch (error) {
      set({ studentError: workflowError(error) });
      return null;
    }
  },
  // 領取答題獎勵：入帳後移到完成回顧
  async claimQuiz(quizId: string): Promise<boolean> {
    try {
      const c = creds();
      if (!c) return false;
      const { error } = await sb().rpc("student_claim_quiz", {
        ...c,
        p_quiz_id: quizId,
      });
      if (error) {
        set({ studentError: workflowError(error) });
        return false;
      }
      await refetchStudent();
      return true;
    } catch (error) {
      set({ studentError: workflowError(error) });
      return false;
    }
  },
  // 重看考卷（重整後仍可閱卷）
  async quizReview(quizId: string): Promise<QuizScore | null> {
    try {
      const c = creds();
      if (!c) return null;
      const { data, error } = await sb().rpc("student_quiz_review", {
        ...c,
        p_quiz_id: quizId,
      });
      if (error || !data) {
        set({ studentError: workflowError(error) });
        return null;
      }
      return data as QuizScore;
    } catch (error) {
      set({ studentError: workflowError(error) });
      return null;
    }
  },
  // 回傳 "all" = 已收服全部寵物（不重複抽取，池子空了）
  async pullGacha(): Promise<{ name: string; rarity: Rarity } | "all" | null> {
    const c = creds();
    if (!c) return null;
    const { data, error } = await sb().rpc("student_pull_gacha", c);
    if (error) return /ALL_COLLECTED/.test(error.message) ? "all" : null;
    if (!data) return null;
    const result = { name: data.name, rarity: data.rarity } as {
      name: string;
      rarity: Rarity;
    };
    // 抽卡結果先立即交給揭曉畫面；背包與餘額改在背景同步，避免第二個 RPC 延遲卡住結果卡片。
    void refetchStudent().catch(() =>
      set({ studentError: "抽卡已完成，但資料同步失敗，請重新載入。" }),
    );
    return result;
  },
  async buyItem(item: ShopItem) {
    const c = creds();
    if (!c) return;
    // 價格/數量由伺服器端目錄決定，前端只傳品項
    const { error } = await sb().rpc("student_buy_item", {
      ...c,
      p_item_type: item.type,
    });
    if (!error) await refetchStudent();
  },
  async pullGachaFive(): Promise<
    { name: string; rarity: Rarity }[] | "all" | null
  > {
    const c = creds();
    if (!c) return null;
    const { data, error } = await sb().rpc("student_gacha_five", c);
    if (error) return /ALL_COLLECTED/.test(error.message) ? "all" : null;
    if (!data) return null;
    const results = data.results as { name: string; rarity: Rarity }[];
    // 與單抽一致：先顯示五連抽卡片，再於背景刷新背包與券數。
    void refetchStudent().catch(() =>
      set({ studentError: "抽卡已完成，但資料同步失敗，請重新載入。" }),
    );
    return results;
  },
  async setRepresentative(petId: string) {
    const c = creds();
    if (!c) return false;
    const { error } = await sb().rpc("student_set_representative", {
      ...c,
      p_pet_id: petId,
    });
    if (error) return false;
    await refetchStudent();
    return true;
  },

  // ===== 學生：楓葉銀行 =====
  async bankState(): Promise<BankState | null> {
    const c = creds();
    if (!c) return null;
    const { data, error } = await sb().rpc("student_bank_state", c);
    if (error || !data) return null;
    const raw = data as Partial<BankState>;
    const rulesVersion = raw.rules_version === 2 ? 2 : 1;
    const satDate =
      typeof raw.sat_date === "string"
        ? raw.sat_date
        : new Date().toISOString().slice(0, 10);
    const deposit = raw.deposit
      ? {
          ...raw.deposit,
          created_at:
            raw.deposit.created_at ??
            new Date(
              new Date(raw.deposit.matures_at).getTime() - 4 * 86400000,
            ).toISOString(),
        }
      : null;
    const holdings = Array.isArray(raw.holdings)
      ? raw.holdings.map((holding) => {
          const bought = holding.bought_market_saturday ?? satDate;
          const settles = new Date(`${bought}T00:00:00Z`);
          settles.setUTCDate(settles.getUTCDate() + 7);
          return {
            ...holding,
            bought_market_saturday: bought,
            settles_on:
              holding.settles_on ?? settles.toISOString().slice(0, 10),
            settlement_price:
              typeof holding.settlement_price === "number"
                ? holding.settlement_price
                : null,
            can_settle: rulesVersion === 2 && holding.can_settle === true,
          };
        })
      : [];
    return {
      rules_version: rulesVersion,
      market_open: rulesVersion === 2 && raw.market_open === true,
      sat_date: satDate,
      server_now:
        typeof raw.server_now === "string"
          ? raw.server_now
          : new Date().toISOString(),
      weekly_profit:
        typeof raw.weekly_profit === "number" ? raw.weekly_profit : 0,
      weekly_profit_limit:
        typeof raw.weekly_profit_limit === "number"
          ? raw.weekly_profit_limit
          : BANK_WEEKLY_PROFIT_LIMIT,
      deposit,
      prices: Array.isArray(raw.prices) ? raw.prices : [],
      holdings,
    };
  },
  async buyDeposit(): Promise<string | null> {
    const c = creds();
    if (!c) return "尚未登入";
    const { error } = await sb().rpc("student_buy_deposit", c);
    if (error) {
      if (/DEPOSIT_EXISTS/.test(error.message))
        return "你已經有一張定存單了，領回後才能再買";
      if (/NOT_ENOUGH_COINS/.test(error.message))
        return `楓葉幣不足（需要 ${BANK_DEPOSIT_COST}）`;
      return error.message;
    }
    await refetchStudent();
    return null;
  },
  async claimDeposit(): Promise<string | null> {
    const c = creds();
    if (!c) return "尚未登入";
    const { error } = await sb().rpc("student_claim_deposit", c);
    if (error)
      return /NOT_READY/.test(error.message) ? "定存還沒到期喔" : error.message;
    await refetchStudent();
    return null;
  },
  async buyFruit(fruit: string, qty: number): Promise<string | null> {
    const c = creds();
    if (!c) return "尚未登入";
    const { error } = await sb().rpc("student_buy_fruit", {
      ...c,
      p_fruit: fruit,
      p_qty: qty,
    });
    if (error) {
      if (/MARKET_CLOSED/.test(error.message))
        return "現在休市中，每週六開市！";
      if (/LIMIT_(3|5)/.test(error.message))
        return `水果每週合計最多買 ${BANK_FRUIT_LIMIT} 個`;
      if (/PREVIOUS_CYCLE_ACTIVE/.test(error.message))
        return "請先結算上一期水果，才能買新一期";
      if (/NOT_ENOUGH_COINS/.test(error.message)) return "楓葉幣不足";
      return error.message;
    }
    await refetchStudent();
    return null;
  },
  async sellFruit(fruit: string, qty: number): Promise<string | null> {
    const c = creds();
    if (!c) return "尚未登入";
    const { error } = await sb().rpc("student_sell_fruit", {
      ...c,
      p_fruit: fruit,
      p_qty: qty,
    });
    if (error) {
      if (/MARKET_CLOSED/.test(error.message))
        return "現在休市中，每週六開市！";
      if (/NOT_MATURED/.test(error.message))
        return "這批水果要到下週六才能結算";
      if (/NOT_ENOUGH_FRUIT/.test(error.message)) return "持有數量不夠";
      if (/MARKET_RESULT_MISSING/.test(error.message))
        return "水果結算資料異常，請聯絡老師";
      return error.message;
    }
    await refetchStudent();
    return null;
  },

  // ===== 老師：審核任務回報 =====
  async reviewTask(reportId: string, approve: boolean) {
    return store.reviewTasks(state.currentClassId!, [reportId], approve);
  },
};

// ---- 內部：載入 ----
async function loadTeacher() {
  const seq = ++teacherRequest;
  const { data: u } = await sb().auth.getUser();
  if (!u.user || seq !== teacherRequest) return;
  const { data: prof } = await sb()
    .from("teachers")
    .select("name")
    .eq("id", u.user.id)
    .single();
  if (seq !== teacherRequest) return;
  set({ teacher: { id: u.user.id, name: prof?.name ?? "老師" } });
  // 自己當導師的班 + 用邀請碼加入的班（科任）
  const [owned, joined] = await Promise.all([
    sb()
      .from("classes")
      .select("id,name,term,archived_at,login_code")
      .eq("teacher_id", u.user.id)
      .order("created_at"),
    sb()
      .from("class_teachers")
      .select("class_id,classes(name,term,archived_at)")
      .order("created_at"),
  ]);
  if (seq !== teacherRequest) return;
  if (owned.error || joined.error) {
    set({ classError: "班級載入失敗，請重新整理。" });
    return;
  }
  const classes: ClassInfo[] = [
    ...((owned.data ?? []) as any[]).map((c) => ({
      ...c,
      role: "owner" as const,
    })),
    ...((joined.data ?? []) as any[]).map((j) => ({
      ...j.classes,
      id: j.class_id,
      name: j.classes?.name ?? "班級",
      role: "subject" as const,
    })),
  ];
  set({ classes });
  const preferred =
    state.currentClassId ?? localStorage.getItem(`last-class:${u.user.id}`);
  const first =
    classes.find((c) => c.id === preferred)?.id ??
    classes.find((c) => !c.archived_at)?.id ??
    classes[0]?.id ??
    null;
  if (first) {
    if (state.currentClassId === first) await loadClass(first);
    else await store.setCurrentClass(first);
  } else
    set({
      currentClassId: null,
      ...classEmpty,
      classLoading: false,
      classError: "",
    });
}

// PostgREST's default row cap must not make an older student's report disappear.
async function allRows(query: () => any) {
  const rows: any[] = [];
  for (let offset = 0; ; offset += 500) {
    const result = await query().range(offset, offset + 499);
    if (result.error) return { data: null, error: result.error };
    rows.push(...(result.data ?? []));
    if ((result.data?.length ?? 0) < 500) return { data: rows, error: null };
  }
}

async function loadClass(classId: string) {
  const seq = ++classRequest;
  if (state.currentClassId !== classId) return;
  set({ classLoading: !state.classLoadedAt, classError: "" });
  try {
    const role = state.classes.find((c) => c.id === classId)?.role ?? "owner";
    const mapQuizzes = (rows: any[]) =>
      rows.map((q: any): TeacherQuiz => ({
        id: q.id,
        title: q.title,
        reward: q.reward,
        status: q.status,
        creatorName: q.creator_name || "導師",
        approval: q.approval ?? "approved",
        questions: (q.quiz_questions ?? [])
          .sort((a: any, b: any) => a.idx - b.idx)
          .map((x: any) => ({
            id: x.id,
            idx: x.idx,
            body: x.body,
            options: x.options ?? [],
            correct: x.correct,
          })),
        attempts: (q.quiz_attempts ?? []).map((a: any): QuizAttemptRow => ({
          id: a.id,
          studentName: a.student_label,
          correct: a.correct_count,
          total: a.total,
          earned: a.earned,
          at: fmt(a.created_at),
          claimed: Boolean(a.claimed),
        })),
      }));

    // 科任：只能看題庫（自己的），其他資料 RLS 也擋，直接不撈
    if (role === "subject") {
      const qz = await sb()
        .from("quizzes")
        .select(
          "id,title,reward,status,creator_name,approval,created_at,quiz_questions(id,idx,body,options,correct),quiz_attempts(id,student_label,correct_count,total,earned,created_at,claimed)",
        )
        .eq("class_id", classId)
        .order("created_at", { ascending: false });
      if (state.currentClassId !== classId || seq !== classRequest) return;
      if (qz.error) throw qz.error;
      set({
        ...classEmpty,
        quizzes: mapQuizzes(qz.data ?? []),
        classLoadedAt: new Date().toISOString(),
        classLoading: false,
      });
      return;
    }

    const [stu, led, tsk, ann, rep, qz, inv, ct, lch] = await Promise.all([
      allRows(() =>
        sb()
          .from("students")
          .select("id,class_id,seat,name,coins,active")
          .eq("class_id", classId)
          .order("seat"),
      ),
      sb()
        .from("point_ledger")
        .select("*")
        .eq("class_id", classId)
        .order("created_at", { ascending: false })
        .limit(200),
      allRows(() =>
        sb()
          .from("tasks")
          .select("*")
          .eq("class_id", classId)
          .order("created_at", { ascending: false })
          .order("id"),
      ),
      allRows(() =>
        sb()
          .from("announcements")
          .select("*")
          .eq("class_id", classId)
          .order("pinned", { ascending: false })
          .order("created_at", { ascending: false })
          .order("id"),
      ),
      allRows(() =>
        sb()
          .from("task_reports")
          .select(
            "id,task_id,student_id,student_label,status,reward_granted,created_at,tasks(title,reward)",
          )
          .eq("class_id", classId)
          .order("created_at")
          .order("id"),
      ),
      sb()
        .from("quizzes")
        .select(
          "id,title,reward,status,creator_name,approval,created_at,quiz_questions(id,idx,body,options,correct),quiz_attempts(id,student_label,correct_count,total,earned,created_at,claimed)",
        )
        .eq("class_id", classId)
        .order("created_at", { ascending: false }),
      sb()
        .from("class_invites")
        .select("code")
        .eq("class_id", classId)
        .maybeSingle(),
      sb()
        .from("class_teachers")
        .select("id,teacher_name,subject,created_at")
        .eq("class_id", classId)
        .order("created_at"),
      sb()
        .from("line_channels")
        .select("class_id")
        .eq("class_id", classId)
        .maybeSingle(),
    ]);
    if (state.currentClassId !== classId || seq !== classRequest) return;
    const failed = [stu, led, tsk, ann, rep, qz, inv, ct, lch].find(
      (r) => r.error,
    );
    if (failed) throw failed.error;
    set({
      classLoading: false,
      classLoadedAt: new Date().toISOString(),
      students: (stu.data ?? []) as Student[],
      records: (led.data ?? []).map(mapRecord),
      tasks: (tsk.data ?? []).map(mapTask),
      announcements: (ann.data ?? []).map(mapAnn),
      reports: (rep.data ?? []).map(mapReport),
      quizzes: mapQuizzes(qz.data ?? []),
      inviteCode: inv.data?.code ?? null,
      coTeachers: ((ct.data ?? []) as any[]).map((c) => ({
        id: c.id,
        name: c.teacher_name || "老師",
        subject: c.subject,
        at: fmt(c.created_at),
      })),
      lineConnected: Boolean(lch.data),
    });
  } catch (error) {
    if (state.currentClassId === classId && seq === classRequest)
      set({
        classLoading: false,
        classError: "更新失敗，已保留上次資料。請按重新載入；確認前暫停送出。",
      });
  }
}

async function refreshActivity(classId: string) {
  const seq = classRequest;
  if (
    state.classLoading ||
    state.classes.find((c) => c.id === classId)?.role !== "owner"
  )
    return;
  try {
    const { data, error } = await allRows(() =>
      sb()
        .from("task_reports")
        .select(
          "id,task_id,student_id,student_label,status,reward_granted,created_at,tasks(title,reward)",
        )
        .eq("class_id", classId)
        .order("created_at")
        .order("id"),
    );
    if (!error && state.currentClassId === classId && seq === classRequest)
      set({ reports: (data ?? []).map(mapReport) });
  } catch {
    /* Background failure preserves the previous snapshot. */
  }
}

function applyStudentData(data: any) {
  set({
    studentError: "",
    me: data.student as StudentSelf,
    pets: (data.pets ?? []).map(mapPet),
    inventory: (data.inventory ?? []).map((i: any) => ({
      itemId: i.item_type,
      qty: i.qty,
    })),
    fruits: (data.fruits ?? []).map((f: any) => ({
      fruit: f.fruit,
      qty: f.qty,
    })),
    classmates: (data.classmates ?? []).map((c: any) => ({
      id: c.id,
      seat: c.seat,
      name: c.name,
      coins: c.coins,
      rep: c.rep
        ? { name: c.rep.species, rarity: c.rep.rarity, level: c.rep.level }
        : null,
    })),
    classTasks: (data.tasks ?? []).map(mapTask),
    classAnnouncements: (data.announcements ?? []).map(mapAnn),
    myReports: Object.fromEntries(
      (data.reports ?? []).map((r: any) => [r.task_id, r.status]),
    ),
    myRewardGranted: Object.fromEntries(
      (data.reports ?? []).map((r: any) => [
        r.task_id,
        Boolean(r.reward_granted),
      ]),
    ),
    classQuizzes: (data.quizzes ?? []).map((q: any): ClassQuiz => ({
      id: q.id,
      title: q.title,
      reward: q.reward,
      status: q.status,
      questions: (q.questions ?? []).map((x: any) => ({
        id: x.id,
        body: x.body,
        options: x.options ?? [],
      })),
    })),
    myQuizAttempts: Object.fromEntries(
      (data.quiz_attempts ?? []).map((a: any) => [
        a.quiz_id,
        {
          correct: a.correct_count,
          total: a.total,
          earned: a.earned,
          claimed: Boolean(a.claimed),
        },
      ]),
    ),
  });
}

function creds(): { p_name: string; p_seat: number; p_pin: string } | null {
  try {
    const raw =
      sessionStorage.getItem(STUDENT_KEY) ?? localStorage.getItem(STUDENT_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw);
    if (
      typeof c.token !== "string" ||
      !Number.isFinite(Date.parse(c.expiresAt)) ||
      Date.parse(c.expiresAt) <= Date.now()
    ) {
      localStorage.removeItem(STUDENT_KEY);
      sessionStorage.removeItem(STUDENT_KEY);
      if (state.me)
        set({
          me: null,
          pets: [],
          inventory: [],
          fruits: [],
          classmates: [],
          classTasks: [],
          classAnnouncements: [],
          myReports: {},
          myRewardGranted: {},
          classQuizzes: [],
          myQuizAttempts: {},
          studentError: "登入已到期，請重新登入。",
        });
      return null;
    }
    return { p_name: c.name, p_seat: c.seat, p_pin: c.token };
  } catch {
    return null;
  }
}
async function refetchStudent() {
  const c = creds();
  const seq = ++studentRequest;
  if (!c) return;
  try {
    const { data, error } = await sb().rpc("student_login", c);
    if (seq !== studentRequest || creds()?.p_pin !== c.p_pin) return;
    if (data && !error) applyStudentData(data);
    else if (/INVALID_LOGIN/.test(error?.message ?? ""))
      await store.logoutStudent();
    else set({ studentError: "連線暫時中斷，已保留上次資料。請重新載入。" });
  } catch {
    if (seq === studentRequest)
      set({ studentError: "連線暫時中斷，已保留上次資料。" });
  }
}

export function useStore<T>(selector: (s: State) => T): T {
  const snapshot = useSyncExternalStore(store.subscribe, store.getState);
  return selector(snapshot);
}

// 啟動
store.init();
