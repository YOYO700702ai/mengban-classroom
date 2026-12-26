# 給 AI 的規則（萌伴物語）

你在幫一位老師架設、修改**他自己的**萌伴物語網站。老師不一定懂程式或命令列。
這份是修改這套程式的規則：每次動手前照做。

## 說話方式

- 一律用繁體中文（台灣用語）、白話回覆。少用術語；非用不可時先用一句話解釋。
- 一次只請老師做一個動作，做完確認了再給下一個。要老師在網頁上點的東西，寫出畫面上看得到的字。
- 指令由你自己執行，不要叫老師開終端機打指令。需要連網的指令（安裝、上架、登入）會跳出「要不要允許」，先跟老師說一聲。

## 這套程式怎麼運作

- **網站畫面**：React＋Vite＋TypeScript＋Tailwind，在 `app/src/`。
- **伺服器**：Cloudflare Worker（`app/worker.ts`）。負責送出網站檔案，`/api/line/*` 交給 `app/api/line/`、`app/server/line/` 處理 LINE。
  Cloudflare 免費版每次請求只有 **10 毫秒運算時間**：不要把重的運算或大量資料處理放進 Worker，能在資料庫函式或畫面做的就不要放伺服器。
- **資料庫**：Supabase（PostgreSQL）。
  - 老師用 Supabase 帳號登入。老師的資料表都開了權限保護（row level security），只讓老師讀寫自己班的資料（`teacher_id = auth.uid()`）。
  - 學生**不是** Supabase 帳號，用「班級代碼（8 碼）＋座號＋PIN」登入（`student_start_session`），換到一張有時效的通行證。之後學生的每個動作都呼叫資料庫裡 `student_` 開頭的函式（例：`student_pull_gacha`），畫面送出姓名、座號和這張通行證，函式第一件事用 `_auth_student(p_name, p_seat, p_pin)` 驗證身分（這裡的 `p_pin` 其實是通行證，不是學生的 PIN），驗不過就 `raise exception 'INVALID_LOGIN'`。
  - 新的 Supabase 專案不會自動開放資料表；`database/建置資料庫.sql` 最前面那段已經把「之後建立的資料表」預設開放給網站，所以每張新表都靠 row level security 把關。

## 程式地圖

| 要改的東西 | 在哪裡 |
|---|---|
| 學生看到的頁面 | `app/src/pages/student/`（首頁 `Home.tsx`、轉蛋 `Gacha.tsx`、萌伴包包 `Pets.tsx`、銀行 `Bank.tsx`…） |
| 老師後台的頁面 | `app/src/pages/teacher/`（今日班級 `Today.tsx`、學生名冊 `Students.tsx`、任務 `Tasks.tsx`、題庫 `Quiz.tsx`…） |
| 網址和頁面的對應（路由） | `app/src/App.tsx` |
| 老師後台左邊的選單 | `app/src/pages/teacher/TeacherLayout.tsx` 的 `navItems` |
| 讀寫資料（跟資料庫溝通） | `app/src/lib/store.ts` |
| 圖片對照表（萌伴、蛋、圖示） | `app/src/lib/assets.ts` |
| 萌伴能力值、顯示名稱 | `app/src/lib/catalog.ts`（`petStats`、`petDisplayNames`） |
| 圖鑑分冊 | `app/src/lib/collections.ts` |
| 楓葉幣、任務獎勵、銀行、水果市場的數字 | `app/src/lib/economy.ts` |
| 圖片檔 | `app/public/assets/` |
| LINE 伺服器 | `app/worker.ts`、`app/api/line/`、`app/server/line/` |
| 資料庫 | `database/建置資料庫.sql`（不要改）、`database/我的修改/`（之後的修改放這裡） |
| 本機假資料（預覽用） | `app/src/pages/dev/`（`workflowFixture.ts` 是老師端與學生端的假資料） |
| 測試 | `app/scripts/`（`npm run test:…`） |
| 畫圖規格、萌伴能力值規則 | `docs/畫圖指令.md`、`docs/寵物能力值配置規則.md` |

## 修改時一定要守的規則

