// ============================================================
// lib/member-order.js — 人の並び順（紙のシフト表と同じ順番。店舗ごと）
// ------------------------------------------------------------
// このファイルは、希望の一覧・紙の形の表・印刷で、人をいつも同じ順番に並べる決まりのファイルです（2026年12月20日）。
//
// 並び順は「店舗ごと」に持つ（同じ人が、福釜では1番目・安城では3番目、のように紙ごとにちがうため）
//   店員の stores（行ける店舗の一覧）の中に { storeId, rank, order } として入れる。order＝その店舗の上から何番目か
//
// 並べ方（その店舗で）：
//   ① 並び順が決めてある人 … 決めた順番（紙のシフト表と同じ）
//   ② まだ決めていない人（新しく入った人など）… いちばん下。社員 → フル → バイト、同じ中は ID の順（登録した順）
// ============================================================

/** 立場の順番（社員が上） */
const KIND_RANK = { shain: 0, full: 1, baito: 2 };   // 社員 → フル → バイト

/**
 * その店舗での並び順（決めていなければ null）
 * @param {{stores?:{storeId:string, order?:number}[]}} member 店員
 * @param {string} storeId 店舗
 * @returns {number|null}
 */
export function orderAt(member, storeId) {   // その店舗での順番を出す関数
  const entry = (member.stores || []).find((storeRank) => storeRank.storeId === storeId);   // その店舗の行
  return typeof entry?.order === "number" && Number.isFinite(entry.order) ? entry.order : null;   // 数字なら順番
}

/**
 * その店舗の並べ方（Array.sort に渡す関数）を作る
 * @param {string} [storeId] 店舗（なければ「まだ決めていない」並べ方だけ）
 * @returns {(first:object, second:object) => number}
 */
export function compareAt(storeId) {   // くらべる関数を作る関数
  return (first, second) => {   // 2人をくらべる
    const orderA = storeId ? orderAt(first, storeId) : null;   // 1人目の順番
    const orderB = storeId ? orderAt(second, storeId) : null;   // 2人目の順番
    if (orderA !== null && orderB !== null) return orderA - orderB || byId(first, second);   // 2人とも決めてあれば、その順
    if (orderA !== null) return -1;   // 決めてある人が上
    if (orderB !== null) return 1;   // 決めてない人は下
    return (KIND_RANK[first.kind] ?? 2) - (KIND_RANK[second.kind] ?? 2) || byId(first, second);   // どちらもまだ：社員が上、あとは ID の順
  };
}

/**
 * その店舗の並び順で並べた一覧（もとの一覧は変えない）
 * @param {object[]} members 人
 * @param {string} [storeId] 店舗
 * @returns {object[]}
 */
export function sortMembers(members, storeId) {   // 並べる関数
  return [...members].sort(compareAt(storeId));   // コピーして並べる
}

/**
 * 上から続いている社員の人数（紙の表で、社員とバイトの間に太い線を引く場所）
 * @param {object[]} sorted 並べた人
 */
export function leadingShain(sorted) {   // 上の社員の人数を出す関数
  let count = 0;   // 数
  while (count < sorted.length && sorted[count].kind === "shain") count++;   // 社員が続くあいだ数える
  return count;   // 人数
}

/**
 * 並び順を入れた「行ける店舗」の一覧を作る（保存する前の形）
 * ・order が数字 → その店舗の順番にする（その店舗に行けなければ、行ける店舗に足す）
 * ・order が null → その店舗の順番を消す
 * @param {{storeId:string, rank:number, order?:number}[]} stores 今の行ける店舗
 * @param {string} storeId 店舗
 * @param {number|null} order 順番
 * @returns {{storeId:string, rank:number, order?:number}[]} 新しい一覧
 */
export function withOrder(stores, storeId, order) {   // 順番を入れる関数
  const list = (stores || []).map((storeRank) => ({ ...storeRank }));   // コピー
  let entry = list.find((storeRank) => storeRank.storeId === storeId);   // その店舗の行
  if (!entry && order === null) return list;   // 行かない店舗の順番を消すだけなら何もしない
  if (!entry) {   // まだ行けない店舗なら
    const used = new Set(list.map((storeRank) => storeRank.rank));   // 使っている順位
    const rank = [1, 2, 3].find((value) => !used.has(value)) || 3;   // あいている順位（メイン・2nd・3rd）
    entry = { storeId, rank };   // 足す
    list.push(entry);   // 一覧に入れる
  }
  if (order === null) delete entry.order;   // 順番を消す
  else entry.order = order;   // 順番を入れる
  return list;   // 新しい一覧
}

/** ID の順（数字として。同じなら名前） */
function byId(first, second) {   // ID でくらべる関数
  return String(first.loginId || "").localeCompare(String(second.loginId || ""), "ja", { numeric: true })   // ID の数字
    || String(first.name || "").localeCompare(String(second.name || ""), "ja");   // 同じなら名前
}
