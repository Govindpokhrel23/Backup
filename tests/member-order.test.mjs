// ============================================================
// tests/member-order.test.mjs — 人の並び順のテスト
// ------------------------------------------------------------
// このファイルは、lib/member-order.js（紙のシフト表と同じ順番に並べる決まり）のテストのファイルです（2026年12月20日）。
// 名前はテスト用の名前だけ
// ============================================================

import test from "node:test";   // テストを書く道具
import assert from "node:assert/strict";   // 答えを確かめる道具
import { sortMembers, leadingShain } from "../js/lib/member-order.js";   // テストする関数

/** テスト用の人 */
const person = (name, loginId, kind, sortOrder = null) => ({ name, loginId, kind, sortOrder });   // 1人を作る

test("決めた並び順のとおり。まだ決めていない人（新しい人）はいちばん下", () => {   // テスト：並び順
  const list = sortMembers([   // 並べる
    person("新しい人", "2050", "baito"),   // 新しい人（順番なし）
    person("テストB", "2002", "baito", 2),   // 2番
    person("テストA", "2010", "shain", 1),   // 1番
    person("テストC", "2001", "baito", 3),   // 3番
  ]);
  assert.deepEqual(list.map((member) => member.name), ["テストA", "テストB", "テストC", "新しい人"]);   // 決めた順、新しい人は下
});

test("だれも決めていない時は、社員が上・あとは ID の順（登録した順）", () => {   // テスト：まだ決めていない
  const list = sortMembers([person("B", "2003", "baito"), person("S", "2009", "shain"), person("A", "2001", "baito")]);   // 並べる
  assert.deepEqual(list.map((member) => member.name), ["S", "A", "B"]);   // 社員 → ID の順
});

test("上から続く社員の人数（太い線の場所）", () => {   // テスト：太い線
  assert.equal(leadingShain(sortMembers([person("S1", "1", "shain", 1), person("S2", "2", "shain", 2), person("B", "3", "baito", 3)])), 2);   // 社員2人
  assert.equal(leadingShain([person("B", "3", "baito", 1), person("S", "1", "shain", 2)]), 0);   // 上がバイトなら0
});
