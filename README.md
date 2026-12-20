# Mostari_ba_man

سایت سفارش و پنل ادمین «مشتری با من»، آماده برای Cloudflare Pages با آدرس `https://moshtari-baman.pages.dev`.

## تنظیمات الزامی

1. پروژه را روی Cloudflare Pages متصل کنید و شاخه دیپلوی را `main` بگذارید.
2. یک KV namespace با binding به نام `ORDERS_KV` متصل کنید.
3. در Settings > Environment variables این متغیرها را تنظیم کنید:
   - `ADMIN_PASSWORD`: رمز ورود پنل ادمین
   - `TELEGRAM_BOT_TOKEN`: توکن بات ساخته‌شده در BotFather
   - `TELEGRAM_CHAT_ID`: آیدی عددی مقصد پیام‌ها

توکن ربات را در فایل‌های پروژه، GitHub یا HTML قرار ندهید.

## راه‌اندازی تلگرام

1. در `@BotFather` دستور `/newbot` را اجرا کنید.
2. بات را ایجاد کنید و بعد در چت خصوصی، به بات یک پیام ارسال کنید.
3. آیدی عددی مقصد را از `@userinfobot` بگیرید یا از API تلگرام شناخته کنید.
4. هر دو مقدار را در Environment variables پروژه Cloudflare وارد کنید.

پس از تنظیم متغیرها، دوباره Deploy کنید. ثبت سفارش در `/api/submit` اگر ارسال تلگرام انجام نشود، سفارش را ذخیره می‌کند اما پاسخ `telegramSent: false` برمی‌گرداند.

## اتصال کامل مدیریت تلگرام

پس از دیپلوی، یک secret تصادفی بلند برای `TELEGRAM_WEBHOOK_SECRET` بسازید و همان مقدار را هم در تنظیمات Cloudflare و هنگام ثبت webhook به تلگرام بدهید:

```text
https://api.telegram.org/bot<BOT_TOKEN>/setWebhook
```

پارامترها:

- `url`: آدرس `https://mostari-ba-man.pages.dev/api/telegram`
- `secret_token`: همان مقدار `TELEGRAM_WEBHOOK_SECRET`

ثبت سفارش، پیام قابل‌تایید یا رد را در همین چت ارسال می‌کند. دکمه‌ها وضعیت سفارش را مستقیماً در `ORDERS_KV` ذخیره می‌کنند؛ پنل ادمین نیز همان وضعیت را نمایش می‌دهد.

مثال ثبت webhook با Secret:

```bash
curl -X POST "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://<PROJECT_NAME>.pages.dev/api/telegram","secret_token":"<TELEGRAM_WEBHOOK_SECRET>"}'
```

همچنین می‌توانید بدون قرار دادن توکن در خط فرمان، webhook را از Cloudflare ثبت کنید:

```bash
curl "https://<PROJECT_NAME>.pages.dev/api/telegram" \
  -H "x-admin-password: <ADMIN_PASSWORD>"
```
