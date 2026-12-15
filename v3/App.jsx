// Version 3: design prototype with mock data only. Nothing here talks to a server or to Qoyod.
import {
  AlertTriangle, ArrowRight, BellRing, CalendarClock, Check, CheckCircle2, Delete, Flame, LayoutGrid, Lock,
  MapPin, Monitor, PackageX, RotateCcw, ScanBarcode, Send, Settings2, ShieldCheck, Smartphone, Sparkles,
  ThermometerSun, TimerReset, X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

// What the scanner device receives: no system quantity (blind count).
const PRODUCTS = [
  ['p1', 'زبدة لوز محمصة 350جم', '628100450311', 'A-03', '🥜'],
  ['p2', 'زيت زيتون بكر عضوي 500مل', '628100450112', 'A-12', '🫒'],
  ['p3', 'عسل سدر جبلي 1 كجم', '628100450198', 'B-04', '🍯'],
  ['p4', 'تمر سكري محشو باللوز 500جم', '628100450587', 'B-11', '🌴'],
  ['p5', 'شوفان حبة كاملة 750جم', '628100450235', 'C-09', '🌾'],
  ['p6', 'قهوة إثيوبية مختصة 250جم', '628100450449', 'D-01', '☕'],
].map(([id, name, barcode, rack, emoji]) => ({ id, name, barcode, rack, emoji }));

// Known only to the manager's side.
const SYSTEM_QTY = { p1: 19, p2: 48, p3: 25, p4: 40, p5: 60, p6: 34 };

const CONDITIONS = [
  ['good', 'سليم', ShieldCheck], ['near_expiry', 'قارب الانتهاء', CalendarClock],
  ['damaged', 'تالف', PackageX], ['bad_storage', 'سوء تخزين', ThermometerSun],
];
const conditionLabel = Object.fromEntries(CONDITIONS.map(([id, label]) => [id, label]));

const addMonths = (months) => {
  const d = new Date();
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
};
const daysLeft = (date) => Math.ceil((new Date(date) - Date.now()) / 86_400_000);
const now = () => new Date().toLocaleTimeString('ar-SA-u-nu-latn', { hour: '2-digit', minute: '2-digit' });

const SEED_REVIEWS = [
  { key: 's1', name: 'بذور الشيا العضوية 200جم', emoji: '🌱', rack: 'C-02', who: 'سارة', system: 55, actual: 55, expiry: addMonths(11), condition: 'good', time: '09:04', status: 'pending' },
  { key: 's2', name: 'دبس تمر طبيعي 400جم', emoji: '🫙', rack: 'B-07', who: 'سارة', system: 30, actual: 26, expiry: addMonths(2), condition: 'near_expiry', time: '09:18', status: 'pending' },
];

let audio;
function beep(ok = true) {
  audio ??= new AudioContext();
  audio.resume();
  (ok ? [880, 1320] : [220, 180]).forEach((freq, i) => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.18, audio.currentTime + i * 0.09);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + i * 0.09 + 0.12);
    osc.connect(gain).connect(audio.destination);
    osc.start(audio.currentTime + i * 0.09);
    osc.stop(audio.currentTime + i * 0.09 + 0.13);
  });
}

function Ring({ value, total, size, stroke, track, color, children }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - value / total)} className="transition-all duration-700" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ scanner device */

