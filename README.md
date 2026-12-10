# Vigent

پلتفرم ایجنت فروش و پشتیبانی هوش مصنوعی برای کسب‌وکارهای ایرانی. یک ایجنت به اینستاگرام، تلگرام، بله، روبیکا، ویجت سایت و لینک چت وصل می‌شود؛ از دانش و کاتالوگ فروشگاه جواب می‌دهد، سفارش و رزرو می‌گیرد، پرداخت کارت‌به‌کارت را پیگیری می‌کند و وقتی لازم شد گفتگو را به اپراتور انسانی می‌دهد.

- سایت: `vigent.ir` (فارسی) و `vigent.me` (انگلیسی)
- پنل: `panel.vigent.ir` و `panel.vigent.me`

## مستندات

همه‌چیز در [`docs/`](docs/README.md) است. از اینجا شروع کنید:

| می‌خواهید… | بخوانید |
|---|---|
| بفهمید محصول چیست و برای کیست | [docs/PRODUCT.md](docs/PRODUCT.md) |
| ساختار کد و مسیر یک پیام را ببینید | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| رفتار کاربر را با شناسه‌اش پیدا کنید | [docs/SCENARIOS.md](docs/SCENARIOS.md) |
| بدانید چرا چیزی این‌طور ساخته شده | [docs/adr/](docs/adr/README.md) |
| روی سرور منتشر کنید | [docs/OPERATIONS.md](docs/OPERATIONS.md) |
| با Claude یا ایجنت دیگری روی کد کار کنید | [CLAUDE.md](CLAUDE.md) |

## راه‌اندازی لوکال

پیش‌نیاز: Node.js 24 (طبق [`.nvmrc`](.nvmrc))، PostgreSQL 16 با `pgvector`، Redis و یک فضای S3-سازگار (پیش‌فرض MinIO).

```bash
npm install
cp .env.example .env   # توضیح هر متغیر داخل همین فایل است
npx prisma migrate dev
npm run dev            # http://localhost:3003
```

پردازش پس‌زمینه (ایندکس دانش، پیام‌های ورودی کانال‌ها، اعلان‌ها، کارهای زمان‌بندی‌شده) در ترمینال جدا:

```bash
npm run worker
```

برای توسعهٔ سریع بدون صف، `DISABLE_QUEUE="1"` را در `.env` بگذارید تا کارها درجا اجرا شوند.

## دستورها

| دستور | کار |
|---|---|
| `npm run dev` | Next.js در حالت توسعه روی پورت 3003 |
| `npm run build` / `npm run start` | build امن ([`scripts/safe-next-build.mjs`](scripts/safe-next-build.mjs)) و اجرای production |
| `npm run worker` | پردازشگر BullMQ و زمان‌بند ([`worker/`](worker/)) |
| `npm test` | تست‌های Vitest در [`tests/`](tests/) |
| `npm run lint` / `npm run lint:fast` | ESLint / oxlint |
| `npm run db:migrate` / `npm run db:deploy` | migration در توسعه / production |
| `npm run check:production-env` | بررسی کامل `.env` پیش از انتشار |
| `npm run plugin:zip` | ساخت zip افزونهٔ ووکامرس |

دستورهای تست زنده و ارزیابی ایجنت در [docs/OPERATIONS.md](docs/OPERATIONS.md#تست-زنده-و-ارزیابی) آمده‌اند.
