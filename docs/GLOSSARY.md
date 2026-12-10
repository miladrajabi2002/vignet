# واژه‌نامه

| واژه | معنی | در کد |
|---|---|---|
| Workspace | حساب یک کسب‌وکار؛ مرز همهٔ داده‌ها | `Workspace`، `workspaceId` |
| مالک (owner) | صاحب کسب‌وکار که پنل را می‌گرداند | `User` |
| مالک پلتفرم | ادمین خود ویجنت | `ADMIN_OWNER_PHONE`، `/admin` |
| ایجنت | شخصیت هوش مصنوعی که با مشتری حرف می‌زند | `Agent` |
| مخاطب / مشتری | کسی که به کسب‌وکار پیام می‌دهد | `Contact` |
| گفتگو | رشتهٔ پیام یک مخاطب در یک کانال | `Conversation` |
| جلسه | بخشی از گفتگو تا ۴۸ ساعت بی‌فعالیتی | [`lib/conversations/session.ts`](../lib/conversations/session.ts) |
| نوبت (turn) | یک پیام مشتری (یا چند پیام پشت‌سرهم) و یک پاسخ | [`lib/agent/turn/`](../lib/agent/turn/) |
| خوانش (reading) | برداشت ساختاریافتهٔ لایهٔ فهم از نوبت | [`lib/agent/understand/`](../lib/agent/understand/) |
| Skill | ماژول کوچک رفتار ایجنت در هسته | [`lib/agent-kernel/skills/`](../lib/agent-kernel/skills/) |
| handoff | انتقال گفتگو به اپراتور انسانی | `HandoffAlert`، [`lib/ai/handoff.ts`](../lib/ai/handoff.ts) |
| ربات مدیر (بازنشسته) | ربات تلگرامی قدیمی هشدار برای مالک؛ جایش اعلان پنل و Web Push است | `OperatorChannel` |
| لینک چت | صفحهٔ عمومی گفتگو با ایجنت، قابل گذاشتن در بیو | `ChatLink`، `/c/<slug>` |
| `fast` / `smart` | دو حالت مدل ایجنت | [`lib/ai/models.ts`](../lib/ai/models.ts) |
| اعتبار پاسخ | موجودی کیف پول که هر پاسخ موفق از آن کم می‌شود | `WalletLedger` |
| سفارش پیش‌نویس | سفارشی که ایجنت در چت می‌سازد | `OrderDraft` |
| درگاه کارت | پرداخت کارت‌به‌کارت با تأیید پیامک بانک | `CardPayment`، [`lib/payments/card/`](../lib/payments/card/) |
| authority | شناسهٔ عمومی یک پرداخت در `/pay/<authority>` | `CardPayment.authority` |
| ادعا (claim) | «پرداخت کردم» مشتری پیش از رسیدن پیامک | وضعیت `CLAIMED` |
| دستگاه (device) | گوشی مالک که پیامک بانک را می‌فرستد | `PayDevice` |
| پیش‌پرداخت | بیعانهٔ نوبت یا دوره | [`lib/payments/card/prepay.ts`](../lib/payments/card/prepay.ts) |
| VigentPay | درگاه کارت خود ویجنت برای صورتحساب پلتفرم | [`lib/billing/vigentpay.ts`](../lib/billing/vigentpay.ts) |
| اتوماسیون | پاسخ خودکار اینستاگرام به کلمهٔ کلیدی در دایرکت، کامنت یا استوری | `InstagramAutomation` |
| follow gate | «اول فالو کن، بعد لینک را می‌گیری» | `InstagramFollowGate` |
| Vigento | دستیار داخلی پنل (کاربر) و کنسول (ادمین) | [`lib/vigento/`](../lib/vigento/) |
| relay ایران | اسکریپت PHP روی هاست ایرانی که درخواست به سایت‌های ایرانی را می‌رساند | [`deploy/iran-relay/`](../deploy/iran-relay/) |
| vertical | نوع کسب‌وکار و قابلیت‌هایش | `BusinessType`، [`lib/verticals/`](../lib/verticals/) |
