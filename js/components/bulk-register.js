// ============================================================
// components/bulk-register.js — まとめてアカウントを作る（紙のシフト表の順番 ＋ アンケート）（店長）
// ------------------------------------------------------------
// このファイルは、紙のシフト表の名前の順番と、Google フォームの回答（名前・電話番号・店舗）を合わせて、
// 何人でも一気にアカウントを作る部品のファイルです（2026年11月22日。12月20日に紙の順番を足した）。
//
// 流れ（3つの段階）
//   ① 入れる   … 紙の順番（店舗ごとの名前）と、アンケートの CSV（どちらか片方でもよい）
//   ② 確かめる … 紙の1人ずつに「アンケートのだれか」を合わせる（自動。合わない人は店長が選ぶ）
//   ③ 送る     … 「SMSで送る」「LINE」「コピー」。押すと文が入った画面が開く（送信は自分で押す）
// ・登録は紙の順番どおり → ID（数字）も紙の上から順になる。店舗ごとの並び順も自動で入る
// ・最初のパスワード：電話番号がある人＝下4けた、ない人＝6けたのコード（どちらも7日・5回まで）
// ・もう登録してある人（店長など）は作り直さない。並び順だけ入れる
// ・ログインの ID（英数字）も先に決める：メインの店舗の英字＋紙の番号（例 fuku05）。欄で直せる。本人も、はじめて入る時に変えられる
// ・電話番号はアプリに保存しない（この画面の中だけで使う）
// ・読み取りは lib/roster-csv.js と lib/paper-roster.js、送る文は lib/invite-message.js
// ============================================================

import { createElement, mount, toast, confirmDialog } from "../lib/dom.js";   // 画面の部品の道具を読む
import { api } from "../api/index.js";   // データの窓口を読む
import { readRoster } from "../lib/roster-csv.js";   // アンケートの表を読む道具を読む
import { parsePaperList, paperPeople, matchPaperName } from "../lib/paper-roster.js";   // 紙の順番を読む・合わせる道具を読む
import { inviteText, smsLink, lineLink } from "../lib/invite-message.js";   // 送る文・リンクの道具を読む
import { fullName } from "../lib/member-name.js";   // 「苗字 名前」の形にする道具を読む（2026年12月20日）
import { nameKey } from "../lib/roster-csv.js";   // 名前を比べる形にする道具を読む
import { printAccounts } from "./print-accounts.js";   // ID・パスワードの一覧を印刷する道具を読む（2026年12月20日）
import { suggestUserId, normalizeUserId, isUserId, nextFreeUserId } from "../lib/user-id.js";   // ログインの ID の道具を読む（2026年12月20日）
import { CONFIG } from "../config.js";   // 設定を読む（店舗の英字）

/** 選ぶ欄の「アンケートなし」 */
const NO_FORM = "none";   // 6けたのコードで作る

/**
 * まとめて登録の部品
 * @param {object} props
 * @param {{id:string,name:string,short:string}[]} props.stores 営業中の店舗
 * @param {object[]} props.members 会社の全員（登録ずみの人を見つけるため）
 * @param {() => void} props.onClose 閉じた時（一覧を読みなおす）
 * @returns {HTMLElement}
 */
