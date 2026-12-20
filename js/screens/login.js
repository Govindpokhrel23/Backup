// ============================================================
// screens/login.js — ログイン画面
// ------------------------------------------------------------
// このファイルは、ログイン画面のファイルです。
// ・ID の欄は「名前」でも「ID（数字）」でもよい（2026年11月22日）
// ・はじめての人も、同じ画面で入る（2026年12月20日）
//     名前 ＋ 初回パスワード（電話番号の下4けた。または店長が出した6けた）を入れる
//     → 正しければ「新しいパスワードを決めてください」に自動で変わる
//     → 自分の ID（半角の英数字。例 hanako22）もここで決める（2026年12月20日。次からは ID でも名前でも入れる）
//     → 決めたら、そのままログイン。初回パスワードはもう使えない（使用済み）
//   ※ 自分で決めるパスワードは8文字以上なので、4けた・6けたの数字は「初回パスワード」とわかる
// ・一度ログインしたら、ログアウトするまで残る
// ============================================================

import { createElement, mount } from "../lib/dom.js";   // 画面の部品の道具を読む
import { api } from "../api/index.js";   // データの窓口を読む
import { state, loadStoreInfo } from "../store.js";   // アプリの状態・店舗を読む関数
import { go } from "../router.js";   // 画面を移動する道具を読む
import { CONFIG } from "../config.js";   // 設定を読む
import { normalizeUserId, isUserId } from "../lib/user-id.js";   // 自分で決める ID の決まり（2026年12月20日）

/** 初回パスワードの形（4けた＝電話番号の下4けた、6けた＝店長が出したコード） */
const FIRST_CODE = /^(\d{4}|\d{6})$/;   // 4けたか6けたの数字

