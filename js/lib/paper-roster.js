// ============================================================
// lib/paper-roster.js — 紙のシフト表の名前の順番と、アンケートの回答を合わせる
// ------------------------------------------------------------
// このファイルは、「紙のシフト表の名前（上から順・店舗ごと）」と「アンケートの回答（名前・電話番号）」を
// 同じ人どうしで合わせるための道具のファイルです（2026年12月20日）。画面は components/bulk-register.js。
//
// 紙の順番の書き方（はりつける文）：
//   【今村】          ← 店舗の行（店舗の名前か短い名前。【】や # はあってもなくてもよい）
//   波多野            ← 上から順に1行1人
//   大西
//   ---               ← この線より上は「社員」（紙の太い線と同じ）
//   澤田
//   加藤(さ)          ← （）の中は、名前のはじめの文字（同じ名字の人を見分ける）
//   加藤(さ) / 加藤 紗矢   ← 「シフトに出す名前 / フルネーム」と書いてもよい（2026年12月20日。フルネームで合わせる）
// 同じ名前（フルネームがあればフルネーム）が、ほかの店舗にもあれば「同じ人」（例：福釜と安城の両方に出る人）
//
// 合わせ方（紙の「加藤(さ)」→ アンケートの「加藤 さくら」）：
//   ① 空白を外して名前がぴったり同じ
//   ② 名字で始まる人が1人だけ（（）があれば、名字のあとがその文字で始まる人）
//   合わない人は、画面で店長が選ぶ
// ============================================================

import { nameKey } from "./roster-csv.js";   // 名前を比べる形にする道具を読む

/** 社員とバイトを分ける線（---、ーーー、=== など） */
const SPLIT_LINE = /^[-ー―=＝_＿]{3,}$/;   // 3つ以上つづく線

/**
 * 紙の順番の文を、店舗ごとに分ける
 * @param {string} text はりつけた文
 * @param {{id:string, name:string, short:string}[]} stores 店舗
 * @returns {{sections:{storeId:string, names:{label:string, full:string, shain:boolean}[]}[], error:string|null}}
 *   label＝シフトに出す名前、full＝フルネーム（書いてなければ空）
 */
export function parsePaperList(text, stores) {   // 紙の順番を読む関数
  const sections = [];   // 店舗ごと
  let current = null;    // 今の店舗
  for (const raw of String(text || "").split(/\r?\n/)) {   // 1行ずつ
    const line = raw.trim().replace(/^\d+[.)、．]\s*/, "");   // 前後の空白と「1.」のような番号を外す
    if (!line) continue;   // 空の行はとばす
    const store = storeOfLine(line, stores);   // 店舗の行か
    if (store) { current = { storeId: store.id, names: [], split: undefined }; sections.push(current); continue; }   // 新しい店舗
    if (!current) return { sections: [], error: `店舗の行がありません（はじめに【今村】のように店舗を書いてください）：${line}` };   // 店舗より前に名前
    if (SPLIT_LINE.test(line)) { current.split = current.names.length; continue; }   // 社員の線（ここまでの人が社員）
    const [label, full = ""] = line.split(/\s*[/／]\s*/);   // 「シフトの名前 / フルネーム」に分ける
    current.names.push({ label: label.trim(), full: full.trim(), shain: false });   // 名前（社員かは、あとで線の場所で決める）
  }
  // 社員：その店舗に線があれば、線より上の人（線がない店舗は、全員バイト）
  sections.forEach((section) => section.names.forEach((name, index) => { name.shain = section.split !== undefined && index < section.split; }));   // 線の上は社員
  return { sections: sections.map(({ storeId, names }) => ({ storeId, names })), error: sections.length ? null : "紙の順番が読めませんでした" };   // 返す
}

/**
 * 紙の人を1人ずつにまとめる（同じ名前は、ほかの店舗でも同じ人。フルネームがあればフルネームでくらべる）
 * @param {{storeId:string, names:{label:string, full?:string, shain:boolean}[]}[]} sections 店舗ごと
 * @returns {{key:string, label:string, full:string, shain:boolean, stores:string[]}[]} はじめに出てきた順
 */
export function paperPeople(sections) {   // 紙の人をまとめる関数
  const people = new Map();   // 書き方 → 人
  for (const section of sections) {   // 店舗ごと
    for (const { label, full = "", shain } of section.names) {   // 上から
      const key = nameKey(full || label);   // 書き方（空白なし。フルネームがあればフルネーム）
      if (!people.has(key)) people.set(key, { key, label, full, shain, stores: [] });   // はじめて出てきた人
      const person = people.get(key);   // その人
      person.shain = person.shain || shain;   // どこかで社員なら社員
      if (!person.stores.includes(section.storeId)) person.stores.push(section.storeId);   // 出てくる店舗
    }
  }
  return [...people.values()];   // 出てきた順
}

/**
 * 紙の名前（例「加藤(さ)」）に合う人を、候補の中から探す
 * @param {string} label 紙の名前
 * @param {{name:string}[]} candidates 候補（アンケートの回答・登録ずみの人）
 * @returns {number} 合った候補の番号（合わなければ -1）
 */
export function matchPaperName(label, candidates) {   // 紙の名前に合う人を探す関数
  const match = String(label).match(/^(.*?)\s*[（(]\s*(.+?)\s*[）)]\s*$/);   // 「名字(はじめの文字)」に分ける
  const base = nameKey(match ? match[1] : label);   // 名字（または名前全部）
  const hint = match ? toHiragana(nameKey(match[2])) : "";   // （）の中
  if (!base) return -1;   // 空なら探さない
  const keys = candidates.map((candidate) => nameKey(candidate.name));   // 候補の名前（比べる形）
  if (!hint) {   // （）がない時
    const exact = keys.flatMap((key, index) => (key === base ? [index] : []));   // ① ぴったり同じ
    if (exact.length === 1) return exact[0];   // 1人ならその人
    if (exact.length > 1) return -1;   // 2人以上は分からない
  }
  const starts = keys.flatMap((key, index) => (key.startsWith(base) && (!hint || toHiragana(key.slice(base.length)).startsWith(hint)) ? [index] : []));   // ② 名字で始まる（（）があればその文字も）
  return starts.length === 1 ? starts[0] : -1;   // 1人だけなら、その人
}

/** 店舗の行か（【今村】・# 安城今村店・今村店 など） */
function storeOfLine(line, stores) {   // 店舗の行か調べる関数
  const text = line.replace(/[【】\[\]#＃:：\s]/g, "");   // 記号と空白を外す
  if (!text) return null;   // 空なら店舗ではない
  return stores.find((store) => text === store.name || text === store.short || text === `${store.short}店` || text === store.name.replace(/店$/, "")) || null;   // ぴったり同じ店舗
}

/** カタカナをひらがなにする（「(サ)」と「さくら」を比べるため） */
function toHiragana(text) {   // ひらがなにする関数
  return String(text).replace(/[\u30a1-\u30f6]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0x60));   // ァ〜ヶ → ぁ〜ゖ
}
