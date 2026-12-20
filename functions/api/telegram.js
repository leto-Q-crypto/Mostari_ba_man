async function telegramApi(env, method, body) {
  try {
    const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    if (!response.ok) console.error("Telegram API request failed", method, response.status);
    return response.ok;
  } catch {
    console.error("Telegram API request failed", method);
    return false;
  }
}

function chatIdAllowed(update, env) {
  const chat =
    update.callback_query?.message?.chat ||
    update.message?.chat;
  const senderId =
    update.callback_query?.from?.id ||
    update.message?.from?.id;
  return chat?.type === "private" &&
    String(chat.id) === String(env.TELEGRAM_CHAT_ID) &&
    String(senderId) === String(chat.id);
}

export async function onRequestGet({ request, env }) {
  const pwd = request.headers.get("x-admin-password");
  if (!env.ADMIN_PASSWORD || pwd !== env.ADMIN_PASSWORD) {
    return new Response("unauthorized", {
      status: 401,
      headers: { "Cache-Control": "no-store" }
    });
  }
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
    return new Response(
      JSON.stringify({ ok: false, error: "TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is missing" }),
      { headers: { "Content-Type": "application/json" }, status: 503 }
    );
  }
  if (!env.TELEGRAM_WEBHOOK_SECRET) {
    return new Response(
      JSON.stringify({ ok: false, error: "TELEGRAM_WEBHOOK_SECRET is required" }),
      { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }, status: 503 }
    );
  }

  const origin = new URL(request.url).origin;
  const body = {
    url: `${origin}/api/telegram`,
    secret_token: env.TELEGRAM_WEBHOOK_SECRET,
    allowed_updates: ["message", "callback_query"]
  };

  let setupResponse;
  let setup;
  try {
    setupResponse = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/setWebhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    setup = await setupResponse.json();
  } catch {
    return new Response(JSON.stringify({ ok: false, error: "Could not contact Telegram" }), {
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      status: 502
    });
  }
  if (!setupResponse.ok || !setup.ok) {
    return new Response(JSON.stringify({ ok: false, error: "Telegram rejected the webhook" }), {
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      status: 502
    });
  }

  let info = null;
  try {
    const infoResponse = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/getWebhookInfo`);
    if (infoResponse.ok) info = await infoResponse.json();
  } catch {
    console.error("Could not retrieve Telegram webhook status");
  }

  return new Response(JSON.stringify({
    ok: true,
    webhookUrl: body.url,
    webhook: info?.result?.url || null,
    pendingUpdateCount: info?.result?.pending_update_count ?? null,
    lastErrorMessage: info?.result?.last_error_message || null
  }), {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    }
  });
}

export async function onRequestPost({ request, env }) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
    return new Response("telegram is not configured", { status: 503 });
  }
  if (!env.ORDERS_KV || !env.TELEGRAM_WEBHOOK_SECRET) {
    return new Response("telegram webhook is not fully configured", { status: 503 });
  }
  const supplied = request.headers.get("x-telegram-bot-api-secret-token");
  if (supplied !== env.TELEGRAM_WEBHOOK_SECRET) {
    return new Response("unauthorized", { status: 401 });
  }

  let update;
  try {
    update = await request.json();
  } catch {
    return new Response("invalid json", { status: 400 });
  }
  if (!update || typeof update !== "object" || Array.isArray(update)) {
    return new Response("invalid update", { status: 400 });
  }

  if (!chatIdAllowed(update, env)) {
    return new Response(JSON.stringify({ ok: true }));
  }

  const callback = update.callback_query;
  if (callback) {
    const match = /^(approve|reject):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(callback.data || "");
    if (!match) {
      await telegramApi(env, "answerCallbackQuery", {
        callback_query_id: callback.id,
        text: "فرمان نامعتبر است.",
        show_alert: true
      });
      return new Response(JSON.stringify({ ok: true }));
    }

    const action = match[1].toLowerCase();
    const id = match[2];
    if (!["approve", "reject"].includes(action) || !id) {
      await telegramApi(env, "answerCallbackQuery", {
        callback_query_id: callback.id,
        text: "فرمان نامعتبر است.",
        show_alert: true
      });
      return new Response(JSON.stringify({ ok: true }));
    }

    const key = "order:" + id;
    const existing = await env.ORDERS_KV.get(key);
    if (!existing) {
      await telegramApi(env, "answerCallbackQuery", {
        callback_query_id: callback.id,
        text: "این سفارش پیدا نشد.",
        show_alert: true
      });
      return new Response(JSON.stringify({ ok: true }));
    }

    const order = JSON.parse(existing);
    if (order.status !== "pending") {
      await telegramApi(env, "answerCallbackQuery", {
        callback_query_id: callback.id,
        text: "این سفارش قبلاً پردازش شده است.",
        show_alert: true
      });
      return new Response(JSON.stringify({ ok: true }));
    }

    order.status = action === "approve" ? "approved" : "rejected";
    await env.ORDERS_KV.put(key, JSON.stringify(order));

    const statusText = order.status === "approved" ? "✅ تایید شده" : "❌ رد شده";
    await telegramApi(env, "answerCallbackQuery", {
      callback_query_id: callback.id,
      text: statusText
    });

    if (callback.message?.message_id) {
      await telegramApi(env, "editMessageText", {
        chat_id: env.TELEGRAM_CHAT_ID,
        message_id: callback.message.message_id,
        text:
          `📋 سفارش پردازش شد\n` +
          `نام: ${order.name}\nمحصول: ${order.product}\nمبلغ: ${order.amount}\nکد رهگیری: ${order.trackingCode}\n` +
          `وضعیت: ${statusText}`
      });
    }

    return new Response(JSON.stringify({ ok: true }));
  }

  const message = update.message;
  const text = message?.text?.trim();
  if (!text) {
    return new Response(JSON.stringify({ ok: true }));
  }

  if (text === "/start" || text === "/help") {
    await telegramApi(env, "sendMessage", {
      chat_id: env.TELEGRAM_CHAT_ID,
      text: "پنل سفارش‌های «مشتری با من» فعال است.\nدستورهای موجود:\n/orders — سفارش‌های در انتظار"
    });
  } else if (text === "/orders" || text === "/pending") {
    const orders = [];
    let list = await env.ORDERS_KV.list({ prefix: "order:" });
    while (true) {
      for (const key of list.keys) {
        const value = await env.ORDERS_KV.get(key.name);
        if (value) {
          const order = JSON.parse(value);
          if (order.status === "pending") orders.push(order);
        }
      }
      if (list.list_complete) break;
      list = await env.ORDERS_KV.list({ prefix: "order:", cursor: list.cursor });
    }
    orders.sort((a, b) => b.createdAt - a.createdAt);

    if (!orders.length) {
      await telegramApi(env, "sendMessage", {
        chat_id: env.TELEGRAM_CHAT_ID,
        text: "سفارشی در انتظار تایید نیست."
      });
    } else {
      for (const order of orders.slice(0, 10)) {
        await telegramApi(env, "sendMessage", {
          chat_id: env.TELEGRAM_CHAT_ID,
          text:
            `🆕 سفارش در انتظار\nنام: ${order.name}\nتماس: ${order.phone}\nمحصول: ${order.product}\n` +
            `مبلغ: ${order.amount}\nکد رهگیری: ${order.trackingCode}`,
          reply_markup: {
            inline_keyboard: [[
              { text: "✅ تایید", callback_data: "approve:" + order.id },
              { text: "❌ رد", callback_data: "reject:" + order.id }
            ]]
          }
        });
      }
    }
  }

  return new Response(JSON.stringify({ ok: true }));
}
