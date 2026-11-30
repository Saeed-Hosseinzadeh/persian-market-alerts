param([Parameter(Mandatory)][string]$WorkerUrl)
$ErrorActionPreference = 'Stop'
if ($WorkerUrl -notmatch '^https://[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev/?$') { throw 'Expected an HTTPS workers.dev URL' }
$token = $env:BOT_TOKEN
$secret = $env:WEBHOOK_SECRET
if (!$token -or !$secret) { throw 'Set BOT_TOKEN and WEBHOOK_SECRET in your environment first.' }
$root = 'https://api.telegram.org/bot' + $token
$endpoint = $WorkerUrl.TrimEnd('/') + '/telegram'
try {
    $health = Invoke-RestMethod ($WorkerUrl.TrimEnd('/') + '/health')
    if ($health.status -ne 'ok') { throw 'Worker health check failed' }
    $result = Invoke-RestMethod ($root + '/setWebhook') -Method Post -ContentType 'application/json' -Body (@{
        url = $endpoint
        secret_token = $secret
        allowed_updates = @('message', 'callback_query')
    } | ConvertTo-Json)
    $info = Invoke-RestMethod ($root + '/getWebhookInfo')
    if (!$result.ok -or $info.result.url -ne $endpoint) { throw 'Unexpected webhook state' }
} catch { throw 'Webhook registration or verification failed. Check Worker health, credentials and network access.' }
Write-Output ("Telegram webhook verified at " + $endpoint)
