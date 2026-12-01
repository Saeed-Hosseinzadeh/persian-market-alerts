import { assets, amount, matches, quotes } from "./market.mjs";

const button = (text, callback_data, style = "primary") => ({ text, callback_data, style });
const markets = {
  fx: { title: "💵 ارزهای رایج", ids: ["usd","eur","aed","try","cny","gbp","cad","aud","chf"] },
  crypto: { title: "📈 رمزارزها", ids: ["usdt","btc","eth","sol","xrp","doge","ada","trx"] },
  metals: { title: "🏅 طلا، سکه و نقره", ids: ["gold_18","gold_24","coin_full","coin_half","coin_quarter","silver"] }
};
const shortcuts = new Map([
  ["📊 قیمت‌ها", "prices"], ["🔔 هشدار جدید", "alert"], ["📋 هشدارهای من", "alerts"]
]);
const [priceKey, alertKey, listKey] = shortcuts.keys();
const keyboard = {
  keyboard: [[{ text: priceKey, style: "primary" }, { text: alertKey, style: "success" }], [{ text: listKey }]],
  resize_keyboard: true, is_persistent: true
};
const number = n => n.toLocaleString("fa-IR");
const directionName = d => d === "up" ? "بالاتر یا مساوی" : "پایین‌تر یا مساوی";

async function telegram(env, method, data) {
  const response = await fetch("https://api.telegram.org/bot" + env.BOT_TOKEN + "/" + method, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data)
  });
  const result = await response.json();
  if (method === "editMessageText" && result.error_code === 400 && result.description?.includes("message is not modified")) return;
  if (!response.ok || !result.ok) throw Error("Telegram failed: " + method);
}

export async function handle(update, env) {
  const cb = update.callback_query;
  const msg = cb?.message ?? update.message;
  if (!msg || msg.chat.type !== "private") return;
  const chat = msg.chat.id;
  const send = (text, rows) => telegram(env, rows && cb?.message?.message_id ? "editMessageText" : "sendMessage", {
    message_id: rows ? cb?.message?.message_id : undefined, chat_id: chat, text, reply_markup: rows ? { inline_keyboard: rows } : keyboard
  });
  const sql = (query, ...values) => env.DB.prepare(query).bind(...values);
  if (cb) await telegram(env, "answerCallbackQuery", { callback_query_id: cb.id });
  const action = cb?.data ?? shortcuts.get(msg.text) ?? msg.text?.trim().replace(/^\//, "");
  if (action === "prices" || action === "alert") {
    const rows = Object.entries(markets).map(([id, market]) => [button(market.title, action + ":" + id)]);
    const title = action === "prices" ? "📊  تابلوی قیمت‌ها" : "🔔  ساخت هشدار قیمت";
    return send(title + "\n\nبازار موردنظرت را انتخاب کن.", rows);
  }
  const section = /^(prices|alert):(fx|crypto|metals)$/.exec(action);
  if (section) {
    const [, mode, id] = section;
    const market = markets[id];
    const back = button("‹  انتخاب بازار", mode);
    if (mode === "alert") {
      const options = market.ids.map(key => button(assets[key], "asset:" + key));
      const rows = [];
      while (options.length) rows.push(options.splice(0, 2));
      return send(market.title + "\n\nبرای کدام دارایی هشدار می‌خواهی؟", [...rows, [back]]);
    }
    const board = {};
    const prices = await quotes(board);
    const lines = market.ids.map(key => assets[key] + "   ·   " +
      (prices[key] ? number(prices[key]) : "در دسترس نیست"));
    const time = new Intl.DateTimeFormat("fa-IR", { timeZone: "Asia/Tehran", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
    const source = id === "crypto" && board.source ? "\n\nمنبع تتر · " + board.source : "";
    return send(market.title + "\n\nواحد قیمت: تومان\nزمان استعلام به وقت تهران: \u2066" + time + "\u2069\n\n" + lines.join("\n\n") + source,
      [[button("⟳  تازه‌سازی", action), button("🔔 هشدار", "alert:" + id, "success")], [back]]);
  }
  if (cb && action.startsWith("asset:")) {
    const asset = action.slice(6);
    if (!Object.hasOwn(assets, asset)) return;
    const group = Object.keys(markets).find(id => markets[id].ids.includes(asset));
    return send("🔔  " + assets[asset] + "\n\nچه زمانی خبرت کنم؟", [["up","down"].map(d =>
      button((d === "up" ? "↗ " : "↘ ") + directionName(d), "set:" + asset + ":" + d, "success")), [button("‹  انتخاب دارایی", "alert:" + group)]]);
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
    return send("📋  هشدارهای من\n\nبرای حذف هر هشدار، روی آن بزن.", results.map(a => [button(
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
  return send("📊  نرخ‌بان\n\nنرخ ارز، رمزارز و طلا را ببین یا برای قیمت دلخواهت هشدار بساز.\n\n🕒  بررسی هشدارها هر ۵ دقیقه");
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
