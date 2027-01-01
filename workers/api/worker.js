// ============================================================
// workers/api/worker.js — アプリのサーバー（Cloudflare Worker）
// ------------------------------------------------------------
// このファイルは、アプリ（スマホ）ではできない「管理用の鍵が必要なこと」をする
// 小さなサーバーのファイルです（2026年11月6日）。Cloudflare Workers で動かす。
//
// 2つの入口：
//   POST /activate … はじめての方：ID と初回コードを確かめて、Supabase にログインの人を作る
//                    （パスワードを忘れた人も同じ。店長が新しい初回コードを出す）
//   POST /ai       … Gemini を呼ぶ（Gemini の鍵はここにだけ置く）。店長だけ使える
//   POST /push     … プッシュ通知を送る（2026年11月6日）。ログインした人が、同じ会社の人に送れる
//   POST /login-id … 名前でログインする時、名前から ID（数字）を出す（2026年11月22日）
//   POST /set-code … 最初のパスワード（電話番号の下4けた）を初回コードにする。店長だけ（2026年11月22日）
//   POST /set-name … 自分の名前を変える。ログインした本人だけ（2026年12月20日）
//
// Cloudflare に入れる値（Settings → Variables and Secrets）：
//   SUPABASE_URL          … Supabase の Project URL
//   SUPABASE_SERVICE_KEY  … Supabase の Secret key（sb_secret_…。古い画面では service_role key）。秘密！アプリには絶対に入れない
//   GEMINI_API_KEY        … Google AI Studio の鍵（秘密）
//   ALLOWED_ORIGIN        … アプリのURL（wrangler.toml に書いてある）
//   LOGIN_EMAIL_DOMAIN    … アプリの config.js と同じ（login.shiftapp.example.com）
//   VAPID_PUBLIC_KEY      … 通知の鍵（公開してよい方）。はじめての公開の時に GitHub が自動で作って入れる（/vapid で読める）
//   VAPID_PRIVATE_JWK     … 通知の鍵（秘密の方）。GitHub が自動で作って、Worker にだけ入れる（だれも見ない）
//   VAPID_SUBJECT         … 通知を送る人の連絡先（mailto:お店のメール）。GitHub が自動で入れる
// ============================================================

import { sendWebPush } from "./lib/webpush.js";   // 通知を1つ送る道具を読む（暗号の計算は lib/webpush.js）
import { sendTomorrowReminders } from "./lib/reminder.js";   // 「明日はシフトです」の通知を送る道具を読む（2026年11月22日）
import { resolveLoginId } from "./lib/name-login.js";   // 名前から ID を出す道具を読む（2026年11月22日）
import { sendHopeReminders } from "./lib/hope-reminder.js";   // 希望の出し忘れの通知を送る道具を読む（2027年1月1日）
import { deleteOldPhotos, storageRemover } from "./lib/photo-cleanup.js";   // 2年たった写真を消す道具を読む（2026年12月31日）
import { normalizeUserId, isUserId } from "./lib/user-id.js";   // 自分で決める ID の決まりを読む（2026年12月20日）

/** 初回コードを何日使えるか */
const CODE_DAYS = 7;   // 初回コードは7日まで
/** 初回コードの形：4けた（電話番号の下4けた。2026年11月22日）か6けた（店長が出すコード） */
const CODE_PATTERN = /^(\d{4}|\d{6})$/;   // 4けたか6けた
/** 初回コードを何回まちがえたら使えなくするか（総当たりを防ぐ） */
const CODE_TRIES = 5;   // まちがいは5回まで
/** パスワードの一番短い長さ（アプリと同じ） */
const PASSWORD_MIN = 8;   // パスワードの最低の文字数（2026年11月16日：6 → 8）
/** 使ってよい Gemini のモデル（ほかの高いモデルを使われないように） */
const ALLOWED_MODELS = ["gemini-3-flash-preview", "gemini-3.1-flash-lite", "gemini-2.5-flash", "gemini-2.5-flash-lite"];   // 使ってよいモデル
/** Google の Gemini API の住所 */
const GOOGLE_URL = "https://generativelanguage.googleapis.com/v1beta/models";   // Google の Gemini の住所

