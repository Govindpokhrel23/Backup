// ============================================================
// api/supabase/auth.js — ログイン・ログアウト・はじめての方（本物）
// ------------------------------------------------------------
// このファイルは、Supabase のログインを使って、
// ID とパスワードでログインする・はじめての人がパスワードを決めるためのファイルです（2026年11月6日）。
//
// ・ID は Supabase の「メール」の形にして使う（例 2004 → 2004@login.shiftapp.example.com）。メールは送らない
// ・はじめての方：Cloudflare Worker（workers/api の /activate）が初回コードを確かめて、
//   Supabase にログインの人を作る（管理用の鍵が必要なので、アプリではできない）
// ・2026年11月22日：ID の欄に「名前」を入れてもよい。Worker の /login-id が名前から ID（数字）を出す
// ============================================================

import { CONFIG } from "../../config.js";   // 設定を読む
import { supabaseClient, me, forgetMe, emailOf } from "./core.js";   // Supabase の道具を読む
import { callWorker } from "./worker-call.js";   // Worker に送る道具を読む（2026年11月22日）

/**
 * ID の欄の文字を ID（数字）にする。数字ならそのまま、名前なら Worker に聞く
 * @param {string} input ID か名前
 * @returns {Promise<string>} ID（数字）
 */
async function toLoginId(input) {   // ID にする関数
  const text = String(input || "").trim();   // 前後の空白を外す
  if (/^\d{3,8}$/.test(text)) return text;   // 数字ならそのまま
  if (!text) throw new Error("名前かIDを入れてください");   // 空なら止める
  return (await callWorker("/login-id", { name: text })).loginId;   // 名前から ID を出す
}

/** 画面の関数（supabase-api.js で合体する） */
export const authApi = {   // ログインの窓口
  /** ID とパスワードでログイン */
  async login(loginId, password) {   // ログインする関数
    const client = await supabaseClient();   // Supabase の道具
    const id = await toLoginId(loginId);   // 名前なら ID にする（2026年11月22日）
    const res = await client.auth.signInWithPassword({ email: emailOf(id), password });   // ログインの結果
    if (res.error) throw new Error("名前（ID）かパスワードが違います");   // 失敗したらエラー
    const user = await me(true);                                         // その店員
    if (!user) {   // 店員として登録されていなければ
      await client.auth.signOut();   // ログインを取り消す
      throw new Error("このIDは今は使えません（店長に聞いてください）");   // エラー
    }
    return user;   // ログインした人を返す
  },

  /** ログアウト */
  async logout() {   // ログアウトする関数
    const client = await supabaseClient();   // Supabase の道具
    await client.auth.signOut();   // Supabase からログアウト
    forgetMe();   // アプリの中の「自分」を忘れる
    return true;   // できた
  },

  /** 今ログインしている人（いなければ null） */
  async currentUser() {   // ログイン中の人を出す関数
    return me();   // 自分の店員の情報を返す
  },

  /**
   * 初回パスワード（電話番号の下4けた・店長が出した6けた）が正しいかだけ確かめる（2026年12月20日）
   * 正しければ、ログイン画面が「新しいパスワードを決めてください」に変わる。まだ使用済みにはしない
   * @returns {Promise<{loginId:string}>}
   */
  /**
   * 自分の名前を変える（いつでも。Worker の /set-name が本人の行だけ変える。2026年12月20日）
   * @returns {Promise<{name:string}>}
   */
  async setMyName(name) {   // 自分の名前を変える関数
    const done = await callWorker("/set-name", { name: String(name || "").trim() }, { withLogin: true });   // Worker に頼む
    await me(true);   // 自分の情報を読みなおす
    return done;   // 新しい名前
  },

  async checkFirstCode(loginId, code) {   // 初回パスワードを確かめる関数
    return callWorker("/activate", { loginId: String(loginId).trim(), code: String(code).trim(), check: true });   // Worker に確かめてもらう
  },

  /**
   * はじめての人：店長からもらった ID と初回コードで、パスワードを決める
   * Worker の /activate が確かめて、ログインの人を作る → そのままログイン
   */
  async activate(loginId, code, password, userId = "", name = "") {   // 初回コードでパスワードを決める関数（userId＝自分で決める ID。2026年12月20日）
    if (!password || password.length < CONFIG.PASSWORD_MIN) throw new Error(`パスワードは${CONFIG.PASSWORD_MIN}文字以上にしてください`);   // パスワードが短すぎたら止める
    // ID の欄は名前でもよい（Worker が名前から ID を出して確かめる。2026年11月22日）
    const done = await callWorker("/activate", { loginId: String(loginId).trim(), code: String(code).trim(), password, userId: String(userId || "").trim(), name: String(name || "").trim() });   // 初回コードを確かめてパスワード（と自分の ID）を決める
    return authApi.login(done.loginId || loginId, password);   // そのままログインする（Worker が返した ID で）
  },
};
