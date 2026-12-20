function normalizeDigits(value) {
  return value.replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660));
}

export async function onRequestGet({ env }) {
  const cardNumber = normalizeDigits(String(env.BANK_CARD_NUMBER || "")).replace(/\D/g, "");
  const accountName = String(env.BANK_ACCOUNT_NAME || "").trim();
  const configured = /^\d{16}$/.test(cardNumber) && accountName.length > 0;

  return new Response(JSON.stringify(configured
    ? { configured: true, cardNumber, accountName }
    : { configured: false }), {
    status: configured ? 200 : 503,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}
