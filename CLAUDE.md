# راهنمای کار روی Vigent برای Claude و ایجنت‌های کدنویسی

این فایل را هر ایجنتی که روی این مخزن کار می‌کند اول می‌خواند. کوتاه نگهش دارید؛ جزئیات جایش در `docs/` است.

## پیش از شروع هر کار

1. [docs/README.md](docs/README.md) را باز کنید و سند حوزه‌ای که به آن دست می‌زنید را بخوانید.
2. اگر کار رفتار کاربر را عوض می‌کند، شناسهٔ سناریوی مربوط را در [docs/SCENARIOS.md](docs/SCENARIOS.md) پیدا کنید. سناریوی تازه؟ اول همان‌جا اضافه‌اش کنید.
3. اگر کار رابط کاربری را عوض می‌کند، اول [docs/DESIGN-SYSTEM.md](docs/DESIGN-SYSTEM.md) را بخوانید و صفحهٔ هم‌خانواده را الگو بگیرید. الگوی تازه را در همان تغییر به آن سند اضافه کنید.
4. اگر کار یک تصمیم قبلی را برمی‌گرداند، ADR مربوط در [docs/adr/](docs/adr/README.md) را بخوانید و در صورت لزوم ADR تازه بنویسید.

## قانون‌های کد

- **کد مرجع است، نه سند.** اگر سند با کد نمی‌خواند، کد را باور کنید و سند را در همان تغییر درست کنید.
- **هر Query به `workspaceId` محدود است.** هیچ مقدار Workspace از ورودی کاربر یا خروجی مدل گرفته نمی‌شود؛ از Session سرور می‌آید ([ADR-0004](docs/adr/0004-vigento-separate-admin-and-user-runtimes.md)).
- **مدل هیچ‌وقت ادعای انجام کاری را نمی‌کند که سرور انجام نداده.** سفارش، رزرو و پرداخت فقط با رسید سرور «انجام‌شده» گفته می‌شوند. پرداخت فقط با پیامک بانک یا تأیید مالک PAID می‌شود ([ADR-0007](docs/adr/0007-card-to-card-confirmed-by-bank-sms.md)).
- **کلید AI دست کاربر نیست.** مدل‌ها با نام مستعار `fast` و `smart` انتخاب می‌شوند ([`lib/ai/models.ts`](lib/ai/models.ts))، نه با slug ارائه‌دهنده.
- **معنی پیام فقط از لایهٔ فهم می‌آید، نه از regex.** regex فارسی تازه در کد production اضافه نکنید؛ [`tests/regex-budget.test.ts`](tests/regex-budget.test.ts) جلویش را می‌گیرد. parserهای شکل‌قطعی (رقم، تلفن، تاریخ) در [`lib/agent/parsers/`](lib/agent/parsers/) ([ADR-0006](docs/adr/0006-understanding-layer-instead-of-regex.md)).
- **کامپوننت‌های کلاینت Prisma import نمی‌کنند.** ماژول‌های مشترک (`lib/ai/models.ts`، `lib/platform/plan-limits.ts`) عمداً بدون Prisma نگه داشته شده‌اند.
- **متن رابط فارسی، روان و کوتاه است.** کلید ترجمه در [`messages/`](messages/) و [`i18n/`](i18n/). اعداد و شماره‌ها در رابط فارسی با رقم فارسی.
- مقدار واقعی secret هرگز در کد، تست، سند یا خروجی commit نمی‌رود. فهرست متغیرها: [`.env.example`](.env.example).

## پیش از تحویل

```bash
node node_modules/typescript-7/bin/tsc -p tsconfig.json --noEmit --checkers 2
npm run lint:fast
npx vitest run tests/<فایل‌های مرتبط>
```

- برای تغییر رابط کاربری، خروجی را روی موبایل (iOS Safari) هم ببینید؛ پنل زیاد با گوشی استفاده می‌شود.
- سند حوزه و سناریو را در همان تغییر به‌روز کنید. گزارش تاریخ‌دار تازه در `docs/` نسازید: نتیجهٔ کار در توضیح commit/PR می‌رود و دانش ماندگار در سند حوزه.

## commit

- پیام commit انگلیسی و به سبک Conventional Commits، مثل بیشتر تاریخچه: `feat(orders): …`، `fix(mobile): …`، `chore(deps): …`.
- اگر صاحب محصول از بین چند گزینهٔ طراحی انتخاب کرده، شناسهٔ گزینه‌ها را در پیام بیاورید (مثلاً «owner's picks P1-A, C1»). نمونه‌های طراحی گزینه‌ای در [`.design/`](.design/) هستند.
- **فقط روی `main` commit کنید.** برنچ تازه (`claude/*` یا هر اسم دیگر) نسازید و پیش از commit نپرسید که روی برنچ برود؛ صاحب محصول این را خواسته است.

## نقشهٔ سریع

| کجا | چه |
|---|---|
| [`app/(app)/(dashboard)/`](app/(app)/(dashboard)/) | پنل کسب‌وکار |
| [`app/(app)/admin/`](app/(app)/admin/) | کنسول مدیر پلتفرم |
| [`app/(marketing)/vg-site/`](app/(marketing)/vg-site/) | سایت عمومی (فارسی و انگلیسی) |
| [`app/api/`](app/api/) | API، webhookها و callbackها |
| [`lib/ai/`](lib/ai/)، [`lib/agent/`](lib/agent/)، [`lib/agent-kernel/`](lib/agent-kernel/) | مغز ایجنت |
| [`lib/channels/`](lib/channels/) | کانال‌های پیام‌رسان |
| [`lib/payments/card/`](lib/payments/card/)، [`lib/billing/`](lib/billing/) | پرداخت مشتری‌ها و صورتحساب پلتفرم |
| [`worker/`](worker/) | صف‌ها و کارهای زمان‌بندی‌شده |
| [`prisma/schema.prisma`](prisma/schema.prisma) | مدل داده |
| [`deploy/`](deploy/) | اسکریپت‌های سرور و Nginx |

اسکیل‌های طراحی و بازبینی مخصوص این پروژه در [`.agents/skills/`](.agents/skills/) هستند.
