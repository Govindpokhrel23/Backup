// ============================================================
// components/print-week.js — 1週間のシフトを紙に印刷する（紙の「週間勤務予定表」と同じ形）
// ------------------------------------------------------------
// このファイルは、1週間のシフトを、今まで手で書いていた紙の
// 「コメダ珈琲 ○○店 週間勤務予定表」と同じ形で印刷するためのファイルです（2026年11月22日）。
//
// 紙の形：
//   ・A4横。月〜日の7日と「連絡事項」の8つの枠（横に4つ × 2段）
//   ・1つの枠：左に氏名、上に時刻（6〜12・1〜12）、右に「トータル時間」
//     社員が上、太い線のあとにバイト（毎日同じ並び）
//   ・勤務は、始まりから終わりまでの横の線（両はしに印）、休憩は ○
// 1日の枠は components/paper-day.js（公開シフトの画面と同じ部品）でかく。画面には出さず、印刷の時だけ出る（css の @media print）。
// iPhone で縦向きに印刷された時も、紙を横にして見られるように css で回す。
// ============================================================

import { createElement, mount } from "../lib/dom.js";   // 画面の部品の道具を読む
import { toDate } from "../lib/date.js";   // 日付の道具を読む
import { paperDay, paperRows, svg } from "./paper-day.js";   // 紙と同じ1日の枠をかく道具を読む（2026年11月22日：画面と共通にした）
import { paperSheet, shareSheet, isStandalone } from "./paper-sheet.js";   // 1週間の絵・共有（2026年12月20日）

/** 1つの枠の大きさ（mm。A4横の 277×190mm に 4×2 で入る大きさ） */
const BOX_W = 67;       // 枠の横
const BOX_H = 86;       // 枠の縦

/** 連絡事項の枠（8つ目） */
function noteBox(note) {   // 連絡事項の枠を作る関数
  const root = svg("svg", { viewBox: `0 0 ${BOX_W} ${BOX_H}`, width: `${BOX_W}mm`, height: `${BOX_H}mm`, class: "paper-box" });   // 枠の絵
  root.append(svg("text", { x: BOX_W / 2, y: 4, "font-size": 2.8, "font-weight": 700, "text-anchor": "middle" }, "連 絡 事 項"));   // 見出し
  for (let y = 12; y < BOX_H; y += 7) root.append(svg("line", { x1: 2, y1: y, x2: BOX_W - 2, y2: y, stroke: "#000", "stroke-width": 0.15 }));   // 書く線
  // 連絡事項の文（あれば、線の上に1行ずつ。長い行は分ける）
  const lines = String(note || "").split(/\n/).flatMap((line) => line.match(/.{1,26}/g) || [""]).slice(0, 10);   // 26文字ずつ
  lines.forEach((line, index) => root.append(svg("text", { x: 3, y: 11 + index * 7, "font-size": 2.6 }, line)));   // 1行ずつ
  return root;   // 枠を返す
}

/**
 * 週のシフト表を印刷する
 * @param {object} props
 * @param {string}   props.storeName    店舗の名前（例「安城福釜店」）
 * @param {string}   props.title        画面用のタイトル（例「安城福釜店 11/9（月）〜 11/15（日）」）
 * @param {string[]} props.dates        7日分
 * @param {object[]} props.members      並べる店員
 * @param {object[]} props.assignments  その週の勤務（この店舗）
 * @param {string}   [props.note]       連絡事項
 * @param {boolean}  [props.draft]      下書き（公開前）か
 */
export function printWeek(props) {   // 週のシフト表を印刷する関数
  let area = document.getElementById("print-area");   // 印刷用の入れ物（なければ作る）
  if (!area) {   // 印刷用の場所がまだなければ
    area = createElement("div", { id: "print-area" });   // 印刷用の場所を作る
    document.body.appendChild(area);   // ページに置く
  }
  // 社員を上、バイトを下。その週に1回も入っていない応援の人は出さない
  const shown = props.members.filter((member) => (member.rankHere ?? 1) === 1 || props.assignments.some((shift) => shift.memberId === member.id));   // 表に出す人（その店の人か、入っている人）
  const { rows, split } = paperRows(shown, props.storeId);   // 並び順（その店舗の紙と同じ順。2026年12月20日）と、社員の人数
  const year = toDate(props.dates[0]).getFullYear();   // 年

  mount(area,   // 印刷用の場所に入れる
    createElement("div", { class: "paper" },   // 紙1枚
      createElement("div", { class: "paper__head" },   // 上の見出し
        createElement("span", { class: "paper__title" }, `コメダ珈琲　${props.storeName || ""}　週間勤務予定表　-${year}年-${props.draft ? "（下書き）" : ""}`),   // タイトル
        createElement("span", { class: "paper__company" }, "株式会社 21 CAFE")),   // 会社の名前
      createElement("div", { class: "paper__grid" },   // 8つの枠（4×2）
        props.dates.map((date) => paperDay({ date, rows, split, work: props.assignments, width: BOX_W, height: BOX_H, mm: true, storeId: props.storeId })),   // 7日（白黒）
        noteBox(props.note)),   // 連絡事項
    ),
  );
  window.print();   // 印刷の画面を開く
}

