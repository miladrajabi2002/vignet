# معماری

یک برنامهٔ Next.js (وب و API) و یک Worker جدا، روی یک سرور، با PostgreSQL، Redis و MinIO. همه چیز در یک مخزن.

## پشتهٔ فنی

| لایه | انتخاب | کجا |
|---|---|---|
| وب و API | Next.js 16 (App Router)، React 19، Node 24 | [`app/`](../app/)، [`package.json`](../package.json) |
| زبان رابط | next-intl، فارسی (پیش‌فرض) و انگلیسی | [`i18n/`](../i18n/)، [`messages/`](../messages/) |
| ورود | Auth.js v5 با Credentials (OTP پیامکی/ایمیلی) | [`auth.ts`](../auth.ts)، [`auth.config.ts`](../auth.config.ts) |
| دیتابیس | PostgreSQL 16 + `pgvector`، Prisma 6 | [`prisma/schema.prisma`](../prisma/schema.prisma) |
| صف و کش | Redis، BullMQ | [`lib/queue/`](../lib/queue/)، [`lib/redis.ts`](../lib/redis.ts) |
| فایل | S3-سازگار (MinIO خودمیزبان) | [`lib/storage.ts`](../lib/storage.ts) |
| مدل‌های AI | OpenRouter با مسیریابی ارائه‌دهنده | [`lib/ai/openrouter.ts`](../lib/ai/openrouter.ts)، [`lib/ai/provider-routing.ts`](../lib/ai/provider-routing.ts) |
| خطا | جدول `ErrorLog` و Sentry اختیاری | [`lib/errors/capture.ts`](../lib/errors/capture.ts)، [`lib/observability/`](../lib/observability/) |
| تست | Vitest؛ تست زنده جدا | [`tests/`](../tests/)، [`tests-live/`](../tests-live/) |

## سه سطح، دو دامنه

| سطح | میزبان | کد |
|---|---|---|
| سایت عمومی، webhookها، callback پرداخت، صفحهٔ چت عمومی | `vigent.ir` / `vigent.me` | [`app/(marketing)/vg-site/`](../app/(marketing)/vg-site/)، [`app/api/`](../app/api/)، [`app/(app)/c/`](../app/(app)/c/) |
| پنل کسب‌وکار (PWA) | `panel.vigent.ir` / `panel.vigent.me` | [`app/(app)/(dashboard)/`](../app/(app)/(dashboard)/) |
| کنسول مدیر پلتفرم | همان پنل، مسیر `/admin` | [`app/(app)/admin/`](../app/(app)/admin/) |

- سایت عمومی با rewrite در [`next.config.mjs`](../next.config.mjs) از `/vg-site/<variant>/…` سرو می‌شود؛ [`proxy.ts`](../proxy.ts) نمی‌گذارد مسیر داخلی `/vg-site` مستقیم باز شود.
- جدا بودن میزبان پنل: [ADR-0009](adr/0009-panel-on-its-own-host.md).

## مسیر یک پیام مشتری

```text
پیام‌رسان ──► app/api/webhook/<channel>/[token]   (اینستاگرام: یک webhook سراسری)
               │  lib/channels/webhook.ts — سقف نرخ برای هر token، پاسخ سریع 200
               ▼
            صف inbound-message (BullMQ)
               ▼
worker ──► lib/channels/handler.ts → handleInbound
               │  lib/channels/idempotency.ts — دفتر InboundEvent با lease (هر رویداد یک‌بار)
               │  lib/channels/batching.ts — پیام‌های پشت‌سرهم یک نوبت می‌شوند
               ▼
            lib/ai/chat-engine.ts — یک نوبت گفتگو (جزئیات در AGENT.md)
               ▼
            lib/channels/outbound.ts — ارسال به کانال، تقسیم متن، خطای تحویل
```

ویجت سایت و لینک چت از همین موتور استفاده می‌کنند، فقط به‌جای صف پاسخ را مستقیم stream می‌کنند: [`app/api/chat/route.ts`](../app/api/chat/route.ts) و [`app/api/widget/`](../app/api/widget/).

چرا دفتر InboundEvent: webhook، BullMQ و ری‌استارت worker همه «حداقل یک‌بار» تحویل می‌دهند؛ [ADR-0010](adr/0010-durable-inbound-event-ledger.md).

