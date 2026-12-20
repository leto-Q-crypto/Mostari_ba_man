const CATALOG = {
  p1: { product: "دوره PDF تحلیل بازار مقدماتی", amount: 120000 },
  p2: { product: "فیلم کوتاه: شناخت سیگنال‌های بازار", amount: 150000 },
  p3: { product: "مقاله تخصصی: مدیریت ریسک", amount: 50000 },
  p4: { product: "دوره PDF پیشرفته هوش مصنوعی در تحلیل", amount: 220000 },
  p5: { product: "فیلم کوتاه: اشتباهات رایج معامله‌گران", amount: 90000 },
  p6: { product: "مقاله: آینده اطلاعات و AI", amount: 50000 },
  monthly: { product: "اشتراک ماهانه", amount: 190000 },
  quarterly: { product: "اشتراک فصلی", amount: 490000 },
  annual: { product: "اشتراک سالانه", amount: 1500000 }
};

function jsonResponse(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function normalizeDigits(value) {
  return value.replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660));
}

function cleanText(value, maxLength) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, maxLength);
}

export async function onRequestPost({ request, env }) {
  if (!env.ORDERS_KV) {
    return jsonResponse({ error: "ذخیره‌سازی سفارش‌ها تنظیم نشده است." }, 503);
  }
  const cardNumber = normalizeDigits(String(env.BANK_CARD_NUMBER || "")).replace(/\D/g, "");
  if (!/^\d{16}$/.test(cardNumber) || !String(env.BANK_ACCOUNT_NAME || "").trim()) {
    return jsonResponse({ error: "اطلاعات پرداخت هنوز آماده نیست." }, 503);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "درخواست معتبر نیست." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ error: "درخواست معتبر نیست." }, 400);
  }

  const item = Object.hasOwn(CATALOG, body.productId) ? CATALOG[body.productId] : null;
  const name = cleanText(body.name, 100);
  const phone = normalizeDigits(cleanText(body.phone, 32));
  const trackingCode = normalizeDigits(cleanText(body.trackingCode, 80));
  const note = cleanText(body.note, 500);
  const phoneDigits = phone.replace(/\D/g, "");

  if (!item || !name || !trackingCode || phoneDigits.length < 8 || phoneDigits.length > 15) {
    return jsonResponse({ error: "اطلاعات سفارش کامل یا معتبر نیست." }, 400);
  }

  const id = crypto.randomUUID();
  const order = {
    id,
    name,
    phone,
    product: item.product,
    amount: item.amount,
    trackingCode,
    note,
    status: "pending",
    createdAt: Date.now()
  };

  try {
    await env.ORDERS_KV.put("order:" + id, JSON.stringify(order));
  } catch {
    return jsonResponse({ error: "ذخیره سفارش انجام نشد. دوباره تلاش کنید." }, 503);
  }

  let telegramSent = false;
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    const text =
      "🆕 سفارش جدید - مشتری با من\n" +
      "👤 نام: " + name + "\n" +
      "📞 تماس: " + phone + "\n" +
      "🛒 محصول: " + item.product + "\n" +
      "💰 مبلغ: " + item.amount.toLocaleString("fa-IR") + " تومان\n" +
      "🔑 کد رهگیری: " + trackingCode + "\n" +
      (note ? "📝 توضیح: " + note + "\n" : "") +
      "وضعیت: در انتظار تایید";

    try {
      const telegramResponse = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: env.TELEGRAM_CHAT_ID,
          text,
          reply_markup: {
            inline_keyboard: [[
              { text: "✅ تایید سفارش", callback_data: "approve:" + id },
              { text: "❌ رد سفارش", callback_data: "reject:" + id }
            ]]
          }
        })
      });
      telegramSent = telegramResponse.ok;
      if (!telegramSent) console.error("Telegram sendMessage failed", telegramResponse.status);
    } catch (error) {
      console.error("Telegram sendMessage request failed", error instanceof Error ? error.message : "unknown error");
    }
  }

  return jsonResponse({ ok: true, id, telegramSent }, 201);
}