/** ログインの画面を描く */
export async function renderLogin(app) {   // ログイン画面を描く関数
  let mode = "login";   // "login"＝ふつう / "newpw"＝新しいパスワードを決める
  let first = null;     // 初回パスワードが正しかった時の { id, code }（新しいパスワードを決める時に使う）
  draw();   // はじめに描く

  /** 画面を描く */
  function draw() {   // 画面を描く関数
    const error = createElement("div", { class: "notice notice--danger", hidden: true });   // エラーを出す所
    /** エラーの文を出す */
    const showError = (message) => { error.textContent = message; error.hidden = false; };   // エラーを出す関数

    // ---------- ログイン（はじめての人も同じ） ----------
    const loginForm = () => {   // ログインの入力を作る
      const id = createElement("input", { class: "input", autocomplete: "username", autocapitalize: "none", placeholder: "例：hanako22 または 山田 花子" });   // ID か名前の欄
      const pw = createElement("input", { class: "input", type: "password", autocomplete: "current-password" });   // パスワードの欄
      /** 「ログイン」を押した時 */
      const submit = async (event) => {   // ログインボタンを押した時
        event.preventDefault();   // ページが読みなおされないように
        error.hidden = true;   // エラーの文を隠す
        const name = id.value.trim();   // 名前（ID）
        const password = pw.value;   // パスワード
        // 4けた・6けたの数字 → 初回パスワードかもしれないので、先に確かめる
        if (FIRST_CODE.test(password)) {   // 初回パスワードの形なら
          try {   // 確かめる
            const checked = await api.checkFirstCode(name, password);   // 正しいか確かめる（まだ使用済みにしない）
            first = { id: checked.loginId || name, code: password, userId: checked.userId || "", name: checked.name || "" };   // 覚えておく（店長が先に決めた ID・名前も）
            mode = "newpw";   // 新しいパスワードを決める画面へ
            draw();   // 描きなおす
            return;   // ここまで
          } catch (firstError) {   // 初回パスワードではなかった
            // 見本（テスト版）のパスワードは 1234 なので、ふつうのログインもためす
            try { await finish(await api.login(name, password)); return; }   // ふつうに入れた
            catch { showError(/多すぎ|期限|同じ名前|つながりません/.test(firstError.message) ? firstError.message : "名前かパスワードが違います"); return; }   // 回数・期限などはその文、ほかは「違います」
          }
        }
        try {   // ふつうのログイン
          await finish(await api.login(name, password));   // ログインする
        } catch (err) {   // 失敗した時
          showError(err.message);   // エラーを出す
        }
      };
      return createElement("form", { class: "card", onsubmit: submit },   // 入力の入れ物
        createElement("label", { class: "field" }, "ID（または名前）", id),   // ID か名前の欄
        createElement("label", { class: "field" }, "パスワード", pw),   // パスワードの欄
        error,   // エラーの文
        createElement("button", { class: "btn btn--primary btn--block", type: "submit" }, "ログイン"),   // ログインボタン
        createElement("p", { class: "home-muted", style: { margin: 0, fontSize: "13px" } },   // はじめての人への説明
          "はじめての方：名前と、パスワードに「電話番号の下4けた」を入れてください。次に自分の ID とパスワードを決める画面が出ます"),   // 説明
      );
    };

    // ---------- 新しいパスワードを決める（初回パスワードが正しかった時） ----------
    const newPasswordForm = () => {   // 新しいパスワードの入力を作る
      const myName = createElement("input", { class: "input", autocomplete: "name", value: first?.name || "", placeholder: "例：山田 花子" });   // 名前の欄（2026年12月20日：直せる）
      const userId = createElement("input", { class: "input", autocomplete: "username", autocapitalize: "none", spellcheck: "false", inputmode: "email", placeholder: "例：hanako22", value: first?.userId || "" });   // 自分の ID の欄（店長が先に決めた ID が入っている。変えてもよい）
      const pw1 = createElement("input", { class: "input", type: "password", autocomplete: "new-password" });   // 新しいパスワードの欄
      const pw2 = createElement("input", { class: "input", type: "password", autocomplete: "new-password" });   // もう一度入れる欄
      /** 「決める」を押した時 */
      const submit = async (event) => {   // ボタンを押した時
        event.preventDefault();   // ページが読みなおされないように
        error.hidden = true;   // エラーの文を隠す
        if (!myName.value.trim()) { showError("名前を入れてください"); return; }   // 名前がない
        if (!isUserId(userId.value)) { showError("ID は半角の英字・数字で3〜20文字（英字を1つ以上）にしてください"); return; }   // ID の形
        if (pw1.value.length < CONFIG.PASSWORD_MIN) { showError(`パスワードは${CONFIG.PASSWORD_MIN}文字以上にしてください`); return; }   // 短すぎる
        if (pw1.value !== pw2.value) { showError("パスワードが2回とも同じになっていません"); return; }   // 2回がちがう
        try {   // 失敗しても止まらないように
          await finish(await api.activate(first.id, first.code, pw1.value, normalizeUserId(userId.value), myName.value.trim()));   // 名前・ID・パスワードを決めてログイン（初回パスワードは使用済みになる）
          first = null;   // 忘れる
        } catch (err) {   // 失敗した時
          showError(err.message);   // エラーを出す
        }
      };
      return createElement("form", { class: "card", onsubmit: submit },   // 入力の入れ物
        createElement("h2", { class: "card__title" }, "名前・ID・新しいパスワードを決めてください"),   // 見出し
        createElement("p", { style: { margin: 0, fontSize: "14px" } }, `次からは、この ID（名前でもよい）とパスワードで入ります。最初のパスワードはもう使えなくなります。`),   // 説明
        createElement("label", { class: "field" }, "名前（苗字 名前。まちがっていたら直す。あとからも設定で変えられる）", myName),   // 名前の欄
        createElement("label", { class: "field" }, "自分の ID（半角の英字・数字 3〜20文字。このままでも、変えてもよい）", userId),   // ID の欄
        createElement("label", { class: "field" }, `新しいパスワード（${CONFIG.PASSWORD_MIN}文字以上）`, pw1),   // 新しいパスワードの欄
        createElement("label", { class: "field" }, "もう一度", pw2),   // 確認の欄
        error,   // エラーの文
        createElement("button", { class: "btn btn--primary btn--block", type: "submit" }, "決めてはじめる"),   // 決めるボタン
        createElement("button", { class: "btn btn--block", type: "button", onclick: () => { mode = "login"; first = null; draw(); } }, "もどる"),   // もどる
      );
    };

    mount(app,   // 画面に入れる
      createElement("div", { class: "login" },   // ログイン画面の入れ物
        createElement("div", { class: "login__logo" }, "AIシフト"),   // アプリの名前
        createElement("div", { class: "login__sub" }, "コメダ珈琲 シフト管理"),   // 小さい説明
        mode === "login" ? loginForm() : newPasswordForm(),   // ログインか、新しいパスワードか
        // 見本データの時だけ、試せるIDを出す
        CONFIG.API_MODE === "mock"   // テスト版なら
          ? createElement("div", { class: "notice notice--info", style: { fontWeight: 400 } },   // 見本のIDを出す
              "見本で試せるID（パスワードは全部 1234）", createElement("br"),   // 説明
              "店長 1000 ／ 社員 2001 ／ バイト 2004")   // 見本のID
          : null,   // 本物版では出さない
      ),
    );
  }
}

/** ログインできた後：店舗を読んで、はじめの画面へ */
async function finish(user) {   // ログインのあとの関数
  state.user = user;   // ログインした人
  await loadStoreInfo();   // 店舗を読む
  go("/home");   // はじめの画面へ（希望だけモードなら希望の画面に変わる）
}
