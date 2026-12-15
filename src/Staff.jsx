import {
  ArrowRight, BellRing, CalendarClock, Check, Delete, Keyboard, Lock, Minus, PackageX,
  Plus, ScanBarcode, ShieldCheck, Sparkles, ThermometerSun,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { beep, q, supabase, useLive } from './lib';
import { SignOut } from './ui';

const CONDITIONS = [
  ['good', 'سليم', ShieldCheck], ['near_expiry', 'قارب الانتهاء', CalendarClock],
  ['damaged', 'تالف', PackageX], ['bad_storage', 'سوء تخزين', ThermometerSun],
];
const MAX_QTY = 99999;
const DRAFT_KEY = 'count_draft';
const EMOJI = [['جوز الهند', '🥥'], ['زيت', '🫒'], ['عسل', '🍯'], ['شوفان', '🌾'], ['قهوة', '☕'], ['تمر', '🌴'],
  ['لوز', '🥜'], ['زبدة', '🥜'], ['دبس', '🫙'], ['بذور', '🌱'], ['لبن', '🥛']];
const emojiFor = (name = '') => EMOJI.find(([word]) => name.includes(word))?.[1] ?? '📦';
const greeting = () => (new Date().getHours() < 12 ? 'صباح الخير' : 'مساء الخير');
const MESSAGES = [
  [/fetch|network|load failed|timeout|connection/i, 'لا يوجد اتصال بالإنترنت. جرْدك محفوظ على الجهاز، اضغط حفظ مرة أخرى عند عودة الاتصال'],
  [/not allowed|42501/i, 'تم إيقاف حسابك. جرْدك محفوظ على الجهاز، تواصل مع المدير'],
  [/task not found|P0002/i, 'هذه المهمة لم تعد متاحة لك. ارجع للقائمة'],
  [/jwt|expired|not authenticated/i, 'انتهت الجلسة. سجّل الخروج ثم ادخل من جديد'],
];
const friendly = (message = '') => MESSAGES.find(([pattern]) => pattern.test(message))?.[1] ?? message;

function Ring({ value, total, size = 84, stroke = 9 }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#ffffff1a" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#bef264" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - (total ? value / total : 0))} className="transition-all duration-700" />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span dir="ltr" className="text-xl font-black text-white">{value}/{total}</span>
      </div>
    </div>
  );
}