## Worker

[`worker/index.ts`](../worker/index.ts) — `npm run worker` — هشت صف ([`lib/queue/connection.ts`](../lib/queue/connection.ts)):

| صف | کار |
|---|---|
| `inbound-message` | پیام ورودی کانال‌ها (هم‌زمانی ۸) |
| `knowledge-ingestion` | خواندن و برش و embedding منابع دانش |
| `product-embed` | embedding محصولات کاتالوگ |
| `woo-webhook` | رویدادهای ووکامرس |
| `conversation-summary` | خلاصهٔ گفتگوهای طولانی |
| `notifications` | اعلان پنل، push و پیامک |
| `agent-improvement` | تحلیل و بهبود ایجنت |
| `campaigns` | پیام انبوه (رابطش از پنل حذف شده؛ سؤال باز پایین) |

[`worker/scheduler.ts`](../worker/scheduler.ts) با `setInterval` کارهای دوره‌ای را اجرا می‌کند: همگام‌سازی فروشگاه (هر ۳۰ دقیقه)، تازه‌سازی دانش، سلامت کانال‌ها، تمدید توکن اینستاگرام، انقضای اشتراک و trial، یادآوری نوبت، پاک‌سازی داده، پایش حافظهٔ Redis و منابع سرور.

## داده

۸۴ مدل در [`prisma/schema.prisma`](../prisma/schema.prisma). گروه‌های اصلی:

| گروه | مدل‌ها |
|---|---|
| حساب | `Workspace` (مستأجر؛ هر چیز دیگری به آن وصل است)، `User`، `Subscription`، `WalletLedger` |
| ایجنت | `Agent`، `AgentVersion`، `AgentChannel`، `ChatLink`، `KnowledgeBase`، `KnowledgeChunk` (بردار) |
| گفتگو | `Contact`، `Conversation`، `Message`، `ConversationMemory`، `ConversationState`، `InboundEvent`، `HandoffAlert` |
| تجارت | `Product`، `ProductCategory`، `OrderDraft`، `StoreIntegration`، `StoreOrder`، `RestockAlert` |
| خدمات | `Service`، `Appointment`، `Course`، `CourseEnrollment` |
| پرداخت | `Payment` (صورتحساب پلتفرم)، `PayCard`، `PayDevice`، `PaySite`، `CardPayment`، `BankSms` |
| اینستاگرام | `InstagramAutomation`، `InstagramAutomationRun`، `InstagramFollowGate` |
| پلتفرم | `PlatformAiSettings` (قیمت‌ها و پلن‌ها از پنل ادمین)، `AdminAuditLog`، `ErrorLog`، `UsageLog` |

قاعده: هر خواندن و نوشتن به `workspaceId` محدود است. migrationها فقط رو به جلو هستند ([`prisma/migrations/`](../prisma/migrations/)).

## میزبانی

- یک سرور، PM2 با سه پروسس: `vignet-web`، `vignet-worker`، `vignet-studio` ([`deploy/ecosystem.config.js`](../deploy/ecosystem.config.js)).
- Nginx جلوی وب روی `127.0.0.1:3003`، با پروسس موقت روی 3004 هنگام ری‌استارت تا هیچ درخواستی 502 نگیرد ([`deploy/deploy.sh`](../deploy/deploy.sh)).
- سرور خارج از ایران است. دو پل داخل ایران دارد: پروکسی پیامک IPPanel ([`deploy/ippanel-proxy/`](../deploy/ippanel-proxy/)) و relay برای سایت فروشگاه‌های ایرانی ([`deploy/iran-relay/`](../deploy/iran-relay/)، [ADR-0011](adr/0011-iran-relay-for-iranian-shop-sites.md)).

جزئیات انتشار و بکاپ: [OPERATIONS.md](OPERATIONS.md).

## سؤال باز

- صف `campaigns` و [`lib/campaigns/`](../lib/campaigns/) هنوز در worker اجرا می‌شوند، ولی رابط پیام انبوه دسامبر ۲۰۲۶ از پنل حذف شد. حذف کامل شود یا برای کاری دیگر مانده؟
