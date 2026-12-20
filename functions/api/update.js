export async function onRequestPost({ request, env }) {
  const pwd = request.headers.get("x-admin-password");
  if (!env.ADMIN_PASSWORD || pwd !== env.ADMIN_PASSWORD) {
    return new Response("unauthorized", {
      status: 401,
      headers: { "Cache-Control": "no-store" }
    });
  }
  if (!env.ORDERS_KV) {
    return new Response("order storage is not configured", { status: 503 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: "invalid request" }), { status: 400 });
  }
  const { id, status } = body || {};
  if (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) || !["approved", "rejected"].includes(status)) {
    return new Response(JSON.stringify({ error: "invalid request" }), { status: 400 });
  }

  const key = "order:" + id;
  const existing = await env.ORDERS_KV.get(key);
  if (!existing) {
    return new Response(JSON.stringify({ error: "not found" }), { status: 404 });
  }

  const order = JSON.parse(existing);
  if (order.status !== "pending") {
    return new Response(JSON.stringify({ error: "order already processed" }), {
      headers: { "Content-Type": "application/json" },
      status: 409
    });
  }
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
    } catch (error) {
      console.error("Telegram status notification failed", error instanceof Error ? error.message : "unknown error");
    }
  }

  return new Response(JSON.stringify({ ok: true }), {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    }
  });
}
