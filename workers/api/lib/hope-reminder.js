// ============================================================
// workers/api/lib/hope-reminder.js — 希望を出し忘れている人に通知（Worker）
// ------------------------------------------------------------
// このファイルは、毎日の決まった時間（日本の18時）に、来週の希望をまだ出していないスタッフへ通知を送るファイルです（2027年1月1日）。
// ・来週（今日より後のいちばん近い月曜日から7日）の希望が1日もない人に送る
// ・送るのは「締切の前の日」と「締切の日」の2回（締切はその店舗の週の締切。なければ週の前の日の24時）
// ・メインの店舗の受付が止まっている週（店長が「受付を止める」・公開した週）は送らない
// ・スタッフだけ（店長・開発者には送らない）。やめた人（休止中）にも送らない
// ============================================================

/** 日本の今日（YYYY-MM-DD） */
export function japanToday(now) {   // 日本の今日を出す関数
  return new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);   // UTC に9時間足す
}

/** 日付に日数を足す（YYYY-MM-DD） */
export function plusDays(iso, count) {   // 日数を足す関数
  const day = new Date(`${iso}T00:00:00Z`);   // その日
  day.setUTCDate(day.getUTCDate() + count);   // 足す
  return day.toISOString().slice(0, 10);   // 文字にもどす
}

/** 今日より後の、いちばん近い月曜日（来週の始まり） */
export function nextMonday(today) {   // 来週の月曜日を出す関数
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();   // 曜日（0＝日曜）
  return plusDays(today, ((8 - weekday) % 7) || 7);   // 月曜なら次の週の月曜
}

/**
 * 通知の文
 * @param {string} week 週の月曜日
 * @param {string} deadlineDay 締切の日
 * @param {string} today 今日
 */
export function hopeReminderText(week, deadlineDay, today) {   // 文を作る関数
  const day = (iso) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;   // 「1/4」の形
  const when = deadlineDay === today ? "今日" : "明日";   // 今日か明日か
  return `来週（${day(week)}〜）の希望がまだ出ていません。締切は${when}（${day(deadlineDay)}）の24時です`;   // 文
}

/**
 * 希望を出し忘れている人に通知を送る
 * @param {object} db Supabase を管理者として使う道具（worker.js の rest()）
 * @param {(sub:object, payload:string)=>Promise<Response>} send 通知を1つ送る関数
 * @param {Date} now 今
 * @returns {Promise<{week:string, people:number, sent:number, removed:number}>}
 */
export async function sendHopeReminders(db, send, now) {   // 出し忘れの通知を送る関数
  const today = japanToday(now);   // 日本の今日
  const week = nextMonday(today);   // 来週の月曜日
  const end = plusDays(week, 6);   // 来週の日曜日
  const [members, periods, hopes] = await Promise.all([   // 同時に読む
    db.get("members?active=eq.true&developer=eq.false&role=eq.staff&select=id,main_store_id"),   // 働いているスタッフ
    db.get(`periods?week_start=eq.${week}&select=store_id,status,deadline`),   // 来週の、店舗ごとの受付
    db.get(`availabilities?date=gte.${week}&date=lte.${end}&select=member_id`),   // 来週の希望（だれが出したか）
  ]);
  const done = new Set((hopes || []).map((hope) => hope.member_id));   // もう出した人
  const byStore = new Map((periods || []).map((period) => [period.store_id, period]));   // 店舗 → 受付
  const sendTo = new Map();   // だれに → 文
  for (const member of members || []) {   // スタッフ1人ずつ
    if (done.has(member.id)) continue;   // もう出した人には送らない
    const period = byStore.get(member.main_store_id);   // メインの店舗の受付
    if (period && period.status !== "open") continue;   // 受付が止まっている週は送らない
    const deadlineDay = period?.deadline ? String(period.deadline).slice(0, 10) : plusDays(week, -1);   // 締切の日（なければ週の前の日）
    if (deadlineDay !== today && deadlineDay !== plusDays(today, 1)) continue;   // 締切の前の日・締切の日だけ送る
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(member.id)) continue;   // ID の形を確かめる
    sendTo.set(member.id, hopeReminderText(week, deadlineDay, today));   // 送る文
  }
  if (!sendTo.size) return { week, people: 0, sent: 0, removed: 0 };   // だれもいなければ終わり
  const list = [...sendTo.keys()].map((id) => `"${id}"`).join(",");   // 検索の形
  const subs = await db.get(`push_subs?member_id=in.(${encodeURIComponent(list)})&select=*`);   // スマホの宛先
  let sent = 0, removed = 0;   // 送った数・消した宛先の数
  for (const sub of subs || []) {   // 宛先ごとに
    const payload = JSON.stringify({ title: "シフトの希望", body: sendTo.get(sub.member_id), url: "./#/kibou" });   // 通知（押すと希望を出す画面）
    const res = await send(sub, payload);   // 送る
    if (res.status === 404 || res.status === 410) { await db.del(`push_subs?endpoint=eq.${encodeURIComponent(sub.endpoint)}`); removed++; }   // 使えない宛先は消す
    else if (res.ok) sent++;   // 送れた
  }
  return { week, people: sendTo.size, sent, removed };   // 結果
}
