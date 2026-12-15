import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  BANK_DEPOSIT_COST,
  BANK_DEPOSIT_DAYS,
  BANK_DEPOSIT_PAYOUT,
  BANK_FRUIT_LIMIT,
  BANK_FRUIT_MAX_PROFIT,
  BANK_WEEKLY_PROFIT_LIMIT,
  isValidTaskReward,
  TASK_REWARD_DEFAULT,
  TASK_REWARD_MAX,
  TASK_REWARD_MIN,
} from "../src/lib/economy.ts";

const appRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const repoRoot = path.resolve(appRoot, "..");
const read = (relative) => readFile(path.join(repoRoot, relative), "utf8");

assert.equal(TASK_REWARD_MIN, 5);
assert.equal(TASK_REWARD_MAX, 20);
assert.equal(TASK_REWARD_DEFAULT, 20);
for (const value of [5, 6, 19, 20])
  assert.equal(isValidTaskReward(value), true, `${value} 應合法`);
for (const value of [4, 21, 5.5, Number.NaN, Number.POSITIVE_INFINITY])
  assert.equal(isValidTaskReward(value), false, `${value} 應被拒絕`);

assert.equal(BANK_DEPOSIT_COST, 100);
assert.equal(BANK_DEPOSIT_DAYS, 14);
assert.equal(BANK_DEPOSIT_PAYOUT, 200);
assert.equal(BANK_FRUIT_LIMIT, 5);
assert.equal(BANK_FRUIT_MAX_PROFIT, 25);
assert.equal(BANK_WEEKLY_PROFIT_LIMIT, 125);
assert.equal(
  BANK_DEPOSIT_PAYOUT - BANK_DEPOSIT_COST + BANK_FRUIT_MAX_PROFIT,
  BANK_WEEKLY_PROFIT_LIMIT,
);

const [tasksUi, store, bankUi, schema] = await Promise.all([
  read("app/src/pages/teacher/Tasks.tsx"),
  read("app/src/lib/store.ts"),
  read("app/src/pages/student/Bank.tsx"),
  read("database/建置資料庫.sql"),
]);

assert.match(tasksUi, /min=\{TASK_REWARD_MIN\}/);
assert.match(tasksUi, /max=\{TASK_REWARD_MAX\}/);
assert.match(tasksUi, /step=\{1\}/);
assert.match(tasksUi, /await formAction\.run/);
assert.match(
  await read("app/src/components/WorkflowFeedback.tsx"),
  /await action\(\)/,
);
assert.match(
  tasksUi,
  /formAction\.busy\s*\?\s*["']儲存中…["']/,
);
assert.match(store, /if \(!isValidTaskReward\(t\.reward\)\)/);
assert.match(await read("app/src/lib/workflow.ts"), /tasks_reward_range/);

for (const sql of [schema]) {
  assert.match(sql, /tasks_reward_range check \(reward between 5 and 20\)/i);
  assert.match(
    sql,
    /student_buy_deposit[\s\S]*values \(sid, cid, 100, 200, now\(\) \+ interval '14 days'\)/i,
  );
  assert.match(sql, /'weekly_profit_limit', 125/i);
  assert.match(
    sql,
    /v_cost = 100 and v_payout = 200[\s\S]*v_matures_at = v_created_at \+ interval '14 days'/i,
  );
  assert.match(
    sql,
    /values \('banana','香蕉',8,12\)[\s\S]*\('grape','葡萄',17,23\)[\s\S]*\('watermelon','西瓜',25,35\)/i,
  );
  assert.match(sql, /v_total \+ p_qty > 5/i);
  assert.match(sql, /p_qty > 5 then raise exception 'BAD_QTY'/i);
  assert.match(sql, /fruit_holdings\.qty \+ excluded\.qty <= 5/i);
  assert.match(sql, /check \(qty >= 0 and qty <= 5\)/i);
  assert.match(sql, /v_sat < v_bought \+ 7/i);
  assert.match(sql, /'rules_version', 2/i);
  assert.match(
    sql,
    /create table if not exists (?:public\.)?fruit_market_results/i,
  );
  assert.match(
    sql,
    /then r\.settlement_price else null end as settlement_price/i,
  );
  assert.match(
    sql,
    /insert into fruit_market_results[\s\S]*on conflict \(class_id, fruit, settlement_saturday\) do nothing/i,
  );
}

assert.match(schema, /payout\s+int\s+not null default 200/i);

const functionBody = (sql, name) => {
  const match = sql.match(
    new RegExp(
      `create or replace function (?:public\\.)?${name}\\([^]*?as \\$\\$([\\s\\S]*?)\\$\\$;`,
      "i",
    ),
  );
  assert.ok(match, `找不到 ${name} 函式`);
  return match[1].replace(/\s+/g, " ").trim();
};
assert.match(
  functionBody(schema, "student_buy_fruit"),
  /p_qty > 5[\s\S]*v_total \+ p_qty > 5[\s\S]*LIMIT_5/i,
);
assert.match(
  functionBody(schema, "student_sell_fruit"),
  /p_qty > 5 then raise exception 'BAD_QTY'/i,
);

assert.match(bankUi, /本週正獲利/);
assert.match(bankUi, /每週合計最多 \{BANK_FRUIT_LIMIT\} 個/);
assert.match(
  bankUi,
  /\{BANK_FRUIT_LIMIT\} 個水果合計最高獲利 \{BANK_FRUIT_MAX_PROFIT\}/,
);
assert.match(bankUi, /\{BANK_DEPOSIT_DAYS\} 天後/);
assert.match(bankUi, /\+\{BANK_DEPOSIT_PAYOUT\}/);
assert.match(bankUi, /確定購買（\{BANK_DEPOSIT_COST\} \{COIN_NAME\}）/);
assert.match(bankUi, /每週合計最多/);
assert.match(bankUi, /25%／50%／25%/);
assert.match(store, /rulesVersion = raw\.rules_version === 2 \? 2 : 1/);
assert.match(store, /LIMIT_\(3\|5\)[\s\S]*BANK_FRUIT_LIMIT/);
assert.match(
  store,
  /market_open: rulesVersion === 2 && raw\.market_open === true/,
);
assert.match(bankUi, /totalFruitQty >= BANK_FRUIT_LIMIT/);

console.log("economy rules smoke: ok");
