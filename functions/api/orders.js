export async function onRequestGet({ request, env }) {
  const pwd = request.headers.get("x-admin-password");
  if (!env.ADMIN_PASSWORD || pwd !== env.ADMIN_PASSWORD) {
    return new Response("unauthorized", {
      status: 401,
      headers: { "Cache-Control": "no-store" }
    });
  }
  if (!env.ORDERS_KV) {
    return new Response("order storage is not configured", {
      status: 503,
      headers: { "Cache-Control": "no-store" }
    });
  }

  let list = await env.ORDERS_KV.list({ prefix: "order:" });
  const orders = [];
  while (true) {
    for (const key of list.keys) {
      const value = await env.ORDERS_KV.get(key.name);
      if (value) orders.push(JSON.parse(value));
    }
    if (list.list_complete) break;
    list = await env.ORDERS_KV.list({ prefix: "order:", cursor: list.cursor });
  }

  return new Response(JSON.stringify(orders), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}
