// ============================================================
// lib/member-order.js — 人の並び順（紙のシフト表と同じ順番）
// ------------------------------------------------------------
// このファイルは、希望の一覧・紙の形の表・印刷で、人をいつも同じ順番に並べる決まりのファイルです（2026年11月22日）。
//
// 並べ方：
//   ① 店長が「並び順」で決めた人（sortOrder がある人）… 決めた順番（紙のシフト表と同じ）
//   ② まだ決めていない人（新しく入った人など）… いちばん下。社員 → フル → バイト、同じ中は ID の順（登録した順）
// まだだれも決めていない時は、前と同じ「社員が上、あとは ID の順」になる
// ============================================================

/** 立場の順番（社員が上） */
const KIND_RANK = { shain: 0, full: 1, baito: 2 };   // 社員 → フル → バイト

/**
 * 2人をくらべる（Array.sort に渡す）
 * @param {{sortOrder?:number|null, kind?:string, loginId?:string, name?:string}} first
 * @param {{sortOrder?:number|null, kind?:string, loginId?:string, name?:string}} second
 * @returns {number} 前なら負、うしろなら正
 */
export function compareMembers(first, second) {   // 2人をくらべる関数
  const orderA = hasOrder(first) ? first.sortOrder : null;   // 1人目の順番
  const orderB = hasOrder(second) ? second.sortOrder : null;   // 2人目の順番
  if (orderA !== null && orderB !== null) return orderA - orderB || byId(first, second);   // 2人とも決めてあれば、その順
  if (orderA !== null) return -1;   // 決めてある人が上
  if (orderB !== null) return 1;   // 決めてない人は下
  return (KIND_RANK[first.kind] ?? 2) - (KIND_RANK[second.kind] ?? 2) || byId(first, second);   // どちらもまだ：社員が上、あとは ID の順
}

/**
 * 並べかえた一覧を返す（もとの一覧は変えない）
 * @param {object[]} members 人
 * @returns {object[]} 並べた人
 */
export function sortMembers(members) {   // 並べる関数
  return [...members].sort(compareMembers);   // コピーして並べる
}

/**
 * 上から続いている社員の人数（紙の表で、社員とバイトの間に太い線を引く場所）
 * @param {object[]} sorted 並べた人
 * @returns {number} 上から何人が社員か
 */
export function leadingShain(sorted) {   // 上の社員の人数を出す関数
  let count = 0;   // 数
  while (count < sorted.length && sorted[count].kind === "shain") count++;   // 社員が続くあいだ数える
  return count;   // 人数
}

/** 並び順が決めてあるか（数字が入っているか） */
function hasOrder(member) {   // 順番があるか調べる関数
  return typeof member.sortOrder === "number" && Number.isFinite(member.sortOrder);   // 数字なら決めてある
}

/** ID の順（数字として。同じなら名前） */
function byId(first, second) {   // ID でくらべる関数
  return String(first.loginId || "").localeCompare(String(second.loginId || ""), "ja", { numeric: true })   // ID の数字
    || String(first.name || "").localeCompare(String(second.name || ""), "ja");   // 同じなら名前
}
