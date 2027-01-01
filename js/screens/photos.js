// ============================================================
// screens/photos.js — 「シフト」の画面（紙のシフト表の写真）
// ------------------------------------------------------------
// このファイルは、店長が紙で作ったシフト表の写真を、週ごと・店舗ごとにのせて、みんなが見る画面のファイルです（2026年12月31日）。
//
// 流れ：みんなで希望を出す →（店長が「みんなの希望」を見ながら紙でシフトを作る）→ その写真をここにのせる → みんなが見る
// ・上：店舗の切りかえ（3店舗。スタッフもほかの店舗を見られる）
// ・「‹ 週 ›」で週を動かす。はじめは来週（来週の写真がなければ今週）
// ・店長：「写真をのせる」（何枚でも。のせる前に小さくする）・1枚ずつ消せる
//   のせ終わったら、その店舗で働ける人みんなのスマホに通知（2027年1月1日。押すとこの画面）
// ・スタッフ：見るだけ。写真を押すと大きく見られる（指で拡大できる）
// ・2年たった写真は自動で消える（Cloudflare Worker が毎日）
// ============================================================

import { createElement, mount, toast, confirmDialog } from "../lib/dom.js";   // 画面の部品の道具を読む
import { api } from "../api/index.js";   // データの窓口を読む
import { state, activeStores, isManager } from "../store.js";   // アプリの状態・店舗・店長かを読む
import { screenHeader } from "../components/header.js";   // 見出しの部品を読む
import { today, mondayOf, addDays, shortLabel } from "../lib/date.js";   // 日付の道具を読む
import { shrinkImage } from "../lib/image-shrink.js";   // 写真を小さくする道具を読む

/** 写真を残す長さ（説明に出す。消すのは Worker） */
const KEEP_TEXT = "2年たった写真は自動で消えます";   // 説明の文

/**
 * 「シフト」の画面を描く
 * @param {HTMLElement} app 画面を入れる場所
 */