export function bulkRegister({ stores, members, onClose }) {   // まとめて登録の部品を作る関数
  const box = createElement("section", { class: "card bulk" });   // 入れ物
  let step = "input";   // 今の段階（input → preview → working → done）
  let paperText = "";   // 紙の順番の文
  let csvText = "";     // アンケートの文（CSV）
  let sections = [];    // 紙の店舗ごとの名前
  let forms = [];       // アンケートの回答（1人ずつ）
  let rows = [];        // 登録する人（紙の人 → アンケートだけの人の順）
  let results = [];     // 登録の結果
  let progress = 0;     // 進み具合
  const appUrl = `${location.origin}/`;   // アプリのURL
  const short = (id) => stores.find((store) => store.id === id)?.short || "";   // 店舗の短い名前

  draw();   // はじめに描く
  return box;   // 返す

  /** 段階ごとに描く */
  function draw() {   // 描く関数
    if (step === "input") mount(box, ...inputView());   // ① 入れる
    else if (step === "preview") mount(box, ...previewView());   // ② 確かめる
    else if (step === "working") mount(box, createElement("h2", { class: "card__title" }, "登録しています…"), createElement("p", { class: "num" }, `${progress} / ${rows.filter((row) => row.include).length} 人`));   // 登録中
    else mount(box, ...doneView());   // ③ 送る
  }

  // ---------- ① 入れる ----------
  function inputView() {   // 入れる画面を作る関数
    const paper = createElement("textarea", { class: "textarea bulk__paste", placeholder: "【今村】\n波多野\n大西\nニモ\n---\n澤田\n…\n【安城】\n…", oninput: (event) => { paperText = event.target.value; } }, paperText);   // 紙の順番の欄
    const csv = createElement("textarea", { class: "textarea bulk__paste", placeholder: "アンケートの表をコピーして、はりつけ（1行目の見出しも）", oninput: (event) => { csvText = event.target.value; } }, csvText);   // アンケートの欄
    const file = createElement("input", { type: "file", accept: ".csv,.tsv,text/csv,text/plain", class: "bulk__file", onchange: async (event) => {   // CSV を選ぶ
      const picked = event.target.files?.[0];   // 選んだファイル
      if (!picked) return;   // なければ何もしない
      csvText = await picked.text();   // 中身を読む
      csv.value = csvText;   // 欄にも出す
      toast("CSV を読みました");   // お知らせ
    } });
    return [   // 返す
      createElement("h2", { class: "card__title" }, "まとめて登録"),   // 見出し
      createElement("div", { class: "field" }, "① 紙のシフト表の順番（店舗ごと・上から順）",   // 紙の順番
        createElement("div", { class: "home-muted" }, "【今村】のように店舗の行 → 1行1人。社員の下に「---」。同じ名字は 加藤(さ) のように"),   // 書き方
        paper),   // 欄
      createElement("div", { class: "field" }, "② アンケートの回答（名前・電話番号）",   // アンケート
        createElement("div", { class: "home-muted" }, "フォームの「回答」→「⋮」→「回答をダウンロード（.csv）」。電話番号はアプリに保存しません"),   // やり方
        createElement("label", { class: "btn bulk__pick" }, "CSV ファイルを選ぶ", file),   // ファイルのボタン
        csv),   // 欄
      createElement("div", { class: "chip-row" },   // ボタンの行
        createElement("button", { class: "btn btn--primary", onclick: () => { paperText = paper.value; csvText = csv.value; load(); } }, "読みこむ"),   // 読む
        createElement("button", { class: "btn", onclick: onClose }, "閉じる")),   // 閉じる
    ];
  }

  /** 読んで ② へ */
  function load() {   // 読みこむ関数
    if (!paperText.trim() && !csvText.trim()) { toast("紙の順番か、アンケートを入れてください"); return; }   // どちらもない
    forms = [];   // アンケート
    if (csvText.trim()) {   // アンケートがあれば
      const read = readRoster(csvText, { stores, members });   // 読む（同じ名前は、あとの回答だけ選ばれる）
      if (read.error) { toast(read.error); return; }   // 読めない
      forms = read.rows.filter((form) => form.status !== "noname" && form.status !== "dup");   // 名前があって、いちばんあとの回答
    }
    sections = [];   // 紙
    if (paperText.trim()) {   // 紙の順番があれば
      const read = parsePaperList(paperText, stores);   // 読む
      if (read.error) { toast(read.error); return; }   // 読めない
      sections = read.sections;   // 店舗ごと
    }
    rows = buildRows();   // 合わせる
    suggestIds();   // ログインの ID の見本を入れる
    step = "preview";   // ② へ
    draw();   // 描く
  }

  /** 紙の人とアンケートを合わせて、登録する人の一覧を作る */
  function buildRows() {   // 合わせる関数
    const used = new Set();   // もう合わせたアンケート
    const list = paperPeople(sections).map((person) => {   // 紙の人（はじめに出てきた順）
      const free = forms.filter((form) => !used.has(form.key));   // まだのアンケート
      // フルネームが書いてあれば、フルネームがぴったりの人。なければ紙の名前（苗字・ニックネーム）で探す
      const find = (list) => {   // 探す関数
        const exact = person.full ? list.findIndex((each) => nameKey(each.name) === nameKey(person.full)) : -1;   // フルネームがぴったり
        return exact >= 0 ? exact : matchPaperName(person.label, list);   // なければ紙の名前（苗字）で
      };
      const existing = find(members);   // 登録ずみの人に合うか
      const hit = existing < 0 ? find(free) : -1;   // アンケートに合うか（登録ずみなら探さない）
      const form = hit >= 0 ? free[hit] : null;   // 合ったアンケート
      if (form) used.add(form.key);   // 使った
      return { key: `p-${person.key}`, personKey: person.key, label: person.label, full: person.full, shortName: person.label, shain: person.shain, paperStores: person.stores, include: true,   // 紙の人（シフトの名前＝紙の名前）
        existingId: existing >= 0 ? members[existing].id : null, formKey: form?.key || null };   // 登録ずみ・アンケート
    });
    // 紙にいない、アンケートだけの人（いちばん下。店舗はアンケートのとおり）
    forms.filter((form) => !used.has(form.key) && form.status !== "exists")   // まだ合わせていない人
      .forEach((form) => list.push({ key: `f-${form.key}`, personKey: null, label: null, full: "", shortName: "", shain: false, paperStores: [], include: form.phoneOk && form.stores.length > 0, existingId: null, formKey: form.key }));   // アンケートだけ（店舗を選んでいない人は、はじめはチェックなし）
    return list;   // 一覧
  }

  /**
   * ログインの ID の見本を入れる（メインの店舗の英字＋その店舗の紙の番号。例 fuku05。2026年12月20日）
   * 紙にいない人は、その店舗の紙のあとの番号
   */
  function suggestIds() {   // ID の見本を入れる関数
    const taken = new Set(members.map((member) => member.loginName).filter(Boolean));   // もういる人の ID（重ならないように。2026年12月21日）
    const next = new Map();   // 店舗 → 次の番号（紙のあと）
    sections.forEach((section) => next.set(section.storeId, paperPeople([section]).length + 1));   // 紙の人数の次から
    rows.forEach((row) => {   // 1人ずつ
      if (row.existingId) return;   // 登録ずみの人は変えない
      const main = storesOf(row)[0]?.storeId;   // メインの店舗
      if (!main) return;   // 店舗がなければ決めない
      const section = sections.find((each) => each.storeId === main);   // その店舗の紙
      const position = section && row.personKey ? paperPeople([section]).findIndex((person) => person.key === row.personKey) + 1 : 0;   // 紙の番号
      const number = position > 0 ? position : (next.set(main, (next.get(main) || 1) + 1), next.get(main) - 1);   // 紙にいなければ次の番号
      const short = stores.find((store) => store.id === main)?.short || "";   // 店舗の短い名前
      const prefix = CONFIG.STORE_ID_PREFIX?.[short] || "s";   // 店舗の英字
      const wish = suggestUserId(prefix, number);   // 例 fuku05
      row.userId = taken.has(wish) ? nextFreeUserId(prefix, taken) : wish;   // 使われていれば、あいている番号
      taken.add(row.userId);   // この人の分も「使った」にする
    });
  }

  /** その行のアンケート（function にする＝上の return より前でも使える） */
  function formOf(row) {   // アンケートを出す関数
    return forms.find((form) => form.key === row.formKey) || null;   // 合わせたアンケート
  }

  /** その行で登録する名前（アンケートの名前があればそれ。なければ紙の名前） */
  function nameOf(row) {   // 名前を出す関数（「苗字 名前」の形）
    return fullName(row.full || formOf(row)?.name || row.label || "", row.label || "");   // フルネーム（紙の苗字のあとに空白を入れる）
  }

  /** その行の行ける店舗（アンケートの店舗が紙にあればメイン。ないなら紙のはじめの店舗） */
  function storesOf(row) {   // 店舗を出す関数
    const formStores = formOf(row)?.stores || [];   // アンケートの店舗
    if (!row.paperStores.length) return formStores.map((storeRank) => ({ ...storeRank }));   // 紙にいない人はアンケートのとおり
    const main = formStores.map((storeRank) => storeRank.storeId).find((id) => row.paperStores.includes(id)) || row.paperStores[0];   // メイン
    return [main, ...row.paperStores.filter((id) => id !== main)].slice(0, 3).map((storeId, index) => ({ storeId, rank: index + 1 }));   // メイン・2nd・3rd
  }

  // ---------- ② 確かめる ----------
  function previewView() {   // 確かめる画面を作る関数
    const chosen = rows.filter((row) => row.include);   // 登録する人
    const fresh = chosen.filter((row) => !row.existingId);   // 新しく作る人
    const noStore = fresh.filter((row) => !storesOf(row).length).length;   // 店舗がない人
    const noForm = fresh.filter((row) => !formOf(row)?.phoneOk).length;   // 電話番号がない人（6けたのコード）
    const twins = chosen.filter((row) => sameShort(row)).length;   // 同じシフトの名前の人
    const badIds = fresh.filter((row) => row.userId && (!isUserId(row.userId) || chosen.some((other) => other !== row && other.userId === row.userId))).length;   // ID がおかしい人
    return [   // 返す
      createElement("h2", { class: "card__title" }, `新しく ${fresh.length}人・並び順だけ ${chosen.length - fresh.length}人`),   // 見出し
      createElement("div", { class: "home-muted" }, "紙の名前に合うアンケートを自動で選びました。ちがう時は、下の欄で選びなおしてください"),   // 説明
      rows.map((row) => personRow(row)),   // 1人ずつ
      noForm ? createElement("div", { class: "bulk__warn" }, `電話番号がない人 ${noForm}人は、最初のパスワードを6けたのコードで作ります（あとで LINE などで本人に送る）`) : null,   // 6けたの説明
      badIds ? createElement("div", { class: "bulk__warn" }, `ID がおかしい人が ${badIds}人います（英数字3〜20文字・同じ ID はだめ）`) : null,   // ID
      noStore ? createElement("div", { class: "bulk__warn" }, `店舗が分からない人が ${noStore}人います（チェックを外すか、紙の順番に入れてください）`) : null,   // 店舗なし
      twins ? createElement("div", { class: "bulk__warn" }, `同じ店舗に同じシフトの名前の人がいます（${twins}人）。同じ人ならどちらかのチェックを外す、別の人なら 加藤(さ) のようにニックネームを決めてください`) : null,   // 同じ名前
      createElement("div", { class: "chip-row" },   // ボタンの行
        createElement("button", { class: "btn btn--primary", disabled: !chosen.length || noStore > 0 || twins > 0 || badIds > 0, onclick: register }, `${chosen.length}人を登録する`),   // 登録
        createElement("button", { class: "btn", onclick: () => { step = "input"; draw(); } }, "もどる")),   // もどる
    ];
  }

  /** 1人の行 */
  function personRow(row) {   // 1人の行を作る関数
    const form = formOf(row);   // アンケート
    const takenByOthers = new Set(rows.filter((other) => other !== row && other.formKey).map((other) => other.formKey));   // ほかの人が使っているアンケート
    const value = row.existingId ? `m:${row.existingId}` : row.formKey ? `f:${row.formKey}` : NO_FORM;   // 今の選択
    const select = createElement("select", { class: "select bulk__store", "aria-label": "合わせる人", onchange: (event) => { pick(row, event.target.value); draw(); } },   // 合わせる人を選ぶ
      createElement("option", { value: NO_FORM, selected: value === NO_FORM }, row.label ? "アンケートなし（6けたのコード）" : "（選ばない）"),   // なし
      forms.filter((each) => !takenByOthers.has(each.key) || each.key === row.formKey)   // まだのアンケート
        .map((each) => createElement("option", { value: `f:${each.key}`, selected: value === `f:${each.key}` }, `アンケート：${each.name}（…${each.phone.slice(-2)}）`)),   // アンケートの人（電話は下2けただけ見せる）
      row.label ? members.map((member) => createElement("option", { value: `m:${member.id}`, selected: value === `m:${member.id}` }, `登録ずみ：${member.name}`)) : null);   // 登録ずみの人（紙の人だけ）
    const where = storesOf(row).map((storeRank) => `${short(storeRank.storeId)}${storeRank.rank === 1 ? "" : "(応援)"}`).join("・");   // 店舗
    const twins = sameShort(row);   // 同じ店舗に、同じシフトの名前の人
    return createElement("div", { class: `bulk__row ${row.include ? "" : "is-off"}` },   // 行
      createElement("label", { class: "bulk__check" },   // チェック
        createElement("input", { type: "checkbox", checked: row.include, onchange: (event) => { row.include = event.target.checked; draw(); } }),   // チェックの箱
        createElement("strong", null, nameOf(row))),   // アプリの名前（苗字 名前）
      createElement("input", { class: "input bulk__short", value: row.shortName || "", placeholder: "シフトの名前", "aria-label": "シフトに出す名前", onchange: (event) => { row.shortName = event.target.value.trim(); draw(); } }),   // シフトに出す名前（直せる）
      row.existingId ? null : createElement("input", { class: "input bulk__short num", value: row.userId || "", placeholder: "ID", "aria-label": "ログインの ID", autocapitalize: "none", onchange: (event) => { row.userId = normalizeUserId(event.target.value); draw(); } }),   // ログインの ID（直せる）
      !row.existingId && row.userId && !isUserId(row.userId) ? createElement("span", { class: "badge badge--warn" }, "ID は英数字3〜20文字") : null,   // ID の形がちがう
      !row.existingId && row.userId && rows.some((other) => other !== row && other.include && other.userId === row.userId) ? createElement("span", { class: "badge badge--warn" }, "同じ ID がある") : null,   // ID が重なる
      twins ? createElement("span", { class: "badge badge--warn" }, `同じシフトの名前：${twins}`) : null,   // 同じ名前の注意
      row.shain ? createElement("span", { class: "badge" }, "社員") : null,   // 社員
      row.label ? null : createElement("span", { class: "badge badge--warn" }, "紙にない"),   // アンケートだけの人
      row.existingId ? createElement("span", { class: "badge badge--ok" }, "登録ずみ・並び順だけ") : null,   // 登録ずみ
      !row.existingId && form && !form.phoneOk ? createElement("span", { class: "badge badge--warn" }, "電話番号を確認") : null,   // 電話番号がおかしい
      createElement("span", { class: "home-muted" }, where || "店舗なし"),   // 店舗
      select,   // 合わせる人
    );
  }

  /** 同じ店舗に同じシフトの名前の人がいれば、その人の名前（店長がニックネームを決める） */
  function sameShort(row) {   // 同じシフトの名前を探す関数
    if (!row.include || !row.shortName) return "";   // 出さない人・名前なしは見ない
    const mine = new Set(storesOf(row).map((storeRank) => storeRank.storeId));   // この人の店舗
    const others = rows.filter((other) => other !== row && other.include && nameKey(other.shortName || "") === nameKey(row.shortName) && storesOf(other).some((storeRank) => mine.has(storeRank.storeId)));   // 同じ名前の人
    return others.map((other) => nameOf(other)).join("、");   // 名前
  }

  /** 合わせる人を選びなおす */
  function pick(row, value) {   // 選ぶ関数
    row.existingId = value.startsWith("m:") ? value.slice(2) : null;   // 登録ずみの人
    row.formKey = value.startsWith("f:") ? value.slice(2) : null;   // アンケート
  }

  /** 登録する（紙の順番どおりに作る → 店舗ごとの並び順を入れる） */
  async function register() {   // 登録する関数
    const chosen = rows.filter((row) => row.include);   // 登録する人
    const ok = await confirmDialog({ title: `${chosen.length}人を登録しますか？`, body: "紙の順番どおりに作ります（ID も上から順）。最初のパスワードは電話番号の下4けた（ない人は6けたのコード）。7日まで使えます。", yes: "登録する", no: "やめる" });   // 確かめる
    if (!ok) return;   // やめた
    step = "working"; progress = 0; results = []; draw();   // 登録中の画面
    const ids = new Map();   // 紙の人の書き方 → 店員の ID
    for (const row of chosen) {   // 1人ずつ（紙の順番）
      const form = formOf(row);   // アンケート
      try {   // 失敗しても次の人へ
        if (row.existingId) {   // 登録ずみ
          if (row.personKey) ids.set(row.personKey, row.existingId);   // ID だけ覚える
          results.push({ name: members.find((member) => member.id === row.existingId)?.name || row.label, existing: true });   // 結果
        } else {   // 新しく作る
          const { member } = await api.createMember({ name: nameOf(row), shortName: row.shortName || null, kind: row.shain ? "shain" : "baito", everyday: false, skills: { hall: 0, kitchen: 0, open: 0, close: 0 }, stores: storesOf(row), account: false });   // 店員を作る
          if (row.personKey) ids.set(row.personKey, member.id);   // 覚える
          let code;   // 最初のパスワード
          if (form?.phoneOk) { code = form.phone.slice(-4); await api.setLoginCode(member.id, code, row.userId || undefined); }   // 電話番号の下4けた（と ID）
          else { code = (await api.resetPassword(member.id)).code; if (row.userId) await api.setLoginCode(member.id, undefined, row.userId); }   // 電話番号がなければ6けたのコード（ID はあとで入れる）
          results.push({ name: member.name, userId: row.userId || "", phone: form?.phoneOk ? form.phone : "", phoneOk: !!form?.phoneOk, loginId: member.loginId, code, byPhone: !!form?.phoneOk, sent: false });   // 結果
        }
      } catch (error) {   // 失敗した
        results.push({ name: nameOf(row), error: error.message || "登録できませんでした" });   // 失敗の理由
      }
      progress++; draw();   // 進み具合
    }
    // 店舗ごとの並び順（紙の上から）を入れる
    const people = paperPeople(sections);   // 紙の人（書き方）
    for (const section of sections) {   // 店舗ごと
      const keys = paperPeople([section]).map((person) => person.key);   // その店舗の紙の人（上から）
      const order = [...new Set(keys.map((key) => ids.get(key)).filter(Boolean))];   // その順の店員の ID
      if (order.length && people.length) await api.saveMemberOrder(section.storeId, order).catch((error) => toast(`並び順を保存できませんでした：${error.message}`));   // 保存
    }
    step = "done"; draw();   // ③ へ
  }

  // ---------- ③ 送る ----------
  function doneView() {   // 送る画面を作る関数
    const made = results.filter((result) => !result.error && !result.existing);   // 新しく作れた人
    const kept = results.filter((result) => result.existing);   // 並び順だけの人
    const failed = results.filter((result) => result.error);   // できなかった人
    return [   // 返す
      createElement("h2", { class: "card__title" }, `${made.length}人のアカウントを作りました`),   // 見出し
      kept.length ? createElement("div", { class: "home-muted" }, `並び順だけ入れた人：${kept.map((result) => result.name).join("、")}`) : null,   // 登録ずみ
      createElement("div", { class: "bulk__warn" }, "最初は「名前」と「電話番号の下4けた」（電話番号がない人は6けたのコード）で入れます。7日以内に入ってもらってください"),   // 注意
      createElement("div", { class: "home-muted" }, `送った ${made.filter((result) => result.sent).length} / ${made.length}人`),   // 送った数
      made.map((result) => sendRow(result)),   // 1人ずつ
      failed.length ? createElement("div", { class: "bulk__warn" }, `できなかった人：${failed.map((result) => `${result.name}（${result.error}）`).join("、")}`) : null,   // 失敗
      createElement("button", { class: "btn btn--primary", onclick: () => printAccounts(made.map((result) => ({ name: result.name, userId: result.userId, loginId: result.loginId, code: result.code, byPhone: result.byPhone }))) }, "ID・パスワードの一覧を印刷（PDF）"),   // 一覧を印刷
      createElement("button", { class: "btn", onclick: async () => {   // 閉じる
        const codes = made.filter((result) => !result.byPhone && !result.sent).length;   // まだ送っていない6けたの人
        if (codes && !(await confirmDialog({ title: `6けたのコードの人が ${codes}人います`, body: "閉じるとコードはもう出ません（あとからは「パスワードをリセット」）。閉じますか？", yes: "閉じる", no: "もどる", warn: true }))) return;   // 確かめる
        onClose();   // 閉じる
      } }, "閉じる"),
    ];
  }

  /** 1人の「送る」行 */
  function sendRow(result) {   // 送る行を作る関数
    const message = inviteText({ name: result.name, userId: result.userId, appUrl, code: result.byPhone ? undefined : result.code });   // 送る文（6けたの人だけコードを入れる）
    const mark = () => { result.sent = true; setTimeout(draw, 300); };   // 送った印
    return createElement("div", { class: `bulk__row ${result.sent ? "is-sent" : ""}` },   // 行
      createElement("div", null,   // 名前とパスワード
        createElement("strong", null, result.name), " ",   // 名前
        createElement("span", { class: "home-muted num" }, `ID ${result.userId || result.loginId}・最初のパスワード ${result.code}${result.byPhone ? "（電話の下4けた）" : "（6けた）"}`),   // ID と最初のパスワード
        result.sent ? createElement("span", { class: "badge badge--ok" }, "送った") : null),   // 送った印
      createElement("div", { class: "chip-row" },   // ボタンの行
        result.phoneOk ? createElement("a", { class: "btn btn--small btn--primary", href: smsLink(result.phone, message), onclick: mark }, "SMSで送る") : null,   // SMS（電話番号がある人）
        createElement("a", { class: "btn btn--small", href: lineLink(message), target: "_blank", rel: "noopener", onclick: mark }, "LINE"),   // LINE
        createElement("button", { class: "btn btn--small", onclick: () => copy(message, result) }, "コピー")),   // コピー
    );
  }

  /** 文をコピーする */
  async function copy(message, result) {   // コピーする関数
    try { await navigator.clipboard.writeText(message); result.sent = true; toast("コピーしました"); draw(); }   // コピーできた
    catch { toast("コピーできませんでした"); }   // できない
  }
}
