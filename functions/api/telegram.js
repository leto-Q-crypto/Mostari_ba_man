async function telegramApi(env, method, body) {
  const response = await fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }
  );
  return response.ok;
}

function chatIdAllowed(update, env) {
  const chatId =
    update.callback_query?.message?.chat?.id ||
    update.message?.chat?.id;
  return chatId && String(chatId) === String(env.TELEGRAM_CHAT_ID);
}

export async function onRequestGet({ request, env }) {
  const pwd = request.headers.get("x-admin-password");
  if (!env.ADMIN_PASSWORD || pwd !== env.ADMIN_PASSWORD) {
    return new Response("unauthorized", { status: 401 });
  }
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
    return new Response(
      JSON.stringify({ ok: false, error: "TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is missing" }),
      { headers: { "Content-Type": "application/json" }, status: 503 }
    );
  }

  const origin = new URL(request.url).origin;
  const body = {
    url: `${origin}/api/telegram`,
    allowed_updates: ["message", "callback_query"]
  };
  if (env.TELEGRAM_WEBHOOK_SECRET) {
    body.secret_token = env.TELEGRAM_WEBHOOK_SECRET;
  }

  const setupResponse = await fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/setWebhook`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }
  );
  const setup = await setupResponse.json();
  if (!setupResponse.ok || !setup.ok) {
    return new Response(JSON.stringify({ ok: false, error: "Telegram rejected the webhook" }), {
      headers: { "Content-Type": "application/json" },
      status: 502
    });
  }

  const infoResponse = await fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/getWebhookInfo`
  );
  const info = await infoResponse.ok ? await infoResponse.json() : null;

  return new Response(JSON.stringify({
    ok: true,
    webhookUrl: body.url,
    webhook: info?.result?.url || null,
    pendingUpdateCount: info?.result?.pending_update_count ?? null,
    lastErrorMessage: info?.result?.last_error_message || null
  }), {
    headers: { "Content-Type": "application/json" }
  });
}

export async function onRequestPost({ request, env }) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
    return new Response("telegram is not configured", { status: 503 });
  }

  if (env.TELEGRAM_WEBHOOK_SECRET) {
    const supplied = request.headers.get("x-telegram-bot-api-secret-token");
    if (supplied !== env.TELEGRAM_WEBHOOK_SECRET) {
      return new Response("unauthorized", { status: 401 });
    }
  }

  let update;
  try {
    update = await request.json();
  } catch {
    return new Response("invalid json", { status: 400 });
  }

  if (!chatIdAllowed(update, env)) {
    return new Response(JSON.stringify({ ok: true }));
  }

  const callback = update.callback_query;
  if (callback) {
    const match = /^(\w+):(.+)$/.exec(callback.data || "");
    if (!match) {
      await telegramApi(env, "answerCallbackQuery", {
        callback_query_id: callback.id,
        text: "فرمان نامعتبر است.",
        show_alert: true
      });
      return new Response(JSON.stringify({ ok: true }));
    }

    const [, action, id] = match;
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
    const list = await env.ORDERS_KV.list({ prefix: "order:" });
    const orders = [];
    for (const key of list.keys) {
      const value = await env.ORDERS_KV.get(key.name);
      if (value) {
        const order = JSON.parse(value);
        if (order.status === "pending") orders.push(order);
      }
    }
    orders.sort((a, b) => b.createdAt - a.createdAt);

    if (!orders.length) {
      await telegramApi(env, "sendMessage", {
        chat_id: env.TELEGRAM_CHAT_ID,
        text: "سفارشی در انتظار تایید نیست."
      });
    } else {
      for (const order of orders) {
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