export default {   // Worker の本体
  /**
   * 決まった時間の仕事（Cron Trigger。wrangler.toml の [triggers]）2026年11月22日
   * 毎日 18:00（日本）に、明日の勤務がある人へ「明日のシフト」の通知を送る
   * @param {object} event  Cloudflare から（いつ動いたか）
   * @param {object} env    Cloudflare に入れた値
   * @param {object} ctx    Cloudflare の道具（waitUntil：終わるまで待つ）
   * @param {object} [deps] テストの時に、にせものの fetch・今の時間を入れる
   */
  async scheduled(event, env, ctx, deps = {}) {   // 決まった時間に動く関数
    const http = deps.fetch || fetch;   // 外へのお願いに使う fetch
    const now = deps.now || new Date(event?.scheduledTime || Date.now());   // 今の時間
    // 2年たったシフトの写真を消す（2026年12月31日。通知の鍵がなくても動く）
    const cleanup = env.SUPABASE_URL && env.SUPABASE_SERVICE_KEY   // Supabase の鍵があれば
      ? deleteOldPhotos(rest(env, http), storageRemover(env, http), now)   // 古い写真を消す
        .then((result) => console.log("古い写真を消した", JSON.stringify(result)))   // 結果を記録
        .catch((error) => console.error("古い写真を消す時にエラー", error?.message))   // エラーを記録
      : Promise.resolve();   // なければ何もしない
    if (ctx?.waitUntil) ctx.waitUntil(cleanup); else await cleanup;   // 終わるまで待つ
    if (!env.VAPID_PRIVATE_JWK || !env.VAPID_PUBLIC_KEY) return;   // 通知の鍵がなければ、通知は送らない
    const job = sendTomorrowReminders(rest(env, http), (sub, payload) => sendWebPush(sub, payload, env, http), now)   // 明日の通知を送る
      .then((result) => console.log("明日のシフトの通知", JSON.stringify(result)))   // 結果を記録（Cloudflare のログ）
      .catch((error) => console.error("明日のシフトの通知でエラー", error?.message));   // エラーを記録（中身は外に出さない）
    if (ctx?.waitUntil) ctx.waitUntil(job); else await job;   // 終わるまで待つ
    // 希望を出し忘れている人に通知（締切の前の日・締切の日。2027年1月1日）
    const hopeJob = sendHopeReminders(rest(env, http), (sub, payload) => sendWebPush(sub, payload, env, http), now)   // 出し忘れの通知
      .then((result) => console.log("希望の出し忘れの通知", JSON.stringify(result)))   // 結果を記録
      .catch((error) => console.error("希望の出し忘れの通知でエラー", error?.message));   // エラーを記録
    if (ctx?.waitUntil) ctx.waitUntil(hopeJob); else await hopeJob;   // 終わるまで待つ
  },

  /**
   * アプリから届いたお願いを受ける
   * @param {Request} request アプリからのお願い
   * @param {object} env      Cloudflare に入れた値
   * @param {object} [deps]   テストの時に、にせものの fetch を入れる
   */
  async fetch(request, env, deps = {}) {   // お願いが来た時に動く関数
    const http = deps.fetch || fetch;                                 // 外へのお願いに使う fetch
    const origin = request.headers.get("Origin") || "";               // どのサイトから来たか
    const cors = corsHeaders(origin, env);                            // ブラウザに返す許可の印
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });   // 確認のお願い（OPTIONS）にはすぐ返す
    // /vapid：通知の鍵の「公開してよい方」だけを返す（公開の時に GitHub が読んで、アプリの config.js に入れる。2026年11月15日）
    if (request.method === "GET" && new URL(request.url).pathname.replace(/\/+$/, "").endsWith("/vapid")) return json({ publicKey: env.VAPID_PUBLIC_KEY || "" }, 200, cors);   // 秘密の方は返さない
    if (request.method !== "POST") return json({ error: "POST だけ受け付けます" }, 405, cors);   // POST 以外はことわる
    if (env.ALLOWED_ORIGIN && origin !== env.ALLOWED_ORIGIN) return json({ error: "このサイトからは使えません" }, 403, cors);   // ほかのサイトからはことわる

    const path = new URL(request.url).pathname.replace(/\/+$/, "");  // 入口（/activate・/ai）
    // 回数の制限（同じ場所から短い時間にたくさん送られたら止める。2026年11月17日）
    const who = request.headers.get("CF-Connecting-IP") || "unknown";   // 送ってきた場所（IPアドレス）
    const strict = path.endsWith("/activate") || path.endsWith("/login-id");   // ログイン前に使える入口は、きびしく数える（2026年11月22日：/login-id も）
    if (!allowed(`${path}:${who}`, strict ? 10 : 60)) return json({ error: "回数が多すぎます。1分ほど待ってからためしてください" }, 429, cors);   // 1分に：初回コードは10回・ほかは60回まで
    let body;                                                         // 送られてきた中身
    try { body = await request.json(); } catch { return json({ error: "中身の形がちがいます" }, 400, cors); }   // 中身を読む（JSON でなければことわる）

    try {   // エラーでも止まらないように
      if (path.endsWith("/activate")) return json(await activate(body, env, http), 200, cors);   // /activate：初回コードでパスワードを決める
      if (path.endsWith("/ai")) return await ai(body, request, env, http, cors);   // /ai：Gemini に送る
      if (path.endsWith("/push")) return json(await push(body, request, env, http), 200, cors);   // /push：スマホに通知を送る
      if (path.endsWith("/login-id")) return json(await loginIdOf(body, env, http), 200, cors);   // /login-id：名前から ID を出す
      if (path.endsWith("/set-code")) return json(await setCode(body, request, env, http), 200, cors);   // /set-code：最初のパスワードを決める（店長）
      if (path.endsWith("/set-name")) return json(await setName(body, request, env, http), 200, cors);   // /set-name：自分の名前を変える（本人）
      return json({ error: "この住所はありません" }, 404, cors);   // それ以外は「ない」
    } catch (error) {   // エラーの時
      // 自分で決めたエラー（fail で作ったもの）だけ文を返す。予想外のエラーは中身を見せない（2026年11月17日）
      if (error.status) return json({ error: error.message }, error.status, cors);   // 決めたエラーの文
      return json({ error: "サーバーでエラーがありました。少し待ってからもう一度ためしてください" }, 500, cors);   // 予想外のエラー
    }
  },
};