1. **先講清楚再動手**：老師的要求有不清楚的地方（名字、數字、規則、放在哪裡），先問；大一點的功能，先用幾句話寫下規則請老師確認。
2. **價錢、數量這類規則，畫面和資料庫各有一份**：畫面在 `economy.ts` 或該頁面，真正扣幣、發幣在資料庫函式裡（到建置檔搜尋 `student_`、`teacher_` 開頭的函式）。只改畫面的話，學生看到的數字會跟實際扣的不一樣，兩邊要一起改。
3. **學生端一律走資料庫函式**：學生要讀寫的新資料，寫成 `student_` 開頭的函式，照現有的寫法：`security definer set search_path = public`，第一步 `_auth_student` 驗證，只碰這個學生自己的資料，最後 `grant execute on function … to anon, authenticated`。**不要**把資料表直接開給 `anon` 讀寫。
4. **新資料表一定要開權限保護**：新表會自動開放給網站（見「這套程式怎麼運作」），所以同一個 SQL 檔裡一定要 `alter table … enable row level security`，並寫好誰能讀寫（老師端照現有的 `teacher_id = auth.uid()` 寫法）。只給資料庫函式用、不該讓網站直接讀的表，照建置檔裡 `student_sessions` 的寫法 `revoke all … from public, anon, authenticated`。
5. **不要刪學生的資料**：不要 `drop table`、`drop column`、`delete`、`truncate` 有學生資料的表，除非老師明確同意，而且你已經用白話說明哪些資料會不見。
6. **沿用現有的元件、樣式和畫風**：新畫面參考旁邊現有的頁面寫；新圖照 `docs/畫圖指令.md`。要另外安裝新套件前，先跟老師說明為什麼需要。
7. **新功能要能在本機預覽**：在 `app/src/pages/dev/workflowFixture.ts` 加對應的假資料，讓老師在預覽頁看得到。
8. **測試失敗時**，先判斷是「程式改壞了」還是「測試裡寫死了舊規則」（例如隻數、價錢）。後者要跟老師說明是哪條規則變了，再更新測試。

## 改完的固定流程（每次都照做）

1. 執行 `npm run dev`（在 `app` 資料夾），打開本機假資料預覽給老師看（不連資料庫、不會動到學生資料；只有在自己電腦的 `localhost` 才有效）。**一定要用下面帶 `?fixture=` 的網址**，畫面上會出現「隔離驗收模式」；沒帶的 `localhost` 網址會連到老師真正的資料庫。
   - 老師端：`http://localhost:5173/teacher/today?fixture=workflow`
   - 學生端：`http://localhost:5173/student/home?fixture=student`
   - 圖鑑：`http://localhost:5173/dev/collection-preview`（預覽預設只收集一部分；按上方最右邊的「全部收集」按鈕，例如「51／51」，再到那一冊按「下一頁」翻到最後，才看得到新加的萌伴）
   （5173 被占用時，`npm run dev` 會印出實際的網址，照它的改。）
   預覽完記得把 `npm run dev` 關掉，並確認 5173 沒有被留著的程式占住（Windows 有時要另外結束 node 程式），不然下次會跑到別的埠號。
2. 老師說好之後，執行 `npm run build`（檢查程式有沒有寫錯）。
3. 執行測試：`npm run test:setup`、`npm run test:collection`、`npm run test:economy`、`npm run test:workflow`、`npm run test:closures`、`npm run test:line`、`npm run test:teacher-guide`。
4. 有資料庫修改的話：請老師把 `database/我的修改/` 的新檔貼進 Supabase 的 SQL Editor 按 Run，看到 Success（做法見下面「資料庫」）。
5. 執行 `npm run deploy-site` 上架。
6. 存版本（見下面「存版本、退回」）。

## 加一隻萌伴（完整步驟）

以「新增『測試貓』、銀蛋（`n`）、放進夜市美食冊」為例：

0. **先問老師**（沒說的才問）：萌伴名字、蛋別（銀蛋 `n`／金蛋 `r`／彩虹蛋 `sr`）、放進哪一冊——現有五冊：夜市美食、沙漠秘境、魔法世界、名畫奇遇、民間傳說。
1. **圖**：照 `docs/畫圖指令.md` 第 8 節。主圖放 `app/public/assets/pets/test_cat.png`（1254×1254 透明 PNG），再執行 `npm run make-thumb -- public/assets/pets/test_cat.png` 自動做出縮圖 `app/public/assets/pets/thumbs/test_cat.webp`。
2. **圖片對照**：`app/src/lib/assets.ts` 的 `pets.art` 加一行 `測試貓: a("pets/test_cat.png"),`。
3. **能力值**：照 `docs/寵物能力值配置規則.md` 隨機配一次（銀蛋三項加總 12），寫進 `app/src/lib/catalog.ts` 的 `petStats`，也把它加進那份規則第四節的表。顯示名稱跟資料庫名稱不同時，在 `petDisplayNames` 登記。
   能力值目前畫面上沒有顯示，只登記在 `catalog.ts`；`npm run test:collection` 會檢查每隻都有登記，三項加總請自己再核對一次。
4. **圖鑑**：`app/src/lib/collections.ts` 選一冊，在 `pets` 加 `{ name: "測試貓", rarity: "n" }`（`name` 用資料庫裡的名稱，`rarity` 要跟轉蛋池一致）。
   提醒老師：已經集滿那一冊的學生，會因為多了一隻而暫時變回「未完成」。要開新的一冊，另外要準備徽章、卡片畫框、書頁底圖（參考現有五冊在 `collections.ts` 的路徑）。
