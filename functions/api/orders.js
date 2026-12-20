export async function onRequestGet({ request, env }) {
  const pwd = request.headers.get("x-admin-password");
  if (!env.ADMIN_PASSWORD || pwd !== env.ADMIN_PASSWORD) {
    return new Response("unauthorized", { status: 401 });
  }
  if (!env.ORDERS_KV) {
    return new Response("ORDERS_KV is not configured", { status: 503 });
  }

  const list = await env.ORDERS_KV.list({ prefix: "order:" });
  const orders = [];
  for (const key of list.keys) {
    const val = await env.ORDERS_KV.get(key.name);
    if (val) orders.push(JSON.parse(val));
  }

  return new Response(JSON.stringify(orders), {
    headers: { "Content-Type": "application/json" }
  });
}
