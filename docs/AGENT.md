# ایجنت

ایجنت از طرف کسب‌وکار با مشتری حرف می‌زند. این سند می‌گوید یک نوبت گفتگو چطور ساخته می‌شود، ایجنت چه چیزی یادش می‌ماند و کی کار را به انسان می‌دهد.

## یک نوبت گفتگو

[`lib/ai/chat-engine.ts`](../lib/ai/chat-engine.ts) برای همهٔ سطح‌ها (ویجت، لینک چت، پیام‌رسان‌ها، پیش‌نمایش پنل) یکی است:

```text
دروازه‌ها (مالکیت، پلن، اعتبار)
  → هویت مشتری
  → تاریخچه و وضعیت گفتگو
  → فهم نوبت           lib/agent/turn/understand-stage.ts ← lib/agent/understand/
  → تصمیم برای هر حوزه  (کاتالوگ، سفارش، موجود شد خبرم کن، رهگیری، رزرو، دوره)
  → بازیابی یا اجرا     lib/agent/turn/commerce.ts، lib/ai/rag.ts، lib/ai/catalog-tools.ts
  → ساخت پرامپت        lib/agent/turn/brief.ts، lib/agent/turn/prompt.ts، lib/ai/prompt-builder.ts
  → پاسخ مدل
  → محافظ‌ها و پس‌پردازش  lib/agent-kernel/postprocess.ts، lib/ai/response-postprocess.ts
  → ذخیره               lib/agent/turn/persist.ts (هزینه، حافظهٔ محصول، پیشنهاد باز)
```

### فهم، نه regex

معنی پیام فقط از لایهٔ فهم ([`lib/agent/understand/`](../lib/agent/understand/)) می‌آید: مدل یک «خوانش» ساختاریافته می‌دهد، سرور آن را با داده‌ها می‌سنجد ([`verify.ts`](../lib/agent/understand/verify.ts)) و نوبتی که خوانش معتبر ندارد یک گفتگوی ساده حساب می‌شود. regex فقط برای چیزهای شکل‌قطعی مثل رقم و تلفن و تاریخ می‌ماند ([`lib/agent/parsers/`](../lib/agent/parsers/)) و تعدادش با [`tests/regex-budget.test.ts`](../tests/regex-budget.test.ts) فقط می‌تواند کم شود. چرا: [ADR-0006](adr/0006-understanding-layer-instead-of-regex.md).

### Skillهای هسته

رفتارهای مشترک مثل لحن، آینه کردن زبان مشتری، تکیه به شواهد، درست بودن لینک‌ها و وضعیت گفتگو ماژول‌های کوچک و جدا در [`lib/agent-kernel/skills/`](../lib/agent-kernel/skills/) هستند که در [`registry.ts`](../lib/agent-kernel/registry.ts) ثبت می‌شوند. چرا: [ADR-0005](adr/0005-skill-based-agent-kernel.md).

### هیچ ادعای بی‌رسید

مدل نمی‌گوید «سفارش ثبت شد» یا «نوبت رزرو شد» مگر اینکه سرور واقعاً انجامش داده باشد. محافظ‌های پاسخ ادعای بی‌پشتوانه را می‌گیرند (مثلاً [`tests/booking-claim-guard.test.ts`](../tests/booking-claim-guard.test.ts)).

### پیام‌های پشت‌سرهم

مشتری‌ها «سلام»، «خوبین؟» و «فلان محصول رو دارین؟» را سه پیام جدا می‌فرستند. نوبتی که اول به مدل می‌رسد پیام‌های تازهٔ همان گفتگو را جذب می‌کند و یک‌بار جواب می‌دهد ([`lib/channels/batching.ts`](../lib/channels/batching.ts)).

## مدل و هزینه

