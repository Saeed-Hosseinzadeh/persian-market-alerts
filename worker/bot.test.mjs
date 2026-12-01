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

test("market menus edit one message and expose each alert asset once", async t => {
  const { assets } = await import("./market.mjs");
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    if (url.includes("telegram.org")) calls.push({url, body: JSON.parse(opts.body)});
    return Response.json({ok:true});
  });
  const click = data => handle({callback_query:{id:"q",data,message:{message_id:7,chat:{id:123,type:"private"}}}}, {});
  const selected = [];
  for (const id of ["fx","crypto","metals"]) {
    await click("alert:" + id);
    const buttons = calls.at(-1).body.reply_markup.inline_keyboard.flat();
    selected.push(...buttons.map(b => b.callback_data).filter(v => v.startsWith("asset:")).map(v => v.slice(6)));
    await click("prices:" + id);
    assert.ok(calls.at(-1).url.endsWith("/editMessageText"));
    assert.equal(calls.at(-1).body.message_id,7);
    assert.ok(calls.at(-1).body.reply_markup.inline_keyboard.flat().some(b => b.callback_data === "alert:" + id));
  }
  assert.deepEqual(selected.sort(),Object.keys(assets).sort());
});

test("persistent bottom keyboard opens the same markets as the price command", async t => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (_, opts) => {
    calls.push(JSON.parse(opts.body));
    return Response.json({ok:true});
  });
  const message = text => handle({message:{chat:{id:123,type:"private"},text}}, {});
  await message("/start");
  const menu = calls.at(-1).reply_markup;
  assert.equal(menu.is_persistent,true);
  assert.equal(menu.keyboard.flat().length,3);
  await message(menu.keyboard[0][0].text);
  const rows = calls.at(-1).reply_markup.inline_keyboard;
  assert.deepEqual(rows.flat().map(b => b.callback_data),["prices:fx","prices:crypto","prices:metals"]);
});
