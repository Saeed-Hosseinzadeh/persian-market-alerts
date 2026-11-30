# Persian Market Alerts

<img src="assets/bot-icon.jpg" width="104" height="104" alt="Persian Market Alerts bot icon">

A Persian-language Telegram bot for tracking Iranian currency, precious metals and USDT. The hosted edition runs on Cloudflare Workers. Telegram delivers chat updates over HTTPS, Cloudflare D1 stores price targets, and a scheduled Worker checks them every five minutes. Your computer can be turned off after deployment.

## Inside Telegram

| Action | What you get |
| --- | --- |
| `/start` | Open the Persian navigation menu. |
| `/prices` | View 23 assets in toman, see the Tehran retrieval time, and refresh the board. |
| `/alert` | Choose an asset and direction, then reply to the prompt with a target. Persian, Arabic and Latin digits are supported. |
| `/alerts` | Review active targets and delete an individual alert. |

For example, select **دلار آمریکا**, choose **پایین‌تر یا مساوی**, then reply **۱۲۰٬۰۰۰**. A scheduled check at or below 120,000 toman qualifies. Checks sample the market periodically, so a brief crossing between checks can be missed. Each private chat can keep up to 20 distinct targets. Blue buttons navigate, green buttons create alerts and red buttons delete them.

## Market coverage

TGJU supplies USD, EUR, AED, TRY, CNY, GBP, CAD, AUD, CHF, BTC, ETH, SOL, XRP, DOGE, ADA, TRX, 18- and 24-karat gold, full, half and quarter coins, and silver. Quotes are converted from rial to toman. USDT uses the lowest ask returned by Wallex, with the Nobitex order book as a fallback. The board shows the time the bot checked the feeds. Individual instruments can carry an earlier market quote, especially outside trading hours. Unavailable instruments are marked individually and skipped during alert evaluation.

## Deploy and operate

Follow the [deployment guide](docs/deployment.md) to create the database, configure secrets, register the webhook and check the first notification. A Workers Free account supports this design within its request, CPU and D1 quotas. The schedule and feed availability determine alert latency.

## Run the tests

Use Node.js 24 or newer. The test suite runs offline with the built-in test runner, an in-memory SQLite database and simulated Telegram and market responses.

```sh
node --test worker/bot.test.mjs
```

The tests cover localized amounts, unit conversion, alert thresholds, unsigned webhooks, duplicate subscriptions, ownership checks and delivery retries.

## Source layout

| Path | Purpose |
| --- | --- |
| `worker/index.mjs` | Webhook, Persian menus and scheduled notification delivery |
| `worker/market.mjs` | Quote retrieval, units and target validation |
| `schema.sql` | D1 schema and per-chat lookup index |
| `wrangler.toml` | Worker entry point, database binding and cron schedule |
| `scripts/register-webhook.ps1` | Register and verify the Telegram webhook |
| `main.py`, `database.py`, `test.py` | Original local polling bot and manual feed probe |

The legacy Python bot reads its token from the `BOT_TOKEN` environment variable and uses its own local SQLite database. The hosted edition starts with an empty alert list. Stop polling before registering a webhook for the same bot.

## License

Released under the [MIT License](LICENSE).
