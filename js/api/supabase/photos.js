// ============================================================
// api/supabase/photos.js — シフトの写真（本物の Supabase）
// ------------------------------------------------------------
// このファイルは、紙のシフト表の写真を、のせる・見る・消すためのファイルです（2026年12月31日）。
// ・写真は Supabase の Storage（shift-photos。外からは見えない）に置く。場所は「会社ID/店舗ID/週/写真ID.jpg」
// ・一覧は表 shift_photos。見られるのは同じ会社の人、のせる・消すのは店長だけ（supabase/updates/2026-12-31-shift-photos.sql）
// ・見る時は、1時間だけ使える住所（署名つきURL）を作る
// ・2年たった写真は Worker が毎日自動で消す
// ============================================================

import { supabaseClient, requireManager, requireMe, must, newId, notify } from "./core.js";   // Supabase の道具・お知らせを読む

/** 写真の置き場の名前 */
const BUCKET = "shift-photos";   // Storage の置き場
/** 見る時の住所が使える時間（秒） */
const URL_SECONDS = 3600;   // 1時間

export const photosApi = {
  /**
   * その店舗・その週の写真（古い順）
   * @returns {Promise<{id:string, url:string, createdAt:string}[]>}
   */
  async listShiftPhotos(storeId, weekStart) {   // 写真の一覧を読む関数
    await requireMe();   // ログインしていなければ止める
    const client = await supabaseClient();   // Supabase の道具
    const rows = must(await client.from("shift_photos").select("id,path,created_at").eq("store_id", storeId).eq("week_start", weekStart).order("created_at"));   // 一覧
    if (!rows.length) return [];   // なければ空
    const signed = must(await client.storage.from(BUCKET).createSignedUrls(rows.map((row) => row.path), URL_SECONDS));   // 見る住所
    return rows.map((row, index) => ({ id: row.id, path: row.path, url: signed[index]?.signedUrl || "", createdAt: row.created_at }));   // 写真
  },

  /**
   * 写真をのせる（店長）。先に小さくした JPEG を渡す
   * @param {string} storeId 店舗
   * @param {string} weekStart 週（月曜日）
   * @param {Blob} blob 写真
   */
  async addShiftPhoto(storeId, weekStart, blob) {   // 写真をのせる関数
    const boss = await requireManager();   // 店長でなければ止める
    const client = await supabaseClient();   // Supabase の道具
    const id = newId();   // 写真のID
    const path = `${boss.companyId}/${storeId}/${weekStart}/${id}.jpg`;   // 置く場所
    must(await client.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: false }));   // 置く
    const saved = await client.from("shift_photos").insert({ id, company_id: boss.companyId, store_id: storeId, week_start: weekStart, path, created_by: boss.id });   // 一覧に足す
    if (saved.error) { await client.storage.from(BUCKET).remove([path]); throw new Error(saved.error.message); }   // 足せなければ写真も消す
    return { id, path };   // のせた写真
  },

  /**
   * 写真をのせたことを、その店舗で働ける人みんなに知らせる（店長。2027年1月1日）
   * のせ終わった時に1回だけ呼ぶ（何枚のせても通知は1回）
   * @param {string} storeId 店舗
   * @param {string} weekStart 週（月曜日）
   * @param {string} storeName 店舗の名前（文に入れる）
   */
  async announceShiftPhotos(storeId, weekStart, storeName) {   // みんなに知らせる関数
    const boss = await requireManager();   // 店長でなければ止める
    const client = await supabaseClient();   // Supabase の道具
    const people = must(await client.from("members").select("id,stores,main_store_id,active,developer").eq("company_id", boss.companyId).eq("active", true));   // 会社の働いている人
    const ids = people.filter((member) => !member.developer && member.id !== boss.id && (member.main_store_id === storeId || (member.stores || []).some((store) => store.storeId === storeId))).map((member) => member.id);   // その店舗で働ける人（自分はのぞく）
    const [, month, day] = weekStart.split("-").map(Number);   // 週の月・日
    await notify(ids, `${storeName} ${month}/${day}〜 のシフトがのりました`, "./#/photos");   // お知らせ＋スマホの通知（押すとシフトの画面）
    return ids.length;   // 知らせた人数
  },

  /** 写真を消す（店長） */
  async deleteShiftPhoto(photo) {   // 写真を消す関数
    await requireManager();   // 店長でなければ止める
    const client = await supabaseClient();   // Supabase の道具
    must(await client.from("shift_photos").delete().eq("id", photo.id));   // 一覧から消す
    await client.storage.from(BUCKET).remove([photo.path]);   // 写真も消す
    return true;   // できた
  },
};
