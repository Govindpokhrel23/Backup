// ============================================================
// workers/api/lib/name-login.js — 名前でログインするための道具（Worker）
// ------------------------------------------------------------
// このファイルは、「ID の欄に名前を入れた時」に、その人の ID（数字）を探す道具のファイルです（2026年11月22日）。
//
// ・ID の欄が数字（3〜8けた）なら、そのまま ID として使う（今までどおり）
// ・名前なら、空白を外して同じ名前の人を探す（「山田 花子」と「山田花子」は同じ）
// ・自分で決めた ID（英数字。例 hanako22）でも入れる（2026年12月20日。いちばん先に見る）
// ・フルネームで見つからなければ、シフトの名前（ニックネーム。例 加藤(さ)）でも探す（2026年12月20日）
// ・数字の ID や並び順が変わっても、名前で入る人には関係ない（毎回、名前から今の ID を探すため）
// ・同じ名前の人が2人以上いたら、どちらか分からないので ID の数字で入ってもらう
// ・休止中（やめた人）は探さない
// ============================================================

/** ID の数字の形（3〜8けた） */
export const ID_PATTERN = /^\d{3,8}$/;   // 数字だけ

/**
 * 名前を比べる形にする（空白を外す・全角英数を半角・小文字）
 * アプリの js/lib/roster-csv.js の nameKey と同じ決まり
 * @param {string} name 名前
 * @returns {string} 比べる形
 */
export function nameKey(name) {   // 名前を比べる形にする関数
  return String(name || "")   // 文字にする
    .normalize("NFKC")   // 全角英数・半角カナをそろえる
    .replace(/[\s\u3000]/g, "")   // 半角・全角の空白を外す
    .toLowerCase();   // 小文字
}

/**
 * ID か名前から、ID（数字）を出す
 * @param {string} input ID の欄に入れた文字（数字か名前）
 * @param {{get:Function}} db Supabase を読む道具
 * @returns {Promise<{loginId:string|null, duplicate:boolean}>}
 *   loginId … 見つかった ID（見つからなければ null）
 *   duplicate … 同じ名前の人が2人以上いた
 */
export async function resolveLoginId(input, db) {   // ID を出す関数
  const text = String(input || "").trim();   // 前後の空白を外す
  if (ID_PATTERN.test(text)) return { loginId: text, duplicate: false };   // 数字なら、そのまま
  const key = nameKey(text);   // 比べる形
  if (!key || key.length > 40) return { loginId: null, duplicate: false };   // 空・長すぎる名前は探さない
  // 働いている人の ID・名前・シフトの名前（名前で探すため全員。少人数なので読める）
  // シフトの名前（short_name）の列がまだない時（SQL を動かす前）は、名前だけで探す（2026年12月20日）
  const people = await db.get("members?active=eq.true&select=login_id,name,short_name,login_name")   // 読む（自分で決めた ID も。2026年12月20日）
    .catch(() => db.get("members?active=eq.true&select=login_id,name"));   // 列がまだない時は名前だけ
  const byUserId = (people || []).filter((member) => member.login_name && member.login_name.toLowerCase() === text.toLowerCase());   // ⓪ 自分で決めた ID（例 hanako22）
  if (byUserId.length === 1) return { loginId: String(byUserId[0].login_id), duplicate: false };   // あればその人
  const byName = (people || []).filter((member) => nameKey(member.name) === key);   // ① フルネームが同じ人
  if (byName.length > 1) return { loginId: null, duplicate: true };   // 2人以上なら分からない
  if (byName.length === 1) return { loginId: String(byName[0].login_id), duplicate: false };   // 1人ならその人
  const byShort = (people || []).filter((member) => member.short_name && nameKey(member.short_name) === key);   // ② シフトの名前（ニックネーム）が同じ人
  if (byShort.length > 1) return { loginId: null, duplicate: true };   // 2人以上なら分からない
  return { loginId: byShort[0]?.login_id ? String(byShort[0].login_id) : null, duplicate: false };   // 1人ならその人
}
