# ورود و دسترسی

## ورود کاربر

رمز عبور نداریم. ورود و ثبت‌نام هر دو با کد یک‌بارمصرف است ([`auth.ts`](../auth.ts)، provider `phone-otp`):

| دامنه | شناسه | ارسال کد |
|---|---|---|
| `vigent.ir` / `panel.vigent.ir` | شمارهٔ موبایل | پیامک IPPanel از پروکسی داخل ایران ([`lib/sms/ippanel.ts`](../lib/sms/ippanel.ts)، [`deploy/ippanel-proxy/`](../deploy/ippanel-proxy/)) |
| `vigent.me` / `panel.vigent.me` | ایمیل | ایمیل با Resend ([`lib/auth/email-otp.ts`](../lib/auth/email-otp.ts)) |

- API: [`app/api/auth/otp/send`](../app/api/auth/otp/send/route.ts) و [`check`](../app/api/auth/otp/check/route.ts). کدهای زنده در Redis، ردپا در `OTPLog`.
- چرا پروکسی پیامک: IPPanel فقط IP ایران را می‌پذیرد و سرور خارج است.
- ثبت‌نام تازه تا تکمیل OTP در Redis «در انتظار» می‌ماند ([`lib/auth/pending-signup.ts`](../lib/auth/pending-signup.ts)).
- زبان پنل حساب ایمیلی تازه از منطقهٔ زمانی و زبان دستگاه حدس زده می‌شود ([`lib/locale-guess.ts`](../lib/locale-guess.ts)).
- کد ثابت برای حساب‌های مشترکی که از چند سیستم وارد می‌شوند و سیم‌کارتشان همیشه در دسترس نیست؛ فهرست شماره‌ها و کد در env است ([`lib/sms/static-otp.ts`](../lib/sms/static-otp.ts)).
- تست‌ها: [`tests/otp-security.test.ts`](../tests/otp-security.test.ts)، [`tests/session-revalidation.test.ts`](../tests/session-revalidation.test.ts)، [`tests/session-cookie-renewal.test.ts`](../tests/session-cookie-renewal.test.ts).

## دامنه‌ها و Session

پنل روی میزبان خودش است تا PWA، service worker و push فقط مال پنل باشد ([`lib/auth/panel-host.ts`](../lib/auth/panel-host.ts)، [ADR-0009](adr/0009-panel-on-its-own-host.md)):

- cookie جلسه روی دامنهٔ والد نوشته می‌شود (`AUTH_COOKIE_DOMAIN=.vigent.ir`، و برای انگلیسی `AUTH_COOKIE_DOMAIN_EN=.vigent.me`) تا سایت و پنل یک Session داشته باشند.
- دو دامنهٔ فارسی و انگلیسی دو Session جدا دارند؛ مرورگر cookie یکی را به دیگری نمی‌فرستد.
- [`proxy.ts`](../proxy.ts) برای هر دامنه یک نمونهٔ Auth.js دارد و مسیرهای محافظت‌شده (`PROTECTED_PREFIXES` در [`auth.config.ts`](../auth.config.ts)) را به ورود می‌فرستد.

## کنسول ادمین

- فرم ورود جدا ندارد. حساب موبایلی مالک پلتفرم (`ADMIN_OWNER_PHONE`) که با پیامک وارد شده، از پنل یک cookie امضاشده و تاریخ‌دار برای `/admin` می‌سازد ([`lib/admin/auth.ts`](../lib/admin/auth.ts)). TOTP و صفحهٔ ورود ادمین دسامبر ۲۰۲۶ حذف شدند ([ADR-0013](adr/0013-admin-console-uses-the-owner-account.md)).
- cookie ادمین ردیف دیتابیس ندارد؛ عوض کردن `ADMIN_PASS` همهٔ Sessionهای ادمین را فوراً باطل می‌کند.
- خروج از کنسول از حساب هم خارج می‌کند، وگرنه بازدید بعدی دوباره مستقیم وارد می‌شد ([`app/actions/admin-session.ts`](../app/actions/admin-session.ts)).
- **ورود به جای کاربر** (پشتیبانی): provider `admin-impersonation` با grant امضاشده ([`app/actions/impersonation.ts`](../app/actions/impersonation.ts)). کارهای ادمین در `AdminAuditLog` ثبت می‌شوند.

## دسترسی داخل Workspace

هر `User` به یک `workspaceId` وصل است و هر Query به `workspaceId` همان Session محدود است. داخل Workspace نقش و سطح دسترسی جدا نداریم؛ نقش پلتفرمی فقط `USER` و `ADMIN` است (`PlatformRole`).

## سؤال باز

- نقش‌های داخل Workspace (مثلاً اپراتوری که فقط گفتگوها را ببیند و به پرداخت دسترسی نداشته باشد) برنامه‌ریزی شده؟