// ------------------------------------------------------------
// はじめての方（/activate）
// ------------------------------------------------------------

/**
 * ID と初回コードを確かめて、パスワードを決める
 * check: true の時は、コードが正しいかだけ確かめる（まだ使用済みにしない。2026年12月20日）
 *   → ログイン画面で初回パスワードを入れた時、「新しいパスワードを決めてください」を出す前に確かめるため
 *   まちがえた回数は、ふつうと同じに数える（5回で使えない）
 * userId：はじめての時に本人が決める ID（英数字。なくてもよい。2026年12月20日）
 * name：はじめての時に本人が直す名前（なくてもよい。2026年12月20日）
 * @param {{loginId:string, code:string, password?:string, check?:boolean, userId?:string, name?:string}} body
 */
async function activate({ loginId, code, password, check = false, userId = "", name = "" }, env, http) {   // 初回コードでパスワードを決める関数
  if (!CODE_PATTERN.test(String(code || ""))) throw fail("IDか初回コードが違います", 400);   // コードの形を調べる（4けたか6けた）
  if (!check && (!password || password.length < PASSWORD_MIN)) throw fail(`パスワードは${PASSWORD_MIN}文字以上にしてください`, 400);   // パスワードが短ければことわる
  const db = rest(env, http);                                         // Supabase の表を使う道具
  // ID の欄は名前でもよい（2026年11月22日）。名前なら、その人の ID（数字）にする
  const found = await resolveLoginId(loginId, db);                    // ID を探す
  if (found.duplicate) throw fail("同じ名前の人がいます。店長に ID（数字）を聞いて、ID で入ってください", 409);   // 同じ名前が2人
  const id = found.loginId;                                           // ログインID（数字）
  if (!id) throw fail("IDか初回コードが違います", 400);   // 見つからない
  // 自分で決める ID（あれば）：形と、ほかの人が使っていないかを、コードを使う前に確かめる（2026年12月20日）
  const myId = normalizeUserId(userId);                               // そろえた ID
  if (!check && myId) {   // ID を決める時
    if (!isUserId(myId)) throw fail("ID は半角の英字・数字で3〜20文字（英字を1つ以上）にしてください", 400);   // 形がちがう
    const taken = await db.get(`members?login_name=eq.${encodeURIComponent(myId)}&login_id=neq.${id}&select=id`);   // ほかの人が使っているか（ID はいつも小文字で入れるので、ぴったり同じで調べる）
    if ((taken || []).length) throw fail("その ID はもう使われています。ほかの ID にしてください", 409);   // 使われている（返事が空でも止まらない）
  }
  const myName = check ? "" : cleanName(name);   // 直す名前（あれば）
  if (!check && name && !myName) throw fail("名前は1〜30文字で入れてください", 400);   // 名前の形がちがう
  if (myName) await checkNameFree(myName, `login_id=neq.${id}`, db);   // ほかの人と同じ名前ならことわる（名前でログインできなくなるため）

  // ① 初回コード
  const [row] = await db.get(`login_codes?login_id=eq.${id}&select=*`);   // その人の初回コード
  if (!row || row.used) throw fail("IDか初回コードが違います", 400);   // コードがない・使用済みならことわる
  if (row.attempts >= CODE_TRIES) throw fail("まちがいが多すぎます。店長に新しい初回コードをもらってください", 429);   // まちがいが多すぎればことわる
  if (Date.now() - new Date(row.created_at).getTime() > CODE_DAYS * 86400000) throw fail("初回コードの期限が切れています。店長に新しいコードをもらってください", 400);   // 期限切れならことわる
  // ためした回数を先に1つ足す（同時にたくさん送っても5回をこえないように、前の回数が同じ時だけ足す。2026年11月17日）
  const counted = await db.patchBack(`login_codes?login_id=eq.${id}&attempts=eq.${row.attempts}&used=eq.false`, { attempts: row.attempts + 1 });   // 足せた行
  if (!counted.length) throw fail("同時に送られました。少し待ってからもう一度ためしてください", 409);   // ほかのお願いが先に足した
  if (!sameText(row.code, String(code))) throw fail("IDか初回コードが違います", 400);   // コードがちがえばことわる（時間で見分けられない比べ方）
  if (check) {   // 確かめるだけの時は、ここで返す（コードはまだ使える）
    const [me] = await db.get(`members?login_id=eq.${id}&select=login_name,name`).catch(() => db.get(`members?login_id=eq.${id}&select=name`).catch(() => [null]));   // 店長が先に決めた ID と名前（列がなくても止まらない）
    return { ok: true, loginId: id, check: true, userId: me?.login_name || null, name: me?.name || null };   // 新しいパスワードの画面で、ID・名前の欄に先に入れておく
  }
  // コードを「使用済み」にする（まだ使っていない時だけ＝同じコードを2回使えない）
  const claimed = await db.patchBack(`login_codes?login_id=eq.${id}&used=eq.false&code=eq.${row.code}`, { used: true });   // 使用済みにできた行
  if (!claimed.length) throw fail("IDか初回コードが違います", 400);   // もう使われていた
  try {   // ここから先で失敗したら、コードを元にもどす（もう一度ためせるように）
    return await finishActivate(id, password, env, db, myId, myName);   // パスワードを決める（ID・名前も）
  } catch (error) {   // 失敗した時
    await db.patch(`login_codes?login_id=eq.${id}`, { used: false }).catch(() => {});   // コードを使えるようにもどす
    throw error;   // エラーを返す
  }
}

