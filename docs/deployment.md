# Deployment and operations

## 1. Prepare Cloudflare and Telegram

Use a Cloudflare Workers Free account, Node.js 24 or later, and a Telegram bot token issued by BotFather. The commands below run from the repository root in PowerShell. Use separate bot tokens for staging and production. Keep the token and webhook secret in a password manager.

```powershell
npx wrangler@4 login
npx wrangler@4 d1 create persian-market-alerts
```

Copy the reported database UUID into `database_id = "YOUR-UUID"` under the existing `[[d1_databases]]` block in `wrangler.toml`. Keep the binding named `DB`. If a database already exists, use its UUID from `npx wrangler@4 d1 list`.

## 2. Initialize and deploy

```powershell
npx wrangler@4 d1 execute persian-market-alerts --remote --file schema.sql
npx wrangler@4 deploy
npx wrangler@4 secret put BOT_TOKEN
npx wrangler@4 secret put WEBHOOK_SECRET
```

Wrangler prompts for each secret. For the webhook secret, use a unique random 64-character hexadecimal string. Telegram accepts letters, digits, underscores and hyphens. Record the HTTPS workers.dev URL printed by deploy. First-time accounts may be prompted to choose a workers.dev subdomain.

## 3. Connect Telegram

In the same terminal, load the same two secret values into the process environment. PowerShell 7 supports masked input:

```powershell
$env:BOT_TOKEN = Read-Host -MaskInput 'Bot token'
$env:WEBHOOK_SECRET = Read-Host -MaskInput 'Webhook secret'
./scripts/register-webhook.ps1 -WorkerUrl 'https://persian-market-alerts.YOUR-SUBDOMAIN.workers.dev'
```

Telegram routes updates for this bot to the registered URL. Open the private chat, send `/start`, refresh prices, create an alert and inspect it with `/alerts`. To test delivery, choose a threshold already satisfied by an available quote. Allow one scheduling interval plus any initial cron propagation time.

## Operations

- **Health.** `GET /health` confirms the Worker responds. Verify Telegram separately by sending a command. Inspect scheduled runs in the Cloudflare dashboard or use `npx wrangler@4 tail`.
- **Delivery.** Each run processes up to ten matching alerts. A database lease prevents simultaneous attempts for the same target. Successful delivery removes the alert. Failed deliveries become eligible again after ten minutes. A crash after Telegram accepts a message can result in a duplicate on retry.
- **Privacy.** D1 stores chat identifiers, asset symbols, thresholds, delivery leases and alert direction. The public repository excludes local databases, screenshots and secret files.
- **Updates.** Run the offline suite before `npx wrangler@4 deploy`. Retain the same D1 binding across releases to preserve subscriptions.
- **Free-tier capacity.** Check Workers and D1 usage in the dashboard. Exhausting a daily allowance can interrupt notifications. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) · [Cron triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)
