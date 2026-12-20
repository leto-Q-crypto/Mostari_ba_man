import test from "node:test";
import assert from "node:assert/strict";
import { onRequestPost as submitOrder } from "../functions/api/submit.js";
import { onRequestPost as updateOrder } from "../functions/api/update.js";
import { onRequestPost as handleTelegram } from "../functions/api/telegram.js";

function createKV(entries = {}) {
  const values = new Map(Object.entries(entries));
  return {
    values,
    async put(key, value) { values.set(key, value); },
    async get(key) { return values.get(key) || null; }
  };
}

function request(path, body, headers = {}) {
  return new Request(`https://mostari-ba-man.pages.dev${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body)
  });
}

test("orders use server prices and normalized phone digits", async () => {
  const ORDERS_KV = createKV();
  const response = await submitOrder({
    request: request("/api/submit", {
      productId: "p1",
      name: "کاربر",
      phone: "۰۹۱۲-۱۲۳-۴۵۶۷",
      amount: 1,
      trackingCode: "۱۲۳۴"
    }),
    env: { ORDERS_KV, BANK_CARD_NUMBER: "6037991234567890", BANK_ACCOUNT_NAME: "صاحب کارت" }
  });
  const body = await response.json();
  const saved = JSON.parse(ORDERS_KV.values.get(`order:${body.id}`));

  assert.equal(response.status, 201);
  assert.equal(saved.amount, 120000);
  assert.equal(saved.phone, "0912-123-4567");
  assert.equal(saved.status, "pending");
  assert.equal(body.telegramSent, false);
});

test("orders reject unknown products and missing payment setup", async () => {
  const ORDERS_KV = createKV();
  const base = { name: "کاربر", phone: "09123456789", trackingCode: "1234" };
  const env = { ORDERS_KV, BANK_CARD_NUMBER: "6037991234567890", BANK_ACCOUNT_NAME: "صاحب کارت" };
  const invalidProduct = await submitOrder({
    request: request("/api/submit", { ...base, productId: "unknown", amount: 1 }),
    env
  });
  const noPayment = await submitOrder({
    request: request("/api/submit", { ...base, productId: "p1" }),
    env: { ORDERS_KV }
  });

  assert.equal(invalidProduct.status, 400);
  assert.equal(noPayment.status, 503);
  assert.equal(ORDERS_KV.values.size, 0);
});

test("admin updates require authentication and only process pending orders", async () => {
  const id = "c3c4c5c6-c7c8-49ca-8bcb-ccddeeff0011";
  const ORDERS_KV = createKV({
    [`order:${id}`]: JSON.stringify({ id, status: "pending", name: "کاربر" })
  });
  const env = { ORDERS_KV, ADMIN_PASSWORD: "test-password" };
  const denied = await updateOrder({
    request: request("/api/update", { id, status: "approved" }),
    env
  });
  const approved = await updateOrder({
    request: request("/api/update", { id, status: "approved" }, { "x-admin-password": "test-password" }),
    env
  });
  const repeated = await updateOrder({
    request: request("/api/update", { id, status: "rejected" }, { "x-admin-password": "test-password" }),
    env
  });

  assert.equal(denied.status, 401);
  assert.equal(approved.status, 200);
  assert.equal(repeated.status, 409);
  assert.equal(JSON.parse(ORDERS_KV.values.get(`order:${id}`)).status, "approved");
});

test("Telegram webhook rejects missing secrets and persists authorized approval", async t => {
  const id = "c3c4c5c6-c7c8-49ca-8bcb-ccddeeff0011";
  const ORDERS_KV = createKV({
    [`order:${id}`]: JSON.stringify({ id, status: "pending", name: "کاربر" })
  });
  const body = {
    callback_query: {
      id: "callback-id",
      data: `approve:${id}`,
      from: { id: 12345 },
      message: { chat: { id: 12345, type: "private" }, message_id: 7 }
    }
  };
  const env = {
    ORDERS_KV,
    TELEGRAM_BOT_TOKEN: "test-token",
    TELEGRAM_CHAT_ID: "12345",
    TELEGRAM_WEBHOOK_SECRET: "test-webhook-secret"
  };
  const missingSecret = await handleTelegram({
    request: request("/api/telegram", body),
    env
  });
  assert.equal(missingSecret.status, 401);

  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => new Response(JSON.stringify({ ok: true }), { status: 200 });
  const approved = await handleTelegram({
    request: request("/api/telegram", body, {
      "x-telegram-bot-api-secret-token": "test-webhook-secret"
    }),
    env
  });

  assert.equal(approved.status, 200);
  assert.equal(JSON.parse(ORDERS_KV.values.get(`order:${id}`)).status, "approved");
});
