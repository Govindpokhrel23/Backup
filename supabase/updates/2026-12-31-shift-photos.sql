-- ============================================================
-- supabase/updates/2026-12-31-shift-photos.sql — シフトの写真（紙のシフト表の写真）
-- ------------------------------------------------------------
-- このファイルは、店長が紙で作ったシフトの写真をアプリにのせるための SQL のファイルです（2026年12月31日）。
-- ・写真の一覧（shift_photos）：どの店舗の・どの週の写真か
-- ・写真の置き場（Storage の shift-photos。外からは見えない）
-- ・見られるのは同じ会社の人だけ、のせる・消すのは店長だけ
-- ・2年たった写真は Cloudflare Worker が毎日自動で消す（workers/api/lib/photo-cleanup.js）
-- 使い方：Supabase → SQL Editor → 全部はりつけ → Run（何回動かしても大丈夫）
-- ============================================================

-- 写真の一覧
create table if not exists shift_photos (   -- シフトの写真の表
  id text primary key default gen_random_uuid()::text,   -- 写真のID
  company_id text not null references companies(id) on delete cascade,   -- 会社
  store_id text not null references stores(id) on delete cascade,   -- 店舗
  week_start date not null,   -- どの週（月曜日）
  path text not null unique,   -- 置き場の中の場所（会社ID/店舗ID/週/写真ID.jpg）
  created_at timestamptz not null default now(),   -- のせた時
  created_by text references members(id) on delete set null   -- のせた人
);
create index if not exists shift_photos_week on shift_photos (store_id, week_start);   -- 店舗と週で早く探す
alter table shift_photos enable row level security;   -- 表のルールを使う
drop policy if exists "shift_photos read" on shift_photos;   -- 前のルールを消す（何回動かしても大丈夫に）
create policy "shift_photos read" on shift_photos for select to authenticated using (company_id = my_company());   -- 見る：同じ会社の人
drop policy if exists "shift_photos add" on shift_photos;
create policy "shift_photos add" on shift_photos for insert to authenticated with check (i_am_manager() and company_id = my_company() and store_in_my_company(store_id));   -- のせる：店長だけ
drop policy if exists "shift_photos remove" on shift_photos;
create policy "shift_photos remove" on shift_photos for delete to authenticated using (i_am_manager() and company_id = my_company());   -- 消す：店長だけ
grant select, insert, delete on shift_photos to authenticated;   -- ログインした人が使える（ルールの中で）

-- 写真の置き場（外から見えない。1枚5MBまで・画像だけ）
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shift-photos', 'shift-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];
-- 置き場のルール：場所のはじめのフォルダ＝会社ID
drop policy if exists "shift-photos read" on storage.objects;
create policy "shift-photos read" on storage.objects for select to authenticated using (bucket_id = 'shift-photos' and (storage.foldername(name))[1] = my_company());   -- 見る：同じ会社の人
drop policy if exists "shift-photos add" on storage.objects;
create policy "shift-photos add" on storage.objects for insert to authenticated with check (bucket_id = 'shift-photos' and i_am_manager() and (storage.foldername(name))[1] = my_company());   -- のせる：店長だけ
drop policy if exists "shift-photos remove" on storage.objects;
create policy "shift-photos remove" on storage.objects for delete to authenticated using (bucket_id = 'shift-photos' and i_am_manager() and (storage.foldername(name))[1] = my_company());   -- 消す：店長だけ