/** 希望の記号の説明の枠（希望の印刷の8つ目。2026年11月22日）。1週間の絵でも使う */
export function hopeKeyBox() {   // 記号の説明の枠を作る関数
  const root = svg("svg", { viewBox: `0 0 ${BOX_W} ${BOX_H}`, width: `${BOX_W}mm`, height: `${BOX_H}mm`, class: "paper-box" });   // 枠の絵
  root.append(svg("rect", { x: 0.2, y: 0.2, width: BOX_W - 0.4, height: BOX_H - 0.4, fill: "#fff", stroke: "#000", "stroke-width": 0.4 }));   // 外の枠
  root.append(svg("text", { x: BOX_W / 2, y: 5, "font-size": 2.8, "font-weight": 700, "text-anchor": "middle" }, "記 号 の 説 明"));   // 見出し
  const rows = [   // 説明
    ["<――>", "時間指定（この時間なら入れる）"],   // 時間指定
    ["- - - いつでもOK - - -", "いつでもOK（営業時間の中）"],   // いつでも
    ["×　入れない", "その日は入れない"],   // 入れない
    ["休み希望", "休みたい"],   // 休み
    ["休み希望（許可待ち）", "特別な休み（店長の許可待ち）"],   // 許可待ち
    ["（空欄）", "希望をまだ出していない"],   // 空欄
  ];
  rows.forEach(([mark, text], index) => {   // 1つずつ
    root.append(svg("text", { x: 3, y: 14 + index * 9, "font-size": 2.4, "font-weight": 700 }, mark));   // 記号
    root.append(svg("text", { x: 3, y: 17.6 + index * 9, "font-size": 2.2 }, text));   // 説明
  });
  return root;   // 枠を返す
}

/**
 * 希望を印刷する（紙の「週間勤務予定表」と同じ形。2026年11月22日）
 * 並び順はシフトの表と同じ（社員 → バイト。いつも同じ順番）。出していない人は空欄
 * @param {object} props
 * @param {string}   props.storeName      店舗の名前
 * @param {string[]} props.dates          7日分
 * @param {object[]} props.members        その店の人
 * @param {object[]} props.availabilities その週の希望
 * @param {(date:string)=>object|null} [props.hoursOf] その日の営業時間（「いつでもOK」の線のはば）
 */
export function printHopes(props) {   // 希望を印刷する関数
  // ホーム画面のアプリ（iPhone）では印刷の画面が出ないことがあるので、絵にして共有に出す（2026年12月20日）
  if (isStandalone()) return shareSheet(hopesSheet(props, 4), `希望シフト_${props.storeName || "店舗"}_${props.dates[0]}.png`);   // 共有（プリント・保存）
  let area = document.getElementById("print-area");   // 印刷用の入れ物（なければ作る）
  if (!area) {   // まだなければ
    area = createElement("div", { id: "print-area" });   // 作る
    document.body.appendChild(area);   // ページに置く
  }
  const { rows, split } = paperRows(props.members, props.storeId);   // いつも同じ順番（その店舗の紙と同じ順）
  const year = toDate(props.dates[0]).getFullYear();   // 年
  mount(area,   // 印刷用の場所に入れる
    createElement("div", { class: "paper" },   // 紙1枚
      createElement("div", { class: "paper__head" },   // 上の見出し
        createElement("span", { class: "paper__title" }, `コメダ珈琲　${props.storeName || ""}　希望シフト表　-${year}年-`),   // タイトル
        createElement("span", { class: "paper__company" }, "株式会社 21 CAFE")),   // 会社の名前
      createElement("div", { class: "paper__grid" },   // 8つの枠（4×2）
        hopeBoxes(props, rows, split)),   // 7日（白黒）＋記号の説明
    ),
  );
  window.print();   // 印刷の画面を開く
}

/** 希望の7日の枠＋記号の説明の枠を作る（印刷と1週間の絵で同じもの） */
function hopeBoxes(props, rows, split) {   // 枠を作る関数
  return [   // 8つ
    ...props.dates.map((date) => paperDay({ date, rows, split, work: [], hopes: props.availabilities, hoursOf: props.hoursOf, width: BOX_W, height: BOX_H, mm: true, total: false, storeId: props.storeId, color: props.color })),   // 7日
    hopeKeyBox(),   // 記号の説明
  ];
}

/**
 * 希望の1週間を1枚の絵にする（画面の「1週間」・iPhone の共有。2026年12月20日）
 * @param {object} props printHopes と同じ（color: true なら色つき）
 * @param {number} cols 横に何列（画面＝2、共有の絵＝4）
 * @returns {SVGElement}
 */
export function hopesSheet(props, cols = 4) {   // 1週間の絵を作る関数
  const { rows, split } = paperRows(props.members, props.storeId);   // 並び
  const year = toDate(props.dates[0]).getFullYear();   // 年
  return paperSheet({ title: `コメダ珈琲　${props.storeName || ""}　希望シフト表　-${year}年-`, boxes: hopeBoxes(props, rows, split), cols });   // 絵
}
