import React, { useState, useEffect, useRef } from 'react';
import {
  ScanBarcode,
  Wifi,
  BatteryCharging,
  Bell,
  CheckCircle2,
  AlertTriangle,
  Package,
  MapPin,
  ShieldAlert,
  Calendar,
  Plus,
  Minus,
  Send,
  RefreshCw,
  Settings,
  BarChart3,
  Layers,
  Smartphone,
  Monitor,
  Columns,
  ArrowRight,
  Check,
  X,
  Sparkles,
  Lock,
  Database,
  Radio,
  Search
} from 'lucide-react';

// بيانات منتجات واقعية لمتجر عضوي / غذائي مربوطة بنظام قيود
const INITIAL_PRODUCTS = [
  {
    id: 'PRD-101',
    qoyodId: 4012,
    sku: 'ORG-OLV-500',
    barcode: '628100450112',
    name: 'زيت زيتون بكر ممتاز عضوي 500مل',
    category: 'زيوت عضوية',
    rack: 'A-12',
    systemQty: 48, // مخفي تماماً في واجهة الموظف (Blind Count)
    status: 'pending'
  },
  {
    id: 'PRD-102',
    qoyodId: 4018,
    sku: 'ORG-HNY-1000',
    barcode: '628100450198',
    name: 'عسل سدر طبيعي جبلي 1 كجم',
    category: 'عسل ومشتقاته',
    rack: 'B-04',
    systemQty: 25,
    status: 'pending'
  },
  {
    id: 'PRD-103',
    qoyodId: 4025,
    sku: 'ORG-OAT-750',
    barcode: '628100450235',
    name: 'شوفان عضوي حبة كاملة 750جم',
    category: 'حبوب وإفطار',
    rack: 'C-09',
    systemQty: 60,
    status: 'pending'
  },
  {
    id: 'PRD-104',
    qoyodId: 4031,
    sku: 'ORG-ALM-350',
    barcode: '628100450311',
    name: 'زبدة لوز محمصة بدون سكر 350جم',
    category: 'زبدة مكسرات',
    rack: 'A-03',
    systemQty: 19,
    status: 'pending'
  },
  {
    id: 'PRD-105',
    qoyodId: 4044,
    sku: 'COF-ETH-250',
    barcode: '628100450449',
    name: 'قهوة مختصة إثيوبية محمصة 250جم',
    category: 'قهوة وشاي',
    rack: 'D-01',
    systemQty: 34,
    status: 'pending'
  }
];

const INITIAL_SUBMISSIONS = [
  {
    id: 'SUB-901',
    productId: 'PRD-098',
    sku: 'ORG-DTE-500',
    name: 'تمر سكري فاخر محشو باللوز 500جم',
    rack: 'B-11',
    employee: 'أحمد - وردية الصباح',
    systemQty: 40,
    actualQty: 37,
    variance: -3,
    expiryDate: '2027-02-10',
    productionDate: '2026-08-10',
    condition: 'near_expiry',
    notes: '3 عبوات قريبة الانتهاء تم عزلها في مقدمة الرف',
    time: '09:18 ص',
    syncStatus: 'pending_approval'
  },
  {
    id: 'SUB-902',
    productId: 'PRD-099',
    sku: 'ORG-CHA-200',
    name: 'بذور الشيا العضوية 200جم',
    rack: 'C-02',
    employee: 'أحمد - وردية الصباح',
    systemQty: 55,
    actualQty: 55,
    variance: 0,
    expiryDate: '2027-11-15',
    productionDate: '2026-11-01',
    condition: 'good',
    notes: '',
    time: '09:04 ص',
    syncStatus: 'synced_qoyod'
  }
];