- کاربر کلید AI وارد نمی‌کند؛ پلتفرم مدل را مدیریت می‌کند ([ADR-0001](adr/0001-managed-ai-and-prepaid-reply-credit.md)).
- هر ایجنت یکی از دو حالت را دارد: `fast` (پیش‌فرض) یا `smart`. نام مستعار ذخیره می‌شود، نه slug ارائه‌دهنده؛ حالت‌های قدیمی (`standard`، `balanced`، `premium`) خودکار به `smart` می‌روند ([`lib/ai/models.ts`](../lib/ai/models.ts)).
- اعتبار پاسخ پیش از فراخوانی مدل رزرو و فقط بعد از پاسخ موفق کسر می‌شود ([`lib/billing/ai-credits.ts`](../lib/billing/ai-credits.ts)). قیمت‌ها: [PAYMENTS.md](PAYMENTS.md).
- تبدیل ویس به متن و دیدن عکس مشتری هم اعتبار جدا دارند ([`lib/billing/stt-credits.ts`](../lib/billing/stt-credits.ts)، [`lib/billing/vision-credits.ts`](../lib/billing/vision-credits.ts)).

## حافظه

| لایه | چه نگه می‌دارد | کد | پیش‌فرض (env) |
|---|---|---|---|
| جلسه | پیام‌های جلسهٔ فعال. بعد از **۴۸ ساعت** بی‌فعالیتی، اولین پیام جلسهٔ تازه باز می‌کند | [`lib/conversations/session.ts`](../lib/conversations/session.ts) | `AI_CONVERSATION_IDLE_HOURS=48` |
| خلاصهٔ غلتان | وقتی تاریخچه از حدود ۳۰۰۰ توکن رد شود، پیام‌های قدیمی خلاصه می‌شوند | [`lib/ai/conversation-memory.ts`](../lib/ai/conversation-memory.ts) | `AI_HISTORY_TOKEN_BUDGET=3000`، `AI_HISTORY_MESSAGE_LIMIT=80` |
| جلسهٔ قبلی | خلاصهٔ فقط‌خواندنی جلسهٔ قبل، فقط تا ۶ پیام اول جلسهٔ تازه | همان فایل (`PREVIOUS_SESSION_PREFIX`) | — |
| شواهد مخاطب | واقعیت‌های بلندمدت دربارهٔ مشتری، مستقل از جلسه | [`lib/ai/memory-evidence.ts`](../lib/ai/memory-evidence.ts) | — |
| بین‌کانالی | حداکثر ۳۲ پیام از گفتگوهای همان مخاطب در کانال‌های دیگر، فقط وقتی لازم است | [`lib/ai/customer-channel-context.ts`](../lib/ai/customer-channel-context.ts) | `AI_CROSS_CHANNEL_MEMORY_DAYS=180`، `AI_CROSS_CHANNEL_TOKEN_BUDGET=1200` |

- هر مقدار env یک بازهٔ امن دارد که کد رویش اعمال می‌کند.
- مخاطب‌ها بین کانال‌ها **فقط با شمارهٔ تلفن نرمال‌شده** یکی می‌شوند، هرگز با نام یا username ([ADR-0003](adr/0003-cross-channel-identity-by-phone-only.md)).
- مرز جلسه‌ها عمدی است: گفتگوی تازه جلوی گیر کردن مدل روی موضوع کهنه را می‌گیرد ([ADR-0002](adr/0002-session-boundary-and-rolling-summary.md)).

## انتقال به اپراتور (handoff)

