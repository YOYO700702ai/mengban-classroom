-- ============================================================
-- 萌伴物語 資料庫建置檔（Supabase / PostgreSQL）
--
-- 這是什麼：一次建好萌伴物語需要的全部資料表、功能和遊戲資料（全部萌伴、轉蛋池、商品等）。
--           不含任何老師、班級或學生資料。
--
-- 怎麼用（只在「全新」的 Supabase 專案做一次）：
--   1. Supabase 後台左邊選 SQL Editor，開一個新的查詢（New query）。
--   2. 把這整份檔案的內容全部貼上。
--   3. 按右下角的 Run。看到 Success（成功）就完成了。
--
-- 出現 VAULT_REQUIRED：到 Database → Extensions，搜尋 vault 並打開，再把整份貼一次、按 Run。
-- 之後要改資料庫：不要改這份，另外寫新的 SQL 檔放在 database/我的修改/，再貼進 SQL Editor。
--
-- 設計：老師用 Supabase 帳號登入（資料表有權限保護）；學生用班級代碼＋座號＋PIN 透過資料庫功能登入。
-- ============================================================

-- ---------- 資料表權限（一定要放在最前面） ----------
-- 新的 Supabase 專案（2026-05-30 起）不再自動把新資料表開放給網站（Data API）讀寫。
-- 這一段設回萌伴物語原本的做法：之後建立的資料表，自動開放給 anon、authenticated、service_role。
-- 每張表都開了 row level security，誰能讀寫由權限規則決定；敏感的表在後面會再各自收回權限。
alter default privileges for role postgres in schema public
  grant select, insert, update, delete on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant usage, select on sequences to anon, authenticated, service_role;

-- ---------- 資料表 ----------
create table if not exists teachers (
  id         uuid primary key references auth.users on delete cascade,
  name       text not null default '老師',
  created_at timestamptz not null default now()
);

create table if not exists classes (
  id         uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references teachers on delete cascade,
  name       text not null,
  created_at timestamptz not null default now()
);

create table if not exists students (
  id         uuid primary key default gen_random_uuid(),
  class_id   uuid not null references classes on delete cascade,
  seat       int  not null,
  name       text not null,
  pin        text not null,
  coins      int  not null default 0,
  created_at timestamptz not null default now(),
  unique (class_id, seat)
);

create table if not exists point_ledger (
  id            uuid primary key default gen_random_uuid(),
  class_id      uuid not null references classes on delete cascade,
  student_id    uuid references students on delete set null,
  student_label text,
  delta         int  not null,
  type          text not null,                  -- task / bonus / gacha / shop / penalty
  reason        text,
  created_at    timestamptz not null default now()
);

create index if not exists idx_point_ledger_bank_profit_week
  on point_ledger(student_id, created_at) where type = 'bank_profit';

create table if not exists tasks (
  id         uuid primary key default gen_random_uuid(),
  class_id   uuid not null references classes on delete cascade,
  title      text not null,
  body       text not null default '',
  reward     int  not null default 20 constraint tasks_reward_range check (reward between 5 and 20),
  due        text,
  status     text not null default 'open',      -- open / closed
  created_at timestamptz not null default now()
);

