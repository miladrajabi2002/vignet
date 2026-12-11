# پول: پلن، اعتبار پاسخ و پرداخت کارت‌به‌کارت

دو جریان پول جدا داریم که نباید با هم قاطی شوند:

1. **صورتحساب پلتفرم** — کسب‌وکار به ویجنت پول می‌دهد (اشتراک و اعتبار پاسخ). مدل‌ها: `Subscription`، `Payment`، `WalletLedger`. کد: [`lib/billing/`](../lib/billing/).
2. **پرداخت مشتری** — مشتری کسب‌وکار به کارت خود کسب‌وکار پول می‌ریزد (سفارش، نوبت، دوره). مدل‌ها: `PayCard`، `PayDevice`، `PaySite`، `CardPayment`، `BankSms`. کد: [`lib/payments/card/`](../lib/payments/card/).

واحد پول در دیتابیس **ریال** است، مگر جایی که فیلد صراحتاً تومان گفته (مثل `CardPayment.baseAmount`). رابط فارسی تومان نشان می‌دهد.

## پلن‌ها

مقادیر پیش‌فرض در [`lib/platform/plan-limits.ts`](../lib/platform/plan-limits.ts)؛ مقدار واقعی از پنل ادمین (`PlatformAiSettings.planConfig`) می‌آید و می‌تواند متفاوت باشد.

| پلن | ماهانه (ریال) | ماهانه (دلار) | کانال فعال | محصول | سفارش | مشتری |
|---|---:|---:|---:|---:|---:|---:|
| `TRIAL` | ۰ | ۰ | ۱ | ۵۰ | ۱۰۰ | ۱۰۰ |
| `STARTER` | ۸٬۹۰۰٬۰۰۰ | ۶ | ۲ | ۵۰۰ | ۲٬۰۰۰ | ۲٬۰۰۰ |
| `PRO` | ۲۴٬۹۰۰٬۰۰۰ | ۱۵ | ۵ | ۲٬۵۰۰ | ۱۰٬۰۰۰ | ۱۰٬۰۰۰ |
| `BUSINESS` | ۵۹٬۰۰۰٬۰۰۰ | ۳۵ | نامحدود | ۱۰٬۰۰۰ | ۵۰٬۰۰۰ | ۵۰٬۰۰۰ |

- تعداد ایجنت محدود نیست؛ اشتراک ظرفیت پلتفرم را می‌خرد، نه پیام.
- هر Workspace تازه یک‌بار ۱٬۰۰۰٬۰۰۰ ریال اعتبار هدیه می‌گیرد (`TRIAL_SIGNUP_CREDIT_IRR` در [`lib/billing/plans.ts`](../lib/billing/plans.ts)).
- ارتقا و تنزل پلن: [`lib/billing/plan-change.ts`](../lib/billing/plan-change.ts). وضعیت (فعال، در حال انقضا، منقضی): [`lib/billing/plan-standing.ts`](../lib/billing/plan-standing.ts).

## اعتبار پاسخ

| مصرف | قیمت پیش‌فرض (ریال) |
|---|---:|
| یک پاسخ `fast` | ۴٬۰۰۰ |
| یک پاسخ `smart` | ۶٬۵۰۰ |
| یک دقیقه ویس به متن | ۱۰۰ |
| یک عکس مشتری | ۸۰۰ |

- اعتبار کیف پول است، نه بستهٔ ماهانه: منقضی نمی‌شود.
- پیش از فراخوانی مدل، قیمت رزرو می‌شود تا دو درخواست هم‌زمان بیش از موجودی خرج نکنند؛ فقط پاسخ موفق کسر می‌شود و خطا یا لغو رزرو را آزاد می‌کند ([`lib/billing/ai-credits.ts`](../lib/billing/ai-credits.ts)، [ADR-0001](adr/0001-managed-ai-and-prepaid-reply-credit.md)).
- هشدار کم بودن اعتبار: [`lib/billing/low-credit-alert.ts`](../lib/billing/low-credit-alert.ts).

## درگاه‌های صورتحساب پلتفرم

| درگاه | ارز | کد |
|---|---|---|
| `VIGENTPAY` — درگاه کارت‌به‌کارت خود ویجنت | ریال | [`lib/billing/vigentpay.ts`](../lib/billing/vigentpay.ts) |
| `NOWPAYMENTS` — رمزارز | دلار | [`lib/billing/nowpayments.ts`](../lib/billing/nowpayments.ts) |

VigentPay دقیقاً مثل یک سایت فروشگاهی از API عمومی پرداخت (`/api/pay/v1`) استفاده می‌کند و پول به کارت Workspace مالک پلتفرم می‌رود. ZarinPay اکتبر ۲۰۲۶ حذف شد ([ADR-0008](adr/0008-vigentpay-replaces-zarinpay.md)).

## درگاه کارت‌به‌کارت برای کسب‌وکارها

