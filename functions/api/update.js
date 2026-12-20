export async function onRequestPost({ request, env }) {
  const pwd = request.headers.get("x-admin-password");
  if (!env.ADMIN_PASSWORD || pwd !== env.ADMIN_PASSWORD) {
    return new Response("unauthorized", { status: 401 });
  }
  if (!env.ORDERS_KV) {
    return new Response("ORDERS_KV is not configured", { status: 503 });
  }

  const { id, status } = await request.json();
  if (!id || !["approved", "rejected"].includes(status)) {
    return new Response(JSON.stringify({ error: "invalid request" }), { status: 400 });
  }

  const key = "order:" + id;
  const existing = await env.ORDERS_KV.get(key);
  if (!existing) {
    return new Response(JSON.stringify({ error: "not found" }), { status: 404 });
  }

  const order = JSON.parse(existing);
  order.status = status;
  await env.ORDERS_KV.put(key, JSON.stringify(order));

  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    try {
      await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: env.TELEGRAM_CHAT_ID,
          text:
            `📋 وضعیت سفارش تغییر کرد\n` +
            `نام: ${order.name}\nمحصول: ${order.product}\nمبلغ: ${order.amount}\nکد رهگیری: ${order.trackingCode}\n` +
            `وضعیت: ${status === "approved" ? "✅ تایید شده" : "❌ رد شده"}`
        })
      });
    } catch {
      // The KV status remains authoritative even if Telegram is temporarily unavailable.
    }
  }

  return new Response(JSON.stringify({ ok: true }), {
    headers: { "Content-Type": "application/json" }
  });
}