create table if not exists announcements (
  id         uuid primary key default gen_random_uuid(),
  class_id   uuid not null references classes on delete cascade,
  title      text not null,
  body       text not null default '',
  pinned     boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists pets (
  id                uuid primary key default gen_random_uuid(),
  student_id        uuid not null references students on delete cascade,
  species           text not null,
  rarity            text not null,              -- n / r / sr / ssr
  level             int  not null default 1,
  fullness          int  not null default 50,
  mood              int  not null default 50,
  clean             int  not null default 50,
  is_representative boolean not null default false,
  created_at        timestamptz not null default now()
);

create table if not exists inventory (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null references students on delete cascade,
  item_type  text not null,                     -- food / toy / clean / ticket
  qty        int  not null default 0,
  unique (student_id, item_type)
);

create index if not exists idx_classes_teacher on classes(teacher_id);
create index if not exists idx_students_class on students(class_id);
create index if not exists idx_ledger_class on point_ledger(class_id);
create index if not exists idx_tasks_class on tasks(class_id);
create index if not exists idx_ann_class on announcements(class_id);
create index if not exists idx_pets_student on pets(student_id);

-- ---------- 老師註冊時自動建立 teachers 檔 ----------
create or replace function handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into teachers (id, name)
  values (new.id, coalesce(new.raw_user_meta_data->>'name', '老師'))
  on conflict (id) do nothing;
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ---------- 啟用 RLS ----------
alter table teachers       enable row level security;
alter table classes        enable row level security;
alter table students       enable row level security;
alter table point_ledger   enable row level security;
alter table tasks          enable row level security;
alter table announcements  enable row level security;
alter table pets           enable row level security;
alter table inventory      enable row level security;

-- ---------- 老師 RLS：只能碰自己班的資料 ----------
create policy teacher_self on teachers
  for all using (id = auth.uid()) with check (id = auth.uid());

create policy teacher_classes on classes
  for all using (teacher_id = auth.uid()) with check (teacher_id = auth.uid());

-- 班級底下的資料：class_id 屬於我的班
create policy teacher_students on students
  for all using (class_id in (select id from classes where teacher_id = auth.uid()))
  with check (class_id in (select id from classes where teacher_id = auth.uid()));

create policy teacher_ledger on point_ledger
  for all using (class_id in (select id from classes where teacher_id = auth.uid()))
  with check (class_id in (select id from classes where teacher_id = auth.uid()));

create policy teacher_tasks on tasks
  for all using (class_id in (select id from classes where teacher_id = auth.uid()))
  with check (class_id in (select id from classes where teacher_id = auth.uid()));

create policy teacher_ann on announcements
  for all using (class_id in (select id from classes where teacher_id = auth.uid()))
  with check (class_id in (select id from classes where teacher_id = auth.uid()));

create policy teacher_pets on pets
  for all using (student_id in (
    select s.id from students s join classes c on c.id = s.class_id where c.teacher_id = auth.uid()))
  with check (student_id in (
    select s.id from students s join classes c on c.id = s.class_id where c.teacher_id = auth.uid()));

create policy teacher_inventory on inventory
  for all using (student_id in (
    select s.id from students s join classes c on c.id = s.class_id where c.teacher_id = auth.uid()))
  with check (student_id in (
    select s.id from students s join classes c on c.id = s.class_id where c.teacher_id = auth.uid()));

-- 註：未幫 anon（學生）建任何 table policy → 學生無法直接讀寫資料表，
--     一切只能透過底下 SECURITY DEFINER 函式（內含 PIN 驗證）。

-- ============================================================
-- 學生 RPC（姓名 + 座號 + PIN）
-- ============================================================

create or replace function _auth_student(p_name text, p_seat int, p_pin text)
returns uuid language sql security definer set search_path = public stable as $$
  select id from students where name = p_name and seat = p_seat and pin = p_pin limit 1;
$$;

-- 登入：回傳該學生 + 寵物 + 道具 + 班級任務/公告 + 全班排行（json）
create or replace function student_login(p_name text, p_seat int, p_pin text)
returns json language plpgsql security definer set search_path = public as $$
declare sid uuid; cid uuid;
begin
  sid := _auth_student(p_name, p_seat, p_pin);
  if sid is null then raise exception 'INVALID_LOGIN'; end if;
  select class_id into cid from students where id = sid;

  return json_build_object(
    'student', (select row_to_json(s) from (select id, class_id, seat, name, coins from students where id = sid) s),
    'pets',    (select coalesce(json_agg(p), '[]') from (select * from pets where student_id = sid order by created_at) p),
    'inventory',(select coalesce(json_agg(i), '[]') from (select item_type, qty from inventory where student_id = sid) i),
    'tasks',   (select coalesce(json_agg(t), '[]') from (select * from tasks where class_id = cid and status = 'open' order by created_at desc) t),
    'announcements',(select coalesce(json_agg(a), '[]') from (select * from announcements where class_id = cid order by pinned desc, created_at desc) a),
    'reports', (select coalesce(json_agg(r), '[]') from (select task_id, status from task_reports where student_id = sid) r),
    'quizzes', (select coalesce(json_agg(z), '[]') from (
        select q.id, q.title, q.reward,
               (select coalesce(json_agg(x), '[]') from (
                   select id, body, options from quiz_questions where quiz_id = q.id order by idx) x) as questions
        from quizzes q where q.class_id = cid and q.status = 'open' and q.approval = 'approved'
        order by q.created_at desc) z),
    'quiz_attempts', (select coalesce(json_agg(qa), '[]') from (
        select quiz_id, correct_count, total, earned, claimed from quiz_attempts where student_id = sid) qa),
    'fruits', (select coalesce(json_agg(f), '[]') from (
        select fruit, qty from fruit_holdings where student_id = sid and qty > 0) f),
    'classmates',(select coalesce(json_agg(c), '[]') from (
        select st.id, st.seat, st.name, st.coins,
               (select row_to_json(rp) from (select species, rarity, level from pets where student_id = st.id and is_representative limit 1) rp) as rep
        from students st where st.class_id = cid order by st.seat) c)
  );
end; $$;

-- 轉蛋：扣 100 楓葉幣。寵物不重複抽出（只從尚未擁有的裡面抽）；告示牌機率僅為裝飾
-- 寵物池：夜市 10 隻＋沙漠／金字塔 10 隻＋魔法系列 10 隻＋名畫系列 10 隻＋民間傳說系列 10 隻（共 50 隻）
create or replace function student_pull_gacha(p_name text, p_seat int, p_pin text)
returns json language plpgsql security definer set search_path = public as $$
declare sid uuid; cid uuid; nms text[]; rrs text[]; k int; sp text; rar text; petcount int;
begin
  sid := _auth_student(p_name, p_seat, p_pin);
  if sid is null then raise exception 'INVALID_LOGIN'; end if;
  select class_id into cid from students where id = sid;

  select array_agg(p.nm), array_agg(p.rr) into nms, rrs
    from (values
      ('珍皮巴拉','sr'),
      ('沙漠朱雀','sr'),
      ('雙生蘿','sr'),
      ('戴珍珠耳環的兔兔','sr'),
      ('雪姬','sr'),
      ('章魚燒章魚','r'), ('烤肉串豬','r'), ('荷魯鷹','r'), ('阿努比斯','r'), ('泰勒絲','r'),
      ('愛心Two','r'), ('魔鏡阿魔鏡','r'),
      ('梵谷鷹','r'), ('睡蓮角鹿','r'),
      ('座敷','r'), ('汐歌','r'),
      ('地瓜球鼠','n'), ('棉花糖羊','n'), ('西米鹿','n'), ('香腸熊','n'),
      ('眸排','n'), ('草莓葫蘆','n'), ('馬鈴薯','n'),
      ('毒尾蠍','n'), ('汪汪箱','n'), ('聖甲蟲','n'), ('木木喵','n'), ('kEY','n'), ('舞刺球','n'),
      ('熾焰龍','n'), ('星月馬','n'), ('泡泡水獺','n'), ('苔岩巨像','n'),
      ('燭影幽靈','n'), ('雷鳴獅','n'), ('一張飛毯','n'),
      ('浪尾錦鯉','n'), ('點點彩雀','n'), ('果果羊','n'), ('麥浪狐狸','n'),
      ('飛行手稿鳥','n'), ('金紋穿山甲','n'), ('積木小象','n'),
      ('三尾狐','n'), ('嘎嘎','n'), ('荷太郎','n'), ('夜麻糬','n'),
      ('燈豆','n'), ('霧帆','n'), ('小蛇神','n')
    ) as p(nm, rr)
    where p.nm not in (select species from pets where student_id = sid);
  if nms is null then raise exception 'ALL_COLLECTED'; end if;

  -- 原子扣款：條件式更新，餘額不足直接失敗（防並發刷負）
  update students set coins = coins - 100 where id = sid and coins >= 100;
  if not found then raise exception 'NOT_ENOUGH_COINS'; end if;

  k := 1 + floor(random() * array_length(nms, 1));
  sp := nms[k];
  rar := rrs[k];

  select count(*) into petcount from pets where student_id = sid;
  insert into pets (student_id, species, rarity, is_representative)
  values (sid, sp, rar, petcount = 0);
  insert into point_ledger (class_id, student_id, student_label, delta, type, reason)
  values (cid, sid, p_name, -100, 'gacha', '轉蛋：獲得 ' || sp);

  return json_build_object('name', sp, 'rarity', rar);
end; $$;

-- 購買道具：價格/數量由伺服器端目錄決定（不信任前端價格），原子扣款
-- 轉蛋券一次賣 5 張 450（比單抽 100×5 省 50）
drop function if exists student_buy_item(text,int,text,text,int,text);
create or replace function student_buy_item(p_name text, p_seat int, p_pin text, p_item_type text)
returns json language plpgsql security definer set search_path = public as $$
declare sid uuid; cid uuid; v_price int; v_qty int; v_label text;
begin
  sid := _auth_student(p_name, p_seat, p_pin);
  if sid is null then raise exception 'INVALID_LOGIN'; end if;
  select class_id into cid from students where id = sid;

  case p_item_type
    when 'food'   then v_price := 15;  v_qty := 1;  v_label := '蘋果飼料';
    when 'toy'    then v_price := 25;  v_qty := 1;  v_label := '彈力球玩具';
    when 'clean'  then v_price := 20;  v_qty := 1;  v_label := '泡泡沐浴';
    when 'ticket' then v_price := 450; v_qty := 5; v_label := '轉蛋券×5';
    else raise exception 'UNKNOWN_ITEM';
  end case;

  update students set coins = coins - v_price where id = sid and coins >= v_price;
  if not found then raise exception 'NOT_ENOUGH_COINS'; end if;
  insert into inventory (student_id, item_type, qty) values (sid, p_item_type, v_qty)
    on conflict (student_id, item_type) do update set qty = inventory.qty + v_qty;
  insert into point_ledger (class_id, student_id, student_label, delta, type, reason)
  values (cid, sid, p_name, -v_price, 'shop', '商店：' || v_label);

  return json_build_object('ok', true);
end; $$;

-- 設定代表寵物
create or replace function student_set_representative(p_name text, p_seat int, p_pin text, p_pet_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  sid := _auth_student(p_name, p_seat, p_pin);
  if sid is null then raise exception 'INVALID_LOGIN'; end if;
  if not exists (select 1 from pets where id = p_pet_id and student_id = sid) then
    raise exception 'NOT_YOUR_PET';
  end if;
  update pets set is_representative = (id = p_pet_id) where student_id = sid;
  return json_build_object('ok', true);
end; $$;

-- 開放 anon / authenticated 呼叫這些函式
grant execute on function student_login(text,int,text)            to anon, authenticated;
grant execute on function student_pull_gacha(text,int,text)       to anon, authenticated;
grant execute on function student_buy_item(text,int,text,text) to anon, authenticated;
grant execute on function student_set_representative(text,int,text,uuid) to anon, authenticated;

-- ============================================================
-- 任務回報審核：學生回報完成 → 老師審核 → 通過自動發賞金
-- ============================================================
create table if not exists task_reports (
  id            uuid primary key default gen_random_uuid(),
  task_id       uuid not null references tasks on delete cascade,
  student_id    uuid not null references students on delete cascade,
  class_id      uuid not null references classes on delete cascade,
  student_label text not null,
  status        text not null default 'pending',   -- pending / approved / rejected
  created_at    timestamptz not null default now(),
  reviewed_at   timestamptz,
  unique (task_id, student_id)
);
create index if not exists idx_reports_class on task_reports(class_id);

alter table task_reports enable row level security;
drop policy if exists teacher_reports on task_reports;
create policy teacher_reports on task_reports
  for all using (class_id in (select id from classes where teacher_id = auth.uid()))
  with check (class_id in (select id from classes where teacher_id = auth.uid()));

-- 學生：回報完成某任務（待審核；被退回過的可重報）
create or replace function student_report_task(p_name text, p_seat int, p_pin text, p_task_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare sid uuid; cid uuid;
begin
  sid := _auth_student(p_name, p_seat, p_pin);
  if sid is null then raise exception 'INVALID_LOGIN'; end if;
  select class_id into cid from students where id = sid;
  if not exists (select 1 from tasks where id = p_task_id and class_id = cid and status = 'open') then
    raise exception 'TASK_NOT_FOUND';
  end if;
  insert into task_reports (task_id, student_id, class_id, student_label, status)
  values (p_task_id, sid, cid, p_name, 'pending')
  on conflict (task_id, student_id) do update
    set status = 'pending', created_at = now(), reviewed_at = null
    where task_reports.status = 'rejected';
  return json_build_object('ok', true);
end; $$;

-- 老師：審核回報。通過→標記 approved（尚未入帳，待學生領取）；退回→rejected
create or replace function teacher_review_task(p_report_id uuid, p_approve boolean)
returns json language plpgsql security definer set search_path = public as $$
declare rec record;
begin
  select tr.id, tr.class_id, tr.status into rec
    from task_reports tr where tr.id = p_report_id;
  if not found then raise exception 'REPORT_NOT_FOUND'; end if;
  if not exists (select 1 from classes where id = rec.class_id and teacher_id = auth.uid()) then
    raise exception 'NOT_TEACHER';
  end if;
  if rec.status <> 'pending' then raise exception 'ALREADY_REVIEWED'; end if;
  update task_reports set status = case when p_approve then 'approved' else 'rejected' end, reviewed_at = now()
    where id = p_report_id;
  return json_build_object('ok', true);
end; $$;

-- 學生：領取賞金（限已核准 approved）→ 入帳＋記帳，狀態轉 claimed
create or replace function student_claim_task(p_name text, p_seat int, p_pin text, p_task_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare sid uuid; cid uuid; rid uuid; rstatus text; rrew int; rtitle text;
begin
  sid := _auth_student(p_name, p_seat, p_pin);
  if sid is null then raise exception 'INVALID_LOGIN'; end if;
  select class_id into cid from students where id = sid;
  select tr.id, tr.status, t.reward, t.title into rid, rstatus, rrew, rtitle
    from task_reports tr join tasks t on t.id = tr.task_id
    where tr.student_id = sid and tr.task_id = p_task_id;
  if rid is null then raise exception 'REPORT_NOT_FOUND'; end if;
  -- 原子轉換狀態（防連點雙重領取）：只有 approved→claimed 成功才入帳
  update task_reports set status = 'claimed', reviewed_at = now() where id = rid and status = 'approved';
  if not found then raise exception 'NOT_CLAIMABLE'; end if;

  update students set coins = coins + rrew where id = sid;
  insert into point_ledger (class_id, student_id, student_label, delta, type, reason)
  values (cid, sid, p_name, rrew, 'task', '任務完成：' || rtitle);
  return json_build_object('ok', true, 'reward', rrew);
end; $$;

grant execute on function student_report_task(text,int,text,uuid) to anon, authenticated;
grant execute on function teacher_review_task(uuid, boolean)      to authenticated;
grant execute on function student_claim_task(text,int,text,uuid)  to anon, authenticated;

-- ============================================================
-- 老師加分（原子化）：資料庫端 coins = coins + delta，避免前端快取覆寫餘額
-- ============================================================
create or replace function teacher_add_points(p_class_id uuid, p_student_ids uuid[], p_delta int, p_reason text, p_type text)
returns json language plpgsql security definer set search_path = public as $$
declare lbl text; cnt int;
begin
  if not exists (select 1 from classes where id = p_class_id and teacher_id = auth.uid()) then
    raise exception 'NOT_TEACHER';
  end if;
  update students set coins = greatest(0, coins + p_delta)
    where class_id = p_class_id and id = any(p_student_ids);
  get diagnostics cnt = row_count;
  if cnt = 0 then raise exception 'NO_STUDENTS'; end if;

  select case when count(*) > 2 then min(name) || ' 等 ' || count(*) || ' 人'
              else string_agg(name, '、') end
    into lbl from students where class_id = p_class_id and id = any(p_student_ids);
  insert into point_ledger (class_id, student_id, student_label, delta, type, reason)
  values (p_class_id,
          case when array_length(p_student_ids, 1) = 1 then p_student_ids[1] else null end,
          coalesce(lbl, '—'), p_delta, p_type, p_reason);
  return json_build_object('ok', true);
end; $$;

grant execute on function teacher_add_points(uuid,uuid[],int,text,text) to authenticated;

-- ============================================================
-- 轉蛋五連抽：消耗 5 張轉蛋券（不扣楓葉幣），一次抽 5 隻（不重複）
-- ============================================================
create or replace function student_gacha_five(p_name text, p_seat int, p_pin text)
returns json language plpgsql security definer set search_path = public as $$
declare sid uuid; cid uuid; nms text[]; rrs text[]; k int; n int; petcount int; results jsonb := '[]'::jsonb;
begin
  sid := _auth_student(p_name, p_seat, p_pin);
  if sid is null then raise exception 'INVALID_LOGIN'; end if;
  select class_id into cid from students where id = sid;

  -- 未擁有的寵物池（不重複抽出；全收服則失敗且不扣券）
  select array_agg(p.nm), array_agg(p.rr) into nms, rrs
    from (values
      ('珍皮巴拉','sr'),
      ('沙漠朱雀','sr'),
      ('雙生蘿','sr'),
      ('戴珍珠耳環的兔兔','sr'),
      ('雪姬','sr'),
      ('章魚燒章魚','r'), ('烤肉串豬','r'), ('荷魯鷹','r'), ('阿努比斯','r'), ('泰勒絲','r'),
      ('愛心Two','r'), ('魔鏡阿魔鏡','r'),
      ('梵谷鷹','r'), ('睡蓮角鹿','r'),
      ('座敷','r'), ('汐歌','r'),
      ('地瓜球鼠','n'), ('棉花糖羊','n'), ('西米鹿','n'), ('香腸熊','n'),
      ('眸排','n'), ('草莓葫蘆','n'), ('馬鈴薯','n'),
      ('毒尾蠍','n'), ('汪汪箱','n'), ('聖甲蟲','n'), ('木木喵','n'), ('kEY','n'), ('舞刺球','n'),
      ('熾焰龍','n'), ('星月馬','n'), ('泡泡水獺','n'), ('苔岩巨像','n'),
      ('燭影幽靈','n'), ('雷鳴獅','n'), ('一張飛毯','n'),
      ('浪尾錦鯉','n'), ('點點彩雀','n'), ('果果羊','n'), ('麥浪狐狸','n'),
      ('飛行手稿鳥','n'), ('金紋穿山甲','n'), ('積木小象','n'),
      ('三尾狐','n'), ('嘎嘎','n'), ('荷太郎','n'), ('夜麻糬','n'),
      ('燈豆','n'), ('霧帆','n'), ('小蛇神','n')
    ) as p(nm, rr)
    where p.nm not in (select species from pets where student_id = sid);
  if nms is null then raise exception 'ALL_COLLECTED'; end if;

  -- 原子扣券：不足 5 張直接失敗
  update inventory set qty = qty - 5
    where student_id = sid and item_type = 'ticket' and qty >= 5;
  if not found then raise exception 'NO_TICKETS'; end if;

  select count(*) into petcount from pets where student_id = sid;
  for i in 1..least(5, array_length(nms, 1)) loop
    n := array_length(nms, 1);
    k := 1 + floor(random() * n);
    insert into pets (student_id, species, rarity, is_representative)
    values (sid, nms[k], rrs[k], petcount = 0 and i = 1);
    results := results || jsonb_build_object('name', nms[k], 'rarity', rrs[k]);
    nms := nms[1:k-1] || nms[k+1:n];
    rrs := rrs[1:k-1] || rrs[k+1:n];
  end loop;

  insert into point_ledger (class_id, student_id, student_label, delta, type, reason)
  values (cid, sid, p_name, 0, 'gacha', '轉蛋五抽（轉蛋券×5）');
  return json_build_object('results', results);
end; $$;

grant execute on function student_gacha_five(text,int,text) to anon, authenticated;

-- ============================================================
-- 題庫任務：老師出選擇題題組 → 學生作答 → 系統自動改、依答對率派積分
-- ============================================================
create table if not exists quizzes (
  id         uuid primary key default gen_random_uuid(),
  class_id   uuid not null references classes on delete cascade,
  title      text not null,
  reward     int  not null default 20,           -- 滿分獎勵；實得 = round(reward × 答對率)
  status     text not null default 'open',       -- open / closed
  created_at timestamptz not null default now()
);

create table if not exists quiz_questions (
  id       uuid primary key default gen_random_uuid(),
  quiz_id  uuid not null references quizzes on delete cascade,
  idx      int  not null,
  body     text not null,
  options  jsonb not null,                       -- ["選項A","選項B",...] 2~4 個
  correct  int  not null                         -- 正解索引（0-based），只存在 DB、不回傳給學生
);

create table if not exists quiz_attempts (
  id            uuid primary key default gen_random_uuid(),
  quiz_id       uuid not null references quizzes on delete cascade,
  student_id    uuid not null references students on delete cascade,
  class_id      uuid not null references classes on delete cascade,
  student_label text not null,
  answers       jsonb not null,
  correct_count int  not null,
  total         int  not null,
  earned        int  not null,
  claimed       boolean not null default false,  -- 學生按「領取」才入帳、考卷才消失
  created_at    timestamptz not null default now(),
  unique (quiz_id, student_id)                   -- 一人一次，不能重複作答
);

create index if not exists idx_quizzes_class on quizzes(class_id);
create index if not exists idx_quizq_quiz on quiz_questions(quiz_id);
create index if not exists idx_quiza_class on quiz_attempts(class_id);

alter table quizzes        enable row level security;
alter table quiz_questions enable row level security;
alter table quiz_attempts  enable row level security;

drop policy if exists teacher_quizzes on quizzes;
create policy teacher_quizzes on quizzes
  for all using (class_id in (select id from classes where teacher_id = auth.uid()))
  with check (class_id in (select id from classes where teacher_id = auth.uid()));

drop policy if exists teacher_quizq on quiz_questions;
create policy teacher_quizq on quiz_questions
  for all using (quiz_id in (select q.id from quizzes q join classes c on c.id = q.class_id where c.teacher_id = auth.uid()))
  with check (quiz_id in (select q.id from quizzes q join classes c on c.id = q.class_id where c.teacher_id = auth.uid()));

drop policy if exists teacher_quiza on quiz_attempts;
create policy teacher_quiza on quiz_attempts
  for all using (class_id in (select id from classes where teacher_id = auth.uid()))
  with check (class_id in (select id from classes where teacher_id = auth.uid()));

-- 學生交卷：只改考卷、記成績，不入帳；回傳逐題對錯與正解（一人一次）
create or replace function student_submit_quiz(p_name text, p_seat int, p_pin text, p_quiz_id uuid, p_answers jsonb)
returns json language plpgsql security definer set search_path = public as $$
declare sid uuid; cid uuid; v_reward int; v_title text; v_total int; v_correct int; v_earned int; v_review jsonb;
begin
  sid := _auth_student(p_name, p_seat, p_pin);
  if sid is null then raise exception 'INVALID_LOGIN'; end if;
  select class_id into cid from students where id = sid;

  select reward, title into v_reward, v_title
    from quizzes where id = p_quiz_id and class_id = cid and status = 'open' and approval = 'approved';
  if not found then raise exception 'QUIZ_NOT_FOUND'; end if;

  select count(*) into v_total from quiz_questions where quiz_id = p_quiz_id;
  if v_total = 0 then raise exception 'QUIZ_EMPTY'; end if;

  -- 自動改考卷：answers = [{"q":"題目uuid","a":選項索引}, ...]
  select count(*) into v_correct
    from quiz_questions qq
    join jsonb_to_recordset(p_answers) as ans(q uuid, a int) on ans.q = qq.id
    where qq.quiz_id = p_quiz_id and ans.a = qq.correct;

  v_earned := round(v_reward * v_correct::numeric / v_total);

  begin
    insert into quiz_attempts (quiz_id, student_id, class_id, student_label, answers, correct_count, total, earned, claimed)
    values (p_quiz_id, sid, cid, p_name, p_answers, v_correct, v_total, v_earned, false);
  exception when unique_violation then
    raise exception 'ALREADY_ANSWERED';
  end;

  -- 逐題閱卷：你的答案 + 正解
  select coalesce(jsonb_agg(jsonb_build_object('q', qq.id, 'your', ans.a, 'correct', qq.correct) order by qq.idx), '[]'::jsonb)
    into v_review
    from quiz_questions qq
    left join jsonb_to_recordset(p_answers) as ans(q uuid, a int) on ans.q = qq.id
    where qq.quiz_id = p_quiz_id;

  return json_build_object('correct', v_correct, 'total', v_total, 'earned', v_earned, 'review', v_review);
end; $$;

-- 領取答題獎勵：原子領取（防連點），入帳＋記帳
create or replace function student_claim_quiz(p_name text, p_seat int, p_pin text, p_quiz_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare sid uuid; cid uuid; v_earned int; v_correct int; v_total int; v_title text;
begin
  sid := _auth_student(p_name, p_seat, p_pin);
  if sid is null then raise exception 'INVALID_LOGIN'; end if;
  select class_id into cid from students where id = sid;

  update quiz_attempts set claimed = true
    where quiz_id = p_quiz_id and student_id = sid and claimed = false
    returning earned, correct_count, total into v_earned, v_correct, v_total;
  if not found then raise exception 'NOT_CLAIMABLE'; end if;

  select title into v_title from quizzes where id = p_quiz_id;
  if v_earned > 0 then
    update students set coins = coins + v_earned where id = sid;
  end if;
  insert into point_ledger (class_id, student_id, student_label, delta, type, reason)
  values (cid, sid, p_name, v_earned, 'quiz', '答題任務：' || coalesce(v_title, '題組') || '（答對 ' || v_correct || '/' || v_total || '）');

  return json_build_object('ok', true, 'earned', v_earned);
end; $$;

-- 重看考卷：已作答者可取回逐題對錯與正解（重整後仍可閱卷）
create or replace function student_quiz_review(p_name text, p_seat int, p_pin text, p_quiz_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare sid uuid; v_ans jsonb; v_correct int; v_total int; v_earned int; v_claimed boolean; v_review jsonb;
begin
  sid := _auth_student(p_name, p_seat, p_pin);
  if sid is null then raise exception 'INVALID_LOGIN'; end if;

  select answers, correct_count, total, earned, claimed into v_ans, v_correct, v_total, v_earned, v_claimed
    from quiz_attempts where quiz_id = p_quiz_id and student_id = sid;
  if not found then raise exception 'NO_ATTEMPT'; end if;

  select coalesce(jsonb_agg(jsonb_build_object('q', qq.id, 'your', ans.a, 'correct', qq.correct) order by qq.idx), '[]'::jsonb)
    into v_review
    from quiz_questions qq
    left join jsonb_to_recordset(v_ans) as ans(q uuid, a int) on ans.q = qq.id
    where qq.quiz_id = p_quiz_id;

  return json_build_object('correct', v_correct, 'total', v_total, 'earned', v_earned, 'claimed', v_claimed, 'review', v_review);
end; $$;

grant execute on function student_submit_quiz(text,int,text,uuid,jsonb) to anon, authenticated;
grant execute on function student_claim_quiz(text,int,text,uuid)  to anon, authenticated;
grant execute on function student_quiz_review(text,int,text,uuid) to anon, authenticated;
-- 1) 協作老師名單 + 班級邀請碼
create table if not exists class_teachers (
  id           uuid primary key default gen_random_uuid(),
  class_id     uuid not null references classes on delete cascade,
  teacher_id   uuid not null references teachers on delete cascade,
  subject      text not null default '',
  teacher_name text not null default '',           -- join 時快照，導師端顯示名單用
  created_at   timestamptz not null default now(),
  unique (class_id, teacher_id)
);

create table if not exists class_invites (
  class_id   uuid primary key references classes on delete cascade,
  code       text not null unique,
  created_at timestamptz not null default now()
);

-- 避免 RLS 遞迴的 security definer 小工具
create or replace function _my_owned_class_ids()
returns setof uuid language sql security definer set search_path = public stable as $$
  select id from classes where teacher_id = auth.uid();
$$;
create or replace function _my_member_class_ids()
returns setof uuid language sql security definer set search_path = public stable as $$
  select class_id from class_teachers where teacher_id = auth.uid();
$$;

alter table class_teachers enable row level security;
alter table class_invites  enable row level security;

drop policy if exists ct_owner on class_teachers;
create policy ct_owner on class_teachers
  for all using (class_id in (select _my_owned_class_ids()))
  with check (class_id in (select _my_owned_class_ids()));
drop policy if exists ct_self_select on class_teachers;
create policy ct_self_select on class_teachers
  for select using (teacher_id = auth.uid());
drop policy if exists ct_self_delete on class_teachers;
create policy ct_self_delete on class_teachers
  for delete using (teacher_id = auth.uid());

drop policy if exists invites_owner on class_invites;
create policy invites_owner on class_invites
  for all using (class_id in (select _my_owned_class_ids()))
  with check (class_id in (select _my_owned_class_ids()));

-- 科任看得到自己加入的班級（名稱等基本資料；邀請碼在另一張表，科任看不到）
drop policy if exists classes_member_select on classes;
create policy classes_member_select on classes
  for select using (id in (select _my_member_class_ids()));

-- 2) 題組加欄位：出題者、出題者名、審核狀態
alter table quizzes add column if not exists created_by uuid references teachers on delete set null;
alter table quizzes add column if not exists creator_name text not null default '';
alter table quizzes add column if not exists approval text not null default 'approved'; -- approved / pending

-- 3) 科任的題庫權限：只能新增待審核的、只能看/刪自己的
drop policy if exists quiz_member_insert on quizzes;
create policy quiz_member_insert on quizzes
  for insert with check (
    created_by = auth.uid()
    and approval = 'pending'
    and class_id in (select _my_member_class_ids())
  );
drop policy if exists quiz_member_select on quizzes;
create policy quiz_member_select on quizzes
  for select using (created_by = auth.uid() and class_id in (select _my_member_class_ids()));
drop policy if exists quiz_member_delete on quizzes;
create policy quiz_member_delete on quizzes
  for delete using (created_by = auth.uid() and class_id in (select _my_member_class_ids()));

drop policy if exists quizq_member on quiz_questions;
create policy quizq_member on quiz_questions
  for all using (quiz_id in (select id from quizzes where created_by = auth.uid()))
  with check (quiz_id in (select id from quizzes where created_by = auth.uid()));

drop policy if exists quiza_member_select on quiz_attempts;
create policy quiza_member_select on quiz_attempts
  for select using (quiz_id in (select id from quizzes where created_by = auth.uid()));

-- 4) 科任用邀請碼加入班級
create or replace function teacher_join_class(p_code text, p_subject text)
returns json language plpgsql security definer set search_path = public as $$
declare cid uuid; cname text; tname text;
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN'; end if;
  select class_id into cid from class_invites where code = upper(trim(p_code));
  if cid is null then raise exception 'BAD_CODE'; end if;
  if exists (select 1 from classes where id = cid and teacher_id = auth.uid()) then
    raise exception 'OWN_CLASS';
  end if;
  select name into cname from classes where id = cid;
  insert into teachers (id, name) values (auth.uid(), '老師') on conflict (id) do nothing;
  select name into tname from teachers where id = auth.uid();
  insert into class_teachers (class_id, teacher_id, subject, teacher_name)
  values (cid, auth.uid(), coalesce(p_subject, ''), coalesce(tname, '老師'))
  on conflict (class_id, teacher_id) do update
    set subject = excluded.subject, teacher_name = excluded.teacher_name;
  return json_build_object('class_id', cid, 'name', cname);
end; $$;

grant execute on function teacher_join_class(text, text) to authenticated;
-- LINE 連動：一班一官方帳號（金鑰綁 class_id）。家長加好友即可用（無綁定制），
-- webhook 用 ?c=<class_id> 找到班級、回覆該班公告。

create table if not exists line_channels (
  class_id       uuid primary key references classes on delete cascade,
  channel_secret text not null,
  channel_token  text not null,
  updated_at     timestamptz not null default now()
);

alter table line_channels enable row level security;

drop policy if exists line_channels_owner on line_channels;
create policy line_channels_owner on line_channels
  for all using (class_id in (select _my_owned_class_ids()))
  with check (class_id in (select _my_owned_class_ids()));

-- 楓葉銀行（定存單＋水果攤；2026-09-01 新制）。
--  定存單：100 幣買入，14 天後領 200；同時最多 1 張（部分唯一索引硬保證）。
--  水果攤：週六 08:00–20:00 開市；本週最多買 5 個，下週六起結算。
--          低／中／高風險的單顆最大獲利均為 2／3／5，五顆合計最高 25。

-- ---------- 資料表 ----------
create table if not exists bank_deposits (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null references students on delete cascade,
  class_id   uuid not null references classes on delete cascade,
  cost       int  not null default 100,
  payout     int  not null default 200,
  matures_at timestamptz not null,
  claimed    boolean not null default false,
  created_at timestamptz not null default now()
);
-- 同時最多 1 張未領取定存（資料庫層硬限制，防連點/並發）
create unique index if not exists uniq_active_deposit on bank_deposits(student_id) where not claimed;

create table if not exists fruit_holdings (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null references students on delete cascade,
  fruit      text not null,
  qty        int  not null default 0 check (qty >= 0 and qty <= 5),
  total_cost int  not null default 0,          -- 目前持有的總買入成本（賣出按比例遞減）
  bought_market_saturday date not null,        -- 買入期；滿 7 天後的週六才能結算
  unique (student_id, fruit)
);

-- 每班、每種水果、每個結算週只有一個結果；RLS 不開放學生直讀，避免買入前先看答案。
create table if not exists fruit_market_results (
  class_id            uuid not null references classes on delete cascade,
  fruit               text not null,
  settlement_saturday date not null,
  settlement_price    int not null check (settlement_price > 0),
  created_at           timestamptz not null default now(),
  primary key (class_id, fruit, settlement_saturday)
);

alter table bank_deposits  enable row level security;
alter table fruit_holdings enable row level security;
alter table fruit_market_results enable row level security;

drop policy if exists deposits_teacher on bank_deposits;
create policy deposits_teacher on bank_deposits
  for select using (class_id in (select _my_owned_class_ids()));
drop policy if exists holdings_teacher on fruit_holdings;
create policy holdings_teacher on fruit_holdings
  for select using (student_id in (
    select s.id from students s where s.class_id in (select _my_owned_class_ids())));
drop policy if exists fruit_results_teacher on fruit_market_results;
create policy fruit_results_teacher on fruit_market_results
  for select using (class_id in (select _my_owned_class_ids()));

revoke all on table fruit_market_results from public, anon, authenticated;
grant select on table fruit_market_results to authenticated;

-- ---------- 水果目錄與價格 ----------
create or replace function _fruit_catalog()
returns table(fruit text, label text, fmin int, fmax int) language sql immutable as $$
  values ('banana','香蕉',8,12), ('orange','橘子',8,12), ('apple','蘋果',8,12),
         ('grape','葡萄',17,23), ('strawberry','草莓',17,23), ('pineapple','鳳梨',17,23),
         ('watermelon','西瓜',25,35), ('peach','水蜜桃',25,35), ('cherry','櫻桃',25,35);
$$;

create or replace function _bank_week_start()
returns timestamptz language sql stable as $$
  select date_trunc('week', now() at time zone 'Asia/Taipei') at time zone 'Asia/Taipei';
$$;
revoke execute on function _bank_week_start() from public, anon, authenticated;

-- 台灣時間的「本期週六」：今天是週六=今天；否則=上一個週六
create or replace function _market_saturday()
returns date language sql stable as $$
  select ((now() at time zone 'Asia/Taipei')::date
          - ((extract(dow from (now() at time zone 'Asia/Taipei')::date)::int + 1) % 7));
$$;

-- 開市判定：每週六 08:00–20:00（台灣時間）
create or replace function _market_open()
returns boolean language sql stable as $$
  select extract(dow from (now() at time zone 'Asia/Taipei')) = 6
     and (now() at time zone 'Asia/Taipei')::time >= time '08:00'
     and (now() at time zone 'Asia/Taipei')::time <  time '20:00';
$$;

-- ---------- 學生 RPC ----------
-- 銀行總覽：定存狀態＋水果價目/持倉＋開市狀態
create or replace function student_bank_state(p_name text, p_seat int, p_pin text)
returns json language plpgsql security definer set search_path = public as $$
declare sid uuid; cid uuid; v_sat date; v_weekly_profit int;
begin
  sid := _auth_student(p_name, p_seat, p_pin);
  if sid is null then raise exception 'INVALID_LOGIN'; end if;
  select class_id into cid from students where id = sid;
  v_sat := _market_saturday();
  select coalesce(sum(greatest(delta, 0)), 0)::int into v_weekly_profit
    from point_ledger
    where student_id = sid
      and type = 'bank_profit'
      and created_at >= _bank_week_start();

  return json_build_object(
    'rules_version', 2,
    'market_open', _market_open(),
    'sat_date', v_sat,
    'server_now', now(),
    'weekly_profit', v_weekly_profit,
    'weekly_profit_limit', 125,
    'deposit', (select row_to_json(d) from (
        select id, cost, payout, matures_at, created_at from bank_deposits
        where student_id = sid and claimed = false limit 1) d),
    'prices', (select json_agg(p) from (
        select c.fruit, c.label, c.fmin, c.fmax,
               (c.fmin + c.fmax) / 2 as price
        from _fruit_catalog() c) p),
    'holdings', (select coalesce(json_agg(h), '[]') from (
        select fh.fruit, fh.qty, fh.total_cost, fh.bought_market_saturday,
               fh.bought_market_saturday + 7 as settles_on,
               case when _market_open() and v_sat >= fh.bought_market_saturday + 7
                    then r.settlement_price else null end as settlement_price,
               (_market_open() and v_sat >= fh.bought_market_saturday + 7 and r.settlement_price is not null) as can_settle
        from fruit_holdings fh
        join _fruit_catalog() c on c.fruit = fh.fruit
        left join fruit_market_results r
          on r.class_id = cid
         and r.fruit = fh.fruit
         and r.settlement_saturday = fh.bought_market_saturday + 7
        where fh.student_id = sid and fh.qty > 0) h)
  );
end; $$;

-- 買定存單：扣 100，14 天後可領 200；同時限 1 張。
create or replace function student_buy_deposit(p_name text, p_seat int, p_pin text)
returns json language plpgsql security definer set search_path = public as $$
declare sid uuid; cid uuid;
begin
  sid := _auth_student(p_name, p_seat, p_pin);
  if sid is null then raise exception 'INVALID_LOGIN'; end if;
  select class_id into cid from students where id = sid for update;

  update students set coins = coins - 100 where id = sid and coins >= 100;
  if not found then raise exception 'NOT_ENOUGH_COINS'; end if;

  begin
    insert into bank_deposits (student_id, class_id, cost, payout, matures_at)
    values (sid, cid, 100, 200, now() + interval '14 days');
  exception when unique_violation then
    raise exception 'DEPOSIT_EXISTS';
  end;

  insert into point_ledger (class_id, student_id, student_label, delta, type, reason)
  values (cid, sid, p_name, -100, 'bank', '楓葉銀行：購買定存單（14 天後可領 200）');
  return json_build_object('ok', true);
end; $$;

-- 領定存：新約本金與利息分列；既有舊約仍照原 cost/payout 履行。
create or replace function student_claim_deposit(p_name text, p_seat int, p_pin text)
returns json language plpgsql security definer set search_path = public as $$
declare
  sid uuid; cid uuid; v_cost int; v_payout int; v_profit int;
  v_created_at timestamptz; v_matures_at timestamptz;
begin
  sid := _auth_student(p_name, p_seat, p_pin);
  if sid is null then raise exception 'INVALID_LOGIN'; end if;
  select class_id into cid from students where id = sid for update;

  update bank_deposits set claimed = true
    where student_id = sid and claimed = false and matures_at <= now()
    returning cost, payout, created_at, matures_at
      into v_cost, v_payout, v_created_at, v_matures_at;
  if not found then raise exception 'NOT_READY'; end if;

  update students set coins = coins + v_payout where id = sid;
  if v_cost = 100 and v_payout = 200
     and v_matures_at = v_created_at + interval '14 days' then
    insert into point_ledger (class_id, student_id, student_label, delta, type, reason)
    values (cid, sid, p_name, v_cost, 'bank', '楓葉銀行：定存本金領回');
    v_profit := v_payout - v_cost;
    insert into point_ledger (class_id, student_id, student_label, delta, type, reason)
    values (cid, sid, p_name, v_profit, 'bank_profit', '楓葉銀行：定存利息');
  else
    insert into point_ledger (class_id, student_id, student_label, delta, type, reason)
    values (cid, sid, p_name, v_payout, 'bank_legacy', '楓葉銀行：舊制定存到期領回');
  end if;
  return json_build_object('ok', true, 'payout', v_payout);
end; $$;

-- 買水果：限週六；全品項合計最多 5 個；本期買入後需等下週六結算。
create or replace function student_buy_fruit(p_name text, p_seat int, p_pin text, p_fruit text, p_qty int)
returns json language plpgsql security definer set search_path = public as $$
declare sid uuid; cid uuid; v_label text; v_min int; v_max int; v_price int; v_amt int; v_sat date; v_total int; v_roll int; v_settlement int;
begin
  sid := _auth_student(p_name, p_seat, p_pin);
  if sid is null then raise exception 'INVALID_LOGIN'; end if;
  if not _market_open() then raise exception 'MARKET_CLOSED'; end if;
  if p_qty is null or p_qty < 1 or p_qty > 5 then raise exception 'BAD_QTY'; end if;
  select class_id into cid from students where id = sid for update;
  v_sat := _market_saturday();

  if exists (
    select 1 from fruit_holdings
    where student_id = sid and qty > 0 and bought_market_saturday <> v_sat
  ) then raise exception 'PREVIOUS_CYCLE_ACTIVE'; end if;

  select coalesce(sum(qty), 0)::int into v_total from fruit_holdings where student_id = sid and qty > 0;
  if v_total + p_qty > 5 then raise exception 'LIMIT_5'; end if;

  select label, fmin, fmax into v_label, v_min, v_max from _fruit_catalog() c where c.fruit = p_fruit;
  if not found then raise exception 'BAD_FRUIT'; end if;
  v_price := (v_min + v_max) / 2;
  v_amt := v_price * p_qty;

  -- 第一次有人買入時才建立該班本期結果；結果表不開放學生直讀。
  v_roll := floor(random() * 4)::int;
  v_settlement := case when v_roll = 0 then v_min when v_roll = 3 then v_max else v_price end;
  insert into fruit_market_results (class_id, fruit, settlement_saturday, settlement_price)
  values (cid, p_fruit, v_sat + 7, v_settlement)
  on conflict (class_id, fruit, settlement_saturday) do nothing;

  insert into fruit_holdings (student_id, fruit, qty, total_cost, bought_market_saturday)
  values (sid, p_fruit, p_qty, v_amt, v_sat)
  on conflict (student_id, fruit) do update
    set qty = fruit_holdings.qty + excluded.qty,
        total_cost = fruit_holdings.total_cost + excluded.total_cost
    where fruit_holdings.bought_market_saturday = excluded.bought_market_saturday
      and fruit_holdings.qty + excluded.qty <= 5;
  if not found then raise exception 'PREVIOUS_CYCLE_ACTIVE'; end if;

  update students set coins = coins - v_amt where id = sid and coins >= v_amt;
  if not found then raise exception 'NOT_ENOUGH_COINS'; end if;

  insert into point_ledger (class_id, student_id, student_label, delta, type, reason)
  values (cid, sid, p_name, -v_amt, 'bank', '水果攤：本期買入 ' || v_label || '×' || p_qty || '（單價 ' || v_price || '）');
  return json_build_object('ok', true, 'price', v_price, 'amount', v_amt);
end; $$;

-- 結算水果：買入滿 7 天後的週六才能領；結果固定，不因延後領取改變。
create or replace function student_sell_fruit(p_name text, p_seat int, p_pin text, p_fruit text, p_qty int)
returns json language plpgsql security definer set search_path = public as $$
declare
  sid uuid; cid uuid; v_label text; v_min int; v_max int; v_price int; v_amt int;
  v_sat date; v_bought date; v_holding_qty int; v_holding_cost int; v_cost_part int; v_profit int;
begin
  sid := _auth_student(p_name, p_seat, p_pin);
  if sid is null then raise exception 'INVALID_LOGIN'; end if;
  if not _market_open() then raise exception 'MARKET_CLOSED'; end if;
  if p_qty is null or p_qty < 1 or p_qty > 5 then raise exception 'BAD_QTY'; end if;
  select class_id into cid from students where id = sid for update;
  v_sat := _market_saturday();

  select qty, total_cost, bought_market_saturday
    into v_holding_qty, v_holding_cost, v_bought
    from fruit_holdings
    where student_id = sid and fruit = p_fruit and qty >= p_qty
    for update;
  if not found then raise exception 'NOT_ENOUGH_FRUIT'; end if;
  if v_sat < v_bought + 7 then raise exception 'NOT_MATURED'; end if;

  select label, fmin, fmax into v_label, v_min, v_max from _fruit_catalog() c where c.fruit = p_fruit;
  if not found then raise exception 'BAD_FRUIT'; end if;
  select settlement_price into v_price
    from fruit_market_results
    where class_id = cid and fruit = p_fruit and settlement_saturday = v_bought + 7;
  if not found then raise exception 'MARKET_RESULT_MISSING'; end if;
  v_amt := v_price * p_qty;
  v_cost_part := round(v_holding_cost::numeric * p_qty / v_holding_qty);
  v_profit := v_amt - v_cost_part;

  if v_holding_qty = p_qty then
    delete from fruit_holdings where student_id = sid and fruit = p_fruit;
  else
    update fruit_holdings
      set total_cost = total_cost - v_cost_part,
          qty = qty - p_qty
      where student_id = sid and fruit = p_fruit;
  end if;

  update students set coins = coins + v_amt where id = sid;
  insert into point_ledger (class_id, student_id, student_label, delta, type, reason)
  values (cid, sid, p_name, v_cost_part, 'bank', '水果攤：' || v_label || ' 結算返還本金');
  if v_profit <> 0 then
    insert into point_ledger (class_id, student_id, student_label, delta, type, reason)
    values (cid, sid, p_name, v_profit, 'bank_profit', '水果攤：' || v_label || ' 結算損益');
  end if;
  return json_build_object('ok', true, 'price', v_price, 'amount', v_amt, 'profit', v_profit);
end; $$;

revoke execute on function student_bank_state(text,int,text)          from public;
revoke execute on function student_buy_deposit(text,int,text)         from public;
revoke execute on function student_claim_deposit(text,int,text)       from public;
revoke execute on function student_buy_fruit(text,int,text,text,int)  from public;
revoke execute on function student_sell_fruit(text,int,text,text,int) from public;
grant execute on function student_bank_state(text,int,text)          to anon, authenticated;
grant execute on function student_buy_deposit(text,int,text)         to anon, authenticated;
grant execute on function student_claim_deposit(text,int,text)       to anon, authenticated;
grant execute on function student_buy_fruit(text,int,text,text,int)  to anon, authenticated;
grant execute on function student_sell_fruit(text,int,text,text,int) to anon, authenticated;

-- BEGIN GENERATED TEACHER WORKFLOW 2026-09-06
-- Fresh installations only. Existing projects apply the two reviewed patches.

-- 2026-09-06_patch36_teacher_workflow.sql
-- Patch 36: teacher daily workflow. Entire file is one transaction.
begin;

alter table classes add column if not exists term text not null default '';
alter table classes add column if not exists archived_at timestamptz;
alter table students add column if not exists active boolean not null default true;
alter table tasks add column if not exists due_on date;
alter table task_reports add column if not exists reward_granted boolean not null default false;
alter table announcements add column if not exists kind text not null default 'board' check (kind in ('board','journal'));
alter table announcements add column if not exists content_date date;
alter table announcements add column if not exists starts_on date;
alter table announcements add column if not exists ends_on date;
alter table announcements add column if not exists status text not null default 'published' check (status in ('draft','published','archived'));
alter table announcements drop constraint if exists announcement_date_order;
alter table announcements add constraint announcement_date_order check (ends_on is null or starts_on is null or ends_on >= starts_on);
alter table announcements drop constraint if exists journal_requires_date;
alter table announcements add constraint journal_requires_date check(kind<>'journal' or content_date is not null);
create unique index if not exists one_published_journal_per_day on announcements(class_id,content_date) where kind='journal' and status='published';
create index if not exists reports_task_status on task_reports(task_id,status);

-- Do not guess the year of legacy MM/DD deadlines. Teachers can set a real date.
-- Known old approvals already paid on the server. Exact ledger/time matches only.
update task_reports r set reward_granted=true
where not reward_granted and (status='claimed' or (status='approved' and exists (
  select 1 from tasks t join point_ledger l on l.student_id=r.student_id
  where t.id=r.task_id and l.type='task' and l.delta=t.reward
    and l.reason='任務完成：'||t.title and l.created_at=r.reviewed_at
)));

create table if not exists teacher_operations (
  id uuid primary key,
  class_id uuid not null references classes on delete cascade,
  actor_id uuid not null references teachers,
  kind text not null,
  payload jsonb not null,
  result jsonb,
  created_at timestamptz not null default now()
);
alter table teacher_operations enable row level security;
drop policy if exists operations_owner_read on teacher_operations;
create policy operations_owner_read on teacher_operations for select to authenticated
using (class_id in (select _my_owned_class_ids()));
grant select on teacher_operations to authenticated;
revoke insert,update,delete on teacher_operations from anon,authenticated;
alter table point_ledger add column if not exists operation_id uuid references teacher_operations;
alter table point_ledger add column if not exists actor_id uuid references teachers;
alter table point_ledger add column if not exists reverses_id uuid references point_ledger;
create unique index if not exists ledger_one_reversal on point_ledger(reverses_id) where reverses_id is not null;
create index if not exists ledger_student_history on point_ledger(student_id,created_at desc);
create index if not exists ledger_operation on point_ledger(operation_id);
revoke insert,update,delete on point_ledger from anon,authenticated;

create or replace function _assert_class_owner(p_class_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
  if not exists(select 1 from classes where id=p_class_id and teacher_id=auth.uid()) then
    raise exception 'NOT_TEACHER';
  end if;
  if exists(select 1 from classes where id=p_class_id and archived_at is not null) then
    raise exception 'CLASS_ARCHIVED';
  end if;
end; $$;

create or replace function _teacher_operation(p_id uuid,p_class_id uuid,p_kind text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare prev teacher_operations;
begin
  if auth.uid() is null or p_id is null then raise exception 'NOT_SIGNED_IN'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
  select * into prev from teacher_operations where id=p_id;
  if found then
    if prev.actor_id<>auth.uid() or prev.class_id<>p_class_id or prev.kind<>p_kind or prev.payload<>p_payload then
      raise exception 'REQUEST_CONFLICT';
    end if;
    return prev.result;
  end if;
  insert into teacher_operations(id,class_id,actor_id,kind,payload)
  values(p_id,p_class_id,auth.uid(),p_kind,p_payload);
  return null;
end; $$;

create or replace function teacher_add_points_v2(p_class_id uuid,p_student_ids uuid[],p_delta int,p_reason text,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare ids uuid[]; prior jsonb; v_result jsonb; st record;
begin
  perform _assert_class_owner(p_class_id);
  select array_agg(distinct x order by x) into ids from unnest(p_student_ids) x;
  if coalesce(cardinality(ids),0) not between 1 and 200 or p_delta is null or p_delta not between 1 and 1000
     or length(coalesce(p_reason,''))>300 then raise exception 'INVALID_POINTS'; end if;
  prior:=_teacher_operation(p_request_id,p_class_id,'points',jsonb_build_object('ids',ids,'delta',p_delta,'reason',coalesce(p_reason,'')));
  if prior is not null then return prior; end if;
  if (select count(*) from students where id=any(ids) and class_id=p_class_id and active)<>cardinality(ids) then
    raise exception 'STUDENT_CLASS_MISMATCH';
  end if;
  for st in select id,name from students where id=any(ids) order by id for update loop
    update students set coins=coins+p_delta where id=st.id;
    insert into point_ledger(class_id,student_id,student_label,delta,type,reason,operation_id,actor_id)
    values(p_class_id,st.id,st.name,p_delta,'bonus',coalesce(nullif(trim(p_reason),''),'加分'),p_request_id,auth.uid());
  end loop;
  v_result:=jsonb_build_object('ok',true,'count',cardinality(ids),'operation_id',p_request_id);
  update teacher_operations o set result=v_result where o.id=p_request_id;
  return v_result;
end; $$;

-- Existing clients also get per-student accounting; new clients supply a stable retry ID.
create or replace function teacher_add_points(p_class_id uuid,p_student_ids uuid[],p_delta int,p_reason text,p_type text)
returns json language plpgsql security definer set search_path=public as $$
begin
  if p_type<>'bonus' then raise exception 'USE_LEDGER_CORRECTION'; end if;
  return teacher_add_points_v2(p_class_id,p_student_ids,p_delta,p_reason,gen_random_uuid())::json;
end; $$;

create or replace function teacher_reverse_points(p_class_id uuid,p_operation_id uuid,p_reason text,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare prior jsonb; rec record; total int:=0; v_result jsonb;
begin
  perform _assert_class_owner(p_class_id);
  if length(trim(coalesce(p_reason,''))) not between 1 and 300 then raise exception 'REASON_REQUIRED'; end if;
  prior:=_teacher_operation(p_request_id,p_class_id,'reverse',jsonb_build_object('operation',p_operation_id,'reason',trim(p_reason)));
  if prior is not null then return prior; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_operation_id::text,0));
  if not exists(select 1 from teacher_operations where id=p_operation_id and class_id=p_class_id and kind='points') then
    raise exception 'NOT_REVERSIBLE';
  end if;
  if exists(select 1 from point_ledger r join point_ledger o on o.id=r.reverses_id where o.operation_id=p_operation_id) then
    raise exception 'ALREADY_REVERSED';
  end if;
  for rec in select l.*,s.coins from point_ledger l join students s on s.id=l.student_id
    where l.operation_id=p_operation_id and l.class_id=p_class_id order by s.id for update of s loop
    if rec.coins<rec.delta then raise exception 'INSUFFICIENT_BALANCE_FOR_REVERSAL'; end if;
    update students set coins=coins-rec.delta where id=rec.student_id;
    insert into point_ledger(class_id,student_id,student_label,delta,type,reason,operation_id,actor_id,reverses_id)
    values(p_class_id,rec.student_id,rec.student_label,-rec.delta,'correction',trim(p_reason),p_request_id,auth.uid(),rec.id);
    total:=total+1;
  end loop;
  if total=0 then raise exception 'NOT_REVERSIBLE'; end if;
  v_result:=jsonb_build_object('ok',true,'count',total);
  update teacher_operations o set result=v_result where o.id=p_request_id;
  return v_result;
end; $$;

create or replace function teacher_review_tasks(p_class_id uuid,p_report_ids uuid[],p_approve boolean)
returns jsonb language plpgsql security definer set search_path=public as $$
declare total int;
begin
  perform _assert_class_owner(p_class_id);
  if coalesce(cardinality(p_report_ids),0) not between 1 and 200 or p_approve is null then raise exception 'INVALID_REPORTS'; end if;
  if exists(select 1 from unnest(p_report_ids) x where not exists(select 1 from task_reports where id=x and class_id=p_class_id)) then
    raise exception 'REPORT_CLASS_MISMATCH';
  end if;
  update task_reports set status=case when p_approve then 'approved' else 'rejected' end,reviewed_at=now()
  where id=any(p_report_ids) and class_id=p_class_id and status='pending';
  get diagnostics total=row_count;
  return jsonb_build_object('ok',true,'count',total);
end; $$;

create or replace function teacher_review_task(p_report_id uuid,p_approve boolean)
returns json language plpgsql security definer set search_path=public as $$
declare cid uuid;
begin
  select class_id into cid from task_reports where id=p_report_id;
  if cid is null then raise exception 'REPORT_NOT_FOUND'; end if;
  return teacher_review_tasks(cid,array[p_report_id],p_approve)::json;
end; $$;

create or replace function teacher_complete_task(p_class_id uuid,p_task_id uuid,p_student_ids uuid[])
returns jsonb language plpgsql security definer set search_path=public as $$
declare total int;
begin
  perform _assert_class_owner(p_class_id);
  if not exists(select 1 from tasks where id=p_task_id and class_id=p_class_id and status='open') then raise exception 'TASK_NOT_FOUND'; end if;
  if coalesce(cardinality(p_student_ids),0) not between 1 and 200 then raise exception 'NO_STUDENTS'; end if;
  if exists(select 1 from unnest(p_student_ids) x where not exists(select 1 from students where id=x and class_id=p_class_id and active)) then
    raise exception 'STUDENT_CLASS_MISMATCH';
  end if;
  -- Teacher may deliberately record late completion; students cannot report past due.
  insert into task_reports(task_id,student_id,class_id,student_label,status,reviewed_at)
  select p_task_id,id,p_class_id,name,'approved',now() from students where id=any(p_student_ids)
  on conflict(task_id,student_id) do update set status='approved',reviewed_at=now()
  where task_reports.status in ('pending','rejected');
  get diagnostics total=row_count;
  return jsonb_build_object('ok',true,'count',total);
end; $$;

create or replace function student_report_task(p_name text,p_seat int,p_pin text,p_task_id uuid)
returns json language plpgsql security definer set search_path=public as $$
declare sid uuid; cid uuid; task tasks;
begin
  sid:=_auth_student(p_name,p_seat,p_pin);
  if sid is null then raise exception 'INVALID_LOGIN'; end if;
  select class_id into cid from students where id=sid and active;
  if cid is null then raise exception 'INVALID_LOGIN'; end if;
  select * into task from tasks where id=p_task_id and class_id=cid and status='open' for share;
  if not found then raise exception 'TASK_NOT_FOUND'; end if;
  if task.due_on<(now() at time zone 'Asia/Taipei')::date then raise exception 'TASK_PAST_DUE'; end if;
  if exists(select 1 from classes where id=cid and archived_at is not null) then raise exception 'CLASS_ARCHIVED'; end if;
  insert into task_reports(task_id,student_id,class_id,student_label,status)
  select p_task_id,sid,cid,name,'pending' from students where id=sid
  on conflict(task_id,student_id) do update set status='pending',created_at=now(),reviewed_at=null
  where task_reports.status='rejected';
  return json_build_object('ok',true);
end; $$;

create or replace function student_claim_task(p_name text,p_seat int,p_pin text,p_task_id uuid)
returns json language plpgsql security definer set search_path=public as $$
declare sid uuid; cid uuid; rec record;
begin
  sid:=_auth_student(p_name,p_seat,p_pin);
  if sid is null then raise exception 'INVALID_LOGIN'; end if;
  select class_id into cid from students where id=sid;
  select r.id,r.status,r.reward_granted,t.reward,t.title into rec from task_reports r join tasks t on t.id=r.task_id
  where r.student_id=sid and r.task_id=p_task_id for update of r;
  if not found then raise exception 'REPORT_NOT_FOUND'; end if;
  if rec.status='claimed' then return json_build_object('ok',true,'reward',0,'already_claimed',true); end if;
  if rec.status<>'approved' then raise exception 'NOT_CLAIMABLE'; end if;
  if not rec.reward_granted then
    update students set coins=coins+rec.reward where id=sid;
    insert into point_ledger(class_id,student_id,student_label,delta,type,reason)
    select cid,sid,name,rec.reward,'task','任務完成：'||rec.title from students where id=sid;
  end if;
  update task_reports set status='claimed',reward_granted=true where id=rec.id;
  return json_build_object('ok',true,'reward',case when rec.reward_granted then 0 else rec.reward end);
end; $$;

-- Prevent editing reward after anyone reports, and deleting work with history.
create or replace function _protect_task_history()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if tg_op='DELETE' then
    if exists(select 1 from task_reports where task_id=old.id) then raise exception 'ARCHIVE_TASK_INSTEAD'; end if;
    return old;
  end if;
  if new.reward<>old.reward and exists(select 1 from task_reports where task_id=old.id) then raise exception 'TASK_REWARD_LOCKED'; end if;
  return new;
end; $$;
drop trigger if exists protect_task_history on tasks;
create trigger protect_task_history before update or delete on tasks for each row execute function _protect_task_history();

create or replace function teacher_publish_quiz(p_class_ids uuid[],p_title text,p_reward int,p_questions jsonb,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare ids uuid[]; cid uuid; qid uuid; prior jsonb; v_result jsonb:='[]'; q jsonb; idx int; owner boolean; tname text;
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN'; end if;
  select array_agg(distinct x order by x) into ids from unnest(p_class_ids) x;
  if coalesce(cardinality(ids),0) not between 1 and 30 or length(trim(coalesce(p_title,''))) not between 1 and 120
    or p_reward is null or p_reward not between 0 and 1000 or jsonb_typeof(p_questions) is distinct from 'array'
    or jsonb_array_length(p_questions) not between 1 and 50 then raise exception 'INVALID_QUIZ'; end if;
  foreach cid in array ids loop
    if not exists(select 1 from classes c where c.id=cid and c.archived_at is null and (c.teacher_id=auth.uid()
      or exists(select 1 from class_teachers ct where ct.class_id=cid and ct.teacher_id=auth.uid()))) then raise exception 'NOT_TEACHER'; end if;
  end loop;
  for q in select value from jsonb_array_elements(p_questions) loop
    if length(trim(coalesce(q->>'body',''))) not between 1 and 2000 or jsonb_typeof(q->'options') is distinct from 'array'
      or jsonb_array_length(q->'options') not between 2 and 4 or (q->>'correct') is null
      or (q->>'correct')::int not between 0 and jsonb_array_length(q->'options')-1
      or exists(select 1 from jsonb_array_elements_text(q->'options') x where length(trim(x)) not between 1 and 500) then
      raise exception 'INVALID_QUESTION';
    end if;
  end loop;
  prior:=_teacher_operation(p_request_id,ids[1],'quiz',jsonb_build_object('classes',ids,'title',trim(p_title),'reward',p_reward,'questions',p_questions));
  if prior is not null then return prior; end if;
  select name into tname from teachers where id=auth.uid();
  foreach cid in array ids loop
    select teacher_id=auth.uid() into owner from classes where id=cid;
    insert into quizzes(class_id,title,reward,created_by,creator_name,approval)
    values(cid,trim(p_title),p_reward,auth.uid(),coalesce(tname,'老師'),case when owner then 'approved' else 'pending' end) returning id into qid;
    idx:=0;
    for q in select value from jsonb_array_elements(p_questions) loop
      insert into quiz_questions(quiz_id,idx,body,options,correct) values(qid,idx,trim(q->>'body'),q->'options',(q->>'correct')::int);
      idx:=idx+1;
    end loop;
    v_result:=v_result||jsonb_build_array(jsonb_build_object('class_id',cid,'quiz_id',qid,'status',case when owner then 'published' else 'pending' end));
  end loop;
  v_result:=jsonb_build_object('ok',true,'classes',v_result);
  update teacher_operations o set result=v_result where o.id=p_request_id;
  return v_result;
end; $$;

create or replace function teacher_archive_quiz(p_quiz_id uuid,p_archive boolean)
returns void language plpgsql security definer set search_path=public as $$
declare q quizzes;
begin
  select * into q from quizzes where id=p_quiz_id for update;
  if not found or auth.uid() is null or not (q.class_id in(select _my_owned_class_ids())
    or (q.created_by=auth.uid() and q.class_id in(select _my_member_class_ids()))) then raise exception 'NOT_TEACHER'; end if;
  if exists(select 1 from classes where id=q.class_id and archived_at is not null) then raise exception 'CLASS_ARCHIVED'; end if;
  update quizzes set status=case when p_archive then 'closed' else 'open' end where id=p_quiz_id;
end; $$;

create or replace function _protect_quiz_history()
returns trigger language plpgsql security definer set search_path=public as $$
declare qid uuid;
begin
  if tg_table_name='quizzes' then qid:=old.id; elsif tg_op='INSERT' then qid:=new.quiz_id; else qid:=old.quiz_id; end if;
  -- Same quiz row lock as submit/edit: direct question writes cannot race submissions.
  if tg_table_name='quiz_questions' then perform 1 from quizzes where id=qid for update; end if;
  if exists(select 1 from quiz_attempts where quiz_id=qid) then
    if tg_table_name='quiz_questions' or tg_op='DELETE' then raise exception 'QUIZ_HAS_ATTEMPTS_COPY_INSTEAD'; end if;
    if new.title<>old.title or new.reward<>old.reward then raise exception 'QUIZ_HAS_ATTEMPTS_COPY_INSTEAD'; end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end; $$;
drop trigger if exists protect_quiz_history on quizzes;
create trigger protect_quiz_history before update or delete on quizzes for each row execute function _protect_quiz_history();
drop trigger if exists protect_question_history on quiz_questions;
create trigger protect_question_history before insert or update or delete on quiz_questions for each row execute function _protect_quiz_history();

create or replace function teacher_edit_quiz(p_quiz_id uuid,p_title text,p_reward int,p_questions jsonb)
returns void language plpgsql security definer set search_path=public as $$
declare quiz quizzes; q jsonb; n int:=0; owner boolean;
begin
  select * into quiz from quizzes where id=p_quiz_id for update;
  if not found or auth.uid() is null then raise exception 'NOT_TEACHER'; end if;
  owner:=quiz.class_id in(select _my_owned_class_ids());
  if not owner and not(quiz.created_by=auth.uid() and quiz.class_id in(select _my_member_class_ids())) then raise exception 'NOT_TEACHER'; end if;
  if exists(select 1 from classes where id=quiz.class_id and archived_at is not null) then raise exception 'CLASS_ARCHIVED'; end if;
  if exists(select 1 from quiz_attempts where quiz_id=p_quiz_id) then raise exception 'QUIZ_HAS_ATTEMPTS_COPY_INSTEAD'; end if;
  if length(trim(coalesce(p_title,''))) not between 1 and 120 or p_reward is null or p_reward not between 0 and 1000
    or jsonb_typeof(p_questions) is distinct from 'array' or jsonb_array_length(p_questions) not between 1 and 50 then raise exception 'INVALID_QUIZ'; end if;
  for q in select value from jsonb_array_elements(p_questions) loop
    if length(trim(coalesce(q->>'body',''))) not between 1 and 2000 or jsonb_typeof(q->'options') is distinct from 'array'
      or jsonb_array_length(q->'options') not between 2 and 4 or (q->>'correct') is null
      or (q->>'correct')::int not between 0 and jsonb_array_length(q->'options')-1
      or exists(select 1 from jsonb_array_elements_text(q->'options') x where length(trim(x)) not between 1 and 500) then raise exception 'INVALID_QUESTION'; end if;
  end loop;
  update quizzes set title=trim(p_title),reward=p_reward,approval=case when owner then 'approved' else 'pending' end where id=p_quiz_id;
  delete from quiz_questions where quiz_id=p_quiz_id;
  for q in select value from jsonb_array_elements(p_questions) loop
    insert into quiz_questions(quiz_id,idx,body,options,correct) values(p_quiz_id,n,trim(q->>'body'),q->'options',(q->>'correct')::int);
    n:=n+1;
  end loop;
end; $$;

create or replace function _guard_class_activity()
returns trigger language plpgsql security definer set search_path=public as $$
declare cid uuid;
begin
  if tg_op='DELETE' then cid:=old.class_id; else cid:=new.class_id; end if;
  if auth.uid() is not null and exists(select 1 from classes where id=cid and archived_at is not null) then raise exception 'CLASS_ARCHIVED'; end if;
  if tg_op='UPDATE' and new.class_id<>old.class_id then raise exception 'STUDENT_CLASS_MISMATCH'; end if;
  if tg_table_name='students' and tg_op<>'DELETE' then
    if new.seat not between 1 and 999 or length(trim(new.name)) not between 1 and 50 then raise exception 'INVALID_STUDENT'; end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end; $$;
drop trigger if exists guard_class_activity on students;
create trigger guard_class_activity before insert or update or delete on students for each row execute function _guard_class_activity();
drop trigger if exists guard_class_activity on tasks;
create trigger guard_class_activity before insert or update or delete on tasks for each row execute function _guard_class_activity();
drop trigger if exists guard_class_activity on announcements;
create trigger guard_class_activity before insert or update or delete on announcements for each row execute function _guard_class_activity();
drop trigger if exists guard_class_activity on quizzes;
create trigger guard_class_activity before insert or update or delete on quizzes for each row execute function _guard_class_activity();

revoke all on function _assert_class_owner(uuid),_teacher_operation(uuid,uuid,text,jsonb),_protect_task_history(),_protect_quiz_history(),_guard_class_activity() from public,anon,authenticated;
revoke all on function teacher_edit_quiz(uuid,text,int,jsonb) from public,anon;
grant execute on function teacher_edit_quiz(uuid,text,int,jsonb) to authenticated;
revoke all on function teacher_add_points_v2(uuid,uuid[],int,text,uuid),teacher_reverse_points(uuid,uuid,text,uuid),teacher_review_tasks(uuid,uuid[],boolean),teacher_complete_task(uuid,uuid,uuid[]),teacher_publish_quiz(uuid[],text,int,jsonb,uuid),teacher_archive_quiz(uuid,boolean) from public,anon;
grant execute on function teacher_add_points_v2(uuid,uuid[],int,text,uuid),teacher_reverse_points(uuid,uuid,text,uuid),teacher_review_tasks(uuid,uuid[],boolean),teacher_complete_task(uuid,uuid,uuid[]),teacher_publish_quiz(uuid[],text,int,jsonb,uuid),teacher_archive_quiz(uuid,boolean) to authenticated;
revoke all on function teacher_add_points(uuid,uuid[],int,text,text),teacher_review_task(uuid,boolean) from public,anon;
grant execute on function teacher_add_points(uuid,uuid[],int,text,text),teacher_review_task(uuid,boolean) to authenticated;
grant execute on function student_report_task(text,int,text,uuid),student_claim_task(text,int,text,uuid) to anon,authenticated;
commit;

-- 2026-09-06_patch37_student_sessions.sql
-- Patch 37: class-scoped, rate-limited student login; deploy with the new login UI.
-- Existing PINs remain valid but old PIN-based browser sessions must sign in again.
begin;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
do $$ begin
  if not exists(select 1 from pg_extension where extname='pgcrypto' and extnamespace='extensions'::regnamespace) then
    raise exception 'PGCRYPTO_SCHEMA_MUST_BE_VERIFIED';
  end if;
end; $$;
alter table classes add column if not exists login_code text not null default upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));
create unique index if not exists class_login_code on classes(login_code);

create table if not exists student_sessions (
  token_hash text primary key,
  student_id uuid not null references students on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists sessions_student on student_sessions(student_id);
alter table student_sessions enable row level security;
revoke all on student_sessions from public,anon,authenticated;
create table if not exists student_login_attempts (
  student_id uuid primary key references students on delete cascade,
  attempts int not null default 0,
  window_start timestamptz not null default now()
);
alter table student_login_attempts enable row level security;
revoke all on student_login_attempts from public,anon,authenticated;

-- Hash existing PINs without exposing or changing their value to the user.
update students set pin=extensions.crypt(pin,extensions.gen_salt('bf',10)) where pin !~ '^\$2[aby]\$';
create or replace function _hash_student_pin()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if tg_op='INSERT' or new.pin is distinct from old.pin then
    if new.pin !~ '^[0-9]{4,8}$' then raise exception 'PIN_MUST_BE_4_TO_8_DIGITS'; end if;
    new.pin:=extensions.crypt(new.pin,extensions.gen_salt('bf',10));
    if tg_op='UPDATE' then
      delete from student_sessions where student_id=old.id;
      delete from student_login_attempts where student_id=old.id;
    end if;
  end if;
  if tg_op='UPDATE' and not new.active then delete from student_sessions where student_id=old.id; end if;
  return new;
end; $$;
drop trigger if exists hash_student_pin on students;
create trigger hash_student_pin before insert or update on students for each row execute function _hash_student_pin();

-- Keep the shared RPC signature, but p_pin is now a high-entropy session token, never a PIN.
create or replace function _auth_student(p_name text,p_seat int,p_pin text)
returns uuid language sql security definer set search_path=public stable as $$
  select s.id from student_sessions ss join students s on s.id=ss.student_id join classes c on c.id=s.class_id
  where ss.token_hash=encode(extensions.digest(p_pin,'sha256'),'hex') and length(p_pin)=64
    and ss.expires_at>now() and s.active and c.archived_at is null and s.name=p_name and s.seat=p_seat;
$$;

create or replace function student_start_session(p_class_code text,p_seat int,p_pin text,p_remember boolean default false)
returns jsonb language plpgsql security definer set search_path=public as $$
declare st students; attempt student_login_attempts; token text; expires timestamptz;
begin
  if length(coalesce(p_class_code,''))<>8 or coalesce(p_seat,0) not between 1 and 999 or p_pin is null or p_pin !~ '^[0-9]{4,8}$' then
    return jsonb_build_object('error','INVALID_LOGIN');
  end if;
  select s.* into st from students s join classes c on c.id=s.class_id
  where c.login_code=upper(trim(p_class_code)) and s.seat=p_seat and s.active and c.archived_at is null for update of s;
  if not found then return jsonb_build_object('error','INVALID_LOGIN'); end if;
  perform pg_advisory_xact_lock(hashtextextended(st.id::text,37));
  insert into student_login_attempts(student_id) values(st.id) on conflict do nothing;
  select * into attempt from student_login_attempts where student_id=st.id for update;
  if attempt.window_start<now()-interval '15 minutes' then
    update student_login_attempts set attempts=0,window_start=now() where student_id=st.id;
    attempt.attempts:=0;
  end if;
  if attempt.attempts>=6 then return jsonb_build_object('error','LOGIN_RATE_LIMITED'); end if;
  if st.pin<>extensions.crypt(p_pin,st.pin) then
    update student_login_attempts set attempts=attempts+1 where student_id=st.id;
    -- Return, not raise: failed-attempt counters must commit.
    return jsonb_build_object('error','INVALID_LOGIN');
  end if;
  delete from student_login_attempts where student_id=st.id;
  delete from student_sessions where student_id=st.id and expires_at<=now();
  token:=encode(extensions.gen_random_bytes(32),'hex');
  expires:=now()+case when p_remember then interval '30 days' else interval '8 hours' end;
  insert into student_sessions(token_hash,student_id,expires_at)
  values(encode(extensions.digest(token,'sha256'),'hex'),st.id,expires);
  return jsonb_build_object('session_token',token,'expires_at',expires,'data',student_login(st.name,st.seat,token));
end; $$;

create or replace function student_end_session(p_token text)
returns void language sql security definer set search_path=public as $$
  delete from student_sessions where token_hash=encode(extensions.digest(p_token,'sha256'),'hex');
$$;

create or replace function student_login(p_name text,p_seat int,p_pin text)
returns json language plpgsql security definer set search_path=public as $$
declare sid uuid; cid uuid; today date:=(now() at time zone 'Asia/Taipei')::date;
begin
  sid:=_auth_student(p_name,p_seat,p_pin);
  if sid is null then raise exception 'INVALID_LOGIN'; end if;
  select class_id into cid from students where id=sid;
  return json_build_object(
    'student',(select row_to_json(s) from (select id,class_id,seat,name,coins from students where id=sid) s),
    'pets',(select coalesce(json_agg(p),'[]') from (select * from pets where student_id=sid order by created_at) p),
    'inventory',(select coalesce(json_agg(i),'[]') from (select item_type,qty from inventory where student_id=sid) i),
    'tasks',(select coalesce(json_agg(t),'[]') from (select * from tasks t where class_id=cid and
      (status='open' or exists(select 1 from task_reports r where r.task_id=t.id and r.student_id=sid)) order by created_at desc) t),
    'announcements',(select coalesce(json_agg(a),'[]') from (select * from announcements where class_id=cid and status='published'
      and (starts_on is null or starts_on<=today) and (ends_on is null or ends_on>=today)
      and (kind='board' or content_date=today) order by pinned desc,created_at desc) a),
    'reports',(select coalesce(json_agg(r),'[]') from (select task_id,status,reward_granted from task_reports where student_id=sid) r),
    'quizzes',(select coalesce(json_agg(z),'[]') from (
      select q.id,q.title,q.reward,q.status,(select coalesce(json_agg(x),'[]') from (
        select id,body,options from quiz_questions where quiz_id=q.id order by idx) x) as questions
      from quizzes q where q.class_id=cid and q.approval='approved' and
        (q.status='open' or exists(select 1 from quiz_attempts a where a.quiz_id=q.id and a.student_id=sid)) order by q.created_at desc) z),
    'quiz_attempts',(select coalesce(json_agg(a),'[]') from (select quiz_id,correct_count,total,earned,claimed from quiz_attempts where student_id=sid) a),
    'fruits',(select coalesce(json_agg(f),'[]') from (select fruit,qty from fruit_holdings where student_id=sid and qty>0) f),
    'classmates',(select coalesce(json_agg(c),'[]') from (select st.id,st.seat,st.name,st.coins,
      (select row_to_json(rp) from (select species,rarity,level from pets where student_id=st.id and is_representative limit 1) rp) as rep
      from students st where st.class_id=cid and st.active order by st.seat) c)
  );
end; $$;

-- Reject duplicate/unknown answer IDs; joining duplicates must not inflate rewards.
create or replace function student_submit_quiz(p_name text,p_seat int,p_pin text,p_quiz_id uuid,p_answers jsonb)
returns json language plpgsql security definer set search_path=public as $$
declare sid uuid; cid uuid; v_reward int; v_title text; v_total int; v_correct int; v_earned int; v_review jsonb;
begin
  sid:=_auth_student(p_name,p_seat,p_pin);
  if sid is null then raise exception 'INVALID_LOGIN'; end if;
  select class_id into cid from students where id=sid;
  select reward,title into v_reward,v_title from quizzes where id=p_quiz_id and class_id=cid and status='open' and approval='approved' for share;
  if not found then raise exception 'QUIZ_NOT_FOUND'; end if;
  if exists(select 1 from quiz_attempts where quiz_id=p_quiz_id and student_id=sid) then return student_quiz_review(p_name,p_seat,p_pin,p_quiz_id); end if;
  select count(*) into v_total from quiz_questions where quiz_id=p_quiz_id;
  if v_total=0 then raise exception 'QUIZ_EMPTY'; end if;
  if jsonb_typeof(p_answers) is distinct from 'array' or jsonb_array_length(p_answers)<>v_total then raise exception 'INVALID_ANSWERS'; end if;
  if (select count(distinct a.q) from jsonb_to_recordset(p_answers) a(q uuid,a int))<>v_total
    or exists(select 1 from jsonb_to_recordset(p_answers) a(q uuid,a int) left join quiz_questions q on q.id=a.q and q.quiz_id=p_quiz_id
      where q.id is null or a.a is null or a.a<0 or a.a>=jsonb_array_length(q.options)) then raise exception 'INVALID_ANSWERS'; end if;
  select count(*) into v_correct from quiz_questions q join jsonb_to_recordset(p_answers) a(q uuid,a int) on a.q=q.id
    where q.quiz_id=p_quiz_id and a.a=q.correct;
  v_earned:=round(v_reward*v_correct::numeric/v_total);
  insert into quiz_attempts(quiz_id,student_id,class_id,student_label,answers,correct_count,total,earned,claimed)
  select p_quiz_id,sid,cid,name,p_answers,v_correct,v_total,v_earned,false from students where id=sid
  on conflict(quiz_id,student_id) do nothing;
  return student_quiz_review(p_name,p_seat,p_pin,p_quiz_id);
end; $$;

create or replace function student_claim_quiz(p_name text,p_seat int,p_pin text,p_quiz_id uuid)
returns json language plpgsql security definer set search_path=public as $$
declare sid uuid; cid uuid; rec quiz_attempts; title text;
begin
  sid:=_auth_student(p_name,p_seat,p_pin);
  if sid is null then raise exception 'INVALID_LOGIN'; end if;
  select * into rec from quiz_attempts where quiz_id=p_quiz_id and student_id=sid for update;
  if not found then raise exception 'NOT_CLAIMABLE'; end if;
  if rec.claimed then return json_build_object('ok',true,'earned',0,'already_claimed',true); end if;
  select class_id into cid from students where id=sid;
  select q.title into title from quizzes q where q.id=p_quiz_id;
  update students set coins=coins+rec.earned where id=sid;
  update quiz_attempts set claimed=true where id=rec.id;
  insert into point_ledger(class_id,student_id,student_label,delta,type,reason)
  select cid,sid,name,rec.earned,'quiz','答題任務：'||coalesce(title,'題組')||'（答對 '||rec.correct_count||'/'||rec.total||'）' from students where id=sid;
  return json_build_object('ok',true,'earned',rec.earned);
end; $$;

revoke all on function _hash_student_pin(),_auth_student(text,int,text) from public,anon,authenticated;
revoke all on function student_start_session(text,int,text,boolean),student_end_session(text) from public;
grant execute on function student_start_session(text,int,text,boolean),student_end_session(text),student_login(text,int,text),student_submit_quiz(text,int,text,uuid,jsonb),student_claim_quiz(text,int,text,uuid) to anon,authenticated;
commit;
-- END GENERATED TEACHER WORKFLOW

-- BEGIN GENERATED TEACHER PIN DISPLAY
-- Teacher-only PIN display; existing hashes/PINs/sessions/game data stay unchanged.
-- No recovery attempt or rotation of legacy PINs. A successful original-PIN login
-- captures the missing display copy. Never print decrypted records during release.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';

do $$ begin
  if to_regclass('vault.decrypted_secrets') is null then raise exception 'VAULT_REQUIRED'; end if;
  if has_table_privilege('anon','vault.decrypted_secrets','select')
    or has_table_privilege('authenticated','vault.decrypted_secrets','select')
  then raise exception 'VAULT_ACCESS_MUST_BE_RESTRICTED'; end if;
  if not exists(select 1 from vault.secrets where name='classroom_student_pin_v1') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),
      'classroom_student_pin_v1','Classroom teacher-only student PIN display encryption');
  end if;
end; $$;

create table if not exists public.student_pin_records (
  student_id uuid primary key references public.students(id) on delete cascade deferrable initially deferred,
  encrypted_pin bytea not null,
  captured_at timestamptz not null default now()
);
alter table public.student_pin_records enable row level security;
revoke all on public.student_pin_records from public,anon,authenticated;

create or replace function public._save_student_display_pin(p_student_id uuid,p_pin text)
returns void language plpgsql security definer set search_path=public as $$
declare cipher_key text;
begin
  if p_pin is null or p_pin !~ '^[0-9]{4,8}$' then raise exception 'PIN_MUST_BE_4_TO_8_DIGITS'; end if;
  select decrypted_secret into strict cipher_key from vault.decrypted_secrets where name='classroom_student_pin_v1';
  insert into public.student_pin_records(student_id,encrypted_pin)
    values(p_student_id,extensions.pgp_sym_encrypt(p_pin,cipher_key,'cipher-algo=aes256'))
    on conflict(student_id) do update set encrypted_pin=excluded.encrypted_pin,captured_at=now();
end; $$;
revoke all on function public._save_student_display_pin(uuid,text) from public,anon,authenticated;

create or replace function public._hash_student_pin()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  -- teacher-pin-recovery-v1: capture before hashing; no plaintext in students.
  if tg_op='INSERT' or new.pin is distinct from old.pin then
    if new.pin !~ '^[0-9]{4,8}$' then raise exception 'PIN_MUST_BE_4_TO_8_DIGITS'; end if;
    perform public._save_student_display_pin(new.id,new.pin);
    new.pin:=extensions.crypt(new.pin,extensions.gen_salt('bf',10));
    if tg_op='UPDATE' then
      delete from student_sessions where student_id=old.id;
      delete from student_login_attempts where student_id=old.id;
    end if;
  end if;
  if tg_op='UPDATE' and not new.active then delete from student_sessions where student_id=old.id; end if;
  return new;
end; $$;
revoke all on function public._hash_student_pin() from public,anon,authenticated;

create or replace function public.student_start_session(p_class_code text,p_seat int,p_pin text,p_remember boolean default false)
returns jsonb language plpgsql security definer set search_path=public as $$
declare st students; attempt student_login_attempts; token text; expires timestamptz;
begin
  if length(coalesce(p_class_code,''))<>8 or coalesce(p_seat,0) not between 1 and 999 or p_pin is null or p_pin !~ '^[0-9]{4,8}$' then
    return jsonb_build_object('error','INVALID_LOGIN');
  end if;
  select s.* into st from students s join classes c on c.id=s.class_id
  where c.login_code=upper(trim(p_class_code)) and s.seat=p_seat and s.active and c.archived_at is null for update of s;
  if not found then return jsonb_build_object('error','INVALID_LOGIN'); end if;
  perform pg_advisory_xact_lock(hashtextextended(st.id::text,37));
  insert into student_login_attempts(student_id) values(st.id) on conflict do nothing;
  select * into attempt from student_login_attempts where student_id=st.id for update;
  if attempt.window_start<now()-interval '15 minutes' then
    update student_login_attempts set attempts=0,window_start=now() where student_id=st.id;
    attempt.attempts:=0;
  end if;
  if attempt.attempts>=6 then return jsonb_build_object('error','LOGIN_RATE_LIMITED'); end if;
  if st.pin<>extensions.crypt(p_pin,st.pin) then
    update student_login_attempts set attempts=attempts+1 where student_id=st.id;
    return jsonb_build_object('error','INVALID_LOGIN');
  end if;
  -- teacher-pin-recovery-v1: only after verification, never guess a legacy PIN.
  if not exists(select 1 from public.student_pin_records where student_id=st.id) then
    perform public._save_student_display_pin(st.id,p_pin);
  end if;
  delete from student_login_attempts where student_id=st.id;
  delete from student_sessions where student_id=st.id and expires_at<=now();
  token:=encode(extensions.gen_random_bytes(32),'hex');
  expires:=now()+case when p_remember then interval '30 days' else interval '8 hours' end;
  insert into student_sessions(token_hash,student_id,expires_at)
    values(encode(extensions.digest(token,'sha256'),'hex'),st.id,expires);
  return jsonb_build_object('session_token',token,'expires_at',expires,'data',student_login(st.name,st.seat,token));
end; $$;
revoke all on function public.student_start_session(text,int,text,boolean) from public;
grant execute on function public.student_start_session(text,int,text,boolean) to anon,authenticated;

create or replace function public.teacher_student_pins(p_class_id uuid)
returns table(student_id uuid,pin text) language plpgsql security definer set search_path=public as $$
declare cipher_key text;
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN'; end if;
  if not exists(select 1 from public.classes c where c.id=p_class_id and c.teacher_id=auth.uid())
  then raise exception 'NOT_TEACHER'; end if;
  perform set_config('response.headers','[{"Cache-Control":"no-store, private"}]',true);
  select decrypted_secret into strict cipher_key from vault.decrypted_secrets where name='classroom_student_pin_v1';
  return query select s.id,case when r.student_id is null then null
    else extensions.pgp_sym_decrypt(r.encrypted_pin,cipher_key) end
    from public.students s left join public.student_pin_records r on r.student_id=s.id
    where s.class_id=p_class_id order by s.seat;
end; $$;
revoke all on function public.teacher_student_pins(uuid) from public,anon,authenticated;
grant execute on function public.teacher_student_pins(uuid) to authenticated;
comment on function public.teacher_student_pins(uuid) is 'Class owner only. Sensitive response: never cache, log or send to analytics.';
commit;
-- END GENERATED TEACHER PIN DISPLAY

-- BEGIN GENERATED TEACHER POINTS CAP
-- Quick teacher bonus: 1..20 per student per request. Existing balances/ledger stay intact.
-- Based on the verified live Patch 36 body; do not replay older workflow migrations.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';

create or replace function public.teacher_add_points_v2(p_class_id uuid,p_student_ids uuid[],p_delta int,p_reason text,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare ids uuid[]; prior jsonb; v_result jsonb; st record;
begin
  perform _assert_class_owner(p_class_id);
  select array_agg(distinct x order by x) into ids from unnest(p_student_ids) x;
  if coalesce(cardinality(ids),0) not between 1 and 200 or p_delta is null or p_delta not between 1 and 20
     or length(coalesce(p_reason,''))>300 then raise exception 'INVALID_POINTS'; end if;
  prior:=_teacher_operation(p_request_id,p_class_id,'points',jsonb_build_object('ids',ids,'delta',p_delta,'reason',coalesce(p_reason,'')));
  if prior is not null then return prior; end if;
  if (select count(*) from students where id=any(ids) and class_id=p_class_id and active)<>cardinality(ids) then
    raise exception 'STUDENT_CLASS_MISMATCH';
  end if;
  for st in select id,name from students where id=any(ids) order by id for update loop
    update students set coins=coins+p_delta where id=st.id;
    insert into point_ledger(class_id,student_id,student_label,delta,type,reason,operation_id,actor_id)
    values(p_class_id,st.id,st.name,p_delta,'bonus',coalesce(nullif(trim(p_reason),''),'加分'),p_request_id,auth.uid());
  end loop;
  v_result:=jsonb_build_object('ok',true,'count',cardinality(ids),'operation_id',p_request_id);
  update teacher_operations o set result=v_result where o.id=p_request_id;
  return v_result;
end; $$;
revoke all on function public.teacher_add_points_v2(uuid,uuid[],int,text,uuid) from public,anon;
grant execute on function public.teacher_add_points_v2(uuid,uuid[],int,text,uuid) to authenticated;
commit;
-- END GENERATED TEACHER POINTS CAP

-- BEGIN LINE FEATURES PATCH42
-- Patch42: server-only LINE keyword replies, verified identity, broadcast and webhook leases.
-- Additive: does not move/read/write credentials or replace any student/teacher RPC.
-- Verify production fingerprints first. This file does not send LINE messages.
begin;

do $guard$
declare r record;
begin
  for r in select c.oid,c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname in
    ('line_keyword_sets','line_keyword_replies','line_bot_identities','line_broadcast_jobs','line_broadcast_requests','line_webhook_events')
  loop
    if coalesce(obj_description(r.oid,'pg_class'),'')<>'line_features_patch42' then
      raise exception 'LINE_PATCH42_EXISTING_TABLE_REQUIRES_REVIEW: %',r.relname;
    end if;
  end loop;
  for r in select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in
    ('line_save_keyword_replies','line_verify_bot_identity','line_enqueue_broadcast_job',
     'line_claim_broadcast_job','line_finish_broadcast_job','line_find_broadcast_job','line_resolve_broadcast_job','line_claim_webhook_event','line_finish_webhook_event')
  loop
    if position('line_features_patch42' in pg_get_functiondef(r.oid))=0 then
      raise exception 'LINE_PATCH42_EXISTING_FUNCTION_REQUIRES_REVIEW: %', r.proname;
    end if;
  end loop;
end $guard$;

create table if not exists public.line_keyword_sets (
  class_id uuid primary key references public.classes on delete cascade,
  revision bigint not null default 0 check(revision>=0),
  updated_at timestamptz not null default now()
);
create table if not exists public.line_keyword_replies (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes on delete cascade,
  keyword text not null check(char_length(keyword) between 1 and 40),
  normalized_keyword text not null check(char_length(normalized_keyword) between 1 and 160),
  reply_text text not null check(char_length(reply_text) between 1 and 4900),
  is_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(class_id,normalized_keyword)
);
create table if not exists public.line_bot_identities (
  class_id uuid primary key references public.classes on delete cascade,
  bot_user_id text not null unique check(bot_user_id ~ '^U[0-9a-f]{32}$'),
  verified_at timestamptz not null default now()
);
create table if not exists public.line_broadcast_jobs (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes on delete cascade,
  created_by uuid not null,
  bot_user_id text not null check(bot_user_id ~ '^U[0-9a-f]{32}$'),
  idempotency_key uuid not null,
  content_fingerprint text not null check(content_fingerprint ~ '^[0-9a-f]{64}$'),
  line_retry_key uuid not null unique,
  message_text text not null check(char_length(message_text) between 1 and 5000),
  notification_disabled boolean not null default false,
  status text not null default 'queued' check(status in ('queued','sending','accepted','retryable','failed','unknown','expired','resolved')),
  attempt_count integer not null default 0 check(attempt_count>=0),
  lease_token uuid,
  lease_until timestamptz,
  retry_key_expires_at timestamptz not null default (now()+interval '23 hours'),
  quota_limit integer check(quota_limit is null or quota_limit>=0),
  quota_usage_before integer check(quota_usage_before is null or quota_usage_before>=0),
  quota_remaining_before integer check(quota_remaining_before is null or quota_remaining_before>=0),
  estimated_recipient_count integer check(estimated_recipient_count is null or estimated_recipient_count>=0),
  line_request_id text,
  accepted_request_id text,
  last_http_status integer,
  last_error text,
  accepted_at timestamptz,
  resolved_by uuid,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(class_id,idempotency_key)
);
alter table public.line_broadcast_jobs add column if not exists resolved_by uuid;
alter table public.line_broadcast_jobs add column if not exists resolved_at timestamptz;
alter table public.line_broadcast_jobs drop constraint if exists line_broadcast_jobs_status_check;
alter table public.line_broadcast_jobs add constraint line_broadcast_jobs_status_check
  check(status in ('queued','sending','accepted','retryable','failed','unknown','expired','resolved'));
create index if not exists idx_line_broadcast_jobs_history on public.line_broadcast_jobs(class_id,created_at desc);
-- Unknown outcomes keep the lock even after the retry window. Never infer delivery from a timeout.
create unique index if not exists one_active_line_broadcast_per_class on public.line_broadcast_jobs(class_id)
  where status in ('queued','sending','retryable','unknown');
create unique index if not exists one_active_line_broadcast_per_bot on public.line_broadcast_jobs(bot_user_id)
  where status in ('queued','sending','retryable','unknown');
create unique index if not exists line_broadcast_job_class_identity on public.line_broadcast_jobs(id,class_id);

-- Every submitted request key survives content deduplication and response loss permanently.
create table if not exists public.line_broadcast_requests (
  class_id uuid not null references public.classes on delete cascade,
  idempotency_key uuid not null,
  job_id uuid not null,
  created_at timestamptz not null default now(),
  primary key(class_id,idempotency_key),
  foreign key(job_id,class_id) references public.line_broadcast_jobs(id,class_id) on delete cascade
);
insert into public.line_broadcast_requests(class_id,idempotency_key,job_id)
  select class_id,idempotency_key,id from public.line_broadcast_jobs on conflict do nothing;

create table if not exists public.line_webhook_events (
  class_id uuid not null references public.classes on delete cascade,
  webhook_event_id text not null check(char_length(webhook_event_id) between 1 and 256),
  lease_token uuid,
  lease_until timestamptz,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  primary key(class_id,webhook_event_id)
);

comment on table public.line_keyword_sets is 'line_features_patch42';
comment on table public.line_keyword_replies is 'line_features_patch42';
comment on table public.line_bot_identities is 'line_features_patch42';
comment on table public.line_broadcast_jobs is 'line_features_patch42';
comment on table public.line_broadcast_requests is 'line_features_patch42';
comment on table public.line_webhook_events is 'line_features_patch42';

alter table public.line_keyword_sets enable row level security;
alter table public.line_keyword_replies enable row level security;
alter table public.line_bot_identities enable row level security;
alter table public.line_broadcast_jobs enable row level security;
alter table public.line_broadcast_requests enable row level security;
alter table public.line_webhook_events enable row level security;
revoke all on table public.line_keyword_sets,public.line_keyword_replies,public.line_bot_identities,
  public.line_broadcast_jobs,public.line_broadcast_requests,public.line_webhook_events from public,anon,authenticated;
grant select,insert,update,delete on table public.line_keyword_sets,public.line_keyword_replies,public.line_bot_identities,
  public.line_broadcast_jobs,public.line_broadcast_requests,public.line_webhook_events to service_role;

create or replace function public.line_save_keyword_replies(p_class_id uuid,p_expected_revision bigint,p_replies jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
-- line_features_patch42
declare v_revision bigint;
begin
  if not exists(select 1 from classes where id=p_class_id and archived_at is null) then
    return jsonb_build_object('ok',false,'code','LINE_CLASS_UNAVAILABLE');
  end if;
  if p_expected_revision is null or p_expected_revision<0 or p_replies is null or jsonb_typeof(p_replies)<>'array' then
    return jsonb_build_object('ok',false,'code','LINE_KEYWORD_INVALID');
  end if;
  if jsonb_array_length(p_replies)>20 or exists(
    select 1 from jsonb_array_elements(p_replies) r where jsonb_typeof(r)<>'object'
      or jsonb_typeof(r->'keyword') is distinct from 'string'
      or jsonb_typeof(r->'normalized_keyword') is distinct from 'string'
      or jsonb_typeof(r->'reply_text') is distinct from 'string'
      or (r ? 'is_enabled' and jsonb_typeof(r->'is_enabled')<>'boolean')
      or char_length(btrim(r->>'keyword')) not between 1 and 40
      or char_length(btrim(r->>'normalized_keyword')) not between 1 and 160
      or char_length(btrim(r->>'reply_text')) not between 1 and 4900
      or r->>'normalized_keyword'<>btrim(r->>'normalized_keyword')
      or r->>'normalized_keyword' ~ '(公告|布告欄)'
      or r->>'normalized_keyword' in ('今日聯絡簿','聯絡簿','說明','help')
  ) or (select count(*)<>count(distinct r->>'normalized_keyword') from jsonb_array_elements(p_replies) r) then
    return jsonb_build_object('ok',false,'code','LINE_KEYWORD_INVALID');
  end if;
  insert into line_keyword_sets(class_id) values(p_class_id) on conflict do nothing;
  select revision into v_revision from line_keyword_sets where class_id=p_class_id for update;
  if v_revision<>p_expected_revision then
    return jsonb_build_object('ok',false,'code','LINE_KEYWORD_CONFLICT','revision',v_revision);
  end if;
  -- Replace the set atomically; IDs are server generated and cannot move across classes.
  delete from line_keyword_replies where class_id=p_class_id;
  insert into line_keyword_replies(class_id,keyword,normalized_keyword,reply_text,is_enabled)
    select p_class_id,btrim(r->>'keyword'),r->>'normalized_keyword',btrim(r->>'reply_text'),coalesce((r->>'is_enabled')::boolean,true)
    from jsonb_array_elements(p_replies) r;
  update line_keyword_sets set revision=revision+1,updated_at=now() where class_id=p_class_id returning revision into v_revision;
  return jsonb_build_object('ok',true,'revision',v_revision);
end $$;

create or replace function public.line_verify_bot_identity(p_class_id uuid,p_bot_user_id text)
returns jsonb language plpgsql security definer set search_path=public as $$
-- line_features_patch42
declare v_bot text;
begin
  if coalesce(p_bot_user_id,'') !~ '^U[0-9a-f]{32}$' then
    return jsonb_build_object('ok',false,'code','LINE_IDENTITY_INVALID');
  end if;
  perform pg_advisory_xact_lock(hashtext('line-class:'||p_class_id::text));
  if not exists(select 1 from classes where id=p_class_id and archived_at is null)
    or not exists(select 1 from line_channels where class_id=p_class_id) then
    return jsonb_build_object('ok',false,'code','LINE_CLASS_UNAVAILABLE');
  end if;
  select bot_user_id into v_bot from line_bot_identities where class_id=p_class_id;
  if v_bot is distinct from p_bot_user_id and exists(select 1 from line_broadcast_jobs where class_id=p_class_id and status in ('queued','sending','retryable','unknown')) then
    return jsonb_build_object('ok',false,'code','LINE_BROADCAST_IN_PROGRESS');
  end if;
  insert into line_bot_identities(class_id,bot_user_id) values(p_class_id,p_bot_user_id)
    on conflict(class_id) do update set bot_user_id=excluded.bot_user_id,verified_at=now();
  return jsonb_build_object('ok',true);
exception when unique_violation then
  return jsonb_build_object('ok',false,'code','LINE_BOT_ALREADY_LINKED');
end $$;

create or replace function public.line_find_broadcast_job(p_class_id uuid,p_idempotency_key uuid)
returns jsonb language sql stable security definer set search_path=public as $$
-- line_features_patch42
  select to_jsonb(j) from public.line_broadcast_requests r
    join public.line_broadcast_jobs j on j.id=r.job_id and j.class_id=r.class_id
    where r.class_id=p_class_id and r.idempotency_key=p_idempotency_key;
$$;

create or replace function public.line_enqueue_broadcast_job(
  p_class_id uuid,p_created_by uuid,p_bot_user_id text,p_idempotency_key uuid,p_content_fingerprint text,
  p_message_text text,p_notification_disabled boolean,p_quota_limit integer,p_quota_usage_before integer,
  p_quota_remaining_before integer,p_estimated_recipient_count integer
) returns jsonb language plpgsql security definer set search_path=public as $$
-- line_features_patch42
declare v_job line_broadcast_jobs%rowtype;
begin
  if p_created_by is null or p_idempotency_key is null or coalesce(p_bot_user_id,'') !~ '^U[0-9a-f]{32}$'
    or coalesce(p_content_fingerprint,'') !~ '^[0-9a-f]{64}$' then raise exception 'LINE_BROADCAST_INVALID_REQUEST'; end if;
  if char_length(btrim(coalesce(p_message_text,''))) not between 1 and 5000 then raise exception 'LINE_BROADCAST_INVALID_TEXT'; end if;
  perform pg_advisory_xact_lock(hashtext('line-class:'||p_class_id::text));
  if not exists(select 1 from classes where id=p_class_id and teacher_id=p_created_by and archived_at is null) then
    return jsonb_build_object('ok',false,'code','LINE_NOT_OWNER');
  end if;
  if not exists(select 1 from line_bot_identities where class_id=p_class_id and bot_user_id=p_bot_user_id) then
    return jsonb_build_object('ok',false,'code','LINE_IDENTITY_MISMATCH');
  end if;
  -- A timed-out attempt may have been accepted. Preserve that uncertainty indefinitely.
  update line_broadcast_jobs set status=case when attempt_count=0 then 'expired' else 'unknown' end,
    lease_token=null,lease_until=null,updated_at=now()
    where class_id=p_class_id and status in ('queued','sending','retryable') and retry_key_expires_at<=now()
      and (lease_until is null or lease_until<=now());
  select j.* into v_job from line_broadcast_requests r join line_broadcast_jobs j on j.id=r.job_id and j.class_id=r.class_id
    where r.class_id=p_class_id and r.idempotency_key=p_idempotency_key;
  if found then
    if v_job.bot_user_id<>p_bot_user_id or v_job.content_fingerprint<>p_content_fingerprint
      or v_job.message_text<>btrim(p_message_text) or v_job.notification_disabled<>coalesce(p_notification_disabled,false) then
      return jsonb_build_object('ok',false,'code','LINE_IDEMPOTENCY_CONFLICT');
    end if;
    return jsonb_build_object('ok',true,'jobId',v_job.id,'status',v_job.status);
  end if;
  select * into v_job from line_broadcast_jobs where class_id=p_class_id and bot_user_id=p_bot_user_id
    and content_fingerprint=p_content_fingerprint and message_text=btrim(p_message_text)
    and notification_disabled=coalesce(p_notification_disabled,false) and created_at>now()-interval '10 minutes'
    and status in ('queued','sending','retryable','unknown','accepted') order by created_at desc limit 1;
  if found then
    insert into line_broadcast_requests(class_id,idempotency_key,job_id) values(p_class_id,p_idempotency_key,v_job.id);
    return jsonb_build_object('ok',true,'jobId',v_job.id,'status',v_job.status,'deduplicated',true);
  end if;
  select * into v_job from line_broadcast_jobs where (class_id=p_class_id or bot_user_id=p_bot_user_id)
    and status in ('queued','sending','retryable','unknown') limit 1;
  if found then return jsonb_build_object('ok',false,'code','LINE_BROADCAST_IN_PROGRESS','jobId',v_job.id,'status',v_job.status); end if;
  insert into line_broadcast_jobs(class_id,created_by,bot_user_id,idempotency_key,content_fingerprint,line_retry_key,
    message_text,notification_disabled,quota_limit,quota_usage_before,quota_remaining_before,estimated_recipient_count)
    values(p_class_id,p_created_by,p_bot_user_id,p_idempotency_key,p_content_fingerprint,gen_random_uuid(),
      btrim(p_message_text),coalesce(p_notification_disabled,false),p_quota_limit,p_quota_usage_before,p_quota_remaining_before,p_estimated_recipient_count)
    returning * into v_job;
  insert into line_broadcast_requests(class_id,idempotency_key,job_id) values(p_class_id,p_idempotency_key,v_job.id);
  return jsonb_build_object('ok',true,'jobId',v_job.id,'status',v_job.status);
end $$;

create or replace function public.line_claim_broadcast_job(p_job_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
-- line_features_patch42
declare v_job line_broadcast_jobs%rowtype; v_lease uuid;
begin
  select * into v_job from line_broadcast_jobs where id=p_job_id for update;
  if not found then return jsonb_build_object('ok',false,'action','terminal','status','missing'); end if;
  if v_job.status='accepted' then return jsonb_build_object('ok',true,'action','accepted','jobId',v_job.id,'status','accepted'); end if;
  if v_job.status in ('failed','unknown','expired','resolved') then return jsonb_build_object('ok',false,'action','terminal','jobId',v_job.id,'status',v_job.status); end if;
  -- A sender may cross the retry deadline while its HTTP request is still running.
  -- Keep its lease authoritative until it finishes or expires; never permit early manual closure.
  if v_job.lease_until>now() then
    return jsonb_build_object('ok',false,'action','busy','jobId',v_job.id,'status',v_job.status);
  end if;
  if v_job.retry_key_expires_at<=now() then
    update line_broadcast_jobs set status=case when attempt_count=0 then 'expired' else 'unknown' end,
      lease_token=null,lease_until=null,updated_at=now() where id=v_job.id returning * into v_job;
    return jsonb_build_object('ok',false,'action','expired','jobId',v_job.id,'status',v_job.status);
  end if;
  if not exists(select 1 from classes where id=v_job.class_id and teacher_id=v_job.created_by and archived_at is null)
    or not exists(select 1 from line_bot_identities where class_id=v_job.class_id and bot_user_id=v_job.bot_user_id) then
    return jsonb_build_object('ok',false,'action','terminal','jobId',v_job.id,'status',v_job.status,'code','LINE_IDENTITY_MISMATCH');
  end if;
  v_lease:=gen_random_uuid();
  update line_broadcast_jobs set status='sending',attempt_count=attempt_count+1,lease_token=v_lease,
    lease_until=now()+interval '75 seconds',updated_at=now() where id=v_job.id;
  return jsonb_build_object('ok',true,'action','claimed','jobId',v_job.id,'botUserId',v_job.bot_user_id,
    'messageText',v_job.message_text,'notificationDisabled',v_job.notification_disabled,'lineRetryKey',v_job.line_retry_key,
    'leaseToken',v_lease,'retryKeyExpiresAt',v_job.retry_key_expires_at,'attemptCount',v_job.attempt_count+1);
end $$;

create or replace function public.line_finish_broadcast_job(p_job_id uuid,p_lease_token uuid,p_status text,
  p_line_request_id text,p_accepted_request_id text,p_last_http_status integer,p_last_error text)
returns jsonb language plpgsql security definer set search_path=public as $$
-- line_features_patch42
declare v_count integer;
begin
  if p_status is null or p_status not in ('accepted','retryable','failed','unknown') then raise exception 'LINE_BROADCAST_INVALID_STATUS'; end if;
  update line_broadcast_jobs set status=case when p_status='retryable' and retry_key_expires_at<=now() then 'unknown' else p_status end,
    lease_token=null,lease_until=null,line_request_id=coalesce(left(p_line_request_id,256),line_request_id),
    accepted_request_id=coalesce(left(p_accepted_request_id,256),accepted_request_id),last_http_status=p_last_http_status,
    last_error=left(p_last_error,500),accepted_at=case when p_status='accepted' then coalesce(accepted_at,now()) else accepted_at end,updated_at=now()
    where id=p_job_id and lease_token=p_lease_token and status='sending';
  get diagnostics v_count=row_count;
  return jsonb_build_object('ok',v_count=1);
end $$;

create or replace function public.line_resolve_broadcast_job(p_class_id uuid,p_actor_id uuid,p_job_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
-- line_features_patch42
declare v_job line_broadcast_jobs%rowtype;
begin
  perform pg_advisory_xact_lock(hashtext('line-class:'||p_class_id::text));
  if not exists(select 1 from classes where id=p_class_id and teacher_id=p_actor_id and archived_at is null) then
    return jsonb_build_object('ok',false,'code','LINE_NOT_OWNER');
  end if;
  select * into v_job from line_broadcast_jobs where id=p_job_id and class_id=p_class_id for update;
  if not found then return jsonb_build_object('ok',false,'code','LINE_BROADCAST_NOT_FOUND'); end if;
  if v_job.status='resolved' then return jsonb_build_object('ok',true,'status','resolved'); end if;
  -- A live sender must finish or lose its lease before a human can close the record.
  if v_job.lease_until>now() then return jsonb_build_object('ok',false,'code','LINE_BROADCAST_IN_PROGRESS','status',v_job.status); end if;
  if v_job.status not in ('unknown','expired') and not
    (v_job.status in ('queued','sending','retryable') and v_job.retry_key_expires_at<=now()) then
    return jsonb_build_object('ok',false,'code','LINE_BROADCAST_NOT_RESOLVABLE','status',v_job.status);
  end if;
  -- This acknowledges manual review only. It does NOT assert delivery or LINE acceptance.
  update line_broadcast_jobs set status='resolved',resolved_by=p_actor_id,resolved_at=now(),
    lease_token=null,lease_until=null,updated_at=now() where id=p_job_id;
  return jsonb_build_object('ok',true,'status','resolved');
end $$;

create or replace function public.line_claim_webhook_event(p_class_id uuid,p_event_id text)
returns jsonb language plpgsql security definer set search_path=public as $$
-- line_features_patch42
declare v_event line_webhook_events%rowtype; v_lease uuid;
begin
  if char_length(coalesce(p_event_id,'')) not between 1 and 256 then return jsonb_build_object('ok',false,'code','LINE_EVENT_INVALID'); end if;
  insert into line_webhook_events(class_id,webhook_event_id) values(p_class_id,p_event_id) on conflict do nothing;
  select * into v_event from line_webhook_events where class_id=p_class_id and webhook_event_id=p_event_id for update;
  if v_event.processed_at is not null then return jsonb_build_object('ok',false,'code','LINE_EVENT_PROCESSED'); end if;
  if v_event.lease_until>now() then return jsonb_build_object('ok',false,'code','LINE_EVENT_BUSY'); end if;
  v_lease:=gen_random_uuid();
  update line_webhook_events set lease_token=v_lease,lease_until=now()+interval '90 seconds'
    where class_id=p_class_id and webhook_event_id=p_event_id;
  return jsonb_build_object('ok',true,'leaseToken',v_lease);
end $$;

create or replace function public.line_finish_webhook_event(p_class_id uuid,p_event_id text,p_lease_token uuid,p_processed boolean)
returns jsonb language plpgsql security definer set search_path=public as $$
-- line_features_patch42
declare v_count integer;
begin
  update line_webhook_events set processed_at=case when p_processed then now() else null end,
    lease_token=null,lease_until=case when p_processed then null else now()+interval '5 seconds' end
    where class_id=p_class_id and webhook_event_id=p_event_id and lease_token=p_lease_token and processed_at is null;
  get diagnostics v_count=row_count;
  return jsonb_build_object('ok',v_count=1);
end $$;

revoke all on function public.line_save_keyword_replies(uuid,bigint,jsonb),public.line_verify_bot_identity(uuid,text),public.line_find_broadcast_job(uuid,uuid),public.line_resolve_broadcast_job(uuid,uuid,uuid),
  public.line_enqueue_broadcast_job(uuid,uuid,text,uuid,text,text,boolean,integer,integer,integer,integer),
  public.line_claim_broadcast_job(uuid),public.line_finish_broadcast_job(uuid,uuid,text,text,text,integer,text),
  public.line_claim_webhook_event(uuid,text),public.line_finish_webhook_event(uuid,text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.line_save_keyword_replies(uuid,bigint,jsonb),public.line_verify_bot_identity(uuid,text),public.line_find_broadcast_job(uuid,uuid),public.line_resolve_broadcast_job(uuid,uuid,uuid),
  public.line_enqueue_broadcast_job(uuid,uuid,text,uuid,text,text,boolean,integer,integer,integer,integer),
  public.line_claim_broadcast_job(uuid),public.line_finish_broadcast_job(uuid,uuid,text,text,text,integer,text),
  public.line_claim_webhook_event(uuid,text),public.line_finish_webhook_event(uuid,text,uuid,boolean) to service_role;

commit;

-- END LINE FEATURES PATCH42

-- ---------- 發放版版本標記（上架檢查用：確認這份建置檔已經貼過） ----------
create or replace function public.mengban_kit_version()
returns text language sql stable as $$ select 'v1'::text $$;

grant execute on function public.mengban_kit_version() to anon, authenticated;
