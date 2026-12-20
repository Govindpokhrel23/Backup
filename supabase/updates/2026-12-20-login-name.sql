-- ============================================================
-- supabase/updates/2026-12-20-login-name.sql — 自分で決めるログインの ID を入れる場所を足す
-- ------------------------------------------------------------
-- このファイルは、店員の表（members）に「自分で決めるログインの ID」（login_name）を足すための SQL のファイルです（2026年12月20日）。
-- はじめてパスワードを決める時に、半角の英数字で自分の ID も決める。店長の画面で見られる。
-- 使い方：Supabase → SQL Editor → この中身をはりつけ → Run（何回動かしても大丈夫）
-- ============================================================

alter table members add column if not exists login_name text;   -- 自分の ID（例 hanako22）
create unique index if not exists members_login_name_key on members (lower(login_name));   -- 同じ ID は1人だけ
