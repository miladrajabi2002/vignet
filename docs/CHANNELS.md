# کانال‌ها

هر ایجنت از طریق `AgentChannel` به یک یا چند کانال وصل است. تعداد اتصال فعال به پلن بستگی دارد ([PAYMENTS.md](PAYMENTS.md#پلن‌ها)). مسیر کلی پیام: [ARCHITECTURE.md](ARCHITECTURE.md#مسیر-یک-پیام-مشتری).

## فهرست

| کانال | ورود پیام | کد | وضعیت |
|---|---|---|---|
| اینستاگرام | webhook سراسری Meta: [`app/api/webhook/instagram/route.ts`](../app/api/webhook/instagram/route.ts) | [`lib/channels/instagram.ts`](../lib/channels/instagram.ts)، [`lib/instagram/`](../lib/instagram/) | فعال |
| تلگرام | `app/api/webhook/telegram/[token]` | [`lib/channels/telegram.ts`](../lib/channels/telegram.ts) | فعال |
| بله | `app/api/webhook/bale/[token]` | [`lib/channels/bale.ts`](../lib/channels/bale.ts) | فعال |
| روبیکا | `app/api/webhook/rubika/[token]` | [`lib/channels/rubika.ts`](../lib/channels/rubika.ts) | فعال |
| ویجت سایت | [`app/api/widget/`](../app/api/widget/)، stream از [`app/api/chat/`](../app/api/chat/route.ts) | [`lib/widget/`](../lib/widget/) | فعال |
| لینک چت | صفحهٔ عمومی [`app/(app)/c/`](../app/(app)/c/) | [`lib/chat-link/`](../lib/chat-link/) | فعال |
| واتس‌اپ | — | ارسال با `channel_retired` رد می‌شود ([`lib/channels/outbound.ts`](../lib/channels/outbound.ts)) | بازنشسته، [ADR-0012](adr/0012-retired-whatsapp-and-message-campaigns.md) |

تلگرام، بله و روبیکا API شبیه هم دارند و کد مشترکشان در [`lib/channels/telegram-like.ts`](../lib/channels/telegram-like.ts) است.

## قاعده‌های مشترک

- **امنیت webhook:** URL یک token محرمانه دارد؛ ترافیک هر token سقف دارد و webhook اینستاگرام امضای Meta را بررسی می‌کند ([`lib/channels/webhook.ts`](../lib/channels/webhook.ts)، [`tests/meta-webhook-security.test.ts`](../tests/meta-webhook-security.test.ts)).
- **هر رویداد یک‌بار:** [`lib/channels/idempotency.ts`](../lib/channels/idempotency.ts) و [ADR-0010](adr/0010-durable-inbound-event-ledger.md).
- **یک نوبت در هر لحظه:** قفل گفتگو ([`lib/channels/conversation-lock.ts`](../lib/channels/conversation-lock.ts)).
- **پیام بلند:** تقسیم به تکه‌های مجاز هر کانال ([`lib/channels/text-chunks.ts`](../lib/channels/text-chunks.ts)).
- **خطای تحویل:** دسته‌بندی و نمایش در پنل ([`lib/channels/delivery-errors.ts`](../lib/channels/delivery-errors.ts)).
- **سلامت:** worker کانال‌ها را دوره‌ای می‌سنجد ([`lib/channels/health.ts`](../lib/channels/health.ts)).
- توکن ربات‌ها در دیتابیس رمزنگاری‌شده است ([`lib/crypto.ts`](../lib/crypto.ts)).

## اینستاگرام

بزرگ‌ترین کانال و تنها کانالی که اتوماسیون دارد.

- **اتصال:** با Instagram Login (OAuth) — [`lib/instagram/oauth.ts`](../lib/instagram/oauth.ts). توکن بلندمدت حدود ۶۰ روز اعتبار دارد و worker پیش از انقضا تمدیدش می‌کند. یک کسب‌وکار می‌تواند چند حساب وصل کند ([`tests/instagram-multiple-accounts.test.ts`](../tests/instagram-multiple-accounts.test.ts)).
- **دسترسی:** پیش از تأیید نهایی اپ Meta، هر حساب باید درخواست دسترسی بدهد (`InstagramAccessRequest`، [`lib/instagram/access.ts`](../lib/instagram/access.ts)).
- **اتوماسیون** (`InstagramAutomation`، سه نوع `DIRECT_MESSAGE`، `COMMENT`، `STORY`): کلمهٔ کلیدی در دایرکت، کامنت پست یا پاسخ استوری یک پیام آماده یا گفتگو با ایجنت را شروع می‌کند. «اول فالو کن» با `InstagramFollowGate` کار می‌کند. گزارش هر اتوماسیون آدم‌های رسیده و کارهای بعدی‌شان (گفتگو، سفارش، رزرو) را می‌شمارد. کد: [`lib/instagram/automation.ts`](../lib/instagram/automation.ts)، صفحه: `/agents/[agentId]/instagram`.
- **محدودیت‌های Meta:** پنجرهٔ ۲۴ ساعتهٔ پیام، سقف طول و تعداد ([`lib/instagram/limits.ts`](../lib/instagram/limits.ts)، [`lib/instagram/send-guard.ts`](../lib/instagram/send-guard.ts)).
- **عکس محصول:** از پروکسی تصویر فرستاده می‌شود تا Meta بتواند بخواندش ([`lib/instagram/media-proxy.ts`](../lib/instagram/media-proxy.ts)).
- **حذف داده و لغو مجوز:** callbackهای الزامی Meta در [`app/api/instagram/data-deletion/`](../app/api/instagram/data-deletion/) و [`app/api/instagram/deauthorize/`](../app/api/instagram/deauthorize/).

## خبر دادن به مالک

مالک پنل را روی گوشی نصب می‌کند (PWA) و handoff، سفارش، پرداخت و نوبت را با اعلان درون‌پنل و Web Push می‌گیرد ([`lib/notifications/`](../lib/notifications/)، [`lib/push/`](../lib/push/)).

ربات تلگرامی «مدیر» (`OperatorChannel`) بازنشسته است: هیچ کدی آن جدول را نمی‌خواند و [`scripts/retire-operator-bots.ts`](../scripts/retire-operator-bots.ts) ربات‌های موجود را خاموش کرد. جدول تا یک migration پاک‌سازی می‌ماند ([ADR-0012](adr/0012-retired-whatsapp-and-message-campaigns.md)).

## فروشگاه‌ها

| منبع | کد |
|---|---|
| ووکامرس (افزونهٔ اختصاصی [`wordpress-plugin/vigent-woo/`](../wordpress-plugin/vigent-woo/)) | [`lib/integrations/woocommerce.ts`](../lib/integrations/woocommerce.ts)، صف `woo-webhook` |
| کاتالوگ سایت دیگر | [`app/api/integrations/site-catalog/`](../app/api/integrations/site-catalog/) |
| محصول دستی | پنل `/products` |

همگام‌سازی هر ۳۰ دقیقه و با webhook. درخواست به سایت‌های ایرانی از relay داخل ایران می‌رود ([ADR-0011](adr/0011-iran-relay-for-iranian-shop-sites.md)). نسخه و changelog افزونه از هدر PHP و `readme.txt` خود افزونه خوانده می‌شود ([`app/api/wordpress-plugin/info/route.ts`](../app/api/wordpress-plugin/info/route.ts)).