/** 初回コードが正しかった後：店員を確かめて、ログインの人を作る（またはパスワードを変える） */
async function finishActivate(id, password, env, db, myId = "", myName = "") {   // パスワードを決める関数（myId＝自分で決めた ID、myName＝直した名前）

  // ② 店員
  const [member] = await db.get(`members?login_id=eq.${id}&select=id,auth_id,active`);   // その店員
  if (!member || !member.active) throw fail("このIDは今は使えません（店長に聞いてください）", 400);   // 店員がいない・休止中ならことわる

  // ③ ログインの人を作る（もういればパスワードを変える）
  const email = `${id}@${env.LOGIN_EMAIL_DOMAIN || "login.shiftapp.example.com"}`;      // ログイン用のメールの形
  if (member.auth_id) {   // もうログインの人がいれば
    await db.auth(`admin/users/${member.auth_id}`, "PUT", { password });   // パスワードを変える
  } else {   // いなければ
    const user = await db.auth("admin/users", "POST", { email, password, email_confirm: true });   // 作ったログインの人
    await db.patch(`members?id=eq.${member.id}`, { auth_id: user.id });   // 店員とつなぐ
  }
  await db.patch(`members?id=eq.${member.id}`, { account: "active", ...(myId ? { login_name: myId } : {}), ...(myName ? { name: myName } : {}) });   // アカウントを使える状態にする（自分で決めた ID・名前も入れる）
  return { ok: true, loginId: id };   // 成功（コードはもう使用済みにしてある）。名前で入った時のため、ID も返す
}

