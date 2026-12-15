import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { Script } from "node:vm";
import ts from "typescript";
import * as React from "react";
import * as runtime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
const root = resolve(import.meta.dirname, "..");
const source = readFileSync(
  resolve(root, "src/components/TeacherGuide.tsx"),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const module = { exports: {} };
new Script(`(function(exports,require){${compiled}\n})`).runInNewContext({})(
  module.exports,
  (name) => {
    if (name === "react") return React;
    if (name === "react/jsx-runtime") return runtime;
    if (name === "react-router-dom")
      return {
        Link: ({ to, children, ...props }) =>
          React.createElement("a", { href: to, ...props }, children),
      };
    throw Error(`Unexpected dependency: ${name}`);
  },
);
const { default: Guide, teacherGuides, guideArt } = module.exports;
const pages = [
  "today",
  "students",
  "points",
  "tasks",
  "quiz",
  "board",
  "line",
  "line-control",
  "settings",
];
assert.deepEqual(Object.keys(teacherGuides).sort(), pages.sort());
for (const page of pages) {
  const g = teacherGuides[page];
  assert.equal(g.steps.length, 3);
  assert.ok(g.intro.length < 50, `${page} intro stays brief`);
  const html = renderToStaticMarkup(React.createElement(Guide, { page }));
  assert.ok(html.includes(g.intro));
  assert.ok(html.includes('aria-expanded="false"'));
  assert.ok(
    !html.includes('class="teacher-guide-comic"'),
    "details hidden until requested",
  );
  assert.ok(html.includes(guideArt));
}
assert.ok(statSync(resolve(root, "public" + guideArt)).size < 100_000);
assert.doesNotMatch(source, /\bfetch\s*\(|localStorage|clipboard|supabase/i);
const board = readFileSync(
  resolve(root, "src/pages/teacher/Board.tsx"),
  "utf8",
);
assert.ok(
  board.includes("key={kind}") && board.includes("${legacyKey}:${kind}"),
);
assert.ok(board.includes("draft?.kind === kind ? draft : null"));
const today = readFileSync(
  resolve(root, "src/pages/teacher/Today.tsx"),
  "utf8",
);
assert.equal((today.match(/className="teacher-action-card"/g) || []).length, 3);
assert.ok(today.includes("/teacher/board?kind=journal"));
console.log(
  "Teacher guide: 9 real SSR renders, concise intros, opt-in details, local art, no data transmission, 3 daily actions and separated drafts passed.",
);
