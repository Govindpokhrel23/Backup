// ============================================================
// lib/user-id.js — 自分で決めるログインの ID の決まり（アプリ）
// ------------------------------------------------------------
// このファイルは、はじめてパスワードを決める時に、本人が決める ID（例 hanako22）の形を確かめるファイルです（2026年12月20日）。
// ・半角の英字・数字と . _ - だけ、3〜20文字、英字を1つ以上（数字だけだと、店長が出す数字の ID とまざるため）
// ・大文字・小文字は同じとみなす（小文字にしてしまう）
// Worker の workers/api/lib/user-id.js と同じ決まり
// ============================================================

/** ID の形 */
export const USER_ID_PATTERN = /^(?=.*[a-z])[a-z0-9._-]{3,20}$/;   // 英数字と . _ -、3〜20文字、英字が1つ以上

/**
 * ID をそろえる（前後の空白を外して小文字に）
 * @param {string} value 入れた ID
 * @returns {string}
 */
export function normalizeUserId(value) {   // ID をそろえる関数
  return String(value || "").trim().toLowerCase();   // 空白を外して小文字
}

/** ID の形が正しいか */
export function isUserId(value) {   // 形を確かめる関数
  return USER_ID_PATTERN.test(normalizeUserId(value));   // 決まりに合うか
}

/**
 * 店長が先に決める ID の見本（店舗の英字＋紙の番号2けた。例 fuku05）
 * @param {string} prefix 店舗の英字（例 "fuku"）
 * @param {number} number 紙の上から何番目か
 * @returns {string}
 */
export function suggestUserId(prefix, number) {   // ID の見本を作る関数
  return `${String(prefix || "s").toLowerCase()}${String(number).padStart(2, "0")}`;   // 英字＋2けた
}

/**
 * まだだれも使っていない ID を出す（店舗の英字＋番号。使われていれば次の番号。2026年12月21日）
 * @param {string} prefix 店舗の英字（例 "anjo"）
 * @param {Iterable<string>} taken もう使われている ID
 * @param {number} [from] 何番からためすか（なければ、その英字の今いちばん大きい番号の次）
 * @returns {string} 例 "anjo20"
 */
export function nextFreeUserId(prefix, taken, from) {   // あいている ID を出す関数
  const used = new Set([...taken].filter(Boolean).map((id) => normalizeUserId(id)));   // 使われている ID（小文字）
  const head = String(prefix || "s").toLowerCase();   // 英字
  const numbers = [...used].filter((id) => id.startsWith(head) && /^\d+$/.test(id.slice(head.length))).map((id) => Number(id.slice(head.length)));   // その英字の番号
  let number = from ?? (numbers.length ? Math.max(...numbers) + 1 : 1);   // ためす番号（なければ一番大きい番号の次）
  while (used.has(suggestUserId(head, number))) number++;   // 使われていれば次へ
  return suggestUserId(head, number);   // あいている ID
}
