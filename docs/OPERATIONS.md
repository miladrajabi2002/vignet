# عملیات: انتشار، بکاپ، پایش

هیچ مقدار واقعی secret را در Git، خروجی CI، اسکرین‌شات یا تیکت نگذارید. فهرست کامل متغیرها با توضیح: [`.env.example`](../.env.example).

## سرور تازه

```bash
bash deploy/setup-server.sh
```

PostgreSQL + pgvector، Redis، Node، PM2 و MinIO را نصب و `.env` را پر می‌کند؛ بکاپ شبانه (ساعت ۳) را در cron می‌گذارد. idempotent است. بعد کلیدهای سرویس‌های بیرونی را دستی در `.env` بگذارید و یک‌بار:

```bash
bash deploy/setup-db-studio.sh
```

Prisma Studio فقط روی loopback اجرا و از Nginx روی پورت 8443 با همان Session ادمین سرو می‌شود.

## انتشار

```bash
bash deploy/deploy.sh
```

[`deploy/deploy.sh`](../deploy/deploy.sh) به این ترتیب:

1. Node را از [`.nvmrc`](../.nvmrc) برمی‌دارد و جلوی دو انتشار هم‌زمان را می‌گیرد.
2. `git pull` (تغییر محلی روی سرور می‌ماند؛ فقط تعارض جلوی کار را می‌گیرد).
3. وابستگی‌ها را در پوشهٔ جدا نصب و build را در `.next-builds/<commit>-…` می‌سازد؛ build فعلی دست نمی‌خورد.
4. **پیش از migration یک `pg_dump` اجباری می‌گیرد؛** اگر نشد، انتشار متوقف می‌شود. بعد `prisma migrate deploy`.
5. یک پروسس موقت روی 3004 با build تازه بالا می‌آید، `/api/health` را می‌گذراند، بعد `vignet-web` ری‌استارت می‌شود: بدون 502.
6. build فعلی و یکی قبلی برای rollback نگه داشته می‌شوند.

migrationها فقط رو به جلو هستند. برای انتشار پرریسک، برنامهٔ rollback کد و restore داده را از قبل بنویسید.

## دروازهٔ پیش از انتشار

- `npm run check:production-env` بدون خطا.
- `NODE_TLS_REJECT_UNAUTHORIZED=0` هیچ‌جا نباشد (shell، PM2، `.env`).
- TypeScript، `npm test`، lint و build سبز.
- `npm audit --omit=dev` بدون High/Critical.

## بعد از انتشار (smoke)

- `GET /api/health` از بیرون ۲۰۰ بدهد و جزئیات داخلی را نشان ندهد.
- ورود با OTP، خروج، و ورود به کنسول ادمین.
- یک پیام واقعی در هر کانال فعال و پاسخ آن.
- یک پرداخت کم‌مقدار واقعی از درگاه.
- صفحهٔ اصلی، ورود، onboarding، گفتگوها، ایجنت‌ها، صورتحساب و ادمین روی گوشی.

## شبکه و Nginx

- فقط SSH، HTTP (برای redirect) و HTTPS عمومی‌اند. PostgreSQL، Redis، MinIO و Studio روی loopback.
- محتوای [`deploy/nginx-proxy-security.conf`](../deploy/nginx-proxy-security.conf) باید در `location /` باشد؛ وگرنه `TRUST_PROXY_HEADERS=1` نگذارید.
- کانفیگ هر میزبان: `deploy/nginx-*.conf`.
- پل‌های داخل ایران: [`deploy/ippanel-proxy/`](../deploy/ippanel-proxy/) (پیامک) و [`deploy/iran-relay/`](../deploy/iran-relay/) (سایت فروشگاه‌ها).

## بکاپ و بازگشت

- [`deploy/backup.sh`](../deploy/backup.sh) هر شب `pg_dump` فشرده می‌گیرد. با `BACKUP_S3_*` یک کپی بیرون از سرور هم می‌رود؛ MinIO همان سرور بکاپ بحران حساب نمی‌شود.
- حداقل ماهی یک‌بار restore واقعی روی staging و ثبت زمان و درستی شمارش ردیف‌ها.

## پایش

- خطاهای web و worker در جدول `ErrorLog` (صفحهٔ `/admin/errors`) و اگر `SENTRY_DSN` باشد در Sentry ([`lib/errors/capture.ts`](../lib/errors/capture.ts)).
- worker خودش حافظهٔ Redis، منابع سرور، سلامت کانال‌ها و صف ورودی را می‌پاید و هشدار می‌دهد ([`worker/scheduler.ts`](../worker/scheduler.ts)). Redis روی `noeviction` است: پر شدنش یعنی هر پیام ورودی رد می‌شود.
- کوئری کند: [operations/slow-queries.md](operations/slow-queries.md).
- لاگ‌ها token، OTP، cookie، هدر امضا یا اطلاعات پرداخت نگه نمی‌دارند.

## تست زنده و ارزیابی

این‌ها به API واقعی مدل و `.env` کامل نیاز دارند و هزینه دارند:

| دستور | چه می‌سنجد |
|---|---|
| `npm run test:agent-live` | smoke ایجنت زنده |
| `npm run test:agent-eval` | همان، با سناریوهای بیشتر |
| `npm run test:agent-real-eval` | روی حساب‌های واقعی |
| `npm run test:conversation-state-live` | وضعیت گفتگو در چند نوبت |
| `npm run test:vigento-isolation` | جدا ماندن داده‌های Workspaceها در Vigento |
| `npm run test:widget-load` | بار روی ویجت |
| `npm run eval:vigent` | دانش ایجنت سایت خود ویجنت |
| `npx vitest -c vitest.live.config.ts` | ارزیابی پرسونا در [`tests-live/`](../tests-live/) |

اسکریپت‌های smoke دیگر (رزرو، checkout، درگاه پرداخت) در [`scripts/`](../scripts/) هستند.

پیش از هر دور تست زنده:

- موجودی OpenRouter و پنل پیامک را چک کنید.
- اگر چند تست زنده را هم‌زمان اجرا می‌کنید، به هر پردازش `connection_limit=3` در آدرس دیتابیس بدهید؛ سقف اتصال PostgreSQL ۵۰ است و شش پردازش هم‌زمان یک‌بار پرش کرده‌اند.