// ------------------------------------------------------------
// 名前でログイン（/login-id）・最初のパスワード（/set-code）2026年11月22日
// ------------------------------------------------------------

/**
 * 名前から ID（数字）を出す（ログインの前に使う）
 * パスワードはここでは確かめない（確かめるのは Supabase のログイン）。ID は秘密ではない
 * @param {{name:string}} body 名前（数字でもよい）
 * @returns {Promise<{loginId:string}>}
 */
async function loginIdOf({ name }, env, http) {   // 名前から ID を出す関数
  const found = await resolveLoginId(name, rest(env, http));   // ID を探す
  if (found.duplicate) throw fail("同じ名前の人がいます。店長に ID（数字）を聞いて、ID で入ってください", 409);   // 同じ名前が2人
  if (!found.loginId) throw fail("名前かパスワードが違います", 400);   // 見つからない（いるかいないかは言わない）
  return { loginId: found.loginId };   // ID を返す
}

/**
 * 最初のパスワード（電話番号の下4けた）と、ログインの ID（英数字）を入れる。店長だけ
 * ・code があれば初回コードにする（使える期限・まちがいの回数は、ふつうの初回コードと同じ 7日・5回）
 * ・userId があればログインの ID にする（ほかの人が使っていればことわる。2026年12月20日）
 * @param {{memberId:string, code?:string, userId?:string}} body だれに・どのコード・どの ID
 * @returns {Promise<{loginId:string}>}
 */
async function setCode({ memberId, code, userId }, request, env, http) {   // 最初のパスワード・ID を入れる関数
  const boss = await caller(request, env, http);                     // お願いしてきた人
  if (boss.role !== "manager") throw fail("店長だけが使えます", 403);   // 店長でなければことわる
  if (code !== undefined && !/^\d{4}$/.test(String(code || ""))) throw fail("最初のパスワードは数字4けたです", 400);   // 4けたの数字だけ
  const myId = userId ? normalizeUserId(userId) : "";   // ID（あれば）
  if (myId && !isUserId(myId)) throw fail("ID は半角の英字・数字で3〜20文字（英字を1つ以上）にしてください", 400);   // ID の形
  if (code === undefined && !myId) throw fail("入れるものがありません", 400);   // どちらもない
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(memberId || ""))) throw fail("店員が見つかりません", 400);   // 変な ID はことわる
  const db = rest(env, http);                                        // Supabase の表を使う道具
  const [member] = await db.get(`members?id=eq.${memberId}&company_id=eq.${boss.company_id}&select=id,login_id,account`);   // 同じ会社の、その店員
  if (!member) throw fail("店員が見つかりません", 404);   // いなければことわる
  if (myId) {   // ID を入れる時
    const taken = await db.get(`members?login_name=eq.${encodeURIComponent(myId)}&id=neq.${member.id}&select=id`);   // ほかの人が使っているか
    if ((taken || []).length) throw fail(`ID「${myId}」はもう使われています`, 409);   // 使われている
    await db.patch(`members?id=eq.${member.id}`, { login_name: myId });   // ID を入れる
  }
  if (code !== undefined) {   // 最初のパスワードを入れる時
    await db.upsert("login_codes?on_conflict=login_id", { login_id: member.login_id, code: String(code), used: false, attempts: 0, created_at: new Date().toISOString() });   // 初回コードを入れる（あれば作り直す）
    if (member.account === "none") await db.patch(`members?id=eq.${member.id}`, { account: "invited" });   // アカウントなしなら「招待中」にする
  }
  return { loginId: String(member.login_id), userId: myId || null };   // 数字の ID・ログインの ID を返す
}

/**
 * 自分の名前を変える（ログインした本人だけ。2026年12月20日）
 * 同じ会社に同じ名前の人がいればことわる（名前でログインできなくなるため）
 * @param {{name:string}} body 新しい名前
 * @returns {Promise<{name:string}>}
 */