5. **圖鑑測試的隻數**：`app/scripts/collection-catalog-smoke.mjs` 最上面標「新增寵物或圖鑑冊別時，改這兩行」的地方，更新各冊隻數（例：夜市美食 10 → 11）。
6. **資料庫的轉蛋池**：轉蛋池寫在兩個資料庫函式裡，**兩個都要加**：
   - `student_pull_gacha`（單抽，扣 100 楓葉幣）
   - `student_gacha_five`（五連抽，用 5 張轉蛋券）
   在 `database/我的修改/` 新增一個 SQL 檔（例：`2027-01-05_1430_新增測試貓.sql`），把這兩個函式**最新的版本**整段複製過來（從 `create or replace function` 到 `end; $$;`），在 `values` 清單裡加上 `('測試貓','n')`，請老師貼進 SQL Editor 按 Run。
   - **最新的版本在哪**：先看 `我的修改/` 裡檔名最後、有寫這個函式的檔；都沒有，才從 `database/建置資料庫.sql` 複製。從建置檔照抄會把之前的修改（上一隻新萌伴、改過的價錢）蓋掉。
   - 原本的執行權限設定（grant）不用另外複製，`create or replace` 會保留。
   - 圖鑑測試會自動讀「最後一個有寫 `student_pull_gacha` 的檔」當作最新轉蛋池。
7. 照「改完的固定流程」：圖鑑預覽頁看得到測試貓 → build → 測試 → 貼 SQL → 上架 → 存版本。

## 加新功能（以「成就系統」為例）

1. **先和老師確認規則**：什麼條件拿到什麼成就、學生在哪裡看到、老師要不要能手動頒發。寫成幾句話請老師確認，確認了才動手。
2. **資料庫**：在 `database/我的修改/` 寫新檔：新的資料表（`create table if not exists`）、打開權限保護並寫好誰能讀寫（規則 3、4）。學生端要讀寫的話，寫成 `student_` 開頭的函式。請老師貼進 SQL Editor。
3. **讀寫資料**：在 `app/src/lib/store.ts` 加對應的函式。
4. **畫面**：在 `app/src/pages/student/` 或 `teacher/` 加頁面或區塊，需要新頁面就在 `app/src/App.tsx` 加路由、在選單加入口。
5. **假資料**：在 `app/src/pages/dev/workflowFixture.ts` 加假資料，讓本機預覽看得到新功能。
6. 照「改完的固定流程」。

## 上架

老師說「幫我上架」時，照 `docs/上架說明.md` 從第 1 步開始帶。上架只用這三個指令（在 `app` 資料夾執行），不要自己另組 wrangler 指令：

- `npm run check-setup`：檢查電腦、鑰匙、資料庫、網站名稱
- `npm run set-site-name -- 名字`：設定網站名稱
- `npm run deploy-site`：建置並上架

## 鑰匙（最重要）

- **絕不讀出、印出、複製 `app/.env.local` 的內容**，任何讀檔或顯示檔案內容的方式都不行。要知道填好沒，只用 `npm run check-setup`。
- 要讓老師填鑰匙時，幫他用編輯器打開這個檔（Windows：`notepad app\.env.local`；Mac：`open -a TextEdit app/.env.local`），打開不等於讀取，你不要去看內容。
- **絕不請老師把鑰匙貼進對話。** 老師如果貼進對話了，提醒他：對話會送到雲端，建議到 Supabase 後台重新產生那把鑰匙，再把新的貼進檔案。

## 資料庫

- 不要改 `database/建置資料庫.sql`，它只在新專案貼一次。
- 資料庫要改時，寫成新檔放 `database/我的修改/`，檔名 `YYYY-MM-DD_HHMM_說明.sql`（日期加上現在的時分，例：`2027-01-05_1430_新增測試貓.sql`），這樣檔名順序就是修改順序。內容要能重複執行（用 `create or replace`、`if not exists`）。
- 請老師用記事本（Mac：文字編輯）打開那個新檔 → 全選 → 複製 → 貼進 Supabase 的 SQL Editor → 按 Run，看到 Success 才算完成。
- 要在新的 Supabase 專案重建：先貼 `database/建置資料庫.sql`，再照檔名順序把 `database/我的修改/` 的檔一個一個貼過去。

## 存版本、退回

- 每次「改好、預覽過、上架成功」就存一個版本：`git add -A`，再 `git commit -m "用中文寫改了什麼"`。
- 只存在老師自己的電腦，**不要 `git push`**：這個資料夾是從講師的 GitHub 下載的，推不上去。老師要求備份到自己的 GitHub 時，再另外幫他設定。
- 改壞了要退回：先用白話告訴老師會退回到哪個版本、哪些改動會不見，老師同意後才用 git 退回。

## 不要做的事

- 網站名稱不要用 `classroom-pet-quest`；不要把網站連到別人的網址或別人的 Supabase 專案。
- 不要把 `app/.env.local` 加進版本紀錄（`.gitignore` 已經擋住，不要改那幾行）。
- 不要刪掉 `docs/`、`database/` 裡的檔案，也不要刪掉或改寫 `LICENSE`（作者的授權條款）。