کسب‌وکار کارت بانکی‌اش را ثبت می‌کند و پیامک‌های واریز بانک را به ویجنت می‌رساند. ویجنت برای هر پرداخت یک **مبلغ یکتا** می‌سازد و وقتی پیامک واریزی با همان مبلغ رسید، پرداخت را تأیید می‌کند.

```text
ساخت     ایجنت سفارش می‌گیرد / سایت متصل API صدا می‌زند / مالک لینک می‌سازد
         → CardPayment با payAmount = مبلغ + شناسهٔ ۱ تا ۹۹۹ تومان
پرداخت   مشتری در /pay/<authority> شماره کارت و مبلغ دقیق را می‌بیند
تأیید    پیامک بانک از گوشی ثبت‌شدهٔ مالک → مبلغ برابر یک پرداخت باز → PAID (AUTO)
ادعا     مشتری «پرداخت کردم» می‌زند ولی پیامکی نیامده → CLAIMED → مالک تأیید یا رد می‌کند
پایان    مهلت، یک یادآوری، callback به سایت فروشگاه
```

- **پرداخت فقط با پیامک بانکِ گوشی خود مالک یا تأیید خود مالک PAID می‌شود.** حرف مشتری هیچ‌وقت کافی نیست ([`lib/payments/card/service.ts`](../lib/payments/card/service.ts)، [ADR-0007](adr/0007-card-to-card-confirmed-by-bank-sms.md)).
- دو راه رسیدن پیامک ([`lib/payments/card/ingest.ts`](../lib/payments/card/ingest.ts)): گوشی مالک پیامک را به خط پیامک پلتفرم فوروارد می‌کند (`/api/pay/sms/inbound`، فرستنده شناسه است) یا یک اپ فورواردر URL اختصاصی (`/api/pay/sms/<token>`) را صدا می‌زند. پیامک از شماره یا token ناشناس ذخیره نمی‌شود.
- وضعیت‌ها: `PENDING` → `CLAIMED` → `PAID` یا `EXPIRED`، `FAILED` (رد مالک)، `CANCELLED`. بعد از مهلت، مبلغ تا `holdUntil` رزرو می‌ماند تا پیامک دیر رسیده هم پرداختش را پیدا کند.
- واریز کمتر یا بیشتر را مالک به پرداخت وصل می‌کند (`partialAmount`، `overpaidAmount`).
- در پیام‌رسان‌ها کارت یا فاکتوری با دکمه به صفحهٔ پرداخت می‌رود (تنظیم «پرداخت در دایرکت»، [`lib/channels/card-pay-delivery.ts`](../lib/channels/card-pay-delivery.ts)). کارت سفارش چت ردیف‌های سبد (`CardPayView.lines`) را دارد و فاکتور آن‌ها را با قیمت و «قابل پرداخت» نشان می‌دهد ([`cardPayCartLines`](../lib/payments/card/pay-card.ts)، [S-PAY-06](SCENARIOS.md#s-pay-06--فاکتور-ردیف‌دار-در-پیام‌رسان)).
- **پیش‌پرداخت** نوبت و دوره: `NONE`، `FIXED`، `PERCENT`، `FULL` ([`lib/payments/card/prepay.ts`](../lib/payments/card/prepay.ts)).
- سایت‌های متصل: `POST /api/pay/v1/create` و `/verify` با کلید سایت، و callback امضاشده ([`app/api/pay/v1/`](../app/api/pay/v1/)).
- پنل: `/payments` (کارت‌ها، دستگاه‌ها، سایت‌ها، تنظیمات). فهرست پرداخت‌ها با `?q=` جستجو می‌شود (نام، شماره یا نام کاربری مشتری، کد سفارش، توضیح، مبلغ؛ [`lib/payments/card/search.ts`](../lib/payments/card/search.ts)) و با `?f=` فیلتر می‌شود، ۲۵ تا در هر صفحه (`?page=`)؛ رفتارش در [S-PAY-05](SCENARIOS.md#s-pay-05--فهرست-پرداخت‌ها-در-پنل). صفحهٔ پرداخت مشتری: [`app/(app)/pay/[authority]/`](../app/(app)/pay/[authority]/).

تست‌ها: [`tests/pay-card-core.test.ts`](../tests/pay-card-core.test.ts)، [`tests/pay-deposit-near.test.ts`](../tests/pay-deposit-near.test.ts)، [`tests/pay-site-orders.test.ts`](../tests/pay-site-orders.test.ts)، [`tests/vigentpay-billing.test.ts`](../tests/vigentpay-billing.test.ts)، و smoke زنده `scripts/pay-gateway-advanced-smoke.ts`.

## سؤال باز

- `replyDiscountBps` روی همهٔ پلن‌ها صفر است و کد آن را «فیلد سازگاری» می‌نامد. حذف شود؟