async function setName({ name }, request, env, http) {   // 自分の名前を変える関数
  const me = await caller(request, env, http);                       // お願いしてきた本人
  const myName = cleanName(name);                                    // そろえた名前
  if (!myName) throw fail("名前は1〜30文字で入れてください", 400);   // 形がちがう
  const db = rest(env, http);                                        // Supabase の表を使う道具
  await checkNameFree(myName, `id=neq.${me.id}&company_id=eq.${me.company_id}`, db);   // ほかの人と同じならことわる
  await db.patch(`members?id=eq.${me.id}`, { name: myName });        // 自分の名前を変える（本人の行だけ）
  return { name: myName };   // 新しい名前
}

/** 名前をそろえる（前後の空白を外し、空白は1つに。1〜30文字でなければ空） */
function cleanName(value) {   // 名前をそろえる関数
  const text = String(value || "").trim().replace(/[\s\u3000]+/g, " ");   // 空白をそろえる
  return text.length >= 1 && text.length <= 30 && !/[<>]/.test(text) ? text : "";   // 長さと変な文字を確かめる
}

/** ほかの人（filter に合う人）が同じ名前を使っていればことわる（空白のちがいは同じとみなす） */
async function checkNameFree(myName, filter, db) {   // 同じ名前を調べる関数
  const people = await db.get(`members?active=eq.true&${filter}&select=name`);   // ほかの人の名前
  const key = (text) => String(text || "").replace(/[\s\u3000]/g, "");   // 空白を外す
  if ((people || []).some((member) => key(member.name) === key(myName))) throw fail("同じ名前の人がいます。名前のあとに何か足してください（例：山田 花子2）", 409);   // 同じ名前
}

// ------------------------------------------------------------
// AI（/ai）
// ------------------------------------------------------------

/**
 * Gemini を呼ぶ。ログイン中の店長だけ
 * @param {{model:string, body:object}} payload  アプリが作った Gemini への中身
 */
async function ai(payload, request, env, http, cors) {   // Gemini に送る関数
  // ①② ログインの印から、だれかを調べて、店長か確かめる
  const member = await caller(request, env, http);                   // お願いしてきた人
  if (member.role !== "manager") throw fail("店長だけが使えます", 403);   // 店長でなければことわる
  // ③ 中身を確かめる
  if (!ALLOWED_MODELS.includes(payload.model)) throw fail("このモデルは使えません", 404);   // 使ってよいモデルでなければことわる
  if (JSON.stringify(payload.body || {}).length > 400_000) throw fail("中身が大きすぎます", 413);   // 大きすぎればことわる
  // ④ Gemini に送って、答えをそのまま返す（鍵はここで足す）
  const res = await http(`${GOOGLE_URL}/${payload.model}:generateContent`, {   // Gemini に送る
    method: "POST",   // 送る方法
    headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },   // Gemini の鍵は Worker が足す
    body: JSON.stringify(payload.body),   // 中身
  });
  return new Response(res.body, { status: res.status, headers: { ...cors, "Content-Type": "application/json" } });   // Gemini の返事をそのまま返す
}

/**
 * お願いしてきた人（ログイン中の店員）を調べる
 * アプリが送ってきた「ログインの印」（Supabase のトークン）を Supabase に見せて確かめる
 * @returns {Promise<{id:string, role:string, active:boolean, company_id:string}>}
 */
async function caller(request, env, http) {   // お願いした人を調べる関数
  const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");   // アプリのログインの印
  if (!token) throw fail("ログインしてください", 401);   // トークンがなければことわる
  const userRes = await http(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SUPABASE_SERVICE_KEY, Authorization: `Bearer ${token}` } });   // Supabase に「この印はだれ？」と聞いた返事
  if (!userRes.ok) throw fail("ログインが切れました。もう一度ログインしてください", 401);   // ログインが切れていればことわる
  const user = await userRes.json();                                 // ログインの人
  const [member] = await rest(env, http).get(`members?auth_id=eq.${user.id}&select=id,role,active,company_id`);   // その店員
  if (!member || !member.active) throw fail("このIDは今は使えません", 403);   // 店員がいない・休止中ならことわる
  return member;   // 店員を返す
}

