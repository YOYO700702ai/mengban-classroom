// Runtime integration of the actual store with isolated synthetic transport.
// This process cannot access a live Supabase client or browser credentials.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createContext, Script } from "node:vm";
import { webcrypto } from "node:crypto";
import ts from "typescript";
const root = resolve(import.meta.dirname, "..");
const storage = () => {
  const data = new Map();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    data,
  };
};
const localStorage = storage(),
  sessionStorage = storage();
const context = createContext({
  crypto: webcrypto,
  URL,
  URLSearchParams,
  Intl,
  Date,
  setTimeout,
  clearTimeout,
  setInterval: () => 0,
  localStorage,
  sessionStorage,
  document: { hidden: false },
  location: { search: "", pathname: "/teacher/today" },
  window: { location: { origin: "https://fixture.invalid" } },
  console: { log() {}, error() {}, warn() {} },
});
const cache = new Map();
let fixture;
function load(path) {
  path = resolve(path);
  if (cache.has(path)) return cache.get(path).exports;
  const module = { exports: {} };
  cache.set(path, module);
  const source = readFileSync(path, "utf8")
    .replaceAll("import.meta.env.DEV", "false")
    .replace(/store\.init\(\);\s*$/, "");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  new Script(`(function(module,exports,require){${compiled}\n})`, {
    filename: path,
  }).runInContext(context)(module, module.exports, (spec) => {
    if (spec === "react")
      return {
        useSyncExternalStore: () => {
          throw Error("No React render in store tests");
        },
      };
    if (spec === "./supabase")
      return {
        supabase: fixture.client,
        hasSupabase: true,
        fixtureRequested: false,
      };
    assert.ok(spec.startsWith("."), "Only known local imports allowed");
    return load(resolve(dirname(path), spec + ".ts"));
  });
  return module.exports;
}
fixture = load(
  resolve(root, "src/pages/dev/workflowFixture.ts"),
).createWorkflowFixture();
const { store } = load(resolve(root, "src/lib/store.ts"));
const { previewRoster, isValidTeacherPoints, TEACHER_POINTS_MAX, workflowError } = load(resolve(root, "src/lib/workflow.ts"));
const tests = [];
async function test(name, fn) {
  await fn();
  tests.push(name);
  console.log(`PASS ${name}`);
}
await store.init();
const state = () => store.getState();
const { classA, classB, controls, tables } = fixture;
const ids = tables.students
  .filter((s) => s.class_id === classA)
  .map((s) => s.id);
