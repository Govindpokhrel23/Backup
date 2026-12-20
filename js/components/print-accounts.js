// ============================================================
// components/print-accounts.js — ID・最初のパスワードの一覧を印刷する（PDF にもできる）
// ------------------------------------------------------------
// このファイルは、まとめて登録したあとに、1人ずつの「名前（ログインの ID）・数字の ID・最初のパスワード」を
// 表にして印刷するためのファイルです（2026年12月20日）。iPhone の印刷の画面で「PDF に保存」もできる。
// ・最初のパスワードは、本人が入ったら使えなくなる（7日まで）。印刷した紙は店長だけが持つ
// ・ふだんは画面に出さず、印刷の時だけ出る（css/screens.css の @media print）
// ============================================================

import { createElement, mount } from "../lib/dom.js";   // 画面の部品の道具を読む
import { today, label } from "../lib/date.js";   // 日付の道具を読む

/**
 * 一覧を印刷する
 * @param {{name:string, userId?:string, loginId:string, code:string, byPhone:boolean}[]} people 登録した人
 */
export function printAccounts(people) {   // 一覧を印刷する関数
  let area = document.getElementById("print-area");   // 印刷用の入れ物（なければ作る）
  if (!area) { area = createElement("div", { id: "print-area" }); document.body.appendChild(area); }   // 作る
  area.classList.add("is-list");   // 表の形（紙のシフトの形ではない）
  mount(area,   // 入れる
    createElement("div", { class: "acct" },   // 1枚
      createElement("h1", { class: "acct__title" }, `シフト希望アプリ　ログイン一覧（${label(today())}）`),   // 見出し
      createElement("p", { class: "acct__note" }, `URL：${location.origin}/　／　「ID（または名前）」と「最初のパスワード」で入る →「新しいパスワードを決めてください」が出る → 自分のパスワード（8文字以上）を決める。最初のパスワードは7日まで・1回だけ`),   // 入り方
      createElement("table", { class: "acct__table" },   // 表
        createElement("thead", null, createElement("tr", null, ["", "名前", "ログインの ID", "最初のパスワード"].map((text) => createElement("th", null, text)))),   // 見出しの行
        createElement("tbody", null, people.map((person, index) => createElement("tr", null,   // 1人
          createElement("td", null, String(index + 1)),   // 番号
          createElement("td", null, person.name),   // 名前
          createElement("td", null, person.userId || `${person.loginId}（数字）`),   // ログインの ID（なければ数字の ID）
          createElement("td", null, `${person.code}${person.byPhone ? "（電話の下4けた）" : ""}`))))),   // 最初のパスワード
      createElement("p", { class: "acct__note" }, "※この紙は店長だけが持ってください。本人に渡す時は、その人の行だけ見せてください"),   // 注意
    ),
  );
  const done = () => { area.classList.remove("is-list"); window.removeEventListener("afterprint", done); };   // 印刷のあと、もとにもどす
  window.addEventListener("afterprint", done);   // 印刷が終わったら
  window.print();   // 印刷の画面を開く
}
