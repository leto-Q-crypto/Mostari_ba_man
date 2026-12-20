export async function onRequestGet({ env }) {
  return new Response(JSON.stringify({
    ok: true,
    kvConfigured: Boolean(env.ORDERS_KV),
    adminPasswordConfigured: Boolean(env.ADMIN_PASSWORD),
    telegramConfigured: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID),
    telegramWebhookSecretConfigured: Boolean(env.TELEGRAM_WEBHOOK_SECRET)
  }), {
    headers: { "Content-Type": "application/json" }
  });
}