export default function App() {
  // وضع العرض: 'split' | 'zebra' | 'admin'
  const [viewMode, setViewMode] = useState('split');

  // حالة مهام الموظف على جهاز Zebra
  const [tasks, setTasks] = useState(INITIAL_PRODUCTS);
  const [selectedTask, setSelectedTask] = useState(null);
  const [scanInput, setScanInput] = useState('');
  const [barcodeVerified, setBarcodeVerified] = useState(false);
  const [laserFlash, setLaserFlash] = useState(false);

  // حقول الجرد الأعمى على جهاز Zebra
  const [actualQty, setActualQty] = useState('');
  const [expiryDate, setExpiryDate] = useState('2027-06-30');
  const [productionDate, setProductionDate] = useState('2026-12-01');
  const [storageCondition, setStorageCondition] = useState('good');
  const [notes, setNotes] = useState('');

  // إشعار عاجل من المدير إلى جهاز Zebra
  const [urgentAlert, setUrgentAlert] = useState(null);

  // حالة لوحة تحكم المدير
  const [dailyTarget, setDailyTarget] = useState(20);
  const [completedBaseline, setCompletedBaseline] = useState(15); // 15 منجزة + 5 متبقية = 20
  const [cycleCount, setCycleCount] = useState(480);
  const [submissions, setSubmissions] = useState(INITIAL_SUBMISSIONS);
  const [adminTab, setAdminTab] = useState('audit'); // 'audit' | 'qoyod'
  const [qoyodApiKey, setQoyodApiKey] = useState('qyd_live_98a7f65e4d3c2b1a009988');
  const [adminToast, setAdminToast] = useState(null);

  const scanFieldRef = useRef(null);

  // حساب نسبة الإنجاز اليومية للموظف
  const pendingTasks = tasks.filter((t) => t.status === 'pending');
  const completedToday = completedBaseline + (INITIAL_PRODUCTS.length - pendingTasks.length);
  const progressPercent = Math.min(100, Math.round((completedToday / dailyTarget) * 100));

  // محاكاة ضغط زر المسح الضوئي الجانبي في جهاز Zebra TC26
  const triggerZebraHardwareScan = () => {
    setLaserFlash(true);
    setTimeout(() => setLaserFlash(false), 320);

    // إذا كان هناك منتج مفتوح، يقرأ باركوده مباشرة؛ وإلا يفتح أول منتج في القائمة ويمسحه
    const target = selectedTask || pendingTasks[0];
    if (!target) return;

    setSelectedTask(target);
    setScanInput(target.barcode);
    setBarcodeVerified(true);
  };

  // التحقق عند الكتابة أو استقبال مسح DataWedge في خانة الباركود
  const handleScanChange = (val) => {
    setScanInput(val);
    if (selectedTask && val.trim() === selectedTask.barcode) {
      setBarcodeVerified(true);
    } else {
      const matched = pendingTasks.find((t) => t.barcode === val.trim());
      if (matched) {
        setSelectedTask(matched);
        setBarcodeVerified(true);
      } else {
        setBarcodeVerified(false);
      }
    }
  };

  // فتح شاشة الجرد لمنتج محدد
  const openTaskForCounting = (task) => {
    setSelectedTask(task);
    setScanInput('');
    setBarcodeVerified(false);
    setActualQty('');
    setExpiryDate('2027-06-30');
    setProductionDate('2026-12-01');
    setStorageCondition('good');
    setNotes('');
  };

  // حفظ الجرد من جهاز Zebra وإرساله لحظياً للوحة المدير
  const handleSaveCount = (e) => {
    e.preventDefault();
    if (!selectedTask || actualQty === '') return;

    const numericActual = Number(actualQty);
    const variance = numericActual - selectedTask.systemQty;

    // تحديث قائمة الموظف
    setTasks((prev) =>
      prev.map((t) => (t.id === selectedTask.id ? { ...t, status: 'completed' } : t))
    );

    // إضافة النتيجة إلى جدول المدير فوراً
    const newEntry = {
      id: `SUB-${Math.floor(100 + Math.random() * 900)}`,
      productId: selectedTask.id,
      sku: selectedTask.sku,
      name: selectedTask.name,
      rack: selectedTask.rack,
      employee: 'أحمد - وردية الصباح',
      systemQty: selectedTask.systemQty,
      actualQty: numericActual,
      variance,
      expiryDate,
      productionDate,
      condition: storageCondition,
      notes,
      time: 'الآن',
      syncStatus: variance === 0 && storageCondition === 'good' ? 'synced_qoyod' : 'pending_approval'
    };

    setSubmissions((prev) => [newEntry, ...prev]);
    setCycleCount((prev) => prev + 1);
    setSelectedTask(null);
    setScanInput('');
    setBarcodeVerified(false);
    setActualQty('');

    showAdminNotification(`وصل جرد جديد من جهاز Zebra: ${selectedTask.name}`);
  };

  // إرسال إشعار إلزامي من المدير لجهاز الموظف
  const handleSendUrgentAlert = () => {
    setUrgentAlert({
      title: 'تنبيه إلزامي من الإدارة',
      message: `يرجى إتمام جرد الـ ${pendingTasks.length} منتجات المتبقية قبل الساعة 2:00 ظهراً.`,
      time: 'الآن'
    });
    showAdminNotification('تم إرسال الإشعار الإلزامي إلى جهاز Zebra بنجاح');
  };

  // توليد مهام عشوائية جديدة
  const handleGenerateRandomTasks = () => {
    const shuffled = [...INITIAL_PRODUCTS]
      .sort(() => Math.random() - 0.5)
      .map((item) => ({ ...item, status: 'pending' }));
    setTasks(shuffled);
    setSelectedTask(null);
    showAdminNotification('تم توليد دفعة مهام عشوائية جديدة من الكتالوج (1,200 منتج)');
  };

  // اعتماد التسوية وإرسالها لـ Qoyod API
  const handleApproveToQoyod = (subId) => {
    setSubmissions((prev) =>
      prev.map((s) => (s.id === subId ? { ...s, syncStatus: 'synced_qoyod' } : s))
    );
    showAdminNotification('تم اعتماد التسوية المخزنية وترحيلها إلى Qoyod API بنجاح');
  };

  const showAdminNotification = (msg) => {
    setAdminToast(msg);
    setTimeout(() => setAdminToast(null), 3500);
  };

  const conditionLabels = {
    good: { label: 'سليم', badge: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
    near_expiry: { label: 'قريب الانتهاء', badge: 'bg-amber-100 text-amber-800 border-amber-200' },
    damaged: { label: 'تالف', badge: 'bg-rose-100 text-rose-800 border-rose-200' },
    bad_storage: { label: 'سوء تخزين', badge: 'bg-purple-100 text-purple-800 border-purple-200' }
  };

  return (
    <div dir="rtl" className="min-h-screen bg-slate-100 text-slate-900 font-sans">
      {/* شريط التحكم العلوي للتبديل بين الواجهات */}
      <header className="sticky top-0 z-40 bg-slate-900 text-white border-b border-slate-800 shadow-lg">
        <div className="max-w-[1600px] mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-500/20 border border-teal-400/30 flex items-center justify-center text-teal-400">
              <ScanBarcode className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight flex items-center gap-2">
                <span>نظام الجرد العشوائي الذكي</span>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-300 border border-teal-500/30">
                  معاينة الواجهات الحية
                </span>
              </h1>
              <p className="text-xs text-slate-400">
                جرب المسح على جهاز Zebra يميناً وشاهد التحديث اللحظي في لوحة المدير يساراً
              </p>
            </div>
          </div>

          {/* أزرار التبديل بين طرق العرض */}
          <div className="flex items-center bg-slate-800 p-1 rounded-xl border border-slate-700">
            <button
              onClick={() => setViewMode('split')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                viewMode === 'split'
                  ? 'bg-teal-600 text-white shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Columns className="w-4 h-4" />
              <span>عرض مزدوج (الكل)</span>
            </button>
            <button
              onClick={() => setViewMode('zebra')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                viewMode === 'zebra'
                  ? 'bg-teal-600 text-white shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Smartphone className="w-4 h-4" />
              <span>جهاز الموظف (Zebra)</span>
            </button>
            <button
              onClick={() => setViewMode('admin')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                viewMode === 'admin'
                  ? 'bg-teal-600 text-white shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Monitor className="w-4 h-4" />
              <span>لوحة المدير</span>
            </button>
          </div>
        </div>
      </header>

      {/* إشعار عائم في لوحة المدير */}
      {adminToast && (
        <div className="fixed bottom-5 left-5 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-2xl border border-teal-500/40 flex items-center gap-3 animate-bounce">
          <CheckCircle2 className="w-5 h-5 text-teal-400 shrink-0" />
          <span className="text-xs sm:text-sm font-bold">{adminToast}</span>
        </div>
      )}

      {/* المحتوى الرئيسي */}
      <main className="max-w-[1600px] mx-auto p-4 sm:p-6">
        <div
          className={`grid gap-6 items-start ${
            viewMode === 'split' ? 'grid-cols-1 xl:grid-cols-12' : 'grid-cols-1'
          }`}
        >
          {/* ===================================================================== */}
          {/* القسم الأول: محاكي جهاز الموظف (Zebra TC26 Handheld Terminal)         */}
          {/* ===================================================================== */}
          {(viewMode === 'split' || viewMode === 'zebra') && (
            <section
              className={`${
                viewMode === 'split' ? 'xl:col-span-5' : 'max-w-lg mx-auto w-full'
              } flex flex-col items-center`}
            >
              <div className="mb-3 flex items-center gap-2 text-xs font-bold text-slate-600 bg-white px-3 py-1.5 rounded-full border border-slate-200 shadow-sm">
                <Smartphone className="w-4 h-4 text-teal-600" />
                <span>واجهة جهاز الموظف: Zebra TC26 Android</span>
              </div>

              {/* الهيكل الخارجي الصلب لجهاز Zebra مع أزرار المسح الجانبية الصفراء */}
              <div className="relative w-full max-w-[420px] bg-slate-900 rounded-[40px] p-3.5 shadow-2xl border-[5px] border-slate-800 select-none">
                {/* زر المسح الجانبي الأيمن (Yellow Hardware Scan Trigger) */}
                <button
                  onClick={triggerZebraHardwareScan}
                  title="اضغط لمحاكاة زر المسح الضوئي الجانبي في جهاز Zebra"
                  className="hidden sm:flex flex-col items-center justify-center absolute -right-3.5 top-40 w-3 h-24 bg-amber-400 hover:bg-amber-300 active:scale-95 rounded-r-lg shadow-md border border-amber-500 cursor-pointer transition-transform"
                >
                  <span className="w-1 h-10 bg-amber-600/40 rounded-full" />
                </button>

                {/* زر المسح الجانبي الأيسر */}
                <button
                  onClick={triggerZebraHardwareScan}
                  title="اضغط لمحاكاة زر المسح الضوئي الجانبي في جهاز Zebra"
                  className="hidden sm:flex flex-col items-center justify-center absolute -left-3.5 top-40 w-3 h-24 bg-amber-400 hover:bg-amber-300 active:scale-95 rounded-l-lg shadow-md border border-amber-500 cursor-pointer transition-transform"
                >
                  <span className="w-1 h-10 bg-amber-600/40 rounded-full" />
                </button>

                {/* سماعة الجهاز العلوية وشعار ZEBRA */}
                <div className="flex items-center justify-between px-6 pt-1 pb-2.5 text-slate-400">
                  <span className="text-[11px] font-black tracking-widest text-slate-300">
                    ZEBRA
                  </span>
                  <div className="w-16 h-1.5 bg-slate-800 rounded-full" />
                  <span className="text-[10px] font-mono text-teal-400">TC26</span>
                </div>

                {/* شاشة الأندرويد الداخلية */}
                <div className="relative bg-slate-50 rounded-[28px] overflow-hidden min-h-[680px] flex flex-col border border-slate-700">
                  {/* وميض ليزر المسح عند الضغط على الزر الجانبي */}
                  {laserFlash && (
                    <div className="absolute inset-0 z-50 bg-red-500/15 pointer-events-none flex items-center justify-center">
                      <div className="w-full h-1 bg-red-500 shadow-[0_0_20px_4px_rgba(239,68,68,0.9)]" />
                    </div>
                  )}

                  {/* 1. شريط الحالة العلوي (Status Bar) */}
                  <div className="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold">
                        <Radio className="w-3 h-3 animate-pulse" />
                        DataWedge نشط
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-300">
                      <Wifi className="w-3.5 h-3.5 text-teal-400" />
                      <span className="font-bold">94%</span>
                      <BatteryCharging className="w-4 h-4 text-emerald-400" />
                    </div>
                  </div>

                  {/* ترويسة الموظف */}
                  <div className="bg-slate-800 text-white px-4 py-3 flex items-center justify-between border-b border-slate-700">
                    <div>
                      <p className="text-[11px] text-slate-400">الموظف المناوب</p>
                      <p className="text-sm font-extrabold">أحمد - وردية الصباح</p>
                    </div>
                    <button
                      onClick={triggerZebraHardwareScan}
                      className="flex items-center gap-1.5 bg-amber-400 hover:bg-amber-300 active:scale-95 text-slate-950 px-3 py-2 rounded-xl text-xs font-black shadow transition-all"
                    >
                      <ScanBarcode className="w-4 h-4" />
                      <span>مسح سريع</span>
                    </button>
                  </div>

                  {/* إشعار عاجل من المدير (يظهر عند الضغط على زر التنبيه في لوحة المدير) */}
                  {urgentAlert && (
                    <div className="m-3 p-3 rounded-2xl bg-rose-600 text-white shadow-lg border-2 border-rose-300 animate-pulse">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Bell className="w-5 h-5 shrink-0" />
                          <h4 className="text-xs font-black">{urgentAlert.title}</h4>
                        </div>
                        <button
                          onClick={() => setUrgentAlert(null)}
                          className="p-0.5 hover:bg-rose-700 rounded"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      <p className="text-xs mt-1.5 leading-relaxed font-semibold">
                        {urgentAlert.message}
                      </p>
                    </div>
                  )}

                  {/* 2. شريط المهمة اليومية الإلزامية ونسبة الإنجاز */}
                  <div className="p-3.5 bg-teal-950 text-white">
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-bold text-teal-200 flex items-center gap-1.5">
                        <ShieldAlert className="w-4 h-4 text-amber-400" />
                        مهمة جرد إلزامية اليوم
                      </span>
                      <span className="font-black text-amber-400">
                        {completedToday} / {dailyTarget} ({progressPercent}%)
                      </span>
                    </div>
                    <div className="w-full h-2.5 bg-teal-900 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-l from-amber-400 to-teal-400 transition-all duration-500 rounded-full"
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>
                  </div>

                  {/* 3. المحتوى الداخلي لشاشة Zebra: إما شاشة المسح والجرد أو قائمة المهام */}
                  <div className="flex-1 p-3.5 overflow-y-auto">
                    {selectedTask ? (
                      /* شاشة المسح الضوئي والجرد الأعمى (Scan & Blind Count Screen) */
                      <form onSubmit={handleSaveCount} className="space-y-3.5">
                        <div className="flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => setSelectedTask(null)}
                            className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200"
                          >
                            <ArrowRight className="w-3.5 h-3.5" />
                            <span>رجوع للقائمة</span>
                          </button>

                          {/* شارة الجرد الأعمى */}
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-extrabold">
                            <Lock className="w-3 h-3" />
                            جرد أعمى (الرصيد مخفي)
                          </span>
                        </div>

                        {/* بطاقة تفاصيل المنتج والرف */}
                        <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm">
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-[11px] font-mono font-bold text-slate-500">
                              {selectedTask.sku}
                            </span>
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-slate-900 text-white text-xs font-black">
                              <MapPin className="w-3.5 h-3.5 text-teal-400" />
                              رف {selectedTask.rack}
                            </span>
                          </div>
                          <h3 className="text-base font-black text-slate-900 leading-snug">
                            {selectedTask.name}
                          </h3>
                        </div>

                        {/* حقل الباركود الذكي (DataWedge Input) */}
                        <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-sm">
                          <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                            1. تحقق من الباركود (اضغط زر المسح أو اكتب الرقم)
                          </label>
                          <div className="flex gap-2">
                            <input
                              ref={scanFieldRef}
                              type="text"
                              value={scanInput}
                              onChange={(e) => handleScanChange(e.target.value)}
                              placeholder={selectedTask.barcode}
                              className={`flex-1 px-3 py-2.5 rounded-xl border-2 text-sm font-mono font-bold focus:outline-none ${
                                barcodeVerified
                                  ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                                  : 'border-slate-300 bg-slate-50 focus:border-teal-600'
                              }`}
                            />
                            <button
                              type="button"
                              onClick={triggerZebraHardwareScan}
                              className="px-3 py-2.5 rounded-xl bg-slate-900 text-amber-400 font-bold text-xs flex items-center gap-1 shrink-0 active:scale-95"
                            >
                              <ScanBarcode className="w-4 h-4" />
                              <span>ليزر</span>
                            </button>
                          </div>
                          {barcodeVerified && (
                            <p className="text-[11px] font-bold text-emerald-600 mt-1.5 flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              تمت مطابقة الباركود بنجاح ({selectedTask.barcode})
                            </p>
                          )}
                        </div>

                        {/* إدخال الكمية الفعلية بأزرار لمس كبيرة */}
                        <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-sm">
                          <label className="block text-xs font-extrabold text-slate-700 mb-2">
                            2. الكمية الفعلية الموجودة على الرف *
                          </label>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setActualQty((prev) => Math.max(0, Number(prev || 0) - 1).toString())
                              }
                              className="w-12 h-12 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 flex items-center justify-center text-slate-800 border border-slate-300"
                            >
                              <Minus className="w-5 h-5" />
                            </button>
                            <input
                              type="number"
                              required
                              min="0"
                              value={actualQty}
                              onChange={(e) => setActualQty(e.target.value)}
                              placeholder="0"
                              className="flex-1 h-12 text-center text-xl font-black rounded-xl border-2 border-slate-300 focus:border-teal-600 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setActualQty((prev) => (Number(prev || 0) + 1).toString())
                              }
                              className="w-12 h-12 rounded-xl bg-teal-50 hover:bg-teal-100 active:scale-95 flex items-center justify-center text-teal-800 border border-teal-200"
                            >
                              <Plus className="w-5 h-5" />
                            </button>
                          </div>
                        </div>

                        {/* تواريخ الانتهاء والإنتاج */}
                        <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-sm grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                              3. تاريخ الانتهاء *
                            </label>
                            <input
                              type="date"
                              required
                              value={expiryDate}
                              onChange={(e) => setExpiryDate(e.target.value)}
                              className="w-full px-2 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                              تاريخ الإنتاج
                            </label>
                            <input
                              type="date"
                              value={productionDate}
                              onChange={(e) => setProductionDate(e.target.value)}
                              className="w-full px-2 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                            />
                          </div>
                        </div>

                        {/* أزرار حالة التخزين والمنتج */}
                        <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-sm">
                          <label className="block text-xs font-extrabold text-slate-700 mb-2">
                            4. حالة المنتج والتخزين
                          </label>
                          <div className="grid grid-cols-2 gap-2">
                            {[
                              { id: 'good', label: 'سليم تماماً', active: 'bg-emerald-600 text-white border-emerald-600' },
                              { id: 'near_expiry', label: 'قريب الانتهاء', active: 'bg-amber-500 text-slate-950 border-amber-500' },
                              { id: 'damaged', label: 'تالف / مكسور', active: 'bg-rose-600 text-white border-rose-600' },
                              { id: 'bad_storage', label: 'سوء تخزين', active: 'bg-purple-600 text-white border-purple-600' }
                            ].map((cond) => (
                              <button
                                key={cond.id}
                                type="button"
                                onClick={() => setStorageCondition(cond.id)}
                                className={`py-2.5 px-3 rounded-xl text-xs font-extrabold border transition-all ${
                                  storageCondition === cond.id
                                    ? cond.active
                                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {cond.label}
                              </button>
                            ))}
                          </div>

                          <input
                            type="text"
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="ملاحظات إضافية (اختياري)..."
                            className="w-full mt-2.5 px-3 py-2 rounded-xl border border-slate-200 text-xs bg-slate-50"
                          />
                        </div>

                        {/* زر الاعتماد والإرسال الفوري */}
                        <button
                          type="submit"
                          className="w-full py-3.5 rounded-2xl bg-teal-600 hover:bg-teal-700 active:scale-[0.99] text-white font-black text-sm shadow-lg flex items-center justify-center gap-2 transition-all"
                        >
                          <CheckCircle2 className="w-5 h-5" />
                          <span>حفظ وإرسال الجرد للإدارة</span>
                        </button>
                      </form>
                    ) : (
                      /* قائمة المهام اليومية للموظف */
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between px-1">
                          <h3 className="text-xs font-extrabold text-slate-700">
                            قائمة المنتجات العشوائية اليوم ({pendingTasks.length} متبقي)
                          </h3>
                          <span className="text-[11px] text-teal-700 font-bold">
                            اضغط للمسح
                          </span>
                        </div>

                        {tasks.map((item) => {
                          const isDone = item.status === 'completed';
                          return (
                            <div
                              key={item.id}
                              onClick={() => !isDone && openTaskForCounting(item)}
                              className={`p-3 rounded-2xl border transition-all ${
                                isDone
                                  ? 'bg-slate-100/80 border-slate-200 opacity-65'
                                  : 'bg-white border-slate-200 hover:border-teal-500 shadow-sm cursor-pointer active:scale-[0.99]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span className="px-2 py-1 rounded-lg bg-slate-900 text-white text-xs font-black">
                                    {item.rack}
                                  </span>
                                  <div>
                                    <p className="text-xs font-extrabold text-slate-900 leading-snug">
                                      {item.name}
                                    </p>
                                    <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                                      {item.barcode}
                                    </p>
                                  </div>
                                </div>

                                {isDone ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold shrink-0">
                                    <Check className="w-3.5 h-3.5" />
                                    مُنجز
                                  </span>
                                ) : (
                                  <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                                    <ScanBarcode className="w-4 h-4" />
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* شريط التنقل السفلي لجهاز Zebra */}
                  <div className="bg-slate-900 text-slate-400 py-2 px-6 flex items-center justify-around border-t border-slate-800">
                    <div className="w-3 h-3 rounded-sm border-2 border-slate-500" />
                    <div className="w-3.5 h-3.5 rounded-full border-2 border-slate-400" />
                    <div className="w-0 h-0 border-y-[6px] border-y-transparent border-l-[10px] border-l-slate-500" />
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* ===================================================================== */}
          {/* القسم الثاني: لوحة تحكم المدير (Manager Admin Dashboard)              */}
          {/* ===================================================================== */}
          {(viewMode === 'split' || viewMode === 'admin') && (
            <section
              className={`${
                viewMode === 'split' ? 'xl:col-span-7' : 'w-full'
              } space-y-5`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-600 bg-white px-3 py-1.5 rounded-full border border-slate-200 shadow-sm">
                  <Monitor className="w-4 h-4 text-teal-600" />
                  <span>لوحة تحكم المدير والربط المحاسبي (Admin Dashboard)</span>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                  متصل بالسحابة 24/7
                </span>
              </div>

              {/* 1. بطاقات المؤشرات الحية (KPI Cards) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                  <div className="flex items-center justify-between text-slate-500 mb-2">
                    <span className="text-xs font-bold">إنجاز اليوم</span>
                    <BarChart3 className="w-4 h-4 text-teal-600" />
                  </div>
                  <p className="text-2xl font-black text-slate-900">{progressPercent}%</p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {completedToday} من {dailyTarget} منتج
                  </p>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                  <div className="flex items-center justify-between text-slate-500 mb-2">
                    <span className="text-xs font-bold">الدورة الشهرية #2</span>
                    <Layers className="w-4 h-4 text-indigo-600" />
                  </div>
                  <p className="text-2xl font-black text-slate-900">
                    {cycleCount} <span className="text-xs font-bold text-slate-400">/ 1,200</span>
                  </p>
                  <p className="text-[11px] text-indigo-600 font-bold mt-1">
                    سلسلة عشوائية مستمرة
                  </p>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                  <div className="flex items-center justify-between text-slate-500 mb-2">
                    <span className="text-xs font-bold">فروقات المخزون</span>
                    <AlertTriangle className="w-4 h-4 text-rose-600" />
                  </div>
                  <p className="text-2xl font-black text-rose-600">
                    {submissions.filter((s) => s.variance !== 0).length}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">بانتظار التسوية</p>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                  <div className="flex items-center justify-between text-slate-500 mb-2">
                    <span className="text-xs font-bold">قريب الانتهاء</span>
                    <Calendar className="w-4 h-4 text-amber-600" />
                  </div>
                  <p className="text-2xl font-black text-amber-600">
                    {submissions.filter((s) => s.condition === 'near_expiry').length}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">أقل من 90 يوماً</p>
                </div>
              </div>

              {/* 2. شريط التحكم الفوري في المهام والإشعارات */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-extrabold text-slate-700">
                    حصة الموظف اليومية:
                  </span>
                  <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
                    {[20, 30, 40].map((num) => (
                      <button
                        key={num}
                        onClick={() => setDailyTarget(num)}
                        className={`px-3 py-1 rounded-lg text-xs font-black transition-all ${
                          dailyTarget === num
                            ? 'bg-slate-900 text-white shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {num} منتج
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={handleGenerateRandomTasks}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-extrabold border border-slate-300 transition-all"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>توليد مهام عشوائية جديدة</span>
                  </button>

                  <button
                    onClick={handleSendUrgentAlert}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-sm transition-all"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    <span>إرسال تنبيه إلزامي فوري</span>
                  </button>
                </div>
              </div>

              {/* 3. التبويبات الداخلية للوحة المدير: سجل الجرد vs إعدادات قيود */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 bg-slate-50 border-b border-slate-200">
                  <div className="flex gap-2">
                    <button
                      onClick={() => setAdminTab('audit')}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition-all ${
                        adminTab === 'audit'
                          ? 'bg-teal-600 text-white shadow-sm'
                          : 'text-slate-600 hover:bg-slate-200/70'
                      }`}
                    >
                      مراجعة الجرد والاعتماد ({submissions.length})
                    </button>
                    <button
                      onClick={() => setAdminTab('qoyod')}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all ${
                        adminTab === 'qoyod'
                          ? 'bg-teal-600 text-white shadow-sm'
                          : 'text-slate-600 hover:bg-slate-200/70'
                      }`}
                    >
                      <Database className="w-3.5 h-3.5" />
                      <span>إعدادات Qoyod API</span>
                    </button>
                  </div>
                </div>

                {adminTab === 'audit' ? (
                  /* جدول مراجعة نتائج الجرد والاعتماد إلى قيود */
                  <div className="overflow-x-auto">
                    <table className="w-full text-right border-collapse">
                      <thead>
                        <tr className="bg-slate-50/70 text-[11px] font-extrabold text-slate-500 border-b border-slate-200">
                          <th className="py-3 px-4">المنتج والرف</th>
                          <th className="py-3 px-3 text-center">رصيد قيود</th>
                          <th className="py-3 px-3 text-center">الجرد الفعلي</th>
                          <th className="py-3 px-3 text-center">الفرق</th>
                          <th className="py-3 px-3">الصلاحية والحالة</th>
                          <th className="py-3 px-4 text-left">إجراء قيود</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {submissions.map((sub) => {
                          const cond = conditionLabels[sub.condition] || conditionLabels.good;
                          return (
                            <tr key={sub.id} className="hover:bg-slate-50/80 transition-colors">
                              <td className="py-3.5 px-4">
                                <div className="flex items-center gap-2">
                                  <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-800 font-mono text-[10px] font-bold">
                                    {sub.rack}
                                  </span>
                                  <div>
                                    <p className="font-extrabold text-slate-900">{sub.name}</p>
                                    <p className="text-[11px] text-slate-400">
                                      {sub.employee} • {sub.time}
                                    </p>
                                  </div>
                                </div>
                                {sub.notes && (
                                  <p className="text-[11px] text-amber-800 bg-amber-50 px-2 py-1 rounded mt-1.5 border border-amber-200/70">
                                    ملاحظة: {sub.notes}
                                  </p>
                                )}
                              </td>

                              <td className="py-3.5 px-3 text-center font-mono font-bold text-slate-600">
                                {sub.systemQty}
                              </td>

                              <td className="py-3.5 px-3 text-center font-mono font-black text-slate-900 text-sm">
                                {sub.actualQty}
                              </td>

                              <td className="py-3.5 px-3 text-center">
                                {sub.variance === 0 ? (
                                  <span className="inline-block px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-bold text-[11px]">
                                    مطابق
                                  </span>
                                ) : (
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded-full font-black text-[11px] ${
                                      sub.variance < 0
                                        ? 'bg-rose-100 text-rose-700'
                                        : 'bg-sky-100 text-sky-700'
                                    }`}
                                  >
                                    {sub.variance > 0 ? `+${sub.variance}` : sub.variance}
                                  </span>
                                )}
                              </td>

                              <td className="py-3.5 px-3">
                                <div className="space-y-1">
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold ${cond.badge}`}
                                  >
                                    {cond.label}
                                  </span>
                                  <p className="text-[11px] font-mono text-slate-500">
                                    ينتهي: {sub.expiryDate}
                                  </p>
                                </div>
                              </td>

                              <td className="py-3.5 px-4 text-left">
                                {sub.syncStatus === 'synced_qoyod' ? (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-extrabold">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    مُرحّل إلى Qoyod
                                  </span>
                                ) : (
                                  <button
                                    onClick={() => handleApproveToQoyod(sub.id)}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-teal-700 text-white text-[11px] font-extrabold shadow-sm transition-all"
                                  >
                                    <Send className="w-3 h-3" />
                                    <span>اعتماد وإرسال لقيود</span>
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  /* تبويب إعدادات الربط مع Qoyod API */
                  <div className="p-5 space-y-4">
                    <div className="flex items-center justify-between p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200">
                      <div className="flex items-center gap-3">
                        <CheckCircle2 className="w-6 h-6 text-emerald-600" />
                        <div>
                          <h4 className="text-sm font-extrabold text-emerald-950">
                            بوابة الربط مع قيود (Qoyod REST API v2.0) جاهزة
                          </h4>
                          <p className="text-xs text-emerald-800">
                            يتم سحب المنتجات تلقائياً وترحيل التسويات المخزنية بعد اعتماد المدير.
                          </p>
                        </div>
                      </div>
                      <span className="px-3 py-1 rounded-full bg-emerald-600 text-white text-xs font-bold">
                        Connected
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                          مفتاح الربط (Qoyod API Key)
                        </label>
                        <input
                          type="password"
                          value={qoyodApiKey}
                          onChange={(e) => setQoyodApiKey(e.target.value)}
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-mono text-xs bg-slate-50"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                          رابط الخادم (Base URL)
                        </label>
                        <input
                          type="text"
                          readOnly
                          value="https://api.qoyod.com/2.0"
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 font-mono text-xs bg-slate-100 text-slate-600"
                        />
                      </div>
                    </div>

                    <div className="bg-slate-900 text-slate-200 p-4 rounded-2xl font-mono text-xs space-y-2" dir="ltr">
                      <p className="text-teal-400 font-bold">// Active Endpoints:</p>
                      <p>GET  /2.0/products               → Sync 1,200 catalog items</p>
                      <p>POST /2.0/inventory_adjustments  → Push approved cycle counts</p>
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
