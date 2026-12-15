# تقرير الفحص الأمني — المرحلة الأولى

تاريخ الفحص: 2026-12-15

## النتيجة
| الفحص | النتيجة |
|---|---|
| `npm audit --omit=dev` (ما يدخل التطبيق) | 0 ثغرات |
| `npm audit` (مع أدوات التطوير) | 0 ثغرات |
| صلاحيات `AndroidManifest.xml` | `INTERNET` فقط |
| `allowBackup` | عُطّل (`false`) لمنع نسخ رموز الجلسة |
| سكريبتات التثبيت | معطّلة (`--ignore-scripts`) |

الفحص يغطي الثغرات المعلنة فقط، وليس مراجعة لشيفرة المكتبات.

## المكتبات
| المكتبة | الإصدار | المستودع | النجوم | الترخيص |
|---|---|---|---|---|
| react / react-dom | 19.3.1 | react/react | 253k | MIT |
| vite | 8.4.1 | vitejs/vite | 84k | MIT |
| @vitejs/plugin-react | 6.3.1 | vitejs/vite-plugin-react | 1.2k (رسمية) | MIT |
| tailwindcss | 3.4.19 | tailwindlabs/tailwindcss | 99k | MIT |
| lucide-react | 1.88.0 | lucide-icons/lucide | 26k | ISC |
| @capacitor/core, android, cli | 8.7.1 | ionic-team/capacitor | 17k | MIT |
| @supabase/supabase-js | 2.120.0 | supabase/supabase-js | 4.6k (رسمية) | MIT |
| supabase (CLI، تطوير) | 2.122.1 | supabase/cli | 2.5k (رسمية) | MIT |
| @electric-sql/pglite (اختبارات فقط) | 0.6.2 | electric-sql/pglite | لم تُفحص | — |

## قرارات
- **لا يُقبل إصدار عمره أقل من أسبوع** (`--before=2026-12-08`) للحد من هجمات سلسلة التوريد.
- **استثناء: Capacitor 8.7.1** (2026-12-11). النسخة 8.6.3 كانت تجلب `tar@7.5.24` بثغرات عالية.
- **Capacitor 8 لا 9:** الإصدار 9 حديث جدًا ويتطلب Android 8 فأعلى؛ الإصدار 8 يدعم Android 7 ‏(minSdk 24).
- **Supabase CLI:** يتوفر خط 3.x أحدث؛ أُبقي على 2.x.
- **Zebra DataWedge بلا أي مكتبة:** وضع Keystroke Output مع إرسال Enter بعد الباركود. لا كاميرا ولا إضافة أصلية.

- **Tailwind 3.4 لا 4:** الإصدار 4 يتطلب Chrome 111، وأجهزة Zebra كثيرًا ما تعمل بـ WebView أقدم. معه `postcss` و`autoprefixer`.

## حماية البيانات
- **الجرد الأعمى مفروض في قاعدة البيانات:** الموظف لا يقرأ `products` ولا `inventory_counts`، ويتعامل فقط عبر `get_my_tasks` و`submit_count`.
- **مفتاح قيود للكتابة فقط:** لا يقرؤه أي مستخدم، ولا المدير، وتقرؤه دوال الخادم وحدها. محفوظ كنص داخل الجدول (غير مشفّر على مستوى العمود).
- **المفتاح لا يُرسل إلا إلى** `api.qoyod.com` أو `www.qoyod.com`.
- **الحسابات الجديدة غير مفعّلة** ودورها `staff`، والتسجيل الذاتي معطّل في `config.toml` (عطّله أيضًا في لوحة Supabase).
- **منع تكرار التسوية:** لو انقطع الاتصال بعد الإرسال تُعلَّم `unknown` ولا يُعاد إرسالها آليًا.

## لم يُتحقق منه
- **لم يُختبر الربط مع قيود على حساب حقيقي.** بُني على [توثيق قيود](https://apidoc.qoyod.com/)، وفيه نقاط غير واضحة:
  - العنوان: يرد `api.qoyod.com` و`www.qoyod.com` معًا.
  - `POST /inventory_adjustments`: مثال التوثيق يرسل `actual_quantity: 5` ويعيد `quantity: 8`. **جرّبه على منتج واحد قبل تفعيل الإرسال.**
  - ترقيم صفحات `GET /products` غير موثّق؛ قارن عدد المنتجات بعد أول مزامنة.
- **لم تُنشر الدوال على Supabase**، ولم يُختبر Cron أو Realtime (اختبارات قاعدة البيانات محلية عبر PGlite).
- **لم يُبنَ APK بعد** (Java وAndroid SDK غير مثبّتين)، ولم يُجرَّب التطبيق على جهاز Zebra.
- **الواجهة اختُبرت** في Chrome على الكمبيوتر بخادم وهمي ومسح محاكى بلوحة المفاتيح، لا على Supabase حقيقي.
