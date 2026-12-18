export async function onRequestPost({ request, env }) {
  const pwd = request.headers.get("x-admin-password");
  if (!env.ADMIN_PASSWORD || pwd !== env.ADMIN_PASSWORD) {
    return new Response("unauthorized", { status: 401 });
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

  return new Response(JSON.stringify({ ok: true }), {
    headers: { "Content-Type": "application/json" }
  });
}