- تصمیم بر پایهٔ رفتار قابل‌مشاهدهٔ گفتگو است، نه حدس شخصیت ([`lib/ai/handoff.ts`](../lib/ai/handoff.ts)).
- `HandoffAlert` ثبت می‌شود ([`lib/conversations/handoff-alert.ts`](../lib/conversations/handoff-alert.ts)) و مالک اعلان درون‌پنل و Web Push می‌گیرد ([`lib/notifications/create.ts`](../lib/notifications/create.ts)). تا اپراتور جواب ندهد، ایجنت پیام انتظار می‌دهد ([`lib/ai/handoff-wait.ts`](../lib/ai/handoff-wait.ts)).
- `HANDED_OFF` یعنی «گفتگو دست آدم است»، نه «منتظر جواب شما». پاسخ مالک وضعیت را عوض نمی‌کند تا ایجنت بیرون بماند. «منتظر شما» از پیام‌ها حساب می‌شود: گفتگوی `HANDED_OFF` که بعد از آخرین پیام مشتری هیچ پیام مالک (`metadata.operator = true`) ندارد ([`lib/conversations/awaiting-owner.ts`](../lib/conversations/awaiting-owner.ts)، S-HOFF-02). جواب‌داده‌ها در صندوق زیر «باز» می‌آیند.
- کارت handoff همیشه خلاصه دارد: اگر مدل در دسترس و بودجه کافی باشد خلاصه با مدل ساخته می‌شود، وگرنه یک خلاصهٔ قطعی (هدف، جزئیاتی که مشتری داده، راه تماس، آخرین پاسخ ایجنت و پیام‌های بی‌جواب) ذخیره می‌شود. خلاصه فقط از پیام‌های جلسهٔ فعلی ساخته می‌شود ([`lib/conversations/summary.ts`](../lib/conversations/summary.ts)).

## تحلیل و بهبود

صفحهٔ «بهبود ایجنت» (`/agents/[agentId]/improve`) گفتگوهای واقعی را بازبینی می‌کند و پیشنهاد تغییر رفتار یا دانش می‌دهد؛ مالک تأیید می‌کند. کد: [`lib/improvement/`](../lib/improvement/)، صف `agent-improvement`.

## Vigento

دستیار داخلی پنل که مالک از او دربارهٔ کسب‌وکارش می‌پرسد و کارهای امن انجام می‌دهد. دو نسخه دارد که **منطق مشترک ولی ابزار و هویت جدا** دارند ([ADR-0004](adr/0004-vigento-separate-admin-and-user-runtimes.md)):

| | کاربر | ادمین |
|---|---|---|
| مسیر | [`app/api/vigento/`](../app/api/vigento/) | [`app/api/admin/vigento/route.ts`](../app/api/admin/vigento/route.ts) |
| دامنه | فقط Workspace همان Session | کل پلتفرم |
| ابزارها | [`lib/vigento/user-tools.ts`](../lib/vigento/user-tools.ts) | [`lib/admin/vigento-actions.ts`](../lib/admin/vigento-actions.ts) (پیشنهاد، تأیید، اجرا با توکن امضاشده) |

تست‌های جداسازی: [`tests/vigento-knowledge-isolation.test.ts`](../tests/vigento-knowledge-isolation.test.ts)، [`tests/vigento-skill-security.test.ts`](../tests/vigento-skill-security.test.ts)، `npm run test:vigento-isolation`.

## دانش

منابع (متن، فایل، سایت) در صف `knowledge-ingestion` برش و embedding می‌خورند ([`lib/knowledge/`](../lib/knowledge/)) و در `KnowledgeChunk` با `pgvector` ذخیره می‌شوند. جستجو ترکیبی است (برداری و متنی، [`lib/knowledge/ranking.ts`](../lib/knowledge/ranking.ts)). منابع سایت هر چند وقت دوباره خوانده می‌شوند (`refreshIntervalHours`).

## ارزیابی

| ابزار | کار |
|---|---|
| [`evals/understanding/cases.ts`](../evals/understanding/cases.ts) | موارد فهم نوبت؛ `npx tsx scripts/eval-understanding.ts` |
| [`tests-live/`](../tests-live/) | ارزیابی پرسونا با داور مدل؛ `vitest.live.config.ts` |
| `npm run test:agent-live` / `test:agent-eval` | smoke زنده روی ایجنت واقعی |

## پیش‌نویس باز

نسخهٔ ۲ پرامپت ایجنت سایت خود ویجنت: [proposals/vigent-agent-v2.fa.md](proposals/vigent-agent-v2.fa.md) (هنوز اجرا نشده).
