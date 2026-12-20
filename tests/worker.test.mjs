// ============================================================
// tests/worker.test.mjs — Cloudflare Worker（workers/api/worker.js）のテスト
// ------------------------------------------------------------
// このファイルは、はじめての方（/activate）と AI（/ai）が、
// 正しい時だけ通り、まちがった時は止まるかを、にせものの Supabase・Gemini で確かめるテストのファイルです（2026年11月6日）。
// ============================================================

import test from "node:test";   // テストを書く道具
import assert from "node:assert/strict";   // 答えを確かめる道具
import worker from "../workers/api/worker.js";   // テストする Worker を読む

/** Cloudflare に入れる値（テスト用） */
const env = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_KEY: "service", GEMINI_API_KEY: "gem", ALLOWED_ORIGIN: "https://app.example", LOGIN_EMAIL_DOMAIN: "login.test" };   // テスト用の設定（にせものの鍵）

/**
 * にせものの Supabase・Gemini
 * @param {object} state 表の中身 {code, member, role}
 * @returns {{fetch:Function, calls:object[]}} calls＝送られたお願いの記録
 */
function fakeServer(state) {   // にせもののサーバーを作る関数
  const calls = [];                                                   // 送られたお願い
  /** にせものの返事を作る */
  const ok = (body, status = 200) => new Response(body == null ? null : JSON.stringify(body), { status });   // にせものの返事を作る
  return {   // 使うものを返す
    calls,   // 送られたお願いの記録
    fetch: async (url, init = {}) => {   // にせものの通信
      calls.push({ url, method: init.method || "GET", body: init.body ? JSON.parse(init.body) : null });   // 送られたお願いを記録する
      if (url.includes("/rest/v1/login_codes") && (init.method || "GET") === "GET") return ok(state.code ? [state.code] : []);   // 初回コードを読む時
      if (url.includes("/rest/v1/login_codes") && init.method === "PATCH" && state.code) {   // 初回コードを変える時（本物の Supabase のように、条件に合う時だけ変える）
        const query = new URL(url).searchParams;   // 条件
        const fits = [...query.entries()].every(([key, value]) => key === "login_id" || String(state.code[key]) === value.replace(/^eq\./, ""));   // 条件に合うか
        if (!fits) return ok([]);   // 合わなければ何も変えない
        Object.assign(state.code, JSON.parse(init.body));   // 変える
        return ok([{ ...state.code }]);   // 変えた行
      }
      if (url.includes("/rest/v1/members?login_id")) return ok(state.member ? [state.member] : []);   // ログインIDで店員を読む時
      if (url.includes("/rest/v1/members?auth_id")) return ok([{ role: state.role, active: true }]);   // ログインした人で店員を読む時
      if (url.includes("/rest/v1/")) return ok(null, 204);   // それ以外の表の操作はOK
      if (url.endsWith("/auth/v1/admin/users")) return ok({ id: "new-auth-id" });   // ログインの人を作る時
      if (url.includes("/auth/v1/admin/users/")) return ok({ id: "old" });   // パスワードを変える時
      if (url.endsWith("/auth/v1/user")) return init.headers.Authorization === "Bearer good" ? ok({ id: "u1" }) : ok({}, 401);   // トークンが good ならログイン中
      if (url.includes("generativelanguage")) return ok({ candidates: [] });   // Gemini への送信
      return ok({}, 404);   // それ以外は「ない」
    },
  };
}