await test("quick points allow 1 to 20 only and block invalid values before transport", async () => {
  assert.equal(TEACHER_POINTS_MAX, 20);
  assert.equal(isValidTeacherPoints(1), true);
  assert.equal(isValidTeacherPoints(20), true);
  for (const value of [0, -1, 21, 30, 1000, 1.5, NaN, Infinity]) {
    const before = fixture.calls.length;
    assert.equal(isValidTeacherPoints(value), false);
    assert.equal(await store.addPoints(classA, ids, value, "fixture", webcrypto.randomUUID()), workflowError("INVALID_POINTS"));
    assert.equal(fixture.calls.length, before);
  }
  assert.equal(tables.point_ledger.length, 0);
});
await test("teacher PIN read stays out of global state and storage", async () => {
  const pins = await store.getStudentPins(classA);
  assert.equal(pins[ids[0]], null);
  assert.equal(pins[ids[1]], "246810");
  assert.ok(!JSON.stringify(state()).includes("246810"));
  assert.ok(
    ![...localStorage.data.values(), ...sessionStorage.data.values()].some(
      (value) => value.includes("246810"),
    ),
  );
});
await test("failed PIN read is not mistaken for missing legacy PIN", async () => {
  controls.failNextRead = true;
  await assert.rejects(store.getStudentPins(classA), /PIN_LOAD_FAILED/);
});
await test("late PIN response cannot cross class boundaries", async () => {
  controls.readDelayForClass = classA;
  controls.readDelay = 50;
  const pendingPins = store.getStudentPins(classA);
  const rejected = assert.rejects(pendingPins, /CLASS_CHANGED/);
  await store.setCurrentClass(classB);
  await rejected;
  controls.readDelayForClass = "";
  controls.readDelay = 0;
  await store.setCurrentClass(classA);
});
await test("loads two classes and 30 students without PIN fields", () => {
  assert.equal(state().classes.length, 2);
  assert.equal(state().students.length, 30);
  assert.ok(state().students.every((s) => !("pin" in s)));
});
await test("failed refresh preserves previous roster and prevents writes", async () => {
  controls.failNextRead = true;
  await store.refreshClass();
  assert.equal(state().students.length, 30);
  assert.ok(state().classError);
  const before = fixture.calls.length;
  assert.ok(
    await store.addPoints(classA, ids, 10, "fixture", webcrypto.randomUUID()),
  );
  assert.equal(fixture.calls.length, before);
  await store.refreshClass();
  assert.equal(state().classError, "");
});
await test("failed points can retry the same identity exactly once", async () => {
  const op = webcrypto.randomUUID();
  controls.failNextMutation = true;
  assert.ok(await store.addPoints(classA, ids, 10, "fixture", op));
  assert.equal(tables.point_ledger.length, 0);
  assert.equal(await store.addPoints(classA, ids, 10, "fixture", op), null);
  assert.equal(await store.addPoints(classA, ids, 10, "fixture", op), null);
  assert.equal(tables.point_ledger.length, 30);
  assert.ok(state().students.every((s) => s.coins === 50));
});
await test("late class A response cannot overwrite class B", async () => {
  controls.readDelayForClass = classA;
  controls.readDelay = 80;
  const late = store.setCurrentClass(classA);
  assert.equal(state().classLoading, true);
  assert.equal(state().students.length, 0);
  await store.setCurrentClass(classB);
  await late;
  assert.equal(state().currentClassId, classB);
  assert.ok(state().students.every((s) => s.class_id === classB));
  assert.equal(localStorage.getItem(`last-class:${fixture.teacherId}`), classB);
  controls.readDelay = 0;
  controls.readDelayForClass = "";
});
await test("old class mutation is blocked after a switch", async () => {
  assert.ok(
    await store.addPoints(classA, ids, 10, "fixture", webcrypto.randomUUID()),
  );
  assert.equal(tables.point_ledger.length, 30);
  await store.setCurrentClass(classA);
});
await test("partial roster failure retains request identity without duplication", async () => {
  const id = webcrypto.randomUUID();
  controls.failNextMutation = true;
  assert.ok(await store.addStudent(classA, "假資料新增", 31, "456789", id));
  assert.equal(
    await store.addStudent(classA, "假資料新增", 31, "456789", id),
    null,
  );
  assert.equal(
    await store.addStudent(classA, "假資料新增", 31, "456789", id),
    null,
  );
  assert.equal(state().students.length, 31);
  assert.ok(state().students.every((s) => !("pin" in s)));
});
await test("roster preview catches duplicates, invalid seats and multiple separators", () => {
  const rows = previewRoster(
    "小樹,31\n小花，32\n小水\t32\n小雲,-1\n小草",
    [31],
  );
  assert.equal(rows.length, 5);
  assert.ok(rows[0].error);
  assert.equal(rows[1].error, "");
  assert.ok(rows[2].error);
  assert.ok(rows[3].error);
  assert.equal(rows[4].seat, 33);
});
await test("teacher batch approval is reflected in the current class", async () => {
  await store.reviewTasks(
    classA,
    tables.task_reports.map((r) => r.id),
    true,
  );
  assert.ok(state().reports.every((r) => r.status === "approved"));
});
await test("student defaults to tab-only session and never stores the PIN", async () => {
  assert.equal(await store.studentLogin("QA000001", 1, "123456"), true);
  const raw = sessionStorage.getItem("pet-academy-session-v2");
  assert.ok(raw);
  assert.ok(!raw.includes("123456"));
  assert.equal(localStorage.getItem("pet-academy-session-v2"), null);
});
await test("task claim is reflected and repeated claim does not pay twice", async () => {
  const task = tables.tasks[0].id;
  await store.claimTask(task);
  await store.claimTask(task);
  assert.equal(state().me.coins, 70);
  assert.equal(state().myReports[task], "claimed");
});
await test("logout removes shared-device data, remember login is opt-in", async () => {
  await store.logoutStudent();
  assert.equal(state().me, null);
  assert.equal(sessionStorage.getItem("pet-academy-session-v2"), null);
  assert.equal(await store.studentLogin("QA000001", 1, "123456", true), true);
  assert.ok(localStorage.getItem("pet-academy-session-v2"));
  assert.equal(sessionStorage.getItem("pet-academy-session-v2"), null);
});
await test("expired session clears stale student UI", async () => {
  const data = JSON.parse(localStorage.getItem("pet-academy-session-v2"));
  data.expiresAt = "2020-01-01";
  localStorage.setItem("pet-academy-session-v2", JSON.stringify(data));
  await store.refreshStudent();
  assert.equal(state().me, null);
  assert.equal(localStorage.getItem("pet-academy-session-v2"), null);
});
console.log(
  `${tests.length}/${tests.length} workflow store integration tests passed; no network used.`,
);