export async function renderPhotos(app) {   // シフトの画面を描く関数
  let storeId = state.storeId;   // 見ている店舗（この画面の中だけ。アプリ全体の店舗は変えない）
  const thisWeek = mondayOf(today());   // 今週の月曜日
  let week = addDays(thisWeek, 7);   // 見ている週（はじめは来週）
  let photos = [];   // その週の写真
  let busy = "";     // のせている途中の文（例「1/3 のせています…」）

  await load();   // 写真を読む
  if (!photos.length) {   // 来週の写真がなければ
    week = thisWeek;   // 今週にする
    await load();   // 読みなおす
    if (!photos.length) { week = addDays(thisWeek, 7); photos = []; }   // 今週もなければ来週のまま（のせる週）
  }
  draw();   // 描く

  /** 写真を読む */
  async function load() {   // 読む関数
    try { photos = await api.listShiftPhotos(storeId, week); }   // その週の写真
    catch (error) { photos = []; toast(error.message); }   // 読めなければ空
  }

  /** 描く */
  function draw() {   // 描く関数
    mount(app,   // 画面に入れる
      screenHeader({   // 見出し
        title: "シフト",   // タイトル
        extra: createElement("div", { class: "store-switch" },   // 店舗の切りかえ
          activeStores().map((store) => createElement("button", {   // 店舗ごと
            class: "chip store-switch__btn",   // 見た目
            "aria-pressed": String(store.id === storeId),   // 今の店舗に印
            onclick: async () => { if (store.id === storeId) return; storeId = store.id; await load(); draw(); },   // 切りかえて読みなおす
          }, store.short))),   // 短い名前
      }),
      createElement("div", { class: "screen-body" },   // 本文
        weekNav(),   // ‹ 週 ›
        isManager() ? uploadCard() : null,   // 店長：写真をのせる
        photos.length   // 写真があるか
          ? createElement("div", { class: "photo-list" }, photos.map((photo, index) => photoCard(photo, index)))   // 写真
          : createElement("div", { class: "card home-muted" }, isManager() ? "この週の写真はまだありません。上の「写真をのせる」から紙のシフト表の写真をのせてください" : "この週のシフトの写真は、まだありません"),   // ない時
        createElement("p", { class: "home-muted photo-note" }, KEEP_TEXT),   // 説明
      ),
    );
  }

  /** ‹ 週 › の行 */
  function weekNav() {   // 週を動かす行を作る関数
    const move = async (step) => { week = addDays(week, step * 7); await load(); draw(); };   // 週を動かす
    const tag = week === thisWeek ? "今週" : week === addDays(thisWeek, 7) ? "来週" : "";   // 今週・来週の印
    return createElement("div", { class: "week-nav" },   // 1行
      createElement("button", { class: "btn btn--icon", "aria-label": "前の週", onclick: () => move(-1) }, "‹"),   // 前の週
      createElement("strong", { class: "week-nav__label" }, `${shortLabel(week)}〜${shortLabel(addDays(week, 6))}`, tag ? createElement("span", { class: "badge photo-week-tag" }, tag) : null),   // 週
      createElement("button", { class: "btn btn--icon", "aria-label": "次の週", onclick: () => move(1) }, "›"));   // 次の週
  }

  /** 店長：写真をのせるカード */
  function uploadCard() {   // のせるカードを作る関数
    const input = createElement("input", { type: "file", accept: "image/*", multiple: true, class: "bulk__file", onchange: (event) => upload([...event.target.files]) });   // 写真をえらぶ（カメラでもアルバムでも）
    return createElement("section", { class: "card photo-upload" },   // カード
      busy   // のせている途中か
        ? createElement("div", { class: "photo-busy" }, busy)   // 途中の文
        : createElement("label", { class: "btn btn--primary btn--block bulk__pick" }, "📷 写真をのせる（この週・この店舗）", input),   // ボタン
      createElement("div", { class: "home-muted" }, "カメラで撮るか、アルバムからえらぶ。何枚でものせられます（小さくしてからのせます）"));   // 説明
  }

  /** 写真をのせる（1枚ずつ小さくしてから） */
  async function upload(files) {   // のせる関数
    if (!files.length) return;   // えらばなかった
    let done = 0;   // のせた枚数
    for (const [index, file] of files.entries()) {   // 1枚ずつ
      busy = `${index + 1} / ${files.length} 枚目をのせています…`; draw();   // 途中の文
      try {   // 失敗しても次へ
        const small = await shrinkImage(file);   // 小さくする
        await api.addShiftPhoto(storeId, week, small);   // のせる
        done++;   // 数える
      } catch (error) { toast(error.message); }   // 理由
    }
    busy = ""; await load(); draw();   // 読みなおす
    if (!done) return;   // 1枚ものせられなかった
    let told = 0;   // 知らせた人数
    try { told = await api.announceShiftPhotos(storeId, week, activeStores().find((store) => store.id === storeId)?.name || ""); } catch { /* 通知できなくても写真はのっている */ }   // みんなに知らせる
    toast(told ? `${done}枚のせました。${told}人に知らせました` : `${done}枚のせました`);   // お知らせ
  }

  /** 写真1枚のカード（押すと大きく見る。店長は消せる） */
  function photoCard(photo, index) {   // 写真のカードを作る関数
    return createElement("figure", { class: "card card--tight photo-card" },   // カード
      createElement("button", { class: "photo-card__open", type: "button", "aria-label": `写真 ${index + 1} を大きく見る`, onclick: () => openViewer(photo.url) },   // 押すと大きく
        createElement("img", { src: photo.url, alt: `シフトの写真 ${index + 1}`, loading: "lazy" })),   // 写真
      createElement("figcaption", { class: "photo-card__cap" },   // 下の行
        createElement("span", { class: "home-muted" }, `${index + 1}枚目`),   // 番号
        isManager() ? createElement("button", { class: "btn btn--small btn--danger", onclick: () => remove(photo) }, "消す") : null));   // 消す（店長）
  }

  /** 写真を消す（店長） */
  async function remove(photo) {   // 消す関数
    if (!(await confirmDialog({ title: "この写真を消しますか？", body: "消すと、みんなも見られなくなります", yes: "消す", no: "やめる", warn: true }))) return;   // 確かめる
    try { await api.deleteShiftPhoto(photo); toast("消しました"); await load(); draw(); }   // 消して読みなおす
    catch (error) { toast(error.message); }   // 理由
  }
}

/**
 * 写真を大きく見る（画面いっぱい。指で拡大できる。押すと閉じる）
 * @param {string} url 写真の住所
 */
function openViewer(url) {   // 大きく見る関数
  const close = () => viewer.remove();   // 閉じる
  const viewer = createElement("div", { class: "photo-viewer", role: "dialog", "aria-label": "写真", onclick: (event) => { if (event.target === viewer) close(); } },   // 黒い画面
    createElement("img", { src: url, alt: "シフトの写真" }),   // 写真（指で拡大できる）
    createElement("button", { class: "photo-viewer__close", type: "button", "aria-label": "閉じる", onclick: close }, "✕"));   // 閉じるボタン
  document.body.appendChild(viewer);   // 出す
}
