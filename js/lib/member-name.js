// ============================================================
// lib/member-name.js — 名前の出し方（アプリはフルネーム、シフトは苗字）
// ------------------------------------------------------------
// このファイルは、人の名前をどこでどう出すかを決めるファイルです（2026年12月20日）。
// ・アプリ（スタッフの一覧・右上の丸など）…「苗字 名前」（フルネーム）
// ・シフトの表（紙の形・希望の一覧・週の表）… 苗字だけ
//     店長が「シフトに出す名前」を決めていればそれ（同じ苗字の人は 加藤(さ) のようなニックネーム）
//     決めていなければ、名前の空白の前（苗字）。空白がなければ名前全部
// ============================================================

/**
 * シフトの表に出す名前
 * @param {{name?:string, shortName?:string|null}} member 店員
 * @returns {string}
 */
export function shiftName(member) {   // シフトの名前を出す関数
  const short = String(member?.shortName || "").trim();   // 決めてあるシフトの名前
  if (short) return short;   // あればそれ
  return surname(member?.name);   // なければ苗字
}

/**
 * 苗字（名前の空白の前。空白がなければ名前全部）
 * @param {string} name 名前
 * @returns {string}
 */
export function surname(name) {   // 苗字を出す関数
  const text = String(name || "").trim();   // 前後の空白を外す
  return text.split(/[\s\u3000]+/)[0] || text;   // 空白の前
}

/**
 * 「苗字 名前」の形にする（空白がなければ、苗字のあとに空白を入れる）
 * @param {string} name 名前
 * @param {string} [family] 苗字（わかっている時。例：紙の「加藤(さ)」→「加藤」）
 * @returns {string}
 */
export function fullName(name, family = "") {   // フルネームの形にする関数
  const text = String(name || "").trim().replace(/[\s\u3000]+/g, " ");   // 空白は1つにそろえる
  const base = String(family || "").replace(/[（(].*$/, "").trim();   // 苗字（（）の中は外す）
  if (text.includes(" ") || !base || !text.startsWith(base) || text === base) return text;   // もう空白がある・苗字がわからない時はそのまま
  return `${base} ${text.slice(base.length)}`;   // 苗字のあとに空白
}
