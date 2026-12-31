// ============================================================
// lib/image-shrink.js — 写真を小さくする（のせる前に）
// ------------------------------------------------------------
// このファイルは、iPhone で撮った写真（3〜5MB）を、紙の字が読める大きさのまま小さくするファイルです（2026年12月31日）。
// ・長い辺を 2000 ピクセルまでにする（紙のシフト表の小さい字も読める）
// ・JPEG（画質 0.8）にする → 1枚 だいたい 0.3〜0.7MB
// ・写真の向き（縦・横）は、撮った時のまま
// 1GB の置き場に 約2,000枚 → 3店舗で週1枚なら 2年で 約320枚
// ============================================================

/** 長い辺の大きさ（ピクセル） */
export const MAX_SIDE = 2000;   // 2000 ピクセル
/** JPEG の画質（0〜1） */
export const QUALITY = 0.8;     // 0.8

/**
 * 写真を小さくする
 * @param {File|Blob} file 選んだ写真
 * @param {object} [options]
 * @param {number} [options.maxSide] 長い辺の大きさ
 * @param {number} [options.quality] 画質
 * @returns {Promise<Blob>} 小さくした JPEG
 */
export async function shrinkImage(file, { maxSide = MAX_SIDE, quality = QUALITY } = {}) {   // 写真を小さくする関数
  if (!/^image\//.test(file.type || "image/")) throw new Error("写真をえらんでください");   // 画像でなければ止める
  const bitmap = await loadBitmap(file);   // 写真を読む
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));   // 小さくする割合（大きくはしない）
  const canvas = document.createElement("canvas");   // 画用紙
  canvas.width = Math.round(bitmap.width * scale);   // 横
  canvas.height = Math.round(bitmap.height * scale);   // 縦
  const ctx = canvas.getContext("2d");   // 描く道具
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);   // 白い地（すき通る画像でも黒くならないように）
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);   // 描く
  bitmap.close?.();   // 読んだ写真を片づける
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));   // JPEG にする
  if (!blob) throw new Error("写真を小さくできませんでした");   // できなかった
  return blob;   // 小さくした写真
}

/** 写真を読む（向きは撮った時のまま。古い iPhone の時は img で読む） */
async function loadBitmap(file) {   // 写真を読む関数
  if (window.createImageBitmap) {   // 使える時
    try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch { /* 下の読み方で */ }   // 向きつきで読む
  }
  const url = URL.createObjectURL(file);   // 写真の住所
  try {   // 終わったら住所を消す
    return await new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error("写真を読めませんでした")); img.src = url; });   // 読む
  } finally {
    URL.revokeObjectURL(url);   // 住所を消す
  }
}
