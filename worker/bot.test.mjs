import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import worker, { handle, check } from "./index.mjs";
import { amount, matches, marketQuotes } from "./market.mjs";

test("Persian and Arabic digits, separators and invalid targets", () => {
  for (const value of ["۱۲۰٬۰۰۰","١٢٠,٠٠٠","120000"]) assert.equal(amount(value),120000);
  for (const value of ["",0,-1,"1,23","1.2","1e5","9007199254740992"]) assert.equal(amount(value),null);
});
test("market quotes use toman and omit unavailable assets", () => {
  assert.deepEqual(marketQuotes({price_dollar_rl:{p:"1,200,000"},geram18:{p:"-"}}),{usd:120000});
  assert.deepEqual(marketQuotes(),{});
});
test("inclusive directional alerts skip unavailable prices", () => {
  assert.ok(matches("up",100,100) && matches("down",100,100));
  assert.ok(!matches("down",0,100) && !matches("up",99,100));
});
test("webhook rejects unsigned requests and exposes health", async () => {
  assert.equal((await worker.fetch(new Request("https://test/telegram",{method:"POST"}),{})).status,403);
  assert.deepEqual(await (await worker.fetch(new Request("https://test/health"),{})).json(),{status:"ok"});
});
test("create, list, scope deletion, retry failed notification and consume once", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(readFileSync(new URL("../schema.sql",import.meta.url),"utf8").replace(/^\uFEFF/,""));
  const env = { BOT_TOKEN:"mock", DB:{prepare(query){
    const stmt = db.prepare(query);
    function bound(...args){ return {
      bind:bound, first:()=>stmt.get(...args), all:()=>({results:stmt.all(...args)}),
      run:()=>({meta:stmt.run(...args)})
    }; }
    return bound();
  }}};
  const calls = [];
  let fail = false, missing = false;
  t.mock.method(globalThis,"fetch",async (url,opts)=>{
    if (url.includes("telegram.org")) {
      const body = JSON.parse(opts.body);
      calls.push(body);
      return Response.json({ok:!(fail && body.text?.startsWith("🔔"))});
    }
    return Response.json(url.includes("tgju") && !missing ? {current:{price_dollar_rl:{p:"1,200,000"}}}:{});
  });
  const chat = {id:123,type:"private"};
  const click = (data, person=chat) => handle({callback_query:{data,id:"q",message:{chat:person}}},env);
  await click("set:usd:up");
  const prompt = {text:calls.at(-1).text,from:{is_bot:true}};
  const reply = {message:{chat,text:"۱۲۰٬۰۰۰",reply_to_message:prompt}};
  await handle(reply,env);
  await handle(reply,env);
  await click("alerts");
  const rows = calls.at(-1).reply_markup.inline_keyboard;
  assert.equal(rows.length,1);
  assert.equal(rows[0][0].style,"danger");
  await click(rows[0][0].callback_data,{...chat,id:456});
  const count = () => db.prepare("SELECT count(*) AS n FROM alerts").get().n;
  assert.equal(count(),1);
  missing = true; await check(env); assert.equal(count(),1);
  missing = false; fail = true; await check(env); assert.equal(count(),1);
  db.exec("UPDATE alerts SET lease=0");
  fail = false; await check(env); assert.equal(count(),0);
  const sent = calls.length;
  await check(env); assert.equal(calls.length,sent);
});

test("decimal exchange asks and dated display-only reference", async t => {
  const { quotes } = await import("./market.mjs");
  let ask = "298839.00000000";
  t.mock.method(globalThis, "fetch", async url => Response.json(url.includes("wallex")
    ? {result:{ask:[{price:ask}]}} : url.includes("tgju")
    ? {current:{"crypto-tether-irr":{p:"2,987,960",ts:"2026-11-30 00:00:00"}}} : {}));
  assert.equal((await quotes()).usdt,298839);
  ask = null;
  const board = {};
  assert.equal((await quotes(board)).usdt,298796);
  assert.match(board.source,/2026-11-30/);
  assert.equal((await quotes()).usdt,undefined);
});
