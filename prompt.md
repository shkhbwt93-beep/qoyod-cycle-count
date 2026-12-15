أريد منك العمل كمهندس برمجيات متكامل (Full-Stack & Mobile Engineer) لبناء نظام متكامل لإدارة الجرد الدوري المستمر (Cycle Counting) مخصص للعمل على أجهزة ماسح الباركود الصناعية (Zebra Android Devices) ومربوط بسيرفر سحابي يعمل بشكل دائم (24/7) مع جاهزية تامة للربط مع نظام المحاسبة "قيود" (Qoyod API).

---

### قواعد صارمة لتوفير التوكنز والأمان (Token-Saving & Security Protocol)
1. **توفير التوكنز عبر السكريبتات (Script-First Approach):**
   - لا تكتب أوامر إنشاء المجلدات والملفات واحداً تلو الآخر. بدلاً من ذلك، اكتب سكريبت Bash/Shell واحد متكامل (`setup.sh`) يقوم بإنشاء هيكل المشروع، تثبيت الحزم، وتوليد ملفات الإعدادات دفعة واحدة.
   - في الأكواد البرمجية، استخدم بنية نظيفة ومُجمّعة (Modular & Compact) دون تكرار أو حشو تعليقات غير ضرورية، مع كتابة الكود الفعلي كاملاً دون اختصار الوظائف.
2. **معايير اختيار وفحص الأدوات والمكتبات (GitHub & Security Audit):**
   - قبل اعتماد أي مكتبة مفتوحة المصدر أو أداة من GitHub (خاصة لربط Capacitor أو Zebra DataWedge)، التزم بالشروط التالية:
     * أن تكون رسمية أو ذات تقييم عالٍ (GitHub Stars مرتفع ونشاط تحديثات حديث).
     * تنفيذ فحص أمني عبر `npm audit --production` والتأكد من عدم وجود ثغرات حرجة (High/Critical Vulnerabilities) أو صلاحيات مشبوهة في `AndroidManifest.xml`.
     * استخدام أداة **Zebra DataWedge** المدمجة في النظام عبر استقبال `Intent` أو `Keystroke` بدون الحاجة لمكتبات كاميرا ثقيلة أو غير موثوقة.

---

### أولاً: البنية التقنية المطلوبة (Tech Stack)
- **الواجهة الأمامية وتطبيق الأندرويد (APK):** React + Vite + Tailwind CSS + Lucide Icons، مغلفة بـ **@capacitor/core & @capacitor/android** (المكتبة الرسمية من Ionic) لاستخراج ملف APK.
- **اللغة والاتجاه:** واجهة عربية بالكامل (RTL) احترافية، واضحة، وعالية التباين للعمل الميداني.
- **السيرفر وقاعدة البيانات السحابية:** **Supabase** (PostgreSQL + Supabase Auth + Edge Functions + Cron Jobs) للعمل على مدار الساعة 24/7.

---

### ثانياً: قاعدة البيانات السحابية (Supabase SQL Schema)
اكتب كود SQL واحد متكامل لإنشاء الجداول التالية في Supabase مع تفعيل سياسات الأمان (RLS):
1. `users_profiles`: (id, full_name, role ['admin', 'staff'], device_id, is_active).
2. `products`: (id, qoyod_product_id, sku, barcode, name, category, location_rack, system_qty, last_counted_at, cycle_number).
3. `daily_tasks`: (id, task_date, assigned_to, product_id, status ['pending', 'completed'], created_at).
4. `inventory_counts`: (id, task_id, product_id, counted_by, actual_qty, system_qty_snapshot, variance, expiry_date, production_date, storage_condition ['good', 'damaged', 'near_expiry', 'bad_storage'], notes, admin_status ['pending_approval', 'approved', 'rejected'], synced_to_qoyod, counted_at).
5. `system_settings`: (id, tasks_per_staff_daily [افتراضي 20], cycle_target_days [30], near_expiry_alert_days [90], qoyod_api_key, qoyod_base_url, auto_sync_enabled).
6. `notifications`: (id, user_id, title, message, is_mandatory, is_read, created_at).

---

### ثالثاً: خوارزمية السلسلة العشوائية المستمرة (Continuous Cycle Algorithm)
أنشئ دالة سحابية (Supabase Edge Function + Cron Job يومي الساعة 7:00 صباحاً):
- تغطي حوالي 1,200 منتج بشكل عشوائي مستمر على مدار السنة.
- توزع العدد المحدد في `system_settings.tasks_per_staff_daily` (مثلاً 20 أو 40 منتجاً) لكل موظف نشط.
- **آلية السلسلة العشوائية:** تختار عشوائياً من المنتجات غير المجرودة في الدورة الحالية (`cycle_number`) حتى يكتمل جرد الـ 1,200 منتج بالكامل دون تكرار، ثم تبدأ دورة جديدة (`cycle_number + 1`) بإعادة خلط عشوائية كاملة (Shuffle) بحيث لا يتكرر نفس الترتيب في الأشهر القادمة.
- ترسل إشعاراً إلزامياً فورياً لكل موظف عند نزول مهامه اليومية.

---

### رابعاً: الواجهات المطلوبة (مُحسّنة لتوفير التوكنز)
1. **شاشة تسجيل الدخول (Login):** دخول سريع للموظف والمدير وتوجيه تلقائي حسب الصلاحية (`admin` أو `staff`).
2. **واجهة جهاز الموظف (Zebra Scanner UI):**
   - شريط إشعارات إلزامي أعلى الشاشة يوضح المهام المتبقية اليوم ونسبة الإنجاز.
   - **جرد أعمى (Blind Count):** إخفاء كمية قيود تماماً عن الموظف.
   - حقل باركود ذكي (`Auto-focus`) يستقبل مسح Zebra DataWedge فوراً مع تنبيه صوتي/بصري، يليه إدخال الكمية الفعلية، تاريخ الانتهاء، تاريخ الإنتاج، وحالة التخزين.
3. **لوحة تحكم المدير (Admin Dashboard):**
   - مؤشرات إنجاز الموظفين وتقدم الدورة (من أصل 1,200 منتج).
   - التحكم الفوري في عدد المهام اليومية لكل موظف + زر إرسال إشعار إلزامي لحظي (Realtime) لجهاز الموظف.
   - مراجعة الفروقات وتواريخ الانتهاء، وزر **"اعتماد وإرسال لقيود"**.
   - شاشة إعدادات **Qoyod API** (إدخال المفتاح، مزامنة المنتجات، وتفعيل إرسال التسويات المخزنية).

---

### خطة التنفيذ المطلوبة منك الآن (على مرحلتين فقط لتوفير التوكنز):
- **المرحلة الأولى (الآن):** أعطني تقرير الفحص الأمني للمكتبات المختارة + كود `schema.sql` لقاعدة البيانات + سكريبت `setup.sh` الذي ينشئ المشروع وملفات الـ Backend (Edge Function) كاملة، وقم بتنفيذه مباشرة.
- **المرحلة الثانية (في الرد القادم):** أنشئ سكريبت `build_ui.sh` الذي يكتب ملفات الواجهة الأمامية كاملة (الدخول + الزيبرا + لوحة المدير) ويحولها إلى ملف **APK** جاهز للتثبيت.

ابدأ بالمرحلة الأولى الآن.
