# Mostari_ba_man

سایت سفارش و پنل ادمین «مشتری با من»، آماده برای Cloudflare Pages.

## تنظیمات الزامی

1. پروژه را روی Cloudflare Pages متصل و از شاخه `setup-cloudflare-pages` دیپلوی کنید.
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
