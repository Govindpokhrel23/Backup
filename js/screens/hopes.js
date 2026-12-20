// ============================================================
// screens/hopes.js — 「希望」の画面（店長。下のメニューの「希望」）
// ------------------------------------------------------------
// このファイルは、店員が出したシフトの希望を、店長が週ごとに見る画面のファイルです（2026年11月22日）。
// 前はシフト作成の画面のいちばん上にあったものを、別のタブにした。
//
// ・上：店舗の切りかえ（3店舗）
// ・「‹ 週 ›」で週を動かす（前の週・次の週の希望も見られる）
// ・見方は2つ
//     一覧     … 1人1行・月〜日（components/hope-list.js）
//     日ごと   … 紙のシフト表と同じ「1日の枠」を7つ（components/paper-day.js）。出していない人は空欄
// ・「印刷」で、紙の形（A4横・1枚）に印刷できる（components/print-week.js の printHopes）
// ・名前の並びはシフトの表と同じ（いつも同じ順番）
// ・2026年11月22日：はじめは「来週」（スタッフが今出している週）。2か月先まで動かせる
//   （前はシフト作成を開いた時に週ができたが、希望だけモードではシフト作成を開かないので、ここで週を用意する）
// ============================================================

import { createElement, mount, toast, confirmDialog } from "../lib/dom.js";   // 画面の部品の道具を読む
import { api } from "../api/index.js";   // データの窓口を読む
import { state, activeStores, switchStore } from "../store.js";   // アプリの状態・店舗の道具を読む
import { screenHeader } from "../components/header.js";   // 見出しの部品を読む
import { hopeList } from "../components/hope-list.js";   // 希望の一覧（1人1行）を読む
import { paperDay, paperRows } from "../components/paper-day.js";   // 紙のシフト表と同じ1日の枠を読む
import { printHopes, hopesSheet } from "../components/print-week.js";   // 希望を印刷する道具・1週間の絵を読む
import { STATUS_LABEL, weekShort, datesOf, deadlineLabel, pendingPeriod } from "../lib/period.js";   // 週の道具を読む
import { today, dayType, toDate, toIso, addDays, mondayOf } from "../lib/date.js";   // 日付の道具を読む
import { CONFIG } from "../config.js";   // 設定を読む（何か月先まで出せるか）
import { orderAt } from "../lib/member-order.js";   // その店舗の並び順（2026年12月20日）
import { hoursOn } from "../lib/store-hours.js";   // その日の営業時間の道具を読む

/** 見方を覚える名前（このスマホに） */
const VIEW_KEY = "shiftapp-hopes-view";   // 「一覧」か「日ごと」か

/**
 * 希望の画面を描く
 * @param {HTMLElement} app 画面を入れる場所
 */
