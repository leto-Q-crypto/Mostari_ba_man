export async function onRequestGet({ env }) {
  const cardNumber = String(env.BANK_CARD_NUMBER || "")
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660))
    .replace(/\D/g, "");
  return new Response(JSON.stringify({
    ok: true,
    kvConfigured: Boolean(env.ORDERS_KV),
    adminPasswordConfigured: Boolean(env.ADMIN_PASSWORD),
    telegramConfigured: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID),
    telegramWebhookSecretConfigured: Boolean(env.TELEGRAM_WEBHOOK_SECRET),
    bankTransferConfigured: /^\d{16}$/.test(cardNumber) && Boolean(String(env.BANK_ACCOUNT_NAME || "").trim())
  }), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}