/** アプリからのお願いを作る */
const req = (path, body, headers = {}) => new Request(`https://api.example${path}`, {   // Worker へのお願いを作る
  method: "POST", headers: { Origin: "https://app.example", "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),   // 送る方法・ヘッダー・中身
});

/** 今の日時（初回コードを出した時） */
const now = new Date().toISOString();   // 今の時間

test("はじめての方：コードが合えばログインの人を作り、コードを使用済みにする", async () => {   // テスト：正しいコード
  const server = fakeServer({ code: { login_id: "2004", code: "123456", used: false, attempts: 0, created_at: now }, member: { id: "m1", auth_id: null, active: true } });   // にせものの Supabase・Gemini
  const res = await worker.fetch(req("/activate", { loginId: "2004", code: "123456", password: "abcdefgh" }), env, { fetch: server.fetch });   // Worker の返事
  assert.equal(res.status, 200);   // 成功
  const created = server.calls.find((call) => call.url.endsWith("/auth/v1/admin/users"));   // ログインの人を作ったお願い
  assert.equal(created.body.email, "2004@login.test");   // ID がメールの形になっている
  assert.ok(server.calls.some((call) => call.method === "PATCH" && call.body.used === true));   // コードが使用済みになった
});

test("はじめての方：コードがちがうと止まり、まちがえた回数が増える。5回で使えなくなる", async () => {   // テスト：まちがったコード
  const server = fakeServer({ code: { login_id: "2004", code: "123456", used: false, attempts: 2, created_at: now }, member: { id: "m1", active: true } });   // にせものの Supabase・Gemini
  const res = await worker.fetch(req("/activate", { loginId: "2004", code: "000000", password: "abcdefgh" }), env, { fetch: server.fetch });   // Worker の返事
  assert.equal(res.status, 400);   // 失敗
  assert.ok(server.calls.some((call) => call.method === "PATCH" && call.body.attempts === 3));   // まちがえた回数が増えた
  const locked = fakeServer({ code: { login_id: "2004", code: "123456", used: false, attempts: 5, created_at: now }, member: { id: "m1", active: true } });   // にせものの Supabase・Gemini
  const res2 = await worker.fetch(req("/activate", { loginId: "2004", code: "123456", password: "abcdefgh" }), env, { fetch: locked.fetch });   // Worker の返事
  assert.equal(res2.status, 429);   // 5回で使えない
});

test("はじめての方：期限切れのコード・ほかのサイトからのお願いは止まる", async () => {   // テスト：期限切れ・ほかのサイト
  const old = new Date(Date.now() - 8 * 86400000).toISOString();   // 8日前（期限切れ）
  const server = fakeServer({ code: { login_id: "2004", code: "123456", used: false, attempts: 0, created_at: old }, member: { id: "m1", active: true } });   // にせものの Supabase・Gemini
  assert.equal((await worker.fetch(req("/activate", { loginId: "2004", code: "123456", password: "abcdefgh" }), env, { fetch: server.fetch })).status, 400);   // 期限切れは失敗
  const evil = req("/activate", { loginId: "2004", code: "123456", password: "abcdefgh" }, { Origin: "https://evil.example" });   // ほかのサイトからのお願い
  assert.equal((await worker.fetch(evil, env, { fetch: server.fetch })).status, 403);   // ことわる
});

test("AI：ログインした店長だけ Gemini に送れる（鍵は Worker が足す）", async () => {   // テスト：AI
  const boss = fakeServer({ role: "manager" });   // にせものの Supabase・Gemini
  const ok = await worker.fetch(req("/ai", { model: "gemini-3-flash-preview", body: { contents: [] } }, { Authorization: "Bearer good" }), env, { fetch: boss.fetch });   // Worker の返事
  assert.equal(ok.status, 200);   // 店長は成功
  assert.ok(boss.calls.some((call) => call.url.includes("generativelanguage")));   // Gemini に送られた
  const staff = fakeServer({ role: "staff" });   // にせものの Supabase・Gemini
  assert.equal((await worker.fetch(req("/ai", { model: "gemini-3-flash-preview", body: {} }, { Authorization: "Bearer good" }), env, { fetch: staff.fetch })).status, 403);   // 店員はことわる
  assert.equal((await worker.fetch(req("/ai", { model: "gemini-3-flash-preview", body: {} }, { Authorization: "Bearer bad" }), env, { fetch: boss.fetch })).status, 401);   // ログインしていない人はことわる
  assert.equal((await worker.fetch(req("/ai", { model: "gemini-ultra", body: {} }, { Authorization: "Bearer good" }), env, { fetch: boss.fetch })).status, 404);   // 許していないモデルはことわる
});

test("/vapid：通知の鍵の公開してよい方だけを返す（秘密の方は返さない）", async () => {   // テスト：通知の鍵（2026年11月15日）
  const env2 = { VAPID_PUBLIC_KEY: "PUBKEY", VAPID_PRIVATE_JWK: "{\"d\":\"SECRET\"}" };   // 鍵が入っている Worker
  const res = await worker.fetch(new Request("https://api.example/vapid"), env2);   // GET で聞く
  assert.equal(res.status, 200);   // 成功
  const text = await res.text();   // 返事の文字
  assert.deepEqual(JSON.parse(text), { publicKey: "PUBKEY" });   // 公開してよい方だけ
  assert.ok(!text.includes("SECRET"));   // 秘密の方は入っていない
  const empty = await worker.fetch(new Request("https://api.example/vapid"), {});   // 鍵がない Worker
  assert.deepEqual(await empty.json(), { publicKey: "" });   // 空で返す
});

test("/push：店員は店長あてにしか送れない・変なIDは捨てる（2026年11月16日）", async () => {   // テスト：通知の宛先をしぼる
  const asked = [];   // Worker が Supabase に聞いた住所
  const fakeFetch = async (url) => {   // にせものの Supabase
    asked.push(String(url));   // 記録
    if (String(url).includes("/auth/v1/user")) return new Response(JSON.stringify({ id: "u1" }), { status: 200 });   // ログインの人
    if (String(url).includes("members?auth_id")) return new Response(JSON.stringify([{ id: "m1", role: "staff", active: true, company_id: "c1" }]), { status: 200 });   // 店員
    return new Response("[]", { status: 200 });   // ほかは空
  };
  const env2 = { SUPABASE_URL: "https://db.example", SUPABASE_SERVICE_KEY: "sb_secret_x", VAPID_PUBLIC_KEY: "p", VAPID_PRIVATE_JWK: "{}" };   // Worker の値
  const request = new Request("https://api.example/push", { method: "POST", headers: { Authorization: "Bearer t", "Content-Type": "application/json" }, body: JSON.stringify({ memberIds: ["m2", "bad\"),id.neq.(x"], text: "にせのお知らせ" }) });   // 店員から
  await worker.fetch(request, env2, { fetch: fakeFetch });   // 送る
  const query = decodeURIComponent(asked.find((url) => url.includes("members?id=in.")) || "");   // 宛先をしぼる問い合わせ
  assert.ok(query.includes("role=eq.manager"), "店員なのに店長以外にも送れる");   // 店長だけ
  assert.ok(!query.includes("bad"), "変なIDが入っている");   // 変なIDは捨てた
});

test("はじめての方：同じ正しいコードを同時に2回送っても、通るのは1回だけ（2026年11月17日）", async () => {   // テスト：同時に使う
  const state = { code: { login_id: "2004", code: "123456", used: false, attempts: 0, created_at: now }, member: { id: "m1", active: true } };   // 1つのデータベース
  const server = fakeServer(state);   // にせものの Supabase
  const send = () => worker.fetch(req("/activate", { loginId: "2004", code: "123456", password: "abcdefgh" }, { "CF-Connecting-IP": "10.0.0.9" }), env, { fetch: server.fetch });   // 送る
  const results = await Promise.all([send(), send()]);   // 同時に2回
  assert.equal(results.filter((res) => res.status === 200).length, 1, "2回とも通ってしまった");   // 通るのは1回だけ
  assert.equal(state.code.used, true);   // 使用済み
});

test("はじめての方：同じ場所から1分に10回をこえると止まる・予想外のエラーは中身を見せない（2026年11月17日）", async () => {   // テスト：回数の制限・エラー
  const server = fakeServer({ code: null, member: null });   // コードがない
  let last;   // 最後の返事
  for (let index = 0; index < 11; index++) last = await worker.fetch(req("/activate", { loginId: "2004", code: "000000", password: "abcdefgh" }, { "CF-Connecting-IP": "10.0.0.77" }), env, { fetch: server.fetch });   // 11回送る
  assert.equal(last.status, 429);   // 11回目は止まる
  const broken = async () => { throw new TypeError("secret internal detail"); };   // こわれた通信
  const res = await worker.fetch(req("/activate", { loginId: "2004", code: "000000", password: "abcdefgh" }, { "CF-Connecting-IP": "10.0.0.78" }), env, { fetch: broken });   // 送る
  assert.equal(res.status, 500);   // エラー
  assert.ok(!(await res.text()).includes("secret internal detail"), "中の文が見えている");   // 中身は見せない
});

// ------------------------------------------------------------
// 名前でログイン・最初のパスワード＝電話番号の下4けた（2026年11月22日）
// ------------------------------------------------------------

/**
 * 名前で探す時のにせものの Supabase（働いている人の名前の一覧を返す）
 * @param {object} state fakeServer と同じ ＋ people（名前の一覧）
 */
function fakeWithPeople(state) {   // 名前の一覧も返すにせもの
  const base = fakeServer(state);   // もとのにせもの
  const fetch = async (url, init = {}) => {   // 名前の一覧だけ先に返す
    if (url.includes("/rest/v1/members?active=eq.true")) { base.calls.push({ url, method: "GET" }); return new Response(JSON.stringify(state.people || []), { status: 200 }); }   // 名前の一覧
    if (url.includes("/rest/v1/members?id=eq.")) { base.calls.push({ url, method: "GET" }); return new Response(JSON.stringify(state.target ? [state.target] : []), { status: 200 }); }   // コードを出す店員
    if (url.includes("/rest/v1/members?auth_id")) return new Response(JSON.stringify([{ id: "boss", role: state.role, active: true, company_id: "c1" }]), { status: 200 });   // ログインした人（会社つき）
    if (url.includes("/rest/v1/login_codes?on_conflict")) { base.calls.push({ url, method: init.method, body: JSON.parse(init.body) }); return new Response(null, { status: 201 }); }   // 初回コードを入れる
    return base.fetch(url, init);   // ほかは、もとのにせもの
  };
  return { calls: base.calls, fetch };   // 使うもの
}

test("名前で：はじめての方は「名前＋下4けた」で入れて、ID を返す（空白ちがいも同じ人）", async () => {   // テスト：名前で activate
  const server = fakeWithPeople({ people: [{ login_id: "2010", name: "テスト 花子" }, { login_id: "2011", name: "テスト太郎" }], code: { login_id: "2010", code: "5678", used: false, attempts: 0, created_at: now }, member: { id: "m1", auth_id: null, active: true } });   // にせもの
  const res = await worker.fetch(req("/activate", { loginId: "テスト花子", code: "5678", password: "abcdefgh" }), env, { fetch: server.fetch });   // 名前で
  assert.equal(res.status, 200);   // 成功
  assert.equal((await res.json()).loginId, "2010");   // ID を返す
  assert.ok(server.calls.some((call) => call.url.includes("login_codes?login_id=eq.2010")));   // その人のコードを見た
});

test("名前で：同じ名前が2人なら止まる・いない名前は「違います」", async () => {   // テスト：同じ名前・いない名前
  const twins = fakeWithPeople({ people: [{ login_id: "2010", name: "テスト花子" }, { login_id: "2012", name: "テスト 花子" }] });   // 同じ名前が2人
  assert.equal((await worker.fetch(req("/login-id", { name: "テスト花子" }), env, { fetch: twins.fetch })).status, 409);   // 分からないので止まる
  const none = fakeWithPeople({ people: [] });   // だれもいない
  const res = await worker.fetch(req("/login-id", { name: "だれか" }), env, { fetch: none.fetch });   // いない名前
  assert.equal(res.status, 400);   // 違います
  const one = fakeWithPeople({ people: [{ login_id: "2010", name: "テスト花子" }] });   // 1人
  assert.deepEqual(await (await worker.fetch(req("/login-id", { name: "テスト花子" }), env, { fetch: one.fetch })).json(), { loginId: "2010" });   // ID を返す
});

test("/set-code：店長だけが、同じ会社の人に4けたの最初のパスワードを入れられる", async () => {   // テスト：最初のパスワード
  const boss = fakeWithPeople({ role: "manager", target: { id: "m9", login_id: "2020", account: "none" } });   // 店長
  const ok = await worker.fetch(req("/set-code", { memberId: "m9", code: "1234" }, { Authorization: "Bearer good" }), env, { fetch: boss.fetch });   // 入れる
  assert.equal(ok.status, 200);   // 成功
  const saved = boss.calls.find((call) => call.url.includes("login_codes?on_conflict"));   // 入れたお願い
  assert.equal(saved.body.code, "1234");   // 4けた
  assert.equal(saved.body.attempts, 0);   // まちがいの回数は0から
  assert.ok(boss.calls.some((call) => call.url.includes("company_id=eq.c1")), "同じ会社の人だけ");   // 会社でしぼっている
  const staff = fakeWithPeople({ role: "staff", target: { id: "m9", login_id: "2020" } });   // 店員
  assert.equal((await worker.fetch(req("/set-code", { memberId: "m9", code: "1234" }, { Authorization: "Bearer good" }), env, { fetch: staff.fetch })).status, 403);   // 店員はことわる
  assert.equal((await worker.fetch(req("/set-code", { memberId: "m9", code: "12" }, { Authorization: "Bearer good" }), env, { fetch: boss.fetch })).status, 400);   // 4けたでなければことわる
});

test("はじめての方：4けたのコードも、まちがい5回で使えなくなる", async () => {   // テスト：4けたの総当たり
  const locked = fakeServer({ code: { login_id: "2004", code: "5678", used: false, attempts: 5, created_at: now }, member: { id: "m1", active: true } });   // 5回まちがえた
  assert.equal((await worker.fetch(req("/activate", { loginId: "2004", code: "5678", password: "abcdefgh" }), env, { fetch: locked.fetch })).status, 429);   // 使えない
});

test("初回パスワードの確認だけ（check）：正しくても使用済みにしない・まちがいは数える（2026年12月20日）", async () => {   // テスト：確認だけ
  const server = fakeServer({ code: { login_id: "2004", code: "5678", used: false, attempts: 0, created_at: now }, member: { id: "m1", auth_id: null, active: true } });   // にせもの
  const ok = await worker.fetch(req("/activate", { loginId: "2004", code: "5678", check: true }), env, { fetch: server.fetch });   // 確かめるだけ（パスワードなし）
  assert.equal(ok.status, 200);   // 正しい
  assert.ok(!server.calls.some((call) => call.method === "PATCH" && call.body?.used === true), "使用済みにしていない");   // まだ使える
  assert.ok(!server.calls.some((call) => call.url.includes("/auth/v1/admin/users")), "ログインの人は作らない");   // まだ作らない
  const bad = await worker.fetch(req("/activate", { loginId: "2004", code: "0000", check: true }), env, { fetch: server.fetch });   // まちがい
  assert.equal(bad.status, 400);   // 違います
  assert.equal(server.calls.filter((call) => call.method === "PATCH" && "attempts" in (call.body || {})).at(-1).body.attempts, 2);   // まちがいも数えた
  const real = await worker.fetch(req("/activate", { loginId: "2004", code: "5678", password: "abcdefgh" }), env, { fetch: server.fetch });   // 本番（新しいパスワード）
  assert.equal(real.status, 200);   // 決められた
  assert.ok(server.calls.some((call) => call.method === "PATCH" && call.body?.used === true));   // ここで使用済み
  const again = await worker.fetch(req("/activate", { loginId: "2004", code: "5678", check: true }), env, { fetch: server.fetch });   // もう一度
  assert.equal(again.status, 400);   // 使用済みなので使えない
});

test("名前で：フルネームがなければシフトの名前（ニックネーム）でも入れる。列がまだなくても名前で入れる（2026年12月20日）", async () => {   // テスト：ニックネーム
  const one = fakeWithPeople({ people: [{ login_id: "2030", name: "加藤 テスト子", short_name: "加藤(さ)" }] });   // 1人
  assert.deepEqual(await (await worker.fetch(req("/login-id", { name: "加藤(さ)" }), env, { fetch: one.fetch })).json(), { loginId: "2030" });   // ニックネームで
  assert.deepEqual(await (await worker.fetch(req("/login-id", { name: "加藤テスト子" }), env, { fetch: one.fetch })).json(), { loginId: "2030" });   // フルネームで
  // short_name の列がない Supabase（SQL を動かす前）：1回目はエラー、2回目（名前だけ）で読める
  const old = async (url) => (String(url).includes("short_name") ? new Response("{}", { status: 400 }) : new Response(JSON.stringify([{ login_id: "2031", name: "テスト 一" }]), { status: 200 }));   // にせもの
  assert.deepEqual(await (await worker.fetch(req("/login-id", { name: "テスト一" }), env, { fetch: old })).json(), { loginId: "2031" });   // 名前で入れる
});

/** 回数の制限（1分10回）にかからないように、テストごとに別の場所（IP）から送る */
let ipNo = 0;   // 場所の番号
const reqFrom = (path, body, headers = {}) => req(path, body, { "CF-Connecting-IP": `10.0.0.${++ipNo}`, ...headers });   // 別の場所からのお願い

test("はじめての時に自分の ID を決める：形がちがう・使われている ID はことわる。決めた ID で入れる（2026年12月20日）", async () => {   // テスト：自分の ID
  const fresh = () => ({ code: { login_id: "2040", code: "1234", used: false, attempts: 0, created_at: now }, member: { id: "m40", auth_id: null, active: true } });   // にせものの中身
  const bad = fakeServer(fresh());   // にせもの
  assert.equal((await worker.fetch(reqFrom("/activate", { loginId: "2040", code: "1234", password: "abcdefgh", userId: "12345" }), env, { fetch: bad.fetch })).status, 400);   // 数字だけはだめ
  assert.equal((await worker.fetch(reqFrom("/activate", { loginId: "2040", code: "1234", password: "abcdefgh", userId: "はなこ" }), env, { fetch: bad.fetch })).status, 400);   // ひらがなはだめ
  assert.ok(!bad.calls.some((call) => call.body?.used === true), "形がちがう時はコードを使わない");   // コードはそのまま
  const ok = fakeServer(fresh());   // にせもの
  const res = await worker.fetch(reqFrom("/activate", { loginId: "2040", code: "1234", password: "abcdefgh", userId: "Hanako22" }), env, { fetch: ok.fetch });   // 決める
  assert.equal(res.status, 200);   // 成功
  assert.ok(ok.calls.some((call) => call.method === "PATCH" && call.body?.login_name === "hanako22"), "小文字で入れる");   // ID を保存
  const who = fakeWithPeople({ people: [{ login_id: "2040", name: "テスト 花子", login_name: "hanako22" }] });   // 決めたあと
  assert.deepEqual(await (await worker.fetch(reqFrom("/login-id", { name: "HANAKO22" }), env, { fetch: who.fetch })).json(), { loginId: "2040" });   // ID で入れる（大文字でも）
});

test("自分の ID：ほかの人が使っている ID はことわり、コードは使わない（2026年12月20日）", async () => {   // テスト：使われている ID
  const base = fakeServer({ code: { login_id: "2041", code: "1234", used: false, attempts: 0, created_at: now }, member: { id: "m41", auth_id: null, active: true } });   // にせもの
  const fetch = async (url, init = {}) => (String(url).includes("members?login_name=eq.") ? new Response(JSON.stringify([{ id: "other" }]), { status: 200 }) : base.fetch(url, init));   // その ID はもう使われている
  const res = await worker.fetch(reqFrom("/activate", { loginId: "2041", code: "1234", password: "abcdefgh", userId: "taken01" }), env, { fetch });   // 決める
  assert.equal(res.status, 409);   // ことわる
  assert.ok(!base.calls.some((call) => call.body?.used === true), "コードは使わない");   // もう一度ためせる
});

test("名前：はじめての時に直せる・いつでも自分で変えられる・同じ名前はことわる（2026年12月20日）", async () => {   // テスト：名前
  const first = fakeServer({ code: { login_id: "2050", code: "123456", used: false, attempts: 0, created_at: now }, member: { id: "m50", auth_id: null, active: true } });   // にせもの
  const res = await worker.fetch(reqFrom("/activate", { loginId: "2050", code: "123456", password: "abcdefgh", userId: "test50", name: "テスト　 花子" }), env, { fetch: first.fetch });   // 名前も直す
  assert.equal(res.status, 200);   // 成功
  assert.ok(first.calls.some((call) => call.method === "PATCH" && call.body?.name === "テスト 花子"), "空白をそろえて入れる");   // 名前を保存
  // いつでも：ログインした本人の名前だけ変える
  const asked = [];   // 送られたお願い
  const fetch = async (url, init = {}) => {   // にせもの
    asked.push({ url: String(url), method: init.method || "GET", body: init.body ? JSON.parse(init.body) : null });   // 記録
    if (String(url).endsWith("/auth/v1/user")) return new Response(JSON.stringify({ id: "u9" }), { status: 200 });   // ログインの人
    if (String(url).includes("members?auth_id")) return new Response(JSON.stringify([{ id: "me9", role: "staff", active: true, company_id: "c1" }]), { status: 200 });   // 本人
    if (String(url).includes("select=name")) return new Response(JSON.stringify([{ name: "同じ 名前" }]), { status: 200 });   // ほかの人の名前
    return new Response(null, { status: 204 });   // ほかはOK
  };
  const ok = await worker.fetch(reqFrom("/set-name", { name: "新しい 名前" }, { Authorization: "Bearer t" }), env, { fetch });   // 変える
  assert.equal(ok.status, 200);   // 成功
  assert.ok(asked.some((call) => call.method === "PATCH" && call.url.includes("members?id=eq.me9") && call.body.name === "新しい 名前"), "本人の行だけ");   // 本人だけ
  assert.equal((await worker.fetch(reqFrom("/set-name", { name: "同じ名前" }, { Authorization: "Bearer t" }), env, { fetch })).status, 409);   // 同じ名前はことわる
  assert.equal((await worker.fetch(reqFrom("/set-name", { name: "" }, { Authorization: "Bearer t" }), env, { fetch })).status, 400);   // 空はだめ
  assert.equal((await worker.fetch(reqFrom("/set-name", { name: "x" }), env, { fetch })).status, 401);   // ログインしていなければだめ
});
