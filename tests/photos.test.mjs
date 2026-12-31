// ============================================================
// tests/photos.test.mjs — シフトの写真（2年で消す）のテスト
// ------------------------------------------------------------
// このファイルは、workers/api/lib/photo-cleanup.js と、表 shift_photos のルールのテストのファイルです（2026年12月31日）。
// ============================================================

import test from "node:test";   // テストを書く道具
import assert from "node:assert/strict";   // 答えを確かめる道具
import { deleteOldPhotos, storageRemover, KEEP_DAYS } from "../workers/api/lib/photo-cleanup.js";   // テストする関数

test("2年（730日）より前の週の写真だけ消す：置き場と一覧の両方", async () => {   // テスト：古い写真を消す
  const asked = [];   // 頼まれたこと
  const db = {   // にせものの表
    get: async (path) => { asked.push(["get", path]); return [{ id: "a", path: "c1/s1/2024-12-23/a.jpg" }, { id: "b", path: "c1/s1/2024-12-23/b.jpg" }]; },   // 古い写真2枚
    del: async (path) => { asked.push(["del", path]); },   // 消す
  };
  const removed = [];   // 置き場から消したもの
  const result = await deleteOldPhotos(db, async (paths) => removed.push(...paths), new Date("2026-12-31T09:00:00Z"));   // 消す
  assert.equal(KEEP_DAYS, 730);   // 2年
  assert.equal(result.before, "2024-12-31");   // 2026-12-31 の 730日前 ＝ 2024-12-31 より前の週を消す
  assert.match(asked[0][1], /week_start=lt\.2024-12-31/);   // その日より前を探す
  assert.deepEqual(removed, ["c1/s1/2024-12-23/a.jpg", "c1/s1/2024-12-23/b.jpg"]);   // 置き場から消した
  assert.match(asked[1][1], /^shift_photos\?id=in\.\("a","b"\)$/);   // 一覧からも消した
  assert.equal(result.deleted, 2);   // 2枚
});

test("古い写真がなければ何もしない・表がまだなくても止まらない", async () => {   // テスト：なにもない
  const none = await deleteOldPhotos({ get: async () => [], del: async () => { throw new Error("呼ばれない"); } }, async () => { throw new Error("呼ばれない"); }, new Date());   // ない
  assert.equal(none.deleted, 0);   // 0枚
  const noTable = await deleteOldPhotos({ get: async () => { throw new Error("relation does not exist"); }, del: async () => {} }, async () => {}, new Date());   // 表がない
  assert.equal(noTable.deleted, 0);   // 止まらない
});

test("置き場から消す：Storage にまとめて消すお願いを送る", async () => {   // テスト：Storage
  const calls = [];   // 送ったお願い
  const remove = storageRemover({ SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_KEY: "sb_secret_test" }, async (url, init) => { calls.push({ url, init }); return new Response(null, { status: 200 }); });   // 道具
  await remove(["c1/a.jpg"]);   // 消す
  assert.equal(calls[0].url, "https://x.supabase.co/storage/v1/object/shift-photos");   // 置き場
  assert.equal(calls[0].init.method, "DELETE");   // 消す
  assert.deepEqual(JSON.parse(calls[0].init.body), { prefixes: ["c1/a.jpg"] });   // どれを
  assert.equal(calls[0].init.headers.Authorization, undefined);   // 新しい形の鍵は apikey だけ
});