function CountScreen({ product, onSave, onBack }) {
  const [qty, setQty] = useState('');
  const [expiry, setExpiry] = useState(null); // null = not answered, '' = no date on the package
  const [condition, setCondition] = useState('good');
  const press = (k) => setQty((q) => (k === 'del' ? q.slice(0, -1) : k === 'clr' ? '' : (q + k).replace(/^0(?=\d)/, '').slice(0, 5)));
  const ready = qty !== '' && expiry !== null;

  return (
    <div className="animate-slide space-y-3">
      <div className="flex items-center justify-between">
        <button type="button" onClick={onBack} className="flex items-center gap-1 text-xs font-bold text-emerald-200">
          <ArrowRight className="h-4 w-4" /> رجوع
        </button>
        <span className="flex items-center gap-1 rounded-full bg-amber-300/15 px-2 py-1 text-[11px] font-bold text-amber-200">
          <Lock className="h-3 w-3" /> جرد أعمى
        </span>
      </div>

      <div className="flex items-center gap-3 rounded-2xl bg-white/10 p-3">
        <span className="text-3xl">{product.emoji}</span>
        <div>
          <h3 className="text-sm font-extrabold text-white">{product.name}</h3>
          <p className="text-xs text-emerald-200">رف {product.rack} · تمت المطابقة ✓</p>
        </div>
      </div>

      <div className="rounded-2xl bg-white p-3">
        <p className="text-center text-[11px] font-bold text-slate-500">كم حبة على الرف؟</p>
        <p dir="ltr" className={`h-14 text-center text-5xl font-black tabular-nums ${qty ? 'text-slate-900' : 'text-slate-300'}`}>{qty || '0'}</p>
        <div dir="ltr" className="grid grid-cols-3 gap-1.5">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clr', '0', 'del'].map((k) => (
            <button key={k} type="button" onClick={() => press(k)} aria-label={k === 'del' ? 'حذف' : k === 'clr' ? 'مسح' : k}
              className="flex h-11 items-center justify-center rounded-xl bg-slate-100 text-xl font-black text-slate-900 active:scale-95 active:bg-lime-300">
              {k === 'del' ? <Delete className="h-5 w-5" /> : k === 'clr' ? 'C' : k}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-2xl bg-white p-3">
        <p className="mb-2 text-xs font-extrabold text-slate-700">تاريخ الانتهاء <span className="text-rose-600">*</span></p>
        <input type="date" value={expiry || ''} onChange={(e) => setExpiry(e.target.value || null)} aria-label="تاريخ الانتهاء"
          className="w-full rounded-xl border-2 border-slate-200 px-3 py-2 text-sm font-bold" />
        <button type="button" onClick={() => setExpiry('')}
          className={`mt-1.5 w-full rounded-xl py-1.5 text-xs font-bold ${expiry === '' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}>
          لا يوجد تاريخ على العبوة
        </button>
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        {CONDITIONS.map(([id, label, Icon]) => (
          <button key={id} type="button" onClick={() => setCondition(id)} aria-pressed={condition === id}
            className={`flex flex-col items-center gap-1 rounded-xl p-2 text-[10px] font-bold ${condition === id ? 'bg-lime-300 text-slate-900' : 'bg-white/10 text-emerald-100'}`}>
            <Icon className="h-5 w-5" />{label}
          </button>
        ))}
      </div>

      <button type="button" disabled={!ready} onClick={() => onSave(product, { actual: Number(qty), expiry, condition })}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-lime-300 py-3.5 text-sm font-black text-slate-900 disabled:bg-white/10 disabled:text-white/40">
        <CheckCircle2 className="h-5 w-5" />
        {ready ? 'حفظ والانتقال للتالي' : qty === '' ? 'أدخل الكمية' : 'حدّد تاريخ الانتهاء'}
      </button>
    </div>
  );
}

function Device({ done, streak, alert, onAck, onSave }) {
  const [active, setActive] = useState(null);
  const [code, setCode] = useState('');
  const [state, setState] = useState('idle'); // idle | scanning | wrong
  const [flash, setFlash] = useState(null);
  const timers = useRef([]);
  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms));
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const pending = PRODUCTS.filter((p) => !done.includes(p.id));
  const next = pending[0];

  const open = (value) => {
    const match = pending.find((p) => p.barcode === value);
    setCode('');
    if (match) { beep(); setState('idle'); return setActive(match); }
    beep(false);
    setState('wrong');
    later(() => setState('idle'), 1200);
  };
  const simulate = () => {
    if (!next || state === 'scanning') return;
    setState('scanning');
    later(() => open(next.barcode), 700);
  };
  const save = (product, result) => {
    beep();
    onSave(product, result);
    setActive(null);
    setFlash(product);
    later(() => setFlash(null), 1100);
  };

  return (
    <div className="relative mx-auto w-full max-w-[390px] rounded-[44px] border-[6px] border-slate-800 bg-slate-900 p-2.5 shadow-2xl shadow-emerald-950/40">
      {['-right-3', '-left-3'].map((side) => (
        <button key={side} type="button" onClick={simulate} aria-label="زر المسح الجانبي"
          className={`absolute ${side} top-44 h-24 w-2.5 rounded-full bg-amber-400 active:scale-95`} />
      ))}
      <div className="flex justify-between px-6 py-1.5 text-[10px] font-black tracking-[0.3em] text-slate-400">
        <span>ZEBRA</span><span className="h-1.5 w-14 self-center rounded-full bg-slate-700" /><span className="tracking-normal">TC26</span>
      </div>

      <div className="relative h-[720px] overflow-hidden rounded-[30px] bg-gradient-to-b from-emerald-950 to-slate-950">
        <div className="h-full overflow-y-auto p-4">
          {active ? (
            <CountScreen key={active.id} product={active} onSave={save} onBack={() => setActive(null)} />
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-emerald-300">صباح الخير</p>
                  <p className="text-lg font-black text-white">أحمد 👋</p>
                  <p className="mt-1 flex items-center gap-1 text-[11px] font-bold text-amber-300">
                    <Flame className="h-3.5 w-3.5" /> {streak} أيام متتالية
                  </p>
                </div>
                <Ring value={done.length} total={PRODUCTS.length} size={84} stroke={9} track="#ffffff1a" color="#bef264">
                  <span dir="ltr" className="text-xl font-black text-white">{done.length}/{PRODUCTS.length}</span>
                </Ring>
              </div>

              {/* walking route, ordered by rack */}
              <div className="flex items-center gap-1" aria-label="مسار الأرفف">
                {PRODUCTS.map((p) => (
                  <div key={p.id} className="flex-1 text-center">
                    <div className={`h-1.5 rounded-full ${done.includes(p.id) ? 'bg-lime-300' : p === next ? 'animate-pulse bg-amber-300' : 'bg-white/15'}`} />
                    <span className="text-[9px] font-bold text-emerald-200/70">{p.rack}</span>
                  </div>
                ))}
              </div>

              {next ? (
                <>
                  <div className="rounded-3xl bg-white p-4">
                    <p className="text-[11px] font-bold text-slate-500">وجهتك التالية</p>
                    <div className="flex items-center justify-between gap-2">
                      <p dir="ltr" className="text-4xl font-black text-emerald-900">{next.rack}</p>
                      <span className="text-4xl">{next.emoji}</span>
                    </div>
                    <p className="text-sm font-extrabold text-slate-800">{next.name}</p>
                  </div>

                  <button type="button" onClick={simulate}
                    className={`relative flex h-28 w-full flex-col items-center justify-center gap-1 overflow-hidden rounded-3xl border-2 border-dashed ${
                      state === 'wrong' ? 'animate-shake border-rose-400 text-rose-300' : 'border-lime-300/60 text-lime-200'}`}>
                    {state === 'scanning' && <span className="animate-laser absolute inset-x-4 h-0.5 bg-rose-500 shadow-[0_0_16px_3px_#f43f5e]" />}
                    <ScanBarcode className="h-9 w-9" />
                    <span className="text-sm font-black">{state === 'wrong' ? 'ليس ضمن مهامك' : state === 'scanning' ? 'جارٍ القراءة…' : 'اضغط لمحاكاة المسح'}</span>
                  </button>

                  <input value={code} inputMode="none" dir="ltr" placeholder="DataWedge ← باركود + Enter" aria-label="الباركود"
                    onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && code.trim() && open(code.trim())}
                    className="w-full rounded-xl bg-white/10 px-3 py-2 text-center text-xs text-white placeholder:text-emerald-200/40 focus:outline-none focus:ring-2 focus:ring-lime-300" />

                  <ul className="space-y-1.5">
                    {pending.slice(1).map((p) => (
                      <li key={p.id} className="flex items-center gap-3 rounded-2xl bg-white/5 px-3 py-2">
                        <span className="text-xl">{p.emoji}</span>
                        <span className="flex-1 text-xs font-bold text-emerald-50">{p.name}</span>
                        <span dir="ltr" className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-black text-lime-200">{p.rack}</span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <div className="animate-pop rounded-3xl bg-lime-300 p-8 text-center text-slate-900">
                  <Sparkles className="mx-auto h-14 w-14" />
                  <p className="mt-2 text-2xl font-black">أنهيت مهام اليوم!</p>
                  <p className="text-sm font-bold">عمل ممتاز يا أحمد</p>
                </div>
              )}
            </div>
          )}
        </div>

        {flash && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-emerald-950/80">
            <div className="animate-pop text-center">
              <span className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-lime-300">
                <Check className="h-14 w-14 text-emerald-950" strokeWidth={4} />
              </span>
              <p className="mt-3 text-sm font-black text-white">تم حفظ {flash.name}</p>
            </div>
          </div>
        )}
        {alert && (
          <div role="alertdialog" aria-modal="true" className="absolute inset-0 flex items-end bg-black/70 p-3">
            <div className="animate-slide w-full space-y-3 rounded-3xl bg-white p-5 text-center">
              <BellRing className="animate-ring mx-auto h-10 w-10 text-amber-500" />
              <p className="text-base font-black">تنبيه إلزامي من المدير</p>
              <p className="text-sm text-slate-600">{alert}</p>
              <button type="button" onClick={onAck} className="w-full rounded-2xl bg-slate-900 py-3 text-sm font-black text-white">تم الاطلاع</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ manager */

const Card = ({ title, extra, className = '', children }) => (
  <section className={`rounded-3xl border border-stone-200 bg-white p-4 shadow-sm ${className}`}>
    {title && (
      <header className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-black text-slate-900">{title}</h2>
        {extra}
      </header>
    )}
    {children}
  </section>
);

// Sequential single hue: darker = larger share of the rack already counted.
const HEAT = ['bg-emerald-50 text-emerald-900', 'bg-emerald-100 text-emerald-900', 'bg-emerald-300 text-emerald-950', 'bg-emerald-600 text-white', 'bg-emerald-800 text-white'];
const AISLES = ['A', 'B', 'C', 'D', 'E'];

function RackMap({ done }) {
  const [hover, setHover] = useState(null);
  const counted = PRODUCTS.filter((p) => done.includes(p.id)).map((p) => p.rack);
  const share = (a, s) => {
    const rack = `${AISLES[a]}-${String(s + 1).padStart(2, '0')}`;
    const base = Math.max(0, 92 - a * 17 - ((s * 37 + a * 11) % 30)); // mock history
    return { rack, pct: counted.includes(rack) ? 100 : base };
  };
  return (
    <Card title="خريطة المستودع: نسبة ما جُرد من كل رف" extra={<span className="text-[11px] font-bold text-slate-500">{hover ? `رف ${hover.rack}: ${hover.pct}%` : 'مرّر فوق الرف'}</span>}>
      <div dir="ltr" className="space-y-1">
        {AISLES.map((letter, a) => (
          <div key={letter} className="flex items-center gap-1">
            <span className="w-4 text-[11px] font-black text-slate-400">{letter}</span>
            {Array.from({ length: 12 }, (_, s) => {
              const cell = share(a, s);
              return (
                <div key={s} tabIndex={0} onMouseEnter={() => setHover(cell)} onFocus={() => setHover(cell)}
                  title={`${cell.rack}: ${cell.pct}%`} aria-label={`${cell.rack} ${cell.pct}%`}
                  className={`flex h-8 flex-1 items-center justify-center rounded-md text-[9px] font-black transition-transform hover:scale-110 ${HEAT[Math.min(4, Math.floor(cell.pct / 20))]} ${counted.includes(cell.rack) ? 'ring-2 ring-amber-400' : ''}`}>
                  {s + 1}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-end gap-1 text-[10px] font-bold text-slate-500">
        0% {HEAT.map((c) => <span key={c} className={`h-3 w-5 rounded ${c}`} />)} 100%
        <span className="mr-3 flex items-center gap-1"><span className="h-3 w-3 rounded ring-2 ring-amber-400" /> جُرد الآن</span>
      </div>
    </Card>
  );
}

function DailyBars({ today }) {
  const [hover, setHover] = useState(null);
  const values = [32, 40, 38, 41, 0, 36, 44, 39, 40, 42, 0, 37, 43, 34 + today];
  const max = Math.max(...values, 40);
  const shown = hover ?? values.length - 1;
  const label = shown === values.length - 1 ? 'اليوم' : `قبل ${values.length - 1 - shown} يوم`;
  return (
    <Card title="المنتجات المجرودة، آخر 14 يومًا" extra={<span className="text-[11px] font-bold text-slate-500">{label}: <b className="text-slate-900">{values[shown]}</b></span>}>
      <div dir="ltr" className="relative flex h-28 items-end gap-0.5" onMouseLeave={() => setHover(null)}>
        <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-slate-300" style={{ bottom: `${(40 / max) * 100}%` }}>
          <span className="absolute -top-4 left-0 text-[9px] font-bold text-slate-400">المطلوب 40</span>
        </div>
        {values.map((v, i) => (
          <div key={i} className="flex h-full flex-1 items-end justify-center" onMouseEnter={() => setHover(i)}>
            <div className={`w-full max-w-[18px] rounded-t transition-all duration-500 ${i === shown ? 'bg-emerald-800' : 'bg-emerald-500'}`}
              style={{ height: `${(v / max) * 100}%` }} />
          </div>
        ))}
      </div>
    </Card>
  );
}

function ReviewCard({ item, onDecide }) {
  const diff = item.actual - item.system;
  const left = item.expiry ? daysLeft(item.expiry) : null;
  return (
    <li className={`animate-slide rounded-2xl border p-3 ${item.status === 'pending' ? 'border-stone-200' : 'border-transparent bg-stone-50 opacity-70'}`}>
      <div className="flex items-center gap-3">
        <span className="text-2xl">{item.emoji}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-extrabold">{item.name}</p>
          <p className="text-[11px] text-slate-500">{item.who} · {item.time} · رف {item.rack}</p>
        </div>
        <span dir="ltr" className={`rounded-full px-2.5 py-1 text-sm font-black ${diff < 0 ? 'bg-rose-100 text-rose-800' : diff > 0 ? 'bg-sky-100 text-sky-800' : 'bg-emerald-100 text-emerald-800'}`}>
          {diff > 0 ? `+${diff}` : diff === 0 ? '✓ 0' : diff}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-bold">
        <span className="rounded-lg bg-stone-100 px-2 py-1">قيود {item.system} ← الفعلي {item.actual}</span>
        <span className="rounded-lg bg-stone-100 px-2 py-1">{conditionLabel[item.condition]}</span>
        <span className={`flex items-center gap-1 rounded-lg px-2 py-1 ${left !== null && left <= 90 ? 'bg-amber-100 text-amber-900' : 'bg-stone-100'}`}>
          {left !== null && left <= 90 && <AlertTriangle className="h-3 w-3" />}
          {left === null ? 'بدون تاريخ' : `ينتهي بعد ${left} يوم`}
        </span>
        <span className="flex-1" />
        {item.status === 'pending' ? (
          <>
            <button type="button" onClick={() => onDecide(item.key, 'approved')} className="flex items-center gap-1 rounded-xl bg-emerald-800 px-3 py-1.5 font-black text-white active:scale-95">
              <Send className="h-3 w-3" /> اعتماد وإرسال لقيود
            </button>
            <button type="button" onClick={() => onDecide(item.key, 'rejected')} aria-label="رفض وإعادة الجرد" className="rounded-xl border border-rose-300 p-1.5 text-rose-700">
              <X className="h-3.5 w-3.5" />
            </button>
          </>
        ) : (
          <span className="font-black">{item.status === 'approved' ? '✓ اعتُمد (محاكاة)' : '↺ رُفض، يعاد جرده'}</span>
        )}
      </div>
    </li>
  );
}

function Admin({ done, reviews, onDecide, onAlert }) {
  const [tab, setTab] = useState('pending');
  const [quota, setQuota] = useState(40);
  const [message, setMessage] = useState('');
  const counted = 480 + done.length;
  const days = Math.ceil((1200 - counted) / quota);
  const pending = reviews.filter((r) => r.status === 'pending');
  const expiring = reviews.filter((r) => r.expiry && daysLeft(r.expiry) <= 90).sort((a, b) => a.expiry.localeCompare(b.expiry));
  const list = tab === 'pending' ? pending : tab === 'expiry' ? expiring : reviews;

  return (
    <div className="space-y-4">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-l from-emerald-950 to-emerald-800 p-5 text-white">
        <div className="flex flex-wrap items-center gap-5">
          <Ring value={counted} total={1200} size={128} stroke={13} track="#ffffff22" color="#bef264">
            <span className="text-2xl font-black">{Math.round(counted / 12)}%</span>
            <span dir="ltr" className="text-[10px] text-emerald-200">{counted} / 1,200</span>
          </Ring>
          <div className="min-w-[180px] flex-1">
            <p className="text-xs font-bold text-emerald-300">الدورة الثانية</p>
            <p className="text-lg font-black">تكتمل خلال {days} يوم عمل</p>
            <p className="text-xs text-emerald-100">بحصة فريق {quota} منتج يوميًا</p>
            <input type="range" min="20" max="80" step="5" value={quota} onChange={(e) => setQuota(Number(e.target.value))}
              aria-label="حصة الفريق اليومية" className="mt-2 w-full accent-lime-300" />
          </div>
          <dl className="grid grid-cols-2 gap-2 text-center">
            {[['بانتظارك', pending.length], ['قرب الانتهاء', expiring.length], ['فروقات', reviews.filter((r) => r.actual !== r.system).length], ['اليوم', `${done.length}/6`]].map(([label, value]) => (
              <div key={label} className="rounded-2xl bg-white/10 px-4 py-2">
                <dd dir="ltr" className="text-xl font-black">{value}</dd>
                <dt className="text-[10px] font-bold text-emerald-200">{label}</dt>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <RackMap done={done} />
        <DailyBars today={done.length} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2" title="المراجعة والاعتماد" extra={
          <div className="flex gap-1 rounded-xl bg-stone-100 p-1">
            {[['pending', 'المعلّقة'], ['expiry', 'الصلاحية'], ['all', 'الكل']].map(([id, label]) => (
              <button key={id} type="button" onClick={() => setTab(id)} className={`rounded-lg px-2.5 py-1 text-[11px] font-black ${tab === id ? 'bg-white shadow' : 'text-slate-500'}`}>{label}</button>
            ))}
          </div>}>
          {list.length ? (
            <ul className="space-y-2">{list.map((r) => <ReviewCard key={r.key} item={r} onDecide={onDecide} />)}</ul>
          ) : (
            <p className="py-8 text-center text-sm font-bold text-slate-400">لا يوجد ما ينتظرك 🎉</p>
          )}
        </Card>

        <div className="space-y-4">
          <Card title="إشعار إلزامي فوري">
            <div className="mb-2 flex flex-wrap gap-1.5">
              {['أنهوا الجرد قبل 2 ظهرًا', 'ابدؤوا بأرفف A', 'تحققوا من التواريخ'].map((t) => (
                <button key={t} type="button" onClick={() => setMessage(t)} className="rounded-full bg-stone-100 px-2.5 py-1 text-[11px] font-bold">{t}</button>
              ))}
            </div>
            <textarea rows="2" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="اكتب رسالتك…" aria-label="نص الإشعار"
              className="w-full rounded-xl border border-stone-200 p-2 text-xs" />
            <button type="button" disabled={!message.trim()} onClick={() => { onAlert(message.trim()); setMessage(''); }}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 py-2 text-xs font-black disabled:opacity-40">
              <BellRing className="h-4 w-4" /> إرسال للجهاز
            </button>
          </Card>
          <Card title="ربط قيود" extra={<Settings2 className="h-4 w-4 text-slate-400" />}>
            <p className="text-xs font-bold text-slate-500">غير متصل في هذه المعاينة. يُدخل المفتاح من إعدادات النسخة الحقيقية.</p>
          </Card>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ app */

const VIEWS = [['split', 'الاثنان', LayoutGrid], ['device', 'جهاز الموظف', Smartphone], ['admin', 'المدير', Monitor]];

export default function App() {
  const [view, setView] = useState('split');
  const [done, setDone] = useState([]);
  const [reviews, setReviews] = useState(SEED_REVIEWS);
  const [alert, setAlert] = useState('لديك 6 منتجات للجرد اليوم. بالتوفيق!');
  const [run, setRun] = useState(0);

  const save = (product, result) => {
    setDone((d) => [...d, product.id]);
    setReviews((r) => [{ key: `${product.id}-${Date.now()}`, name: product.name, emoji: product.emoji, rack: product.rack,
      who: 'أحمد', system: SYSTEM_QTY[product.id], time: now(), status: 'pending', ...result }, ...r]);
  };
  const decide = (key, status) => {
    setReviews((r) => r.map((x) => (x.key === key ? { ...x, status } : x)));
    const id = key.split('-')[0];
    if (status === 'rejected') setDone((d) => d.filter((x) => x !== id));
  };
  const reset = () => { setDone([]); setReviews(SEED_REVIEWS); setAlert('لديك 6 منتجات للجرد اليوم. بالتوفيق!'); setRun(run + 1); };

  return (
    <div className="min-h-screen bg-[#f6f5f0] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-[#f6f5f0]/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-900 text-lime-300"><ScanBarcode /></span>
            <div>
              <h1 className="text-base font-black">رَفّ · الجرد الدوري</h1>
              <p className="text-[11px] font-bold text-slate-500">معاينة تصميم ببيانات تجريبية</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <nav className="flex gap-1 rounded-2xl bg-white p-1 shadow-sm">
              {VIEWS.map(([id, label, Icon]) => (
                <button key={id} type="button" onClick={() => setView(id)} aria-pressed={view === id}
                  className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-black ${view === id ? 'bg-emerald-900 text-white' : 'text-slate-500'}`}>
                  <Icon className="h-4 w-4" />{label}
                </button>
              ))}
            </nav>
            <button type="button" onClick={reset} aria-label="إعادة التجربة" title="إعادة التجربة" className="rounded-xl bg-white p-2 shadow-sm">
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className={`mx-auto grid max-w-[1500px] items-start gap-5 p-4 ${view === 'split' ? 'xl:grid-cols-[400px_1fr]' : ''}`}>
        <div className={view === 'admin' ? 'hidden' : ''}>
          <Device key={run} done={done} streak={done.length === PRODUCTS.length ? 6 : 5} alert={alert} onAck={() => setAlert(null)} onSave={save} />
          <p className="mt-2 flex items-center justify-center gap-1 text-[11px] font-bold text-slate-500">
            <MapPin className="h-3 w-3" /> الأزرار الصفراء الجانبية تحاكي زر المسح <TimerReset className="h-3 w-3" />
          </p>
        </div>
        <div className={`min-w-0 ${view === 'device' ? 'hidden' : ''}`}>
          <Admin done={done} reviews={reviews} onDecide={decide} onAlert={setAlert} />
        </div>
      </main>
    </div>
  );
}
