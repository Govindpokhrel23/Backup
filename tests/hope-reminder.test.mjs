// このファイルは、希望の出し忘れの通知（workers/api/lib/hope-reminder.js）を確かめるテストのファイルです（2027年1月1日）
import test from "node:test";   // テストの道具
import assert from "node:assert/strict";   // 確かめる道具
import { nextMonday, hopeReminderText, sendHopeReminders } from "../workers/api/lib/hope-reminder.js";   // 確かめるもの

test("来週の月曜日", () => {   // 今日より後のいちばん近い月曜日
  assert.equal(nextMonday("2027-01-02"), "2027-01-04");   // 土曜 → 次の月曜
  assert.equal(nextMonday("2027-01-04"), "2027-01-11");   // 月曜 → 次の週の月曜
});

test("文", () => {   // 今日／明日
  assert.match(hopeReminderText("2027-01-04", "2027-01-03", "2027-01-03"), /締切は今日（1\/3）の24時/);   // 今日
  assert.match(hopeReminderText("2027-01-04", "2027-01-03", "2027-01-02"), /締切は明日/);   // 明日
});

/** にせの Supabase（表ごとに返す行を決める） */
function fakeDb(rows) {   // にせの道具を作る関数
  const deleted = [];   // 消した宛先
  return { deleted, get: async (path) => rows[path.split("?")[0]] || [], del: async (path) => { deleted.push(path); } };   // 読む・消す
}

test("出していない人にだけ、締切の前の日に送る", async () => {   // 送る人を選ぶ
  const db = fakeDb({   // 表の中身
    members: [{ id: "a", main_store_id: "s1" }, { id: "b", main_store_id: "s1" }, { id: "c", main_store_id: "s2" }],   // スタッフ3人
    periods: [{ store_id: "s2", status: "closed", deadline: "2027-01-03T24:00" }],   // s2 は受付を止めた
    availabilities: [{ member_id: "b" }],   // b はもう出した
    push_subs: [{ member_id: "a", endpoint: "e1" }],   // a のスマホ
  });
  const sent = [];   // 送った中身
  const now = new Date("2027-01-02T09:00:00Z");   // 日本の 1/2 18時
  const result = await sendHopeReminders(db, async (sub, payload) => { sent.push(JSON.parse(payload)); return { ok: true, status: 201 }; }, now);   // 送る
  assert.equal(result.people, 1);   // a だけ
  assert.equal(sent.length, 1);   // 1通
  assert.match(sent[0].body, /1\/4〜/);   // 来週
  assert.equal(sent[0].url, "./#/kibou");   // 押すと希望の画面
});

test("締切の2日前は送らない", async () => {   // 日にちを確かめる
  const db = fakeDb({ members: [{ id: "a", main_store_id: "s1" }], push_subs: [{ member_id: "a", endpoint: "e1" }] });   // 1人
  const result = await sendHopeReminders(db, async () => ({ ok: true, status: 201 }), new Date("2027-01-01T09:00:00Z"));   // 日本の 1/1（締切 1/3 の2日前）
  assert.equal(result.people, 0);   // だれにも送らない
});
