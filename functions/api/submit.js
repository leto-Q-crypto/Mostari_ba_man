export async function onRequestPost({ request, env }) {
  try {
    if (!env.ORDERS_KV) {
      return new Response(JSON.stringify({ error: "ORDERS_KV is not configured" }), {
        headers: { "Content-Type": "application/json" },
        status: 503
      });
    }

    const body = await request.json();
    const { name, phone, product, amount, trackingCode, note } = body;

    if (!name || !phone || !product || !amount || !trackingCode) {
      return new Response(JSON.stringify({ error: "فیلدهای الزامی ناقص است" }), {
        headers: { "Content-Type": "application/json" },
        status: 400
      });
    }

    const id = crypto.randomUUID();
    const order = {
      id, name, phone, product, amount, trackingCode, note: note || "",
      status: "pending",
      createdAt: Date.now()
    };

    await env.ORDERS_KV.put("order:" + id, JSON.stringify(order));

    let telegramSent = false;
    if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
      const text =
        "🆕 سفارش جدید - مشتری با من\n" +
        "👤 نام: " + name + "\n" +
        "📞 تماس: " + phone + "\n" +
        "🛒 محصول: " + product + "\n" +
        "💰 مبلغ: " + amount + "\n" +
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
      } catch {
        telegramSent = false;
      }
    }

    return new Response(JSON.stringify({ ok: true, id, telegramSent }), {
      headers: { "Content-Type": "application/json" },
      status: 201
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: "server error" }), { status: 500 });
  }
}
