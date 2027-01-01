// ============================================================
// api/mock-photos.js — シフトの写真（テスト版）
// ------------------------------------------------------------
// このファイルは、テスト版（見本データ）で、シフトの写真をこのスマホの中だけに置くファイルです（2026年12月31日）。
// ・写真は小さくした JPEG を文字（data URL）にして localStorage に置く（入りきらない時はことわる）
// ・本物は api/supabase/photos.js（Supabase の Storage）
// ============================================================

import { load, reply, fail, requireManager } from "./mock-store.js";   // 見本データの道具を読む

/** 写真を置く場所（見本データとは別） */
const KEY = "shiftapp-mock-photos";   // localStorage の名前

/** 写真の一覧を読む */
function read() {   // 読む関数
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; }   // 読めなければ空
}

/** 写真の一覧を書く */
function write(list) {   // 書く関数
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { throw new Error("このスマホの置き場がいっぱいです（テスト版）"); }   // 入りきらない
}

/** Blob を文字（data URL）にする */
function toDataUrl(blob) {   // 文字にする関数
  return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error("写真を読めませんでした")); reader.readAsDataURL(blob); });   // 読む
}

export const photosApi = {   // 写真の窓口（テスト版）
  /** その店舗・その週の写真（古い順） */
  async listShiftPhotos(storeId, weekStart) {   // 一覧を読む関数
    return reply(read().filter((photo) => photo.storeId === storeId && photo.weekStart === weekStart).map((photo) => ({ id: photo.id, path: photo.id, url: photo.url, createdAt: photo.createdAt })));   // その週の写真
  },

  /** 写真をのせる（店長） */
  async addShiftPhoto(storeId, weekStart, blob) {   // のせる関数
    requireManager(load());   // 店長でなければ止める
    const id = `ph-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;   // 写真のID
    const list = read();   // 今の一覧
    list.push({ id, storeId, weekStart, url: await toDataUrl(blob), createdAt: new Date().toISOString() });   // 足す
    write(list);   // 書く
    return reply({ id, path: id });   // のせた写真
  },

  /** 写真をのせたことを知らせる（テスト版は何もしない。本物はスマホに通知） */
  async announceShiftPhotos() {   // 知らせる関数
    requireManager(load());   // 店長でなければ止める
    return reply(0);   // 0人
  },

  /** 写真を消す（店長） */
  async deleteShiftPhoto(photo) {   // 消す関数
    requireManager(load());   // 店長でなければ止める
    const list = read();   // 今の一覧
    if (!list.some((each) => each.id === photo.id)) return fail("写真が見つかりません");   // ない
    write(list.filter((each) => each.id !== photo.id));   // 消す
    return reply(true);   // できた
  },
};
