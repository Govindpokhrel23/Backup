// ============================================================
// components/paper-sheet.js — 1週間の紙（7日の枠＋説明の枠）を1枚の絵にする
// ------------------------------------------------------------
// このファイルは、紙の「週間勤務予定表」と同じ形の1週間分を、1枚の SVG（絵）にまとめるファイルです（2026年12月20日）。
// ・画面の「1週間」：スマホでは2列×4段（縦に長い）にして、1週間を1画面で見る（指で大きくできる）
// ・印刷できない時（iPhone のホーム画面のアプリ）：横4列×2段の絵を PNG にして、iPhone の共有（プリント・保存）に出す
// 1日の枠は components/paper-day.js、説明の枠は print-week.js の hopeKeyBox
// ============================================================

import { svg } from "./paper-day.js";   // SVG の部品を作る道具を読む

/** 1つの枠の大きさ（mm。印刷と同じ） */
const BOX_W = 67;   // 横
const BOX_H = 86;   // 縦
/** 枠と枠のすきま・上の見出しの高さ（mm） */
const GAP_X = 3.3;   // 横のすきま
const GAP_Y = 3;     // 縦のすきま
const HEAD_H = 10;   // 見出し

/**
 * 1週間の紙を1枚の絵にする
 * @param {object} props
 * @param {string} props.title   上のタイトル（例「コメダ珈琲　安城店　希望シフト表　-2026年-」）
 * @param {string} [props.company] 右上の会社の名前
 * @param {SVGElement[]} props.boxes 枠（7日＋説明。paperDay(...mm:true, height) で作ったもの）
 * @param {number} [props.cols]  横に何列（画面＝2、印刷の絵＝4）
 * @returns {SVGElement} 絵
 */
export function paperSheet({ title, company = "株式会社 21 CAFE", boxes, cols = 4 }) {   // 1週間の紙を作る関数
  const rows = Math.ceil(boxes.length / cols);   // 段の数
  const W = cols * BOX_W + (cols - 1) * GAP_X;   // 全体の横
  const H = HEAD_H + rows * BOX_H + (rows - 1) * GAP_Y;   // 全体の縦
  const root = svg("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: `-2 -2 ${W + 4} ${H + 4}`, width: "100%", class: "paper-sheet", role: "img", "aria-label": title, "font-family": "Hiragino Sans, Noto Sans CJK JP, sans-serif" });   // 絵の入れ物
  root.append(svg("rect", { x: -2, y: -2, width: W + 4, height: H + 4, fill: "#fff" }));   // 白い地
  root.append(svg("text", { x: 1, y: 6.5, "font-size": cols >= 4 ? 5 : 3.6, "font-weight": 700, "letter-spacing": 0.4 }, title));   // タイトル
  if (cols >= 4) root.append(svg("text", { x: W - 1, y: 6.5, "font-size": 3.4, "font-weight": 700, "text-anchor": "end" }, company));   // 会社の名前（横長の時だけ）
  boxes.forEach((box, index) => {   // 枠を1つずつ置く
    box.setAttribute("x", String((index % cols) * (BOX_W + GAP_X)));   // 横の位置
    box.setAttribute("y", String(HEAD_H + Math.floor(index / cols) * (BOX_H + GAP_Y)));   // 縦の位置
    box.setAttribute("width", String(BOX_W));   // 横（mm の文字を外して、絵の中の大きさにする）
    box.setAttribute("height", String(BOX_H));   // 縦
    root.append(box);   // 入れる
  });
  return root;   // 絵を返す
}

/**
 * 絵（SVG）を PNG の画像にする
 * @param {SVGElement} sheet 絵
 * @param {number} [scale] 1mm を何ピクセルにするか（大きいほどきれい）
 * @returns {Promise<Blob>} PNG
 */
export async function sheetToPng(sheet, scale = 9) {   // PNG にする関数
  const [, , w, h] = sheet.getAttribute("viewBox").split(" ").map(Number);   // 絵の大きさ
  const text = new XMLSerializer().serializeToString(sheet);   // 文字にする
  const url = URL.createObjectURL(new Blob([text], { type: "image/svg+xml;charset=utf-8" }));   // 絵の住所
  try {   // 終わったら住所を消す
    const image = await new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error("絵を作れませんでした")); img.src = url; });   // 読みこむ
    const canvas = document.createElement("canvas");   // 画用紙
    canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);   // 大きさ
    const ctx = canvas.getContext("2d");   // 描く道具
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);   // 白い地
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);   // 描く
    return await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));   // PNG にする
  } finally {   // 最後に
    URL.revokeObjectURL(url);   // 住所を消す
  }
}

/** ホーム画面から開いたアプリか（iPhone ではここから印刷できないことがある） */
export function isStandalone() {   // アプリとして開いているか調べる関数
  return window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;   // ホーム画面のアプリ
}

/**
 * 絵を PNG にして、共有の画面（プリント・保存・LINE など）に出す。共有できない時は、画像を開く
 * @param {SVGElement} sheet 絵（横4列）
 * @param {string} fileName ファイルの名前（例「希望シフト_安城店_12-21.png」）
 */
export async function shareSheet(sheet, fileName) {   // 共有に出す関数
  const blob = await sheetToPng(sheet);   // PNG
  const file = new File([blob], fileName, { type: "image/png" });   // ファイル
  if (navigator.canShare?.({ files: [file] })) {   // 共有できるなら
    try { await navigator.share({ files: [file], title: fileName }); return; }   // 共有の画面（「プリント」「画像を保存」など）
    catch (error) { if (error?.name === "AbortError") return; }   // やめた時は何もしない
  }
  const url = URL.createObjectURL(blob);   // 画像の住所
  const link = Object.assign(document.createElement("a"), { href: url, download: fileName });   // 保存のリンク
  document.body.appendChild(link); link.click(); link.remove();   // 保存する
  setTimeout(() => URL.revokeObjectURL(url), 60_000);   // 1分後に住所を消す
}
