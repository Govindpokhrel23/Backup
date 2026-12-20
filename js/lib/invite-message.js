// ============================================================
// lib/invite-message.js — ID と初回コードを送る文・リンクを作る
// ------------------------------------------------------------
// このファイルは、登録した人に送る「ID・初回コード・アプリのURL」の文と、
// 押すと SMS・LINE の画面が開くリンクを作るファイルです（2026年11月22日）。
//
// ・SMS：「sms:電話番号」＋文。iPhone は「&body=」、Android は「?body=」
//   → 押すとメッセージのアプリが開き、相手と文が入った状態になる（送信は自分で押す）
// ・LINE：文だけ入る（相手は LINE の画面で選ぶ）
// ・電話番号は、どこにも保存しない（この画面の中だけで使う）
// ============================================================

/**
 * 送る文を作る
 * @param {object} props
 * @param {string} props.name     名前
 * @param {string} props.appUrl   アプリのURL
 * @param {string} [props.code]   電話番号がない人の6けたのコード（ある時だけ文に入れる。LINE などで本人だけに送る）
 * @param {string} [props.userId] 店長が先に決めたログインの ID（例 fuku05。2026年12月20日）
 * @returns {string} 送る文
 */
export function inviteText({ name, appUrl, code, userId }) {   // 送る文を作る関数（ID＝名前、最初のパスワード＝電話番号の下4けた。2026年11月22日）
  return [   // 1行ずつ
    `${name}さん`,   // 名前
    "コメダのシフト希望アプリのアカウントを作りました。",   // 説明
    `URL：${appUrl}`,   // アプリのURL
    userId ? `① ID：${userId}（名前でも入れます）` : `① 名前：${name}`,   // ID（なければ名前）
    code ? `② パスワード：${code}（最初だけ使うコード）` : "② パスワード：この電話番号の下4けた",   // コード、または下4けた（数字そのものは書かない）
    "③「ID と新しいパスワードを決めてください」と出るので、自分のパスワード（8文字以上）を決める（ID は変えてもよい）",   // 入り方③
    `→ 次からは名前とそのパスワードで入れます（${code ? "コード" : "下4けた"}はもう使えません）`,   // 次から
    "※7日以内に入ってください。",   // 注意
  ].join("\n");   // 改行でつなぐ
}

/** iPhone・iPad か（SMS のリンクの形がちがう） */
export function isApple(userAgent = globalThis.navigator?.userAgent || "") {   // iPhone か調べる関数
  return /iPhone|iPad|iPod|Macintosh/.test(userAgent);   // Apple の機械
}

/**
 * SMS を開くリンク
 * @param {string} phone 電話番号（数字だけ）
 * @param {string} text  送る文
 * @param {boolean} [apple] iPhone か
 */
export function smsLink(phone, text, apple = isApple()) {   // SMS のリンクを作る関数
  return `sms:${phone}${apple ? "&" : "?"}body=${encodeURIComponent(text)}`;   // 電話番号＋文
}

/** LINE を開くリンク（文だけ入る） */
export function lineLink(text) {   // LINE のリンクを作る関数
  return `https://line.me/R/msg/text/?${encodeURIComponent(text)}`;   // LINE の「送る」画面
}
