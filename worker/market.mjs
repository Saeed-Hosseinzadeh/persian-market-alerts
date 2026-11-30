export const assets = {
  usd: "دلار آمریکا", eur: "یورو", usdt: "تتر", gold_18: "طلای ۱۸ عیار",
  gold_24: "طلای ۲۴ عیار", coin_full: "سکه تمام", coin_half: "نیم سکه",
  coin_quarter: "ربع سکه", silver: "نقره"
};
const keys = { usd: "price_dollar_rl", eur: "price_eur", gold_18: "geram18",
  gold_24: "geram24", coin_full: "sekee", coin_half: "nim", coin_quarter: "rob", silver: "silver_999" };

export function amount(value) {
  const clean = String(value ?? "").trim().replace(/[۰-۹]/g, c => String(c.charCodeAt(0)-1776))
    .replace(/[٠-٩]/g, c => String(c.charCodeAt(0)-1632));
  if (!/^(?:\d+|\d{1,3}(?:[,٬]\d{3})+)$/.test(clean)) return null;
  const n = Number(clean.replace(/[,٬]/g, ""));
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

async function json(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
    return response.ok ? await response.json() : null;
  } catch { return null; }
}

export function marketQuotes(current = {}) {
  const prices = {};
  for (const [asset, key] of Object.entries(keys)) {
    const rial = amount(current?.[key]?.p);
    if (rial >= 10) prices[asset] = Math.floor(rial / 10);
  }
  return prices;
}

export async function quotes() {
  const [market, book] = await Promise.all([json("https://call5.tgju.org/ajax.json"),
    json("https://api.wallex.ir/v1/depth?symbol=USDTTMN")]);
  const prices = marketQuotes(market?.current);
  const wallex = amount(book?.result?.ask?.[0]?.price);
  if (wallex) prices.usdt = wallex;
  else {
    const backup = await json("https://api.nobitex.ir/v2/orderbook/USDTIRT");
    const rial = amount(backup?.asks?.[0]?.[0]);
    if (rial >= 10) prices.usdt = Math.floor(rial / 10);
  }
  return prices;
}

export function matches(direction, price, target) {
  return price > 0 && (direction === "up" ? price >= target : direction === "down" && price <= target);
}
