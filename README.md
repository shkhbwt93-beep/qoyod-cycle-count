# Zebra Qoyod Inventory System

الجرد الدوري المستمر على أجهزة Zebra، مع Supabase وقيود. راجع [SECURITY_AUDIT.md](SECURITY_AUDIT.md).

```bash
./setup.sh                            # الهيكل، التثبيت، الفحص، الاختبارات
./build_ui.sh                         # الواجهة + APK (يحتاج JDK 21 وAndroid SDK)
INSTALL_TOOLCHAIN=1 ./build_ui.sh     # ينزّلهما أولًا إلى ~/.zebra-toolchain
npm test
```
الناتج: `release/zebra-cycle-count.apk`. مفتاح التوقيع في `~/.zebra-toolchain/keys`، **احتفظ بنسخة منه** وإلا تعذّر تحديث التطبيق فوق النسخة المثبتة.

لتضمين بيانات الاتصال في التطبيق انسخ `.env.example` إلى `.env` قبل البناء، وإلا سألك التطبيق عنها أول تشغيل.

## إعداد جهاز Zebra
1. في **DataWedge** أنشئ Profile واربطه بالتطبيق `com.zebraqoyod.cyclecount` (كل الأنشطة `*`).
2. فعّل **Barcode input** و**Keystroke output**.
3. في **Basic data formatting** فعّل **Send ENTER key**.
4. عطّل **Intent output**.

يتطلب التطبيق Android 7 فأعلى، وAndroid System WebView إصدار 84 فأعلى.

## النشر على Supabase (مرة واحدة)
1. أنشئ مشروعًا في supabase.com، ثم:
```bash
npx supabase login
npx supabase link --project-ref <REF>
```
2. في **SQL Editor** أضف سرّي الجدولة **قبل** رفع المخطط (ولّد القيمة بـ `openssl rand -hex 32`):
```sql
select vault.create_secret('https://<REF>.supabase.co', 'project_url');
select vault.create_secret('<CRON_SECRET>', 'cron_secret');
```
3. ارفع المخطط والدوال بالسرّ نفسه:
```bash
npx supabase db push
npx supabase secrets set CRON_SECRET=<CRON_SECRET>
npx supabase functions deploy
```
4. في **Authentication**: عطّل التسجيل الذاتي، وأنشئ المستخدمين، ثم فعّل المدير:
```sql
update users_profiles set role = 'admin', is_active = true
where id = (select id from auth.users where email = '<ADMIN_EMAIL>');
```
الموظفون يُفعَّلون بـ `is_active = true` (من لوحة المدير في المرحلة الثانية).

## الجدولة (توقيت الرياض)
- مزامنة المنتجات: كل ساعة، 06:45 – 21:45.
- توزيع المهام: يوميًا 07:00، طوال أيام الأسبوع.

## قيود
أدخل في `system_settings`: المفتاح، ورقم المستودع، ورقم حساب الإيراد، ورقم حساب المصروف. الإرسال `auto_sync_enabled` معطّل افتراضيًا.

## معدل الدورة
1200 منتج خلال 30 يومًا = **40 منتجًا يوميًا لكل الفريق**. موظف واحد بحصة 20 يُنهي الدورة في 60 يومًا.