// ------------------------------------------------------------
// プッシュ通知（/push）2026年11月6日
// ------------------------------------------------------------
// 流れ：アプリがお知らせを保存した時 → ここに「だれに・何を」を送る
//       → その人たちのスマホの宛先（push_subs）を読む → 1台ずつ暗号にして送る
// 暗号のしかたは Web Push の決まり（RFC 8291・RFC 8292）。Cloudflare の中の Web Crypto だけで作る。

/**
 * 通知を送る
 * @param {{memberIds:string[], text:string}} body  だれに・何を
 * @returns {{sent:number, removed:number}} 送った数・使えなくなって消した宛先の数
 */
async function push({ memberIds, text, url }, request, env, http) {   // スマホに通知を送る関数（url＝押した時に開く画面。2027年1月1日）
  const from = await caller(request, env, http);                     // 送る人
  if (!Array.isArray(memberIds) || !memberIds.length || !text) return { sent: 0, removed: 0 };   // 送る人・文がなければ何もしない
  if (!env.VAPID_PRIVATE_JWK || !env.VAPID_PUBLIC_KEY) throw fail("通知の鍵が Worker に入っていません", 500);   // 通知の鍵がなければエラー
  const db = rest(env, http);                                        // Supabase の表を使う道具
  // 宛先のIDは英数字と - _ だけ（変な文字で検索をこわされないように。2026年11月16日）
  const ids = memberIds.slice(0, 200).map(String).filter((id) => /^[A-Za-z0-9_-]{1,64}$/.test(id)).map((id) => `"${id}"`).join(",");   // 宛先の人（200人まで）
  if (!ids) return { sent: 0, removed: 0 };   // 正しい宛先がなければ何もしない
  // 同じ会社の人だけに送る（ほかの会社の人には送れない）
  // 店員が送れるのは店長あてだけ（店員がほかの店員に、にせのお知らせを送れないように。2026年11月16日）
  const onlyBoss = from.role === "manager" ? "" : "&role=eq.manager";   // 店員なら店長だけ
  const people = await db.get(`members?id=in.(${encodeURIComponent(ids)})&company_id=eq.${from.company_id}${onlyBoss}&select=id`);   // 送ってよい人だけ
  if (!people.length) return { sent: 0, removed: 0 };   // いなければ何もしない
  const subs = await db.get(`push_subs?member_id=in.(${encodeURIComponent(people.map((member) => `"${member.id}"`).join(","))})&select=*`);   // スマホの宛先
  const page = /^\.\/#\/[a-z]{1,20}$/.test(String(url || "")) ? url : "./#/home";   // 開く画面（アプリの中の画面だけ。ほかのサイトには飛ばさない）
  const payload = JSON.stringify({ title: "シフト", body: String(text).slice(0, 200), url: page });   // 通知の中身
  let sent = 0;                                                      // 送れた数
  let removed = 0;                                                   // 消した宛先の数
  for (const sub of subs) {   // 宛先ごとに
    const res = await sendWebPush(sub, payload, env, http);   // 通知のサーバーの返事
    if (res.status === 404 || res.status === 410) {                  // もう使われていない宛先（アプリを消した など）
      await db.del(`push_subs?endpoint=eq.${encodeURIComponent(sub.endpoint)}`);   // 使えない宛先は消す
      removed++;   // 消した数を足す
    } else if (res.ok) {   // 送れたら
      sent++;   // 送った数を足す
    }
  }
  return { sent, removed };   // 送った数・消した数を返す
}

// ------------------------------------------------------------
// 小さな道具
// ------------------------------------------------------------

/**
 * Supabase を管理用の鍵で使う道具（決まり RLS を通らない。Worker の中だけ）
 * get … 表を読む ／ patch … 表を直す ／ auth … ログインの人を作る・直す
 */
