// ============================================================
// tests/member-name.test.mjs — 名前の出し方（アプリはフルネーム、シフトは苗字）のテスト
// ------------------------------------------------------------
// このファイルは、lib/member-name.js のテストのファイルです（2026年12月20日）。名前はテスト用だけ
// ============================================================

import test from "node:test";   // テストを書く道具
import assert from "node:assert/strict";   // 答えを確かめる道具
import { shiftName, surname, fullName } from "../js/lib/member-name.js";   // テストする関数

test("シフトの名前：決めてあればニックネーム、なければ苗字", () => {   // テスト：シフトの名前
  assert.equal(shiftName({ name: "加藤 テスト子", shortName: "加藤(さ)" }), "加藤(さ)");   // ニックネーム
  assert.equal(shiftName({ name: "加藤 テスト子" }), "加藤");   // 苗字
  assert.equal(shiftName({ name: "加藤　テスト子" }), "加藤");   // 全角の空白
  assert.equal(shiftName({ name: "テスト" }), "テスト");   // 空白なしは全部
  assert.equal(surname(""), "");   // 空
});

test("フルネームの形：紙の苗字のあとに空白を入れる", () => {   // テスト：フルネーム
  assert.equal(fullName("加藤テスト子", "加藤(さ)"), "加藤 テスト子");   // 空白を入れる
  assert.equal(fullName("加藤　テスト子", "加藤"), "加藤 テスト子");   // 全角の空白は半角1つに
  assert.equal(fullName("テスト", "加藤"), "テスト");   // 苗字で始まらなければそのまま
  assert.equal(fullName("加藤", "加藤"), "加藤");   // 苗字だけならそのまま
});

// ------------------------------------------------------------
// あいているログインの ID（2026年12月21日）
// ------------------------------------------------------------
import { nextFreeUserId } from "../js/lib/user-id.js";   // テストする関数

test("新しい人の ID：その店舗の英字で、いちばん大きい番号の次・使われていれば飛ばす", () => {   // テスト：あいている ID
  assert.equal(nextFreeUserId("anjo", ["anjo01", "anjo19", "fuku30", null]), "anjo20");   // 一番大きい番号の次
  assert.equal(nextFreeUserId("ima", []), "ima01");   // だれもいなければ 01
  assert.equal(nextFreeUserId("fuku", ["fuku05", "fuku06"], 5), "fuku07");   // 5番からためして、使われていれば次
  assert.equal(nextFreeUserId("ANJO", ["Anjo02"]), "anjo03");   // 大文字・小文字は同じ
});