export async function renderHopes(app) {   // 希望の画面を描く関数
  const holidays = await api.listHolidays();   // 祝日
  let periods = [];      // この店舗の週（もうある週）
  let starts = [];       // 動かせる週の月曜日（もうある週 ＋ 来週〜2か月先）
  let members = [];      // この店舗で働ける人
  let storeHours = null; // この店舗の営業時間
  let period = null;     // 見ている週
  let hopes = [];        // その週の希望
  let view = readView(); // 見方（"list"＝一覧／"paper"＝日ごと／"week"＝1週間。2026年12月20日）

  await loadStore();   // 今の店舗を読む
  draw();   // 描く

  /** 今の店舗の週・店員・営業時間を読む（はじめは、まだシフトができていない週） */
  async function loadStore() {   // 店舗の情報を読む関数
    const [allPeriods, allMembers, hours] = await Promise.all([api.listPeriods(state.storeId), api.listMembers(state.storeId), api.getStoreHours(state.storeId)]);   // 週・店員・営業時間
    periods = [...allPeriods].sort((first, second) => first.weekStart.localeCompare(second.weekStart));   // 古い順
    members = allMembers.filter((member) => member.active && !member.developer);   // 休止中・開発者はのぞく
    storeHours = hours;   // 営業時間
    const next = upcomingStarts();   // 来週〜2か月先の月曜日（希望入力と同じ週）
    starts = [...new Set([...periods.map((eachPeriod) => eachPeriod.weekStart), ...next])].sort();   // もうある週と合わせて古い順
    await loadWeek(next[0] || pendingPeriod(periods)?.weekStart || starts[starts.length - 1] || null);   // はじめは来週
  }

  /** 週の希望を読む（その週がまだなければ作る＝受付中） */
  async function loadWeek(weekStart) {   // 週を読む関数
    if (!weekStart) { period = null; hopes = []; return; }   // 週がなければ空
    period = periods.find((eachPeriod) => eachPeriod.weekStart === weekStart) || await api.ensurePeriod(weekStart);   // もうある週か、新しく作った週
    if (!periods.some((eachPeriod) => eachPeriod.id === period.id)) periods.push(period);   // 作ったら覚えておく
    hopes = await api.listAvailabilities(period.id);   // その週の希望
  }

  /** 出す人：この店舗がメインの人 ＋ この店舗の紙に名前がある応援の人（並び順がある人。2026年12月20日） */
  function shown() {   // 出す人を決める関数
    return members.filter((member) => (member.rankHere ?? 1) === 1 || orderAt(member, state.storeId) !== null);   // メインか、この店の並び順がある人
  }

  /** その日の営業時間（「いつでもOK」の線のはば） */
  function hoursOf(date) {   // 営業時間を出す関数
    return hoursOn(storeHours, date, dayType(date, holidays));   // その日の営業時間
  }

  /** 描く */
  function draw() {   // 画面を描く関数
    mount(app,   // 画面に入れる
      screenHeader({   // 見出し
        title: "希望",   // タイトル
        extra: createElement("div", { class: "store-switch" },   // 店舗の切りかえ
          activeStores().map((eachStore) => createElement("button", {   // 店舗ごと
            class: "chip store-switch__btn",   // 見た目
            "aria-pressed": String(eachStore.id === state.storeId),   // 今の店舗に印
            onclick: async () => { if (eachStore.id === state.storeId) return; await switchStore(eachStore.id); await loadStore(); draw(); toast(`${eachStore.name} に切り替えました`); },   // 切りかえて読みなおす
          }, eachStore.short))),   // 短い名前
      }),
      createElement("div", { class: "screen-body" },   // 本文
        period ? weekNav() : createElement("div", { class: "card home-muted" }, "まだ週がありません。シフト作成を開くと、受付が始まります"),   // 週がなければ案内
        period ? statusLine() : null,   // 受付の状態・出した人の数
        period ? (view === "week" ? weekBody() : view === "paper" ? paperBody() : hopeList({ dates: datesOf(period), members: shown(), availabilities: hopes, stores: state.stores, storeId: state.storeId, open: true, flat: true })) : null,   // 一覧か、日ごと
      ),
    );
  }

  /** ‹ 週 › と、見方の切りかえ・印刷 */
  function weekNav() {   // 週を動かすボタンを作る関数
    const index = starts.indexOf(period.weekStart);   // 今の週の位置
    const move = async (step) => { await loadWeek(starts[index + step]); draw(); };   // 週を動かす
    const pick = (next) => { view = next; saveView(next); draw(); };   // 見方を変える
    return createElement("div", { class: "week-nav" },   // 1行
      createElement("button", { class: "btn btn--icon", "aria-label": "前の週", disabled: index <= 0, onclick: () => move(-1) }, "‹"),   // 前の週
      createElement("strong", { class: "week-nav__label" }, weekShort(period)),   // 今の週
      createElement("button", { class: "btn btn--icon", "aria-label": "次の週", disabled: index >= starts.length - 1, onclick: () => move(1) }, "›"),   // 次の週
      createElement("div", { class: "seg published-seg", role: "group", "aria-label": "見方" },   // 見方の切りかえ
        createElement("button", { class: "seg__btn", "aria-pressed": String(view === "list"), onclick: () => pick("list") }, "一覧"),   // 1人1行
        createElement("button", { class: "seg__btn", "aria-pressed": String(view === "paper"), onclick: () => pick("paper") }, "日ごと"),   // 紙の形（1日ずつ）
        createElement("button", { class: "seg__btn", "aria-pressed": String(view === "week"), onclick: () => pick("week") }, "1週間")));   // 紙の形（1週間を1画面。2026年12月20日）
  }

  /** 受付の状態・締切・受付を止める／再開・印刷（出した人の数は、下の一覧の見出しに出る） */
  function statusLine() {   // 状態の行を作る関数
    return createElement("div", { class: "hope-status" },   // 1行
      createElement("span", { class: `badge ${period.status === "open" ? "badge--hall" : period.status === "closed" ? "badge--warn" : ""}` }, STATUS_LABEL[period.status]),   // 受付中・締切など（ホームと同じ色）
      createElement("span", { class: "home-muted" }, `締切 ${deadlineLabel(period)}`),   // 締切
      stopButton(),   // 受付を止める・再開（2026年12月20日）
      createElement("button", { class: "btn btn--small", onclick: () => printHopes({   // 印刷
        ...sheetProps(),   // 店舗・7日・出す人・希望・営業時間
      }) }, "印刷"));   // ボタンの文字
  }

  /** 印刷・1週間の絵に渡すもの */
  function sheetProps() {   // 中身を作る関数
    return {   // 返す
      storeName: state.stores.find((store) => store.id === state.storeId)?.name || "",   // 店舗の名前
      dates: datesOf(period), members: shown(), availabilities: hopes, hoursOf, storeId: state.storeId,   // 7日・出す人・希望・営業時間・店舗（並び順）
    };
  }

  /**
   * 受付を止める・再開するボタン（店長。この店舗のこの週。2026年12月20日）
   * 止めると、この店舗がメインのスタッフはこの週の希望を出せない・直せない（もう出した希望は消えない）
   */
  function stopButton() {   // ボタンを作る関数
    if (period.status === "published") return null;   // 公開した週は出さない
    const open = period.status === "open";   // 受付中か
    return createElement("button", { class: `btn btn--small ${open ? "btn--danger" : ""}`, onclick: async () => {   // 押した時
      const ok = await confirmDialog({ title: open ? "この週の受付を止めますか？" : "この週の受付を再開しますか？", body: open ? `${weekShort(period)}・${state.stores.find((store) => store.id === state.storeId)?.name || ""}。止めると、スタッフは希望を出せなくなります（出した希望は残ります）` : "スタッフがまた希望を出せるようになります（締切の日をすぎていれば出せません）", yes: open ? "止める" : "再開する", no: "やめる", warn: open });   // 確かめる
      if (!ok) return;   // やめた
      try {   // 失敗したら知らせる
        await api.setPeriodStatus(period.id, open ? "closed" : "open");   // 状態を変える
        period = { ...period, status: open ? "closed" : "open" };   // 画面の中も変える
        periods = periods.map((each) => (each.id === period.id ? period : each));   // 一覧も
        toast(open ? "受付を止めました" : "受付を再開しました");   // お知らせ
        draw();   // 描きなおす
      } catch (error) { toast(error.message); }   // 理由
    } }, open ? "受付を止める" : "受付を再開");   // ボタンの文字
  }

  /** 1週間：紙の週間表と同じ形を1画面に（2列×4段。指で大きくできる。2026年12月20日） */
  function weekBody() {   // 1週間の見方を作る関数
    return createElement("div", { class: "card card--tight paper-sheet-card" },   // カード
      hopesSheet({ ...sheetProps(), color: true }, 2));   // 1週間の絵（色つき）
  }

  /** 日ごと：紙のシフト表と同じ1日の枠を7つ（出していない人は空欄） */
  function paperBody() {   // 日ごとの見方を作る関数
    const { rows, split } = paperRows(shown(), state.storeId);   // 出す人（その店舗の紙と同じ順番）
    return createElement("div", { class: "paper-week" },   // 入れ物
      createElement("div", { class: "wk-legend" },   // 記号の説明
        createElement("span", { class: "wk-legend__item" }, createElement("span", { class: "paper-key paper-key--hope" }), "時間指定"),   // 緑の線
        createElement("span", { class: "wk-legend__item" }, "- - いつでもOK"),   // 点線
        createElement("span", { class: "wk-legend__item" }, "× 入れない・休み希望（赤）"),   // 赤い文字
        createElement("span", { class: "wk-legend__item" }, "空欄＝まだ出していない")),   // 空欄
      datesOf(period).map((date) => createElement("section", { class: `card card--tight paper-day${date === today() ? " is-today" : ""}` },   // 1日（今日は緑の枠）
        paperDay({ date, rows, split, work: [], hopes, color: true, width: 64, rowH: 4.2, font: 2.4, total: false, hoursOf, storeId: state.storeId }))),   // 1日の枠（希望）
    );
  }
}

/** 来週〜何か月先までの月曜日（希望入力の画面と同じ週。2026年11月22日） */
function upcomingStarts() {   // 来週からの月曜日を出す関数
  const limitDate = toDate(today());   // 今日
  limitDate.setMonth(limitDate.getMonth() + (CONFIG.MONTHS_AHEAD || 2));   // 何か月先まで
  const limit = toIso(limitDate);   // 最後の日
  const list = [];   // 月曜日
  for (let monday = addDays(mondayOf(today()), 7); monday <= limit; monday = addDays(monday, 7)) list.push(monday);   // 来週から毎週
  return list;   // 返す
}

/** 見方を読む（はじめは一覧） */
function readView() {   // 見方を読む関数
  try { const saved = localStorage.getItem(VIEW_KEY); return ["paper", "week"].includes(saved) ? saved : "list"; } catch { return "list"; }   // 読めない時は一覧
}

/** 見方を覚える */
function saveView(view) {   // 見方を覚える関数
  try { localStorage.setItem(VIEW_KEY, view); } catch { /* 覚えられなくても動く */ }   // このスマホに覚える
}
