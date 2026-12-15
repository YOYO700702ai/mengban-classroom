// Synthetic-only transport, imported exclusively behind import.meta.env.DEV.
// No network, no production identifiers, no real credentials.
const teacherId = "10000000-0000-4000-8000-000000000001";
const classA = "20000000-0000-4000-8000-000000000001";
const classB = "20000000-0000-4000-8000-000000000002";
export let activeFixture: ReturnType<typeof createWorkflowFixture> | null =
  null;
export function createWorkflowFixture() {
  const now = () => new Date().toISOString();
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const taskId = "40000000-0000-4000-8000-000000000001";
  const tables: Record<string, any[]> = {
    teachers: [{ id: teacherId, name: "介面驗收老師" }],
    classes: [
      {
        id: classA,
        teacher_id: teacherId,
        name: "驗收一班",
        term: "115 上學期",
        archived_at: null,
        login_code: "QA000001",
        created_at: now(),
      },
      {
        id: classB,
        teacher_id: teacherId,
        name: "驗收二班",
        term: "115 上學期",
        archived_at: null,
        login_code: "QA000002",
        created_at: now(),
      },
    ],
    students: [classA, classB].flatMap((cid, ci) =>
      Array.from({ length: 30 }, (_, i) => ({
        id: `30000000-0000-4000-800${ci}-${String(i + 1).padStart(12, "0")}`,
        class_id: cid,
        name: `${ci ? "二" : "一"}班示範生${i + 1}`,
        seat: i + 1,
        coins: 40,
        active: true,
      })),
    ),
    tasks: [
      {
        id: taskId,
        class_id: classA,
        title: "今日作業與整理環境",
        body: "這是隔離的介面測試任務，不會送到正式資料庫。",
        reward: 20,
        due_on: day,
        status: "open",
        created_at: now(),
      },
    ],
    task_reports: [],
    point_ledger: [],
    quizzes: [],
    class_invites: [],
    class_teachers: [],
    line_channels: [],
    announcements: [
      {
        id: "60000000-0000-4000-8000-000000000001",
        class_id: classA,
        title: "明天帶水壺",
        body: "共同提醒示範",
        kind: "board",
        status: "published",
        pinned: true,
        starts_on: null,
        ends_on: null,
        created_at: now(),
      },
    ],
  };
  tables.task_reports = tables.students
    .filter((s) => s.class_id === classA)
    .slice(0, 3)
    .map((st, i) => ({
      id: `50000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
      class_id: classA,
      task_id: taskId,
      student_id: st.id,
      student_label: st.name,
      status: "pending",
      reward_granted: false,
      created_at: now(),
      tasks: { title: tables.tasks[0].title, reward: 20 },
    }));
  const controls = {
    failNextMutation: false,
    failNextRead: false,
    mutationDelay: 0,
    readDelayForClass: "",
    readDelay: 0,
  };
  const calls: {
    kind: string;
    table?: string;
    rpc?: string;
    classId?: string;
  }[] = [];
  const operations = new Map<string, any>();
  const failure = { message: "fixture simulated network failure" };
  const wait = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms));
  const studentData = (st: any) => ({
    student: st,
    pets: [],
    inventory: [],
    fruits: [],
    classmates: tables.students
      .filter((s) => s.class_id === st.class_id)
      .map((s) => ({ ...s, rep: null })),
    tasks: tables.tasks.filter((t) => t.class_id === st.class_id),
    announcements: tables.announcements.filter(
      (a) => a.class_id === st.class_id && a.status === "published",
    ),
    reports: tables.task_reports.filter((r) => r.student_id === st.id),
    quizzes: tables.quizzes
      .filter((q) => q.class_id === st.class_id)
      .map((q) => ({ ...q, questions: q.quiz_questions })),
    quiz_attempts: [],
  });
  const client: any = {
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: teacherId } } },
        error: null,
      }),
      getUser: async () => ({ data: { user: { id: teacherId } }, error: null }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe() {} } },
      }),
      signInWithPassword: async () => ({ data: {}, error: null }),
      signOut: async () => ({ error: null }),
    },
    from(table: string) {
      let mode = "select";
      let values: any;
      const filters: ((r: any) => boolean)[] = [];
      let single = false;
      let start = 0;
      let end = 999;
      let ignore = false;
      const builder: any = {
        select: () => builder,
        eq: (key: string, value: any) => {
          filters.push((r) => r[key] === value);
          return builder;
        },
        neq: (key: string, value: any) => {
          filters.push((r) => r[key] !== value);
          return builder;
        },
        in: (key: string, value: any[]) => {
          filters.push((r) => value.includes(r[key]));
          return builder;
        },
        order: () => builder,
        limit: (n: number) => {
          end = n - 1;
          return builder;
        },
        range: (a: number, b: number) => {
          start = a;
          end = b;
          return builder;
        },
        single: () => {
          single = true;
          return builder;
        },
        maybeSingle: () => {
          single = true;
          return builder;
        },
        insert: (v: any) => {
          mode = "insert";
          values = v;
          return builder;
        },
        upsert: (v: any, o: any) => {
          mode = "upsert";
          values = v;
          ignore = Boolean(o?.ignoreDuplicates);
          return builder;
        },
        update: (v: any) => {
          mode = "update";
          values = v;
          return builder;
        },
        delete: () => {
          mode = "delete";
          return builder;
        },
        async then(resolve: any, reject: any) {
          try {
            const rows = tables[table] ?? [];
            let selected = rows.filter((r) => filters.every((f) => f(r)));
            calls.push({ kind: mode, table, classId: selected[0]?.class_id });
            if (mode === "select") {
              if (controls.failNextRead) {
                controls.failNextRead = false;
                return resolve({ data: null, error: failure });
              }
              if (
                controls.readDelayForClass &&
                selected.some((r) => r.class_id === controls.readDelayForClass)
              )
                await wait(controls.readDelay);
              if (table === "classes")
                selected = selected.filter((r) => r.teacher_id === teacherId);
              const result = selected
                .slice(start, end + 1)
                .map((r) => ({ ...r }));
              return resolve({
                data: single ? (result[0] ?? null) : result,
                error: null,
              });
            }
            if (controls.mutationDelay) await wait(controls.mutationDelay);
            if (controls.failNextMutation) {
              controls.failNextMutation = false;
              return resolve({ data: null, error: failure });
            }
            if (mode === "insert" || mode === "upsert") {
              const incoming = (Array.isArray(values) ? values : [values]).map(
                (v) => ({
                  id: crypto.randomUUID(),
                  active: true,
                  status: table === "tasks" ? "open" : "published",
                  created_at: now(),
                  ...v,
                }),
              );
              for (const row of incoming) {
                const existing = rows.find((r) => r.id === row.id);
                if (existing) {
                  if (!ignore) Object.assign(existing, row);
                  continue;
                }
                if (
                  table === "students" &&
                  rows.some(
                    (r) => r.class_id === row.class_id && r.seat === row.seat,
                  )
                )
                  return resolve({
                    data: null,
                    error: { code: "23505", message: "duplicate key" },
                  });
                delete row.pin;
                rows.push(row);
              }
              tables[table] = rows;
              selected = incoming.map(({ pin, ...row }) => row);
            } else if (mode === "update") {
              selected.forEach((r) => {
                const { pin, ...safe } = values;
                Object.assign(r, safe);
              });
            } else if (mode === "delete")
              tables[table] = rows.filter((r) => !selected.includes(r));
            return resolve({
              data: single ? (selected[0] ?? null) : selected,
              error: null,
            });
          } catch (e) {
            return reject(e);
          }
        },
      };
      return builder;
    },
    async rpc(name: string, p: any) {
      const mutating = ![
        "student_login",
        "student_start_session",
        "teacher_student_pins",
      ].includes(name);
      calls.push({
        kind: mutating ? "rpc-write" : "rpc-read",
        rpc: name,
        classId: p?.p_class_id,
      });
      if (mutating && controls.mutationDelay)
        await wait(controls.mutationDelay);
      if (mutating && controls.failNextMutation) {
        controls.failNextMutation = false;
        return { data: null, error: failure };
      }
      if (p?.p_request_id && operations.has(p.p_request_id))
        return { data: operations.get(p.p_request_id), error: null };
      if (name === "teacher_student_pins") {
        if (controls.readDelayForClass === p.p_class_id && controls.readDelay)
          await wait(controls.readDelay);
        if (controls.failNextRead) {
          controls.failNextRead = false;
          return { data: null, error: failure };
        }
        return {
          data: tables.students
            .filter((st) => st.class_id === p.p_class_id)
            .map((st) => ({
              student_id: st.id,
              pin: st.seat === 1 ? null : "246810",
            })),
          error: null,
        };
      }
      if (name === "student_start_session") {
        const cid = tables.classes.find(
          (c) => c.login_code === p.p_class_code,
        )?.id;
        const st = tables.students.find(
          (s) => s.class_id === cid && s.seat === p.p_seat,
        );
        return {
          data: st
            ? {
                session_token: "synthetic-session-not-a-real-credential",
                expires_at: new Date(Date.now() + 3600000).toISOString(),
                data: studentData(st),
              }
            : { error: "INVALID_LOGIN" },
          error: null,
        };
      }
      if (name === "student_login") {
        const st = tables.students.find(
          (s) => s.name === p.p_name && s.seat === p.p_seat,
        );
        return {
          data: st ? studentData(st) : null,
          error: st ? null : { message: "INVALID_LOGIN" },
        };
      }
      if (name === "teacher_add_points_v2")
        for (const st of tables.students.filter(
          (s) => s.class_id === p.p_class_id && p.p_student_ids.includes(s.id),
        )) {
          st.coins += p.p_delta;
          tables.point_ledger.unshift({
            id: crypto.randomUUID(),
            class_id: st.class_id,
            student_id: st.id,
            student_label: st.name,
            delta: p.p_delta,
            type: "bonus",
            reason: p.p_reason,
            operation_id: p.p_request_id,
            created_at: now(),
          });
        }
      if (name === "teacher_review_tasks")
        tables.task_reports
          .filter(
            (r) =>
              r.class_id === p.p_class_id &&
              p.p_report_ids.includes(r.id) &&
              r.status === "pending",
          )
          .forEach((r) => {
            r.status = p.p_approve ? "approved" : "rejected";
          });
      if (name === "teacher_complete_task")
        for (const id of p.p_student_ids) {
          const st = tables.students.find((s) => s.id === id);
          const r = tables.task_reports.find(
            (r) => r.task_id === p.p_task_id && r.student_id === id,
          );
          if (r) {
            if (r.status !== "claimed") r.status = "approved";
          } else
            tables.task_reports.push({
              id: crypto.randomUUID(),
              class_id: p.p_class_id,
              task_id: p.p_task_id,
              student_id: id,
              student_label: st.name,
              status: "approved",
              created_at: now(),
            });
        }
      if (name === "teacher_publish_quiz")
        for (const cid of p.p_class_ids)
          tables.quizzes.unshift({
            id: crypto.randomUUID(),
            class_id: cid,
            title: p.p_title,
            reward: p.p_reward,
            status: "open",
            approval: "approved",
            creator_name: "介面驗收老師",
            quiz_questions: p.p_questions.map((q: any, i: number) => ({
              ...q,
              id: crypto.randomUUID(),
              idx: i,
            })),
            quiz_attempts: [],
            created_at: now(),
          });
      if (name === "teacher_archive_quiz") {
        const q = tables.quizzes.find((q) => q.id === p.p_quiz_id);
        if (q) q.status = p.p_archive ? "closed" : "open";
      }
      if (name === "teacher_edit_quiz") {
        const q = tables.quizzes.find((q) => q.id === p.p_quiz_id);
        if (q)
          Object.assign(q, {
            title: p.p_title,
            reward: p.p_reward,
            quiz_questions: p.p_questions.map((x: any, i: number) => ({
              ...x,
              id: crypto.randomUUID(),
              idx: i,
            })),
          });
      }
      if (name === "student_report_task") {
        const st = tables.students.find((s) => s.name === p.p_name);
        if (
          st &&
          !tables.task_reports.some(
            (r) => r.task_id === p.p_task_id && r.student_id === st.id,
          )
        )
          tables.task_reports.push({
            id: crypto.randomUUID(),
            class_id: st.class_id,
            task_id: p.p_task_id,
            student_id: st.id,
            student_label: st.name,
            status: "pending",
            created_at: now(),
          });
      }
      if (name === "student_claim_task") {
        const st = tables.students.find((s) => s.name === p.p_name);
        const r = tables.task_reports.find(
          (r) => r.task_id === p.p_task_id && r.student_id === st?.id,
        );
        if (r?.status === "approved") {
          r.status = "claimed";
          st.coins += 20;
        }
      }
      const result = { ok: true };
      if (p?.p_request_id) operations.set(p.p_request_id, result);
      return { data: result, error: null };
    },
  };
  const fixture = {
    client,
    tables,
    controls,
    calls,
    classA,
    classB,
    teacherId,
  };
  activeFixture = fixture;
  return fixture;
}