// DataWedge types the barcode as keystrokes + Enter. Listening on the window means a scan is
// caught whichever control has focus, and the Enter can never press a focused button.
function useScanner(onScan) {
  const handler = useRef(onScan);
  handler.current = onScan;
  useEffect(() => {
    let buffer = '';
    let last = 0;
    const onKey = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      const at = Date.now();
      if (at - last > 300) buffer = '';
      last = at;
      if (e.key === 'Enter' || e.key === 'Tab') {
        const code = buffer.trim();
        buffer = '';
        if (code.length < 3) return;
        e.preventDefault();
        e.stopPropagation();
        document.activeElement?.blur?.();
        handler.current(code);
      } else if (e.key.length === 1) {
        buffer += e.key;
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
}

function CountScreen({ session, set, busy, error, onSave, onBack }) {
  const { task, qty, typed, expiry, condition, touched } = session;
  const shown = typed ?? String(qty);
  const ready = (qty > 0 || touched) && expiry !== null && typed === null;
  const bump = (n) => set({ qty: Math.min(MAX_QTY, Math.max(0, qty + n)), touched: true });
  const press = (k) => {
    const base = k === 'del' ? (typed ?? '').slice(0, -1) : k === 'clr' ? '' : (typed ?? '') + k;
    set({ typed: base.replace(/^0+(?=\d)/, '').slice(0, 5), touched: true });
  };
  const commit = () => set({ qty: Number(typed || 0), typed: null });
  const label = busy ? 'جارٍ الحفظ…' : typed !== null ? 'اضغط تم لتثبيت الرقم'
    : qty === 0 && !touched ? 'امسح الباركود أو أدخل الكمية' : expiry === null ? 'حدّد تاريخ الانتهاء' : 'حفظ والانتقال للتالي';

  return (
    <div className="animate-slide space-y-3">
      <div className="flex items-center justify-between">
        <button type="button" onClick={onBack} className="flex items-center gap-1 p-1 text-sm font-bold text-emerald-200">
          <ArrowRight className="h-5 w-5" /> رجوع
        </button>
        <span className="flex items-center gap-1 rounded-full bg-amber-300/15 px-3 py-1 text-xs font-bold text-amber-200">
          <Lock className="h-3.5 w-3.5" /> جرد أعمى
        </span>
      </div>

      <div className="flex items-center gap-3 rounded-2xl bg-white/10 p-3">
        <span className="text-3xl">{emojiFor(task.name)}</span>
        <div className="min-w-0">
          <h2 className="text-base font-extrabold text-white">{task.name}</h2>
          <p className="text-xs text-emerald-200">رف {task.location_rack || '—'} · {task.sku}{session.manual ? '' : ' · تمت المطابقة ✓'}</p>
        </div>
      </div>

      <div className="rounded-2xl bg-white p-3">
        <p className="text-center text-xs font-bold text-slate-500">كم حبة على الرف؟ <span className="text-emerald-700">كل مسحة تضيف واحدة</span></p>
        <div dir="ltr" className="flex items-center justify-between gap-2">
          <button type="button" aria-label="إنقاص واحد" onClick={() => bump(-1)}
            className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-900 active:bg-rose-200"><Minus /></button>
          <button type="button" aria-label="تعديل الرقم" onClick={() => set(typed === null ? { typed: '' } : { typed: null })}
            className={`h-16 flex-1 text-center text-6xl font-black tabular-nums ${typed !== null ? 'text-emerald-700' : 'text-slate-900'}`}>
            {shown || '0'}
          </button>
          <button type="button" aria-label="زيادة واحد" onClick={() => bump(1)}
            className="flex h-14 w-14 items-center justify-center rounded-2xl bg-lime-300 text-slate-900 active:bg-lime-400"><Plus /></button>
        </div>
        {typed !== null ? (
          <div dir="ltr" className="mt-2 grid grid-cols-3 gap-1.5">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clr', '0', 'del'].map((k) => (
              <button key={k} type="button" onClick={() => press(k)} aria-label={k === 'del' ? 'حذف' : k === 'clr' ? 'مسح' : k}
                className="flex h-12 items-center justify-center rounded-xl bg-slate-100 text-xl font-black text-slate-900 active:bg-lime-300">
                {k === 'del' ? <Delete className="h-5 w-5" /> : k === 'clr' ? 'C' : k}
              </button>
            ))}
            <button type="button" onClick={commit} className="col-span-3 rounded-xl bg-emerald-800 py-3 text-lg font-black text-white">تم</button>
          </div>
        ) : <p className="mt-1 text-center text-[11px] text-slate-400">اضغط الرقم لكتابة كمية كبيرة</p>}
      </div>

      <div className="rounded-2xl bg-white p-3">
        <p className="mb-2 text-sm font-extrabold text-slate-700">تاريخ الانتهاء <span className="text-rose-600">*</span></p>
        <input type="date" value={expiry || ''} aria-label="تاريخ الانتهاء"
          onChange={(e) => { set({ expiry: e.target.value || null }); e.target.blur(); }}
          className="w-full rounded-xl border-2 border-slate-200 px-3 py-2 text-base font-bold text-slate-900" />
        <button type="button" onClick={() => set({ expiry: '' })}
          className={`mt-2 w-full rounded-xl py-2 text-sm font-bold ${expiry === '' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}>
          لا يوجد تاريخ على العبوة
        </button>
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        {CONDITIONS.map(([id, text, Icon]) => (
          <button key={id} type="button" onClick={() => set({ condition: id })} aria-pressed={condition === id}
            className={`flex flex-col items-center gap-1 rounded-xl p-2 text-[11px] font-bold ${condition === id ? 'bg-lime-300 text-slate-900' : 'bg-white/10 text-emerald-100'}`}>
            <Icon className="h-5 w-5" />{text}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="rounded-xl bg-rose-500/20 p-3 text-sm font-bold text-rose-100">{error}</p>}
      <button type="button" disabled={!ready || busy} onClick={onSave}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-lime-300 py-4 text-base font-black text-slate-900 disabled:bg-white/10 disabled:text-white/40">
        <Check className="h-5 w-5" /> {label}
      </button>
    </div>
  );
}

export default function Staff({ profile }) {
  const tasks = useLive(() => q(supabase.rpc('get_my_tasks')), ['daily_tasks']);
  const alerts = useLive(() => q(supabase.from('notifications').select('id, title, message')
    .eq('user_id', profile.id).eq('is_read', false).eq('is_mandatory', true)
    .order('created_at')), ['notifications']);
  const [session, setSession] = useState(null);
  const [message, setMessage] = useState(null); // { ok, text }
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [flash, setFlash] = useState(null);
  const [typing, setTyping] = useState('');
  const alert = alerts.data?.[0];

  const list = tasks.data ?? [];
  const byRack = (a, b) => (a.location_rack || '~').localeCompare(b.location_rack || '~', 'en', { numeric: true });
  const pending = list.filter((t) => t.status === 'pending').sort(byRack);
  const done = list.length - pending.length;
  const next = pending[0];

  useEffect(() => { if (alert?.id) beep(); }, [alert?.id]);
  useEffect(() => { if (!message) return undefined; const t = setTimeout(() => setMessage(null), 4000); return () => clearTimeout(t); }, [message]);
  useEffect(() => { if (!flash) return undefined; const t = setTimeout(() => setFlash(null), 1100); return () => clearTimeout(t); }, [flash]);

  // A half-finished count survives an app restart or a crash.
  useEffect(() => {
    if (session) {
      const { task, qty, expiry, condition, manual, touched } = session;
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ id: task.task_id, qty, expiry, condition, manual, touched }));
    }
  }, [session]);
  useEffect(() => {
    if (session || !tasks.data) return;
    try {
      const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      const task = draft && pending.find((t) => t.task_id === draft.id);
      if (task) setSession({ task, typed: null, ...draft });
      else if (draft) localStorage.removeItem(DRAFT_KEY);
    } catch { localStorage.removeItem(DRAFT_KEY); }
  }, [tasks.data]);

  const patch = (changes) => setSession((s) => (s ? { ...s, ...changes } : s));
  const close = () => { localStorage.removeItem(DRAFT_KEY); setSession(null); setSaveError(''); };
  const open = (task, manual, qty = 0) => {
    setMessage(null);
    setSaveError('');
    setSession({ task, manual, qty, typed: null, expiry: null, condition: 'good', touched: qty > 0 });
  };

  const onScan = (code) => {
    if (alert || busy || flash) return;
    const match = (t) => t.barcode === code || t.sku === code;
    if (session) {
      if (!match(session.task)) {
        beep(false);
        return setSaveError('هذا باركود منتج آخر. احفظ المنتج الحالي أو ارجع ثم امسح');
      }
      beep();
      setSaveError('');
      return setSession((s) => ({ ...s, qty: Math.min(MAX_QTY, (s.typed === null ? s.qty : Number(s.typed || 0)) + 1), typed: null, touched: true }));
    }
    const task = pending.find(match);
    if (task) { beep(); return open(task, false, 1); }
    beep(false);
    setMessage({ ok: false, text: list.some(match) ? 'تم جرد هذا المنتج' : `الباركود ${code} ليس ضمن مهامك اليوم` });
  };
  useScanner(onScan);

  const save = async () => {
    if (busy) return;
    const { task, qty, expiry, condition, manual } = session;
    setBusy(true);
    setSaveError('');
    try {
      if (expiry && new Date(expiry) < new Date(Date.now() - 86_400_000) && condition === 'good') {
        throw new Error('تاريخ الانتهاء مضى. غيّر الحالة إلى "قارب الانتهاء" أو "تالف" أو صحّح التاريخ');
      }
      await q(supabase.rpc('submit_count', {
        p_task_id: task.task_id, p_actual_qty: qty, p_expiry: expiry || null, p_production: null,
        p_condition: condition, p_notes: manual ? '[اختيار يدوي بدون مسح]' : null,
      }));
      beep();
      localStorage.removeItem(DRAFT_KEY);
      setSession(null);
      setFlash(task);
      tasks.reload();
    } catch (e) {
      beep(false);
      setSaveError(friendly(e.message));
    } finally {
      setBusy(false);
    }
  };

  const acknowledge = async () => {
    await supabase.rpc('mark_notification_read', { p_id: alert.id });
    alerts.reload();
  };
  const typedScan = (e) => {
    e.preventDefault();
    if (typing.trim()) onScan(typing.trim());
    setTyping('');
  };

  return (
    <div className="mx-auto min-h-screen max-w-xl bg-gradient-to-b from-emerald-950 to-slate-950 text-white">
      <div className="safe-top safe-bottom space-y-4 px-4">
        {session ? (
          <CountScreen session={session} set={patch} busy={busy} error={saveError} onSave={save} onBack={close} />
        ) : (
          <>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-emerald-300">{greeting()}</p>
                <p className="text-lg font-black">{profile.full_name || 'موظف الجرد'} 👋</p>
              </div>
              <div className="flex items-center gap-1">
                <Ring value={done} total={list.length} />
                <SignOut />
              </div>
            </div>

            {(tasks.error || alerts.error) && (
              <p role="alert" className="rounded-xl bg-rose-500/20 p-3 text-sm font-bold text-rose-100">{friendly(tasks.error || alerts.error)}</p>
            )}
            {message && (
              <p role="status" className={`animate-slide rounded-xl p-3 text-sm font-bold ${message.ok ? 'bg-lime-300/20 text-lime-100' : 'animate-shake bg-rose-500/20 text-rose-100'}`}>{message.text}</p>
            )}

            {list.length > 0 && (
              <div className="flex items-center gap-1" aria-label="مسار الأرفف">
                {list.slice().sort(byRack).map((t) => (
                  <div key={t.task_id} className="min-w-0 flex-1 text-center">
                    <div className={`h-1.5 rounded-full ${t.status !== 'pending' ? 'bg-lime-300' : t === next ? 'animate-pulse bg-amber-300' : 'bg-white/15'}`} />
                    <span className="text-[9px] font-bold text-emerald-200/70">{t.location_rack}</span>
                  </div>
                ))}
              </div>
            )}

            {next ? (
              <>
                <div className="rounded-3xl bg-white p-4 text-slate-900">
                  <p className="text-xs font-bold text-slate-500">وجهتك التالية</p>
                  <div className="flex items-center justify-between gap-2">
                    <p dir="ltr" className="text-4xl font-black text-emerald-900">{next.location_rack || '—'}</p>
                    <span className="text-4xl">{emojiFor(next.name)}</span>
                  </div>
                  <p className="text-base font-extrabold">{next.name}</p>
                </div>

                <div className="flex h-24 w-full flex-col items-center justify-center gap-1 rounded-3xl border-2 border-dashed border-lime-300/60 text-lime-200">
                  <ScanBarcode className="h-8 w-8" />
                  <span className="text-sm font-black">امسح باركود المنتج</span>
                </div>

                <form onSubmit={typedScan} className="flex gap-2">
                  <input value={typing} onChange={(e) => setTyping(e.target.value)} dir="ltr" inputMode="numeric"
                    placeholder="أو اكتب الباركود" aria-label="الباركود" autoComplete="off"
                    className="min-w-0 flex-1 rounded-xl bg-white/10 px-3 py-3 text-center text-white placeholder:text-emerald-200/40 focus:outline-none focus:ring-2 focus:ring-lime-300" />
                  <button className="rounded-xl bg-white/10 px-4" aria-label="فتح بالباركود المكتوب"><Keyboard /></button>
                </form>

                <ul className="space-y-1.5 pb-4">
                  {pending.slice(1).map((t) => (
                    <li key={t.task_id}>
                      <button type="button" onClick={() => open(t, true)}
                        className="flex w-full items-center gap-3 rounded-2xl bg-white/5 px-3 py-3 text-start active:bg-white/10">
                        <span className="text-xl">{emojiFor(t.name)}</span>
                        <span className="flex-1 text-sm font-bold text-emerald-50">{t.name}</span>
                        <span dir="ltr" className="rounded-md bg-white/10 px-2 py-0.5 text-xs font-black text-lime-200">{t.location_rack}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : tasks.data && list.length > 0 ? (
              <div className="animate-pop rounded-3xl bg-lime-300 p-8 text-center text-slate-900">
                <Sparkles className="mx-auto h-14 w-14" />
                <p className="mt-2 text-2xl font-black">أنهيت مهام اليوم!</p>
                <p className="text-sm font-bold">عمل ممتاز</p>
              </div>
            ) : tasks.data && (
              <p className="rounded-3xl bg-white/10 p-8 text-center text-lg font-bold">لا توجد مهام حالياً</p>
            )}
          </>
        )}
      </div>

      {flash && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-emerald-950/90">
          <div className="animate-pop text-center">
            <span className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-lime-300">
              <Check className="h-14 w-14 text-emerald-950" strokeWidth={4} />
            </span>
            <p className="mt-3 px-6 text-base font-black">تم حفظ {flash.name}</p>
          </div>
        </div>
      )}

      {alert && (
        <div role="alertdialog" aria-modal="true" className="fixed inset-0 z-40 flex items-end bg-black/70 p-3">
          <div className="animate-slide w-full space-y-3 rounded-3xl bg-white p-5 text-center text-slate-900">
            <BellRing className="animate-ring mx-auto h-12 w-12 text-amber-500" />
            <p className="text-lg font-black">{alert.title || 'تنبيه إلزامي من المدير'}</p>
            <p className="text-base text-slate-600">{alert.message}</p>
            <button type="button" onClick={acknowledge} className="w-full rounded-2xl bg-slate-900 py-4 text-base font-black text-white">تم الاطلاع</button>
          </div>
        </div>
      )}
    </div>
  );
}
