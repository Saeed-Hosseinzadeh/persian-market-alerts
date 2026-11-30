import { assets, amount, matches, quotes } from "./market.mjs";

const button = (text, callback_data, style = "primary") => ({ text, callback_data, style });
const menu = [[button("📊 قیمت‌ها", "prices"), button("🔔 هشدار جدید", "alert", "success")],
  [button("هشدارهای من", "alerts")]];
const number = n => n.toLocaleString("fa-IR");
const directionName = d => d === "up" ? "بالاتر یا مساوی" : "پایین‌تر یا مساوی";

async function telegram(env, method, data) {
  const response = await fetch("https://api.telegram.org/bot" + env.BOT_TOKEN + "/" + method, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data)
  });
  if (!response.ok || !(await response.json()).ok) throw Error("Telegram failed: " + method);
}

export async function handle(update, env) {
  const cb = update.callback_query;
  const msg = cb?.message ?? update.message;
  if (!msg || msg.chat.type !== "private") return;
  const chat = msg.chat.id;
  const send = (text, rows = menu) => telegram(env, "sendMessage", {
    chat_id: chat, text, reply_markup: { inline_keyboard: rows }
  });
  const sql = (query, ...values) => env.DB.prepare(query).bind(...values);
  if (cb) await telegram(env, "answerCallbackQuery", { callback_query_id: cb.id });
  const action = cb?.data ?? msg.text?.trim().replace(/^\//, "");
  if (action === "prices") {
    const board = {};
    const prices = await quotes(board);
    const lines = Object.entries(assets).map(([id, name]) =>
      name + " · " + (prices[id] ? number(prices[id]) : "در دسترس نیست") +
      (id === "usdt" && board.source ? " · " + board.source : ""));
    const time = new Intl.DateTimeFormat("fa-IR", { timeZone: "Asia/Tehran", timeStyle: "short" }).format(new Date());
    return send("قیمت‌ها به تومان · زمان استعلام " + time + " تهران\n\n" + lines.join("\n"),
      [[button("🔄 به‌روزرسانی", "prices"), button("منو", "start")]]);
  }
  if (action === "alert") {
    const options = Object.entries(assets).map(([id,name]) => button(name, "asset:" + id));
    const rows = [];
    while (options.length) rows.push(options.splice(0, 2));
    return send("دارایی را انتخاب کن.", rows);
  }
  if (cb && action.startsWith("asset:")) {
    const asset = action.slice(6);
    if (!Object.hasOwn(assets, asset)) return;
    return send(assets[asset] + " · چه زمانی خبر بدهم؟", [["up","down"].map(d =>
      button(directionName(d), "set:" + asset + ":" + d, "success"))]);
  }
  if (cb && action.startsWith("set:")) {
    const [, asset, direction] = action.split(":");
    if (!Object.hasOwn(assets, asset) || !["up","down"].includes(direction)) return;
    return telegram(env, "sendMessage", { chat_id: chat, text: assets[asset] + " · " + directionName(direction)
      + "\nقیمت هدف به تومان را در پاسخ به همین پیام بفرست.\n#" + asset + ":" + direction,
      reply_markup: { force_reply: true, input_field_placeholder: "مثلاً ۱۲۰٬۰۰۰" } });
  }
  if (action === "alerts") {
    const {results} = await sql("SELECT * FROM alerts WHERE chat=? ORDER BY id", chat).all();
    if (!results.length) return send("هشدار فعالی نداری.");
    return send("برای حذف، دکمهٔ هشدار را بزن.", results.map(a => [button(
      "حذف · " + assets[a.asset] + " · " + directionName(a.direction) + " " + number(a.target), "del:" + a.id, "danger")]));
  }
  if (cb && /^del:\d+$/.test(action)) {
    const result = await sql("DELETE FROM alerts WHERE id=? AND chat=?", Number(action.slice(4)), chat).run();
    return send(result.meta.changes ? "هشدار حذف شد." : "این هشدار دیگر فعال نیست.");
  }
  const prompt = msg.reply_to_message;
  const targetContext = prompt?.from?.is_bot && prompt.text?.match(/\n#([a-z0-9_]+):(up|down)$/);
  if (!cb && targetContext && Object.hasOwn(assets,targetContext[1])) {
    const target = amount(msg.text);
    if (!target) return send("مبلغ معتبر نیست. دوباره به پیام درخواست قیمت پاسخ بده.");
    const result = await sql("INSERT OR IGNORE INTO alerts(chat,asset,direction,target) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM alerts WHERE chat=?) < 20",
      chat, targetContext[1], targetContext[2], target, chat).run();
    return send(result.meta.changes ? "هشدار ثبت شد ✅" : "هشدار تکراری است یا به سقف ۲۰ هشدار رسیده‌ای.");
  }
  return send("دستیار قیمت بازار ایران\nقیمت‌ها به تومان است. هشدارها هر پنج دقیقه بررسی می‌شوند.");
}

export async function check(env) {
  if (!await env.DB.prepare("SELECT id FROM alerts LIMIT 1").first()) return;
  const prices = await quotes();
  const now = Math.floor(Date.now()/1000);
  const conditions = [], values = [];
  for (const [asset, price] of Object.entries(prices)) {
    conditions.push("(asset=? AND ((direction='up' AND target<=?) OR (direction='down' AND target>=?)))");
    values.push(asset, price, price);
  }
  if (!conditions.length) return;
  const {results} = await env.DB.prepare("SELECT * FROM alerts WHERE lease<=? AND (" +
    conditions.join(" OR ") + ") ORDER BY lease,id LIMIT 10").bind(now,...values).all();
  for (const a of results) {
    if (!matches(a.direction, prices[a.asset], a.target)) continue;
    const claim = await env.DB.prepare("UPDATE alerts SET lease=? WHERE id=? AND lease<=?").bind(now+600,a.id,now).run();
    if (!claim.meta.changes) continue;
    try {
      await telegram(env,"sendMessage",{chat_id:a.chat,text:"🔔 " + assets[a.asset] + " · " +
        number(prices[a.asset]) + " تومان\nهدف: " + directionName(a.direction) + " " + number(a.target)});
      await env.DB.prepare("DELETE FROM alerts WHERE id=? AND lease=?").bind(a.id,now+600).run();
    } catch { console.warn("Alert delivery pending", a.id); }
  }
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === "/prices" && request.method === "GET") return Response.json(await quotes({}));
    if (path === "/health") return Response.json({status:"ok"});
    if (path !== "/telegram" || request.method !== "POST") return new Response(null,{status:404});
    if (!env.WEBHOOK_SECRET || request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.WEBHOOK_SECRET)
      return new Response(null,{status:403});
    await handle(await request.json(), env);
    return new Response("ok");
  },
  async scheduled(event, env) { await check(env); }
};
