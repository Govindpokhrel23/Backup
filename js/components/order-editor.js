// ============================================================
// components/order-editor.js — 人の並び順を決める（紙のシフト表と同じ順番にする。店長）
// ------------------------------------------------------------
// このファイルは、「スタッフの登録・設定」で、店舗ごとの人の並び順を決める部品のファイルです（2026年12月20日）。
//
// 使い方：
//   ・下の「まだの人」を、紙のシフト表の上から順に押す → 上の「並び順」に1人ずつ足される
//   ・まちがえたら ↑ ↓ で動かす、× で「まだの人」にもどす
//   ・「保存」で決まる。希望の一覧・日ごとの表・印刷が、この順番になる
//   ・並び順に入れていない人（新しく入った人など）は、いつもいちばん下
// 並べ方の決まりは lib/member-order.js
// ============================================================

import { createElement, mount, toast } from "../lib/dom.js";   // 画面の部品の道具を読む
import { api } from "../api/index.js";   // データの窓口を読む
import { sortMembers, orderAt } from "../lib/member-order.js";   // 人の並び順の道具を読む

/**
 * 並び順を決める部品
 * @param {object} props
 * @param {string} props.storeId 店舗（並び順は店舗ごと）
 * @param {string} props.storeName 店舗の名前（見出しに出す）
 * @param {object[]} props.members この店舗で働ける人（メイン・応援。働いている人）
 * @param {() => void} props.onClose 閉じた時（一覧を読みなおす）
 * @returns {HTMLElement}
 */
export function orderEditor({ storeId, storeName, members, onClose }) {   // 並び順の部品を作る関数
  const box = createElement("section", { class: "card order-edit" });   // 入れ物
  // はじめ：もう順番がある人は「並び順」に、ない人は「まだの人」に
  const has = (member) => orderAt(member, storeId) !== null;   // この店舗の並び順があるか
  let placed = sortMembers(members.filter(has), storeId);   // 並び順に入っている人（上から）
  /** まだの人の並べ方：この店がメインの人が先、応援の人はあと */
  const waitSort = (list) => [...sortMembers(list.filter((member) => (member.rankHere ?? 1) === 1)), ...sortMembers(list.filter((member) => (member.rankHere ?? 1) > 1))];   // 並べる
  let waiting = waitSort(members.filter((member) => !has(member)));   // まだの人

  draw();   // はじめに描く
  return box;   // 返す

  /** 描く */
  function draw() {   // 描く関数
    mount(box,   // 入れ物に入れる
      createElement("h2", { class: "card__title" }, `並び順（${storeName}）`),   // 見出し
      createElement("div", { class: "home-muted" }, "紙のシフト表の上から順に、下の名前を押してください。押した順に並びます"),   // 説明
      createElement("ol", { class: "order-edit__list" },   // 並び順
        placed.map((member, index) => createElement("li", { class: "order-edit__row" },   // 1人
          createElement("span", { class: "order-edit__num num" }, String(index + 1)),   // 番号
          createElement("strong", { class: "order-edit__name" }, member.name),   // 名前
          member.kind === "shain" ? createElement("span", { class: "badge" }, "社員") : null,   // 社員の印
          createElement("button", { class: "btn btn--tiny", "aria-label": "上へ", disabled: index === 0, onclick: () => move(index, -1) }, "↑"),   // 上へ
          createElement("button", { class: "btn btn--tiny", "aria-label": "下へ", disabled: index === placed.length - 1, onclick: () => move(index, 1) }, "↓"),   // 下へ
          createElement("button", { class: "btn btn--tiny", "aria-label": "外す", onclick: () => remove(index) }, "×")))),   // 外す
      placed.length ? null : createElement("div", { class: "home-muted" }, "（まだだれも並んでいません）"),   // 空の時
      createElement("div", { class: "field" }, `まだの人（${waiting.length}人）`,   // まだの人
        createElement("div", { class: "chip-row" },   // 名前のボタン
          waiting.map((member) => createElement("button", { class: "chip", onclick: () => add(member) }, member.name, (member.rankHere ?? 1) > 1 ? "（応援）" : "")))),   // 押すと下に足す（ほかの店がメインの人は「応援」）
      createElement("div", { class: "chip-row" },   // ボタンの行
        createElement("button", { class: "btn btn--primary", onclick: save }, "保存"),   // 保存
        createElement("button", { class: "btn", onclick: () => { waiting = waitSort([...placed, ...waiting]); placed = []; draw(); } }, "やり直す"),   // 全部まだにもどす
        createElement("button", { class: "btn", onclick: onClose }, "閉じる")),   // 閉じる
    );
  }

  /** まだの人を、並び順のいちばん下に足す */
  function add(member) {   // 足す関数
    placed = [...placed, member];   // 下に足す
    waiting = waiting.filter((each) => each.id !== member.id);   // まだの人から外す
    draw();   // 描きなおす
  }

  /** 並び順から外して、まだの人にもどす */
  function remove(index) {   // 外す関数
    waiting = waitSort([...waiting, placed[index]]);   // まだの人にもどす
    placed = placed.filter((_, position) => position !== index);   // 並び順から外す
    draw();   // 描きなおす
  }

  /** 1つ上・下に動かす */
  function move(index, step) {   // 動かす関数
    const next = [...placed];   // コピー
    [next[index], next[index + step]] = [next[index + step], next[index]];   // 入れかえる
    placed = next;   // 決める
    draw();   // 描きなおす
  }

  /** 保存する（並び順の人は 1, 2, 3…。まだの人は順番を消して、いちばん下） */
  async function save() {   // 保存する関数
    try {   // 失敗しても止まらないように
      await api.saveMemberOrder(storeId, placed.map((member) => member.id), waiting.filter(has).map((member) => member.id));   // 保存（この店舗の順番）
      toast("並び順を保存しました");   // お知らせ
      onClose();   // 閉じる
    } catch (error) {   // 失敗した時
      toast(error.message);   // 失敗の理由
    }
  }
}
