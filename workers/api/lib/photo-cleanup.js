// ============================================================
// workers/api/lib/photo-cleanup.js — 2年たったシフトの写真を消す（Worker）
// ------------------------------------------------------------
// このファイルは、毎日の決まった時間（日本の18時）に、2年より前の週のシフトの写真を消すファイルです（2026年12月31日）。
// ・消すのは「週（月曜日）が今日から 730日より前」の写真
// ・写真の置き場（Supabase Storage の shift-photos）と、一覧（表 shift_photos）の両方から消す
// ・1回に 500枚まで（多くても次の日に続きを消す）
// ============================================================

/** 写真を残す日数（2年） */
export const KEEP_DAYS = 730;   // 365日 × 2
/** 1回に消す枚数 */
const BATCH = 500;   // 500枚

/**
 * 2年たった写真を消す
 * @param {{get:Function, del:Function}} db Supabase の表を使う道具（管理者）
 * @param {(paths:string[]) => Promise<void>} removeFiles 置き場から写真を消す道具
 * @param {Date} now 今
 * @returns {Promise<{deleted:number, before:string}>} 消した枚数と、どの日より前を消したか
 */
export async function deleteOldPhotos(db, removeFiles, now) {   // 古い写真を消す関数
  const limit = new Date(now.getTime() - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);   // この日より前の週を消す（例 2024-12-31）
  const old = await db.get(`shift_photos?week_start=lt.${limit}&select=id,path&order=week_start&limit=${BATCH}`).catch(() => []);   // 古い写真（表がまだない時は空）
  if (!old?.length) return { deleted: 0, before: limit };   // なければ何もしない
  await removeFiles(old.map((photo) => photo.path));   // 置き場から消す
  await db.del(`shift_photos?id=in.(${old.map((photo) => `"${photo.id}"`).join(",")})`);   // 一覧から消す
  return { deleted: old.length, before: limit };   // 結果
}

/**
 * 置き場（Storage）から写真を消す道具を作る
 * @param {object} env Cloudflare に入れた値（SUPABASE_URL・SUPABASE_SERVICE_KEY）
 * @param {Function} http fetch
 * @returns {(paths:string[]) => Promise<void>}
 */
export function storageRemover(env, http) {   // 消す道具を作る関数
  return async (paths) => {   // 消す
    const headers = { apikey: env.SUPABASE_SERVICE_KEY, "Content-Type": "application/json" };   // 管理者の鍵
    if (!String(env.SUPABASE_SERVICE_KEY || "").startsWith("sb_")) headers.Authorization = `Bearer ${env.SUPABASE_SERVICE_KEY}`;   // 古い形の鍵なら Authorization にも
    const res = await http(`${env.SUPABASE_URL}/storage/v1/object/shift-photos`, { method: "DELETE", headers, body: JSON.stringify({ prefixes: paths }) });   // まとめて消す
    if (!res.ok) throw new Error(`写真を消せませんでした（${res.status}）`);   // だめならエラー
  };
}
