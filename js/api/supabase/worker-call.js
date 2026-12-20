// ============================================================
// api/supabase/worker-call.js — Cloudflare Worker（アプリのサーバー）にお願いを送る
// ------------------------------------------------------------
// このファイルは、Worker の入口（/login-id・/set-code など）に送って、返事を受け取る道具のファイルです（2026年11月22日）。
// ・withLogin: true なら、ログインの印（Supabase のトークン）をつけて送る（店長だけの入口など）
// ・失敗した時は、Worker が返した文をそのままエラーにする（「名前かパスワードが違います」など）
// ============================================================

import { CONFIG } from "../../config.js";   // 設定を読む
import { supabaseClient } from "./core.js";   // Supabase の道具を読む

/**
 * Worker に送る
 * @param {string} path  入口（例 "/login-id"）
 * @param {object} body  送る中身
 * @param {object} [options]
 * @param {boolean} [options.withLogin] ログインの印をつけるか
 * @returns {Promise<object>} Worker の返事
 */
export async function callWorker(path, body, { withLogin = false } = {}) {   // Worker に送る関数
  if (!CONFIG.API_WORKER_URL) throw new Error("サーバー（Worker）のURLが設定されていません（config.js の API_WORKER_URL）");   // 住所がなければ止める
  const headers = { "Content-Type": "application/json" };   // 中身は JSON
  if (withLogin) {   // ログインの印をつける時
    const token = (await (await supabaseClient()).auth.getSession()).data?.session?.access_token;   // ログインの印
    if (!token) throw new Error("ログインしてください");   // ログインしていなければ止める
    headers.Authorization = `Bearer ${token}`;   // 印をつける
  }
  let res;   // Worker の返事
  try {   // 通信が失敗しても止まらないように
    res = await fetch(`${CONFIG.API_WORKER_URL.replace(/\/$/, "")}${path}`, { method: "POST", headers, body: JSON.stringify(body) });   // 送る
  } catch {   // 通信できなかった時
    throw new Error("サーバーにつながりません（電波を確認してください）");   // 電波のエラー
  }
  const data = await res.json().catch(() => ({}));   // 返事の中身
  if (!res.ok) throw new Error(data.error || "うまくいきませんでした");   // だめならエラー
  return data;   // 返事を返す
}
