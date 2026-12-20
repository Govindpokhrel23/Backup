// ============================================================
// tests/member-order.test.mjs — 人の並び順（店舗ごと）のテスト
// ------------------------------------------------------------
// このファイルは、lib/member-order.js（紙のシフト表と同じ順番に、店舗ごとに並べる決まり）のテストのファイルです（2026年12月20日）。
// 名前はテスト用の名前だけ
// ============================================================

import test from "node:test";   // テストを書く道具
import assert from "node:assert/strict";   // 答えを確かめる道具
import { sortMembers, leadingShain, orderAt, withOrder } from "../js/lib/member-order.js";   // テストする関数
import { paperRows } from "../js/components/paper-day.js";   // 紙の表の並べ方

/** テスト用の人（stores に店舗ごとの順番） */
const person = (name, loginId, kind, stores = [], rankHere = 1) => ({ name, loginId, kind, stores, rankHere });   // 1人を作る

test("店舗ごとの並び順：同じ人でも、店舗によって順番がちがう", () => {   // テスト：店舗ごと
  const a = person("テストA", "2001", "baito", [{ storeId: "F", rank: 1, order: 1 }, { storeId: "A", rank: 2, order: 3 }]);   // 福釜1番・安城3番
  const b = person("テストB", "2002", "baito", [{ storeId: "F", rank: 1, order: 2 }, { storeId: "A", rank: 2, order: 1 }]);   // 福釜2番・安城1番
  assert.deepEqual(sortMembers([b, a], "F").map((member) => member.name), ["テストA", "テストB"]);   // 福釜の順
  assert.deepEqual(sortMembers([a, b], "A").map((member) => member.name), ["テストB", "テストA"]);   // 安城の順
});

test("まだ決めていない人（新しい人）はいちばん下。だれも決めていなければ社員が上・ID の順", () => {   // テスト：まだ
  const list = sortMembers([person("新しい人", "2050", "baito"), person("テストB", "2002", "baito", [{ storeId: "F", rank: 1, order: 2 }]), person("テストA", "2010", "shain", [{ storeId: "F", rank: 1, order: 1 }])], "F");   // 並べる
  assert.deepEqual(list.map((member) => member.name), ["テストA", "テストB", "新しい人"]);   // 決めた順、新しい人は下
  assert.deepEqual(sortMembers([person("B", "2003", "baito"), person("S", "2009", "shain"), person("A", "2001", "baito")]).map((member) => member.name), ["S", "A", "B"]);   // 社員 → ID
});

test("紙の表：並び順がある応援の人も、その店の紙の場所に出る。太い線は上の社員のあと", () => {   // テスト：紙の表
  const shain = person("社員", "1001", "shain", [{ storeId: "A", rank: 2, order: 1 }], 2);   // ほかの店がメインの社員（安城の紙では1番）
  const helper = person("応援", "2005", "baito", [{ storeId: "A", rank: 2, order: 2 }], 2);   // 応援（安城の紙では2番）
  const own = person("安城の人", "2006", "baito", [{ storeId: "A", rank: 1 }], 1);   // 安城がメイン（順番まだ）
  const { rows, split } = paperRows([own, helper, shain], "A");   // 並べる
  assert.deepEqual(rows.map((member) => member.name), ["社員", "応援", "安城の人"]);   // 紙の順 → まだの人
  assert.equal(split, 1);   // 太い線は社員1人のあと
  assert.equal(leadingShain(rows), 1);   // 同じ
});

test("順番を入れる：行けない店舗なら足す・null で消す", () => {   // テスト：withOrder
  const stores = [{ storeId: "F", rank: 1 }];   // 福釜だけ
  const added = withOrder(stores, "A", 4);   // 安城の4番に
  assert.deepEqual(added, [{ storeId: "F", rank: 1 }, { storeId: "A", rank: 2, order: 4 }]);   // 安城を2nd で足した
  assert.equal(orderAt({ stores: withOrder(added, "A", null) }, "A"), null);   // 消せる
  assert.deepEqual(stores, [{ storeId: "F", rank: 1 }], "もとの一覧は変えない");   // もとはそのまま
});
