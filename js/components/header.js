// ============================================================
// components/header.js — 画面の上の見出し（どの画面でも同じ形）
// このファイルは、画面の上の見出し（どの画面でも同じ形）のファイルです。
// 2026年12月20日：右上に、いつも自分の名前の丸を出す（だれでログインしているか、すぐ分かるように。押すと設定）
// ============================================================

import { createElement } from "../lib/dom.js";   // 画面の部品を作る道具を読む
import { isManager, currentStore, state } from "../store.js";   // 店長かどうか・今の店舗・ログイン中の人を調べる道具を読む

/**
 * @param {object} options
 * @param {string} options.title      大きい見出し
 * @param {string} [options.sub]      その下の小さい説明
 * @param {Node}   [options.right]    右上に置くもの（ボタンなど）
 * @param {Node}   [options.extra]    見出しの下に足すもの（お知らせなど）
 * @param {boolean} [options.slim]    小さい見出し（場所をとらない。2026年11月22日）
 */
export function screenHeader({ title, sub, right, extra, slim }) {   // 画面の上の見出しを作る関数
  // 店長は3店舗を切り替えるので、どの店舗を見ているか、いつも見出しに出す
  const store = isManager() ? currentStore() : null;   // 店長なら今の店舗を出す（店員は出さない）
  return createElement("header", { class: `screen-header${slim ? " screen-header--slim" : ""}` },   // 見出しの入れ物（slim なら小さく）
    createElement("div", { class: "screen-header__row" },   // 1行目（タイトル・右のボタン・自分の名前）
      title ? createElement("h1", { class: "screen-header__title" }, title,   // 大きいタイトル
        store ? createElement("span", { class: "store-badge" }, store.name) : null) : createElement("span"),   // 店舗の名前のバッジ（店長だけ）。タイトルがなくても右によせるため空を置く
      createElement("div", { class: "screen-header__right" },   // 右上
        right || null,   // 右上に置くもの（なければ何も置かない）
        meChip()),   // 自分の名前の丸
    ),
    sub ? createElement("div", { class: "screen-header__sub" }, sub) : null,   // タイトルの下の小さい説明
    extra || null,   // 見出しの下に足すもの（お知らせなど）
  );
}

/** 右上の「自分の名前」の丸（ログインしている時だけ。押すと設定の画面）。自分で見出しを作る画面（希望入力など）でも使う */
export function meChip() {   // 自分の名前の丸を作る関数
  const user = state.user;   // ログイン中の人
  if (!user?.name) return null;   // ログインしていなければ出さない
  return createElement("button", { class: "me-chip", type: "button", "aria-label": `${user.name}（設定を開く）`, onclick: () => { location.hash = "#/settings"; } },   // ボタン
    createElement("span", { class: "me-chip__dot", "aria-hidden": "true" }, [...user.name.trim()][0] || ""),   // 丸（名前の1文字目）
    createElement("span", { class: "me-chip__name" }, user.name));   // 名前（フルネーム）
}
