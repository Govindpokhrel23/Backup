// ============================================================
// tests/paper-roster.test.mjs — 紙の順番とアンケートを合わせる道具のテスト
// ------------------------------------------------------------
// このファイルは、lib/paper-roster.js のテストのファイルです（2026年12月20日）。名前はテスト用だけ
// ============================================================

import test from "node:test";   // テストを書く道具
import assert from "node:assert/strict";   // 答えを確かめる道具
import { parsePaperList, paperPeople, matchPaperName } from "../js/lib/paper-roster.js";   // テストする関数

/** テスト用の店舗 */
const STORES = [{ id: "F", name: "安城福釜店", short: "福釜" }, { id: "A", name: "安城店", short: "安城" }, { id: "I", name: "安城今村店", short: "今村" }];   // 3店舗

test("紙の順番：店舗ごとに分ける・線の上は社員・同じ書き方は同じ人", () => {   // テスト：読む
  const text = "【今村】\n1. 社員テスト\n---\nテスト一\n\n# 安城店\n社員テスト\n---\nテスト二\nテスト一";   // はりつける文
  const { sections, error } = parsePaperList(text, STORES);   // 読む
  assert.equal(error, null);   // 読めた
  assert.deepEqual(sections.map((section) => section.storeId), ["I", "A"]);   // 今村 → 安城
  assert.deepEqual(sections[0].names, [{ label: "社員テスト", shain: true }, { label: "テスト一", shain: false }]);   // 線の上は社員・番号は外す
  const people = paperPeople(sections);   // まとめる
  assert.deepEqual(people.map((person) => [person.label, person.stores]), [["社員テスト", ["I", "A"]], ["テスト一", ["I", "A"]], ["テスト二", ["A"]]]);   // 2店舗に出る人は1人
});

test("紙の順番：店舗の行がないとエラー", () => {   // テスト：店舗なし
  assert.match(parsePaperList("テスト一", STORES).error, /店舗の行/);   // 理由
});

test("名前を合わせる：ぴったり・名字だけ・（）のはじめの文字（カタカナもOK）", () => {   // テスト：合わせる
  const people = [{ name: "加藤 さくら" }, { name: "加藤かおり" }, { name: "辻 太郎" }, { name: "ニモ" }, { name: "鈴木 ケン" }, { name: "鈴木 さとし" }];   // アンケートの人
  assert.equal(matchPaperName("辻", people), 2);   // 名字だけ（1人）
  assert.equal(matchPaperName("ニモ", people), 3);   // ぴったり
  assert.equal(matchPaperName("加藤(さ)", people), 0);   // さ
  assert.equal(matchPaperName("加藤（か）", people), 1);   // か（全角かっこ）
  assert.equal(matchPaperName("鈴木(け)", people), 4);   // カタカナの「ケン」も合う
  assert.equal(matchPaperName("加藤", people), -1);   // 2人いて分からない
  assert.equal(matchPaperName("村田", people), -1);   // いない
});