function rest(env, http) {   // Supabase を管理者として使う道具を作る関数
  const headers = {                                                   // 管理用の鍵
    apikey: env.SUPABASE_SERVICE_KEY,   // 管理者の鍵（Worker の Secret）
    "Content-Type": "application/json",   // 中身は JSON
  };
  // 古い形の鍵（service_role。JWT）の時だけ Authorization にも入れる
  // 新しい形の鍵（sb_secret_…）は JWT ではないので apikey だけで送る（Supabase の決まり）
  if (!String(env.SUPABASE_SERVICE_KEY || "").startsWith("sb_")) headers.Authorization = `Bearer ${env.SUPABASE_SERVICE_KEY}`;   // 古い形の鍵なら Authorization にも入れる
  /** 返事を確かめて中身を返す */
  const read = async (res, what) => {   // 返事を読む
    if (!res.ok) throw fail(`${what}でエラーがありました（${res.status}）`, 500);   // エラーなら止める
    const text = await res.text();   // 返事の文字（足した時の 201 など、中身が空のこともある。2026年11月22日）
    return text ? JSON.parse(text) : null;   // 中身がなければ null
  };
  return {   // 使える操作を返す
    get: async (path) => read(await http(`${env.SUPABASE_URL}/rest/v1/${path}`, { headers }), "読み込み"),   // 読む
    patch: async (path, data) => read(await http(`${env.SUPABASE_URL}/rest/v1/${path}`, { method: "PATCH", headers: { ...headers, Prefer: "return=minimal" }, body: JSON.stringify(data) }), "保存"),   // 変える
    patchBack: async (path, data) => (await read(await http(`${env.SUPABASE_URL}/rest/v1/${path}`, { method: "PATCH", headers: { ...headers, Prefer: "return=representation" }, body: JSON.stringify(data) }), "保存")) || [],   // 変えて、変えた行を返す（条件に合う行がなければ空）
    auth: async (path, method, data) => read(await http(`${env.SUPABASE_URL}/auth/v1/${path}`, { method, headers, body: JSON.stringify(data) }), "アカウント作成"),   // ログインの人の管理
    upsert: async (path, data) => read(await http(`${env.SUPABASE_URL}/rest/v1/${path}`, { method: "POST", headers: { ...headers, Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(data) }), "保存"),   // 足す（同じものがあれば書きかえる。2026年11月22日）
    del: async (path) => read(await http(`${env.SUPABASE_URL}/rest/v1/${path}`, { method: "DELETE", headers: { ...headers, Prefer: "return=minimal" } }), "削除"),   // 消す
  };
}

/**
 * 回数の制限（2026年11月17日）
 * 1分の中で、同じ鍵（入口＋IPアドレス）のお願いが max 回をこえたら false
 * Worker の1つの入れ物の中だけで数える（完全ではないが、大量に送られた時の歯止めになる）
 */
const hits = new Map();   // 鍵ごとの { 数え始めた時刻, 回数 }
function allowed(key, max) {   // 送ってよいか調べる関数
  const now = Date.now();   // 今の時刻
  const hit = hits.get(key);   // 前の記録
  if (!hit || now - hit.start > 60_000) { hits.set(key, { start: now, count: 1 }); }   // 1分すぎたら数えなおす
  else hit.count++;   // 1分の中なら足す
  if (hits.size > 5000) for (const [old, value] of hits) if (now - value.start > 60_000) hits.delete(old);   // 古い記録を消す（ふえすぎないように）
  return hits.get(key).count <= max;   // max 回までOK
}

/** 2つの文字が同じか（どこでちがったかを、かかった時間で見分けられない比べ方） */
function sameText(a, b) {   // 同じか調べる関数
  const left = String(a ?? ""), right = String(b ?? "");   // 文字にする
  let diff = left.length ^ right.length;   // 長さがちがえば、ちがう
  for (let index = 0; index < Math.max(left.length, right.length); index++) diff |= (left.charCodeAt(index) || 0) ^ (right.charCodeAt(index) || 0);   // 1文字ずつ全部比べる
  return diff === 0;   // 全部同じなら true
}

/** 番号つきのエラーを作る */
function fail(message, status) {   // 番号つきのエラーを作る関数
  const error = new Error(message);   // エラー
  error.status = status;   // 番号
  return error;   // 返す
}

/** ブラウザに「このサイトから使ってよい」と知らせる印 */
function corsHeaders(origin, env) {   // ほかのサイトから使うためのヘッダーを作る関数
  return {   // 返す
    "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN || origin || "*",   // 使ってよいサイト
    "Access-Control-Allow-Methods": "POST, OPTIONS",   // 使ってよい方法
    "Access-Control-Allow-Headers": "Content-Type, Authorization",   // 使ってよいヘッダー
    "Vary": "Origin",   // サイトごとにちがう返事
  };
}

/** JSON の返事を作る */
function json(obj, status, headers) {   // JSON で返す関数
  return new Response(JSON.stringify(obj), { status, headers: { ...headers, "Content-Type": "application/json" } });   // 文字にして返す
}
