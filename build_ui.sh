#!/usr/bin/env bash
# Writes the UI, builds it and produces a signed release APK in ./release.
#   ./build_ui.sh                      write UI + web build + APK (if JDK 21 and Android SDK exist)
#   INSTALL_TOOLCHAIN=1 ./build_ui.sh  also download JDK 21 + Android SDK into ~/.zebra-toolchain
# Existing source files are kept; FORCE=1 regenerates them.
set -euo pipefail
cd "$(dirname "$0")"
[[ -d node_modules && -d android ]] || { echo "Run ./setup.sh first"; exit 1; }

emit() { # emit <path>  (content on stdin); the setup.sh placeholder counts as missing
  if [[ -f "$1" && "${FORCE:-0}" != 1 ]] && ! grep -q 'p-6 text-center text-xl' "$1"; then
    cat >/dev/null; echo "keep  $1"; return
  fi
  cat > "$1"; echo "write $1"
}

emit src/index.css <<'EOF'
@tailwind base;
@tailwind components;
@tailwind utilities;

@layer base {
  body { @apply bg-slate-100 text-slate-900; -webkit-tap-highlight-color: transparent; }
}
@layer components {
  .card { @apply rounded-xl border-2 border-slate-300 bg-white p-4; }
  .field { @apply w-full rounded-lg border-2 border-slate-400 bg-white px-3 py-3 text-lg focus:border-blue-700 focus:outline-none; }
  .btn { @apply inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-3 text-lg font-bold text-white active:bg-blue-900 disabled:opacity-50; }
  .btn-light { @apply border-2 border-slate-400 bg-white text-slate-900 active:bg-slate-200; }
  .btn-danger { @apply bg-red-700 active:bg-red-900; }
  .label { @apply mb-1 block font-bold; }
  .safe-top { padding-top: calc(0.75rem + var(--safe-area-inset-top, env(safe-area-inset-top, 0px))); }
  .safe-bottom { padding-bottom: calc(1rem + var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))); }
}
EOF

emit src/lib.js <<'EOF'
import { createClient } from '@supabase/supabase-js';
import { useCallback, useEffect, useRef, useState } from 'react';

// Values baked in at build time win; otherwise the first-run screen stores them on the device.
const env = import.meta.env;
export const config = {
  url: env.VITE_SUPABASE_URL || localStorage.getItem('sb_url'),
  key: env.VITE_SUPABASE_ANON_KEY || localStorage.getItem('sb_key'),
};
export const supabase = config.url && config.key ? createClient(config.url, config.key) : null;

export const isSecretKey = (key) => {
  if (key.startsWith('sb_secret_')) return true;
  try { return JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role'; }
  catch { return false; }
};

export async function q(request) {
  const { data, error } = await request;
  if (error) throw new Error(error.message);
  return data;
}

export async function callFunction(name, body = {}) {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (!error) return data;
  const detail = await error.context?.json?.().catch(() => null);
  throw new Error(detail?.error || error.message);
}

export const formatDate = (value, time = false) => (value
  ? new Date(value).toLocaleString('ar-SA-u-ca-gregory-nu-latn',
      time ? { dateStyle: 'short', timeStyle: 'short' } : { dateStyle: 'medium' })
  : '—');

let audio;
export function beep(ok = true) {
  audio ??= new AudioContext();
  audio.resume();
  (ok ? [[1400, 0]] : [[300, 0], [300, 0.22]]).forEach(([frequency, at]) => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'square';
    osc.frequency.value = frequency;
    gain.gain.value = 0.25;
    osc.connect(gain).connect(audio.destination);
    osc.start(audio.currentTime + at);
    osc.stop(audio.currentTime + at + 0.16);
  });
}

// Loads data, reloads on demand, on app resume, every minute and on realtime changes.
export function useLive(load, tables = [], deps = []) {
  const [state, setState] = useState({ data: null, error: '' });
  const loader = useRef(load);
  loader.current = load;
  const latest = useRef(0);
  const reload = useCallback(async () => {
    const run = ++latest.current;
    try {
      const data = await loader.current();
      if (run === latest.current) setState({ data, error: '' });
    } catch (e) {
      if (run === latest.current) setState((s) => ({ ...s, error: e.message }));
    }
  }, []);

  useEffect(() => {
    reload();
    const channel = tables.length ? supabase.channel(`live-${Math.random().toString(36).slice(2)}`) : null;
    tables.forEach((table) => channel.on('postgres_changes', { event: '*', schema: 'public', table }, reload));
    channel?.subscribe();
    const timer = setInterval(reload, 60_000);
    const onVisible = () => document.visibilityState === 'visible' && reload();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      if (channel) supabase.removeChannel(channel);
    };
  }, deps);

  return { ...state, reload };
}

export function useAction() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const run = async (action) => {
    setBusy(true);
    setMessage(null);
    try {
      const text = await action();
      if (text) setMessage({ ok: true, text });
      return true;
    } catch (e) {
      setMessage({ ok: false, text: e.message });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, message, run, setMessage };
}
EOF

emit src/ui.jsx <<'EOF'
import { LogOut } from 'lucide-react';
import { supabase } from './lib';

export const Notice = ({ message }) => message && (
  <p role="status" className={`rounded-lg border-2 p-3 font-bold ${message.ok
    ? 'border-green-700 bg-green-100 text-green-900' : 'border-red-700 bg-red-100 text-red-900'}`}>
    {message.text}
  </p>
);

export const ErrorLine = ({ error }) => (error ? <Notice message={{ ok: false, text: error }} /> : null);

export const Progress = ({ value, total }) => (
  <div className="h-3 overflow-hidden rounded-full bg-slate-300">
    <div className="h-full bg-green-600 transition-all" style={{ width: `${total ? (100 * value) / total : 0}%` }} />
  </div>
);

export const SignOut = () => (
  <button type="button" className="p-2" aria-label="تسجيل الخروج" onClick={() => supabase.auth.signOut()}>
    <LogOut />
  </button>
);
EOF

emit src/Login.jsx <<'EOF'
import { ScanBarcode } from 'lucide-react';
import { useState } from 'react';
import { isSecretKey, supabase, useAction } from './lib';
import { Notice } from './ui';

const Shell = ({ title, onSubmit, children }) => (
  <main className="flex min-h-screen items-center justify-center p-4">
    <form className="card w-full max-w-sm space-y-4" onSubmit={onSubmit}>
      <ScanBarcode className="mx-auto h-16 w-16 text-blue-700" />
      <h1 className="text-center text-2xl font-bold">{title}</h1>
      {children}
    </form>
  </main>
);

export function Setup() {
  const { message, run } = useAction();
  const save = (event) => {
    event.preventDefault();
    const { url, key } = Object.fromEntries(new FormData(event.target));
    run(async () => {
      if (!/^https:\/\/.+/.test(url.trim())) throw new Error('الرابط يجب أن يبدأ بـ https://');
      if (isSecretKey(key.trim())) throw new Error('هذا مفتاح سري. استخدم مفتاح anon العام فقط');
      localStorage.setItem('sb_url', url.trim().replace(/\/+$/, ''));
      localStorage.setItem('sb_key', key.trim());
      location.reload();
    });
  };
  return (
    <Shell title="إعداد الاتصال" onSubmit={save}>
      <label className="block"><span className="label">رابط Supabase</span>
        <input name="url" className="field" dir="ltr" required /></label>
      <label className="block"><span className="label">مفتاح anon العام</span>
        <input name="key" className="field" dir="ltr" required /></label>
      <Notice message={message} />
      <button className="btn w-full">حفظ</button>
    </Shell>
  );
}

export function Login() {
  const [form, setForm] = useState({ email: '', password: '' });
  const { busy, message, run } = useAction();
  const field = (name) => ({
    className: 'field', dir: 'ltr', required: true, value: form[name],
    onChange: (e) => setForm({ ...form, [name]: e.target.value }),
  });
  const submit = (event) => {
    event.preventDefault();
    run(async () => {
      const { error } = await supabase.auth.signInWithPassword(form);
      if (error) throw new Error(error.status === 400 ? 'البريد أو كلمة المرور غير صحيحة' : 'تعذّر الاتصال بالخادم');
    });
  };
  return (
    <Shell title="الجرد الدوري" onSubmit={submit}>
      <label className="block"><span className="label">البريد الإلكتروني</span>
        <input type="email" autoComplete="username" {...field('email')} /></label>
      <label className="block"><span className="label">كلمة المرور</span>
        <input type="password" autoComplete="current-password" {...field('password')} /></label>
      <Notice message={message} />
      <button className="btn w-full" disabled={busy}>{busy ? 'جارٍ الدخول…' : 'دخول'}</button>
    </Shell>
  );
}
EOF

emit src/Staff.jsx <<'EOF'
import { BellRing, CheckCircle2, Keyboard, ScanBarcode } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { beep, q, supabase, useAction, useLive } from './lib';
import { ErrorLine, Notice, Progress, SignOut } from './ui';

const CONDITIONS = [['good', 'سليم'], ['damaged', 'تالف'], ['near_expiry', 'قارب الانتهاء'], ['bad_storage', 'تخزين سيئ']];
const EMPTY = { qty: '', expiry: '', production: '', condition: 'good', notes: '' };

function CountForm({ task, manual, onDone, onCancel }) {
  const [form, setForm] = useState(EMPTY);
  const { busy, message, run, setMessage } = useAction();
  const set = (name) => (e) => setForm({ ...form, [name]: e.target.value });

  // A scan while this field is focused would type the barcode as a quantity.
  const setQty = (e) => {
    if (e.target.value.length > 6) {
      beep(false);
      setMessage({ ok: false, text: 'الرقم طويل جداً، يبدو أنه باركود' });
      return setForm({ ...form, qty: '' });
    }
    setMessage(null);
    setForm({ ...form, qty: e.target.value });
  };

  const submit = (event) => {
    event.preventDefault();
    run(async () => {
      if (form.expiry && form.production && form.expiry < form.production) {
        throw new Error('تاريخ الانتهاء قبل تاريخ الإنتاج');
      }
      await q(supabase.rpc('submit_count', {
        p_task_id: task.task_id, p_actual_qty: Number(form.qty), p_expiry: form.expiry || null,
        p_production: form.production || null, p_condition: form.condition,
        p_notes: [manual && '[اختيار يدوي بدون مسح]', form.notes].filter(Boolean).join(' '),
      }));
      beep();
      onDone(task);
    });
  };

  return (
    <form className="card space-y-4" onSubmit={submit}
      onKeyDown={(e) => e.key === 'Enter' && e.target.tagName === 'INPUT' && e.preventDefault()}>
      <div>
        <h2 className="text-xl font-bold">{task.name}</h2>
        <p className="text-slate-600">{[task.sku, task.location_rack, task.category].filter(Boolean).join(' · ')}</p>
      </div>
      <label className="block"><span className="label">الكمية الفعلية على الرف</span>
        <input className="field text-center text-3xl font-bold" type="number" inputMode="decimal"
          min="0" step="any" required autoFocus value={form.qty} onChange={setQty} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className="label">تاريخ الإنتاج</span>
          <input type="date" className="field" value={form.production} onChange={set('production')} /></label>
        <label className="block"><span className="label">تاريخ الانتهاء</span>
          <input type="date" className="field" value={form.expiry} onChange={set('expiry')} /></label>
      </div>
      <fieldset>
        <legend className="label">حالة التخزين</legend>
        <div className="grid grid-cols-2 gap-2">
          {CONDITIONS.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={form.condition === value}
              className={`btn ${form.condition === value ? '' : 'btn-light'}`}
              onClick={() => setForm({ ...form, condition: value })}>{label}</button>
          ))}
        </div>
      </fieldset>
      <label className="block"><span className="label">ملاحظات</span>
        <input className="field" maxLength={500} value={form.notes} onChange={set('notes')} /></label>
      <Notice message={message} />
      <div className="grid grid-cols-3 gap-2">
        <button className="btn col-span-2" disabled={busy || form.qty === ''}>{busy ? 'جارٍ الحفظ…' : 'حفظ الجرد'}</button>
        <button type="button" className="btn btn-light" onClick={onCancel}>إلغاء</button>
      </div>
    </form>
  );
}

function ScanBox({ onScan }) {
  const input = useRef(null);
  const [code, setCode] = useState('');
  const [typing, setTyping] = useState(false);
  const focus = () => input.current?.focus({ preventScroll: true });
  useEffect(focus, [typing]);

  const onKeyDown = (e) => {
    if (e.key !== 'Enter' && e.key !== 'Tab') return;
    e.preventDefault();
    if (code.trim()) onScan(code.trim());
    setCode('');
  };

  return (
    <div className="flex gap-2">
      <input ref={input} key={String(typing)} className="field border-blue-700 text-center" dir="ltr"
        aria-label="الباركود" placeholder="امسح الباركود" autoComplete="off" autoFocus
        inputMode={typing ? 'text' : 'none'} value={code} onKeyDown={onKeyDown}
        onChange={(e) => setCode(e.target.value)}
        onBlur={(e) => !e.relatedTarget && setTimeout(focus, 100)} />
      <button type="button" className={`btn ${typing ? '' : 'btn-light'}`} aria-label="كتابة يدوية"
        onClick={() => setTyping(!typing)}><Keyboard /></button>
    </div>
  );
}

export default function Staff({ profile }) {
  const tasks = useLive(() => q(supabase.rpc('get_my_tasks')), ['daily_tasks']);
  const alerts = useLive(() => q(supabase.from('notifications').select('id, title, message')
    .eq('user_id', profile.id).eq('is_read', false).eq('is_mandatory', true)
    .order('created_at')), ['notifications']);
  const [active, setActive] = useState(null);
  const [message, setMessage] = useState(null);
  const alert = alerts.data?.[0];

  useEffect(() => { if (alert?.id) beep(); }, [alert?.id]);

  const list = tasks.data ?? [];
  const pending = list.filter((t) => t.status === 'pending');
  const done = list.length - pending.length;

  const open = (task, manual) => { setMessage(null); setActive({ task, manual }); };
  const onScan = (code) => {
    const match = (t) => t.barcode === code || t.sku === code;
    const task = pending.find(match);
    if (task) { beep(); return open(task, false); }
    beep(false);
    setMessage({ ok: false, text: list.some(match) ? 'تم جرد هذا المنتج' : `الباركود ${code} ليس ضمن مهامك اليوم` });
  };
  const onDone = (task) => {
    setActive(null);
    setMessage({ ok: true, text: `تم حفظ: ${task.name}` });
    tasks.reload();
  };
  const acknowledge = async () => {
    await supabase.rpc('mark_notification_read', { p_id: alert.id });
    alerts.reload();
  };

  return (
    <div className="mx-auto max-w-xl">
      <header className="safe-top sticky top-0 z-10 space-y-2 bg-slate-900 px-4 pb-3 text-white">
        <div className="flex items-center justify-between">
          <p className="text-lg font-bold">المتبقي اليوم: {pending.length} من {list.length}</p>
          <div className="flex items-center gap-2">
            <span className="text-lg font-bold">{list.length ? Math.round((100 * done) / list.length) : 0}%</span>
            <SignOut />
          </div>
        </div>
        <Progress value={done} total={list.length} />
      </header>

      <main className="safe-bottom space-y-3 p-3">
        <ErrorLine error={tasks.error || alerts.error} />
        {active ? (
          <CountForm key={active.task.task_id} task={active.task} manual={active.manual}
            onDone={onDone} onCancel={() => setActive(null)} />
        ) : (
          <>
            {!alert && <ScanBox onScan={onScan} />}
            <Notice message={message} />
            {tasks.data && !list.length && <p className="card text-center text-lg">لا توجد مهام حالياً</p>}
            <ul className="space-y-2">
              {list.map((t) => (
                <li key={t.task_id}>
                  <button type="button" disabled={t.status !== 'pending'} onClick={() => open(t, true)}
                    className="card flex w-full items-center justify-between gap-3 text-start disabled:opacity-50">
                    <span>
                      <span className="block text-lg font-bold">{t.name}</span>
                      <span className="text-slate-600">{[t.location_rack, t.sku].filter(Boolean).join(' · ')}</span>
                    </span>
                    {t.status === 'pending' ? <ScanBarcode /> : <CheckCircle2 className="text-green-700" />}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </main>

      {alert && (
        <div role="alertdialog" aria-modal="true" className="fixed inset-0 z-20 flex items-center justify-center bg-black/80 p-4">
          <div className="card w-full max-w-sm space-y-4 border-amber-500 text-center">
            <BellRing className="mx-auto h-14 w-14 text-amber-600" />
            <h2 className="text-2xl font-bold">{alert.title}</h2>
            <p className="text-xl">{alert.message}</p>
            <button type="button" className="btn w-full" onClick={acknowledge}>تم الاطلاع</button>
          </div>
        </div>
      )}
    </div>
  );
}
EOF

emit src/Admin.jsx <<'EOF'
import { BarChart3, ClipboardCheck, RefreshCw, Send, Settings } from 'lucide-react';
import { useState } from 'react';
import { callFunction, formatDate, q, supabase, useAction, useLive } from './lib';
import { ErrorLine, Notice, Progress, SignOut } from './ui';

const Stat = ({ label, value, alert }) => (
  <div className={`card text-center ${alert ? 'border-amber-500 bg-amber-50' : ''}`}>
    <p className="text-3xl font-bold">{value}</p>
    <p className="text-slate-600">{label}</p>
  </div>
);

function StaffRow({ user, today, fallback, run, busy, reload }) {
  const [quota, setQuota] = useState(user.daily_quota ?? '');
  const update = (values, text) => run(async () => {
    await q(supabase.from('users_profiles').update(values).eq('id', user.id));
    await callFunction('generate-daily-tasks');
    reload();
    return text;
  });
  return (
    <li className="card space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-lg font-bold">{user.full_name}</span>
        <button type="button" disabled={busy} className={`btn py-1 text-base ${user.is_active ? 'btn-light' : ''}`}
          onClick={() => update({ is_active: !user.is_active }, user.is_active ? 'تم الإيقاف' : 'تم التفعيل')}>
          {user.is_active ? 'إيقاف' : 'تفعيل'}
        </button>
      </div>
      {user.is_active && (
        <>
          <p>أنجز {today?.completed ?? 0} من {today?.assigned ?? 0} اليوم</p>
          <Progress value={today?.completed ?? 0} total={today?.assigned ?? 0} />
          <div className="flex gap-2">
            <input type="number" min="0" max="500" className="field py-2" aria-label="عدد المهام اليومية"
              placeholder={`الافتراضي ${fallback}`} value={quota} onChange={(e) => setQuota(e.target.value)} />
            <button type="button" className="btn py-2" disabled={busy}
              onClick={() => update({ daily_quota: quota === '' ? null : Number(quota) }, 'تم تحديث عدد المهام')}>
              تطبيق
            </button>
          </div>
        </>
      )}
    </li>
  );
}

function NotifyForm({ staff, run, busy }) {
  const [form, setForm] = useState({ to: 'all', message: '' });
  const send = (event) => {
    event.preventDefault();
    run(async () => {
      const ids = form.to === 'all' ? staff.map((u) => u.id) : [form.to];
      if (!ids.length) throw new Error('لا يوجد موظفون مفعّلون');
      await q(supabase.from('notifications').insert(ids.map((user_id) =>
        ({ user_id, title: 'تنبيه من المدير', message: form.message.trim(), is_mandatory: true }))));
      setForm({ ...form, message: '' });
      return 'تم إرسال الإشعار';
    });
  };
  return (
    <form className="card space-y-2" onSubmit={send}>
      <h2 className="text-lg font-bold">إشعار إلزامي فوري</h2>
      <select className="field" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })}>
        <option value="all">كل الموظفين</option>
        {staff.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
      </select>
      <textarea className="field" rows="2" maxLength={300} required placeholder="نص الإشعار"
        value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
      <button className="btn w-full" disabled={busy || !form.message.trim()}><Send /> إرسال</button>
    </form>
  );
}

function Dashboard() {
  const { data, error, reload } = useLive(async () => {
    const [stats, users, settings] = await Promise.all([
      q(supabase.rpc('admin_dashboard')),
      q(supabase.from('users_profiles').select('id, full_name, is_active, daily_quota').eq('role', 'staff').order('full_name')),
      q(supabase.from('system_settings').select('tasks_per_staff_daily').eq('id', 1).single()),
    ]);
    return { stats, users, settings };
  }, ['daily_tasks', 'inventory_counts']);
  const { busy, message, run } = useAction();
  if (!data) return <ErrorLine error={error} />;
  const { stats, users, settings } = data;
  const active = users.filter((u) => u.is_active);
  const teamQuota = active.reduce((sum, u) => sum + (u.daily_quota ?? settings.tasks_per_staff_daily), 0);

  return (
    <>
      <ErrorLine error={error} />
      <Notice message={message} />
      <section className="card space-y-2">
        <h2 className="text-lg font-bold">الدورة رقم {stats.cycle}</h2>
        <p>تم جرد {stats.counted_in_cycle} من {stats.total_products} منتج</p>
        <Progress value={stats.counted_in_cycle} total={stats.total_products} />
        {teamQuota < stats.required_per_day && (
          <p className="font-bold text-red-800">
            حصة الفريق {teamQuota} يومياً، والمطلوب لإنهاء الدورة في موعدها {stats.required_per_day}
          </p>
        )}
      </section>
      <div className="grid grid-cols-2 gap-3">
        <Stat label="بانتظار الاعتماد" value={stats.pending_approval} alert={stats.pending_approval > 0} />
        <Stat label="قرب انتهاء أو منتهية" value={stats.near_expiry} alert={stats.near_expiry > 0} />
      </div>
      <button type="button" className="btn btn-light w-full" disabled={busy} onClick={() => run(async () => {
        const result = await callFunction('generate-daily-tasks');
        reload();
        return `تم توزيع ${result.assigned} مهمة جديدة`;
      })}><RefreshCw /> توزيع مهام اليوم الآن</button>
      <ul className="space-y-2">
        {users.map((u) => (
          <StaffRow key={u.id} user={u} today={stats.staff.find((s) => s.id === u.id)}
            fallback={settings.tasks_per_staff_daily} run={run} busy={busy} reload={reload} />
        ))}
      </ul>
      <NotifyForm staff={active} run={run} busy={busy} />
    </>
  );
}

const FILTERS = [['pending', 'بانتظار الاعتماد'], ['unsent', 'لم تُرسل لقيود'], ['expiry', 'تواريخ الانتهاء']];
const CONDITION = { good: 'سليم', damaged: 'تالف', near_expiry: 'قارب الانتهاء', bad_storage: 'تخزين سيئ' };
const SYNC = {
  not_sent: 'لم تُرسل', sending: 'قيد الإرسال، تحقق في قيود', sent: 'أُرسلت', not_needed: 'لا فرق',
  failed: 'فشل الإرسال', unknown: 'نتيجة غير مؤكدة، تحقق في قيود',
};

async function loadCounts(filter) {
  let query = supabase.from('inventory_counts')
    .select('*, products(name, sku, location_rack), counter:users_profiles!counted_by(full_name)').limit(200);
  if (filter === 'pending') query = query.eq('admin_status', 'pending_approval').order('counted_at');
  if (filter === 'unsent') query = query.eq('admin_status', 'approved').eq('synced_to_qoyod', false).order('counted_at');
  if (filter === 'expiry') {
    const { near_expiry_alert_days: days } = await q(supabase.from('system_settings')
      .select('near_expiry_alert_days').eq('id', 1).single());
    const until = new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
    query = query.neq('admin_status', 'rejected').lte('expiry_date', until).order('expiry_date');
  }
  return q(query);
}

function Review() {
  const [filter, setFilter] = useState('pending');
  const { data, error, reload } = useLive(async () => ({ filter, rows: await loadCounts(filter) }),
    ['inventory_counts'], [filter]);
  const { busy, message, run } = useAction();
  const rows = data?.filter === filter ? data.rows : null;

  const approve = (row) => {
    if (!window.confirm(`اعتماد جرد «${row.products.name}» بفرق ${row.variance} وإرساله لقيود؟`)) return;
    run(async () => {
      try {
        const result = await callFunction('approve-and-sync', { count_id: row.id });
        return result.note ? `تم الاعتماد. ${result.note}` : `تم الاعتماد: ${SYNC[result.sync_status]}`;
      } finally {
        reload();
      }
    });
  };
  const reject = (row) => {
    const reason = window.prompt('سبب الرفض (اختياري)');
    if (reason === null) return;
    run(async () => {
      await q(supabase.rpc('reject_count', { p_count_id: row.id, p_reason: reason }));
      reload();
      return 'رُفض السجل وسيعاد جرده';
    });
  };

  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        {FILTERS.map(([value, label]) => (
          <button key={value} type="button" className={`btn text-base ${filter === value ? '' : 'btn-light'}`}
            onClick={() => setFilter(value)}>{label}</button>
        ))}
      </div>
      <ErrorLine error={error} />
      <Notice message={message} />
      {rows && !rows.length && <p className="card text-center">لا توجد سجلات</p>}
      {rows?.length === 200 && <p className="text-center text-slate-600">تظهر أول 200 سجل</p>}
      <ul className="space-y-2">
        {rows?.map((row) => (
          <li key={row.id} className="card space-y-2">
            <h3 className="text-lg font-bold">{row.products.name}</h3>
            <p className="text-slate-600">
              {[row.products.sku, row.products.location_rack, row.counter?.full_name, formatDate(row.counted_at, true)]
                .filter(Boolean).join(' · ')}
            </p>
            <div className="grid grid-cols-3 gap-2 text-center">
              <p>قيود<b className="block text-xl">{row.system_qty_snapshot}</b></p>
              <p>الفعلي<b className="block text-xl">{row.actual_qty}</b></p>
              <p>الفرق<b dir="ltr" className={`block text-xl ${row.variance < 0 ? 'text-red-700' : row.variance > 0 ? 'text-amber-700' : 'text-green-700'}`}>
                {row.variance > 0 ? '+' : ''}{row.variance}</b></p>
            </div>
            <p>الإنتاج: {formatDate(row.production_date)} · الانتهاء: <b>{formatDate(row.expiry_date)}</b></p>
            <p>الحالة: {CONDITION[row.storage_condition]}{row.notes && ` · ${row.notes}`}</p>
            {row.admin_status === 'approved' && <p className="font-bold">{SYNC[row.sync_status]}</p>}
            {row.sync_error && <p className="text-red-800">{row.sync_error}</p>}
            <div className="flex gap-2">
              {(row.admin_status === 'pending_approval'
                || (row.admin_status === 'approved' && ['not_sent', 'failed'].includes(row.sync_status))) && (
                <button type="button" className="btn flex-1" disabled={busy} onClick={() => approve(row)}>
                  <Send /> اعتماد وإرسال لقيود
                </button>
              )}
              {row.admin_status === 'pending_approval' && (
                <button type="button" className="btn btn-danger" disabled={busy} onClick={() => reject(row)}>رفض</button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

const NUMBERS = [
  ['tasks_per_staff_daily', 'المهام اليومية لكل موظف', 1],
  ['cycle_target_days', 'مدة الدورة المستهدفة (يوم)', 1],
  ['near_expiry_alert_days', 'تنبيه قرب الانتهاء (يوم)', 0],
  ['qoyod_inventory_id', 'رقم المستودع في قيود'],
  ['qoyod_revenue_account_id', 'رقم حساب الإيراد للتسويات'],
  ['qoyod_expense_account_id', 'رقم حساب المصروف للتسويات'],
];
const COLUMNS = `${NUMBERS.map(([name]) => name).join(', ')}, qoyod_base_url, auto_sync_enabled, has_qoyod_key, last_sync_at, last_sync_error`;

function SettingsForm({ saved, reload }) {
  const [form, setForm] = useState(() => ({ ...saved, qoyod_api_key: '' }));
  const { busy, message, run } = useAction();
  const set = (name, value) => setForm({ ...form, [name]: value });

  const save = (event) => {
    event.preventDefault();
    run(async () => {
      const values = Object.fromEntries(NUMBERS.map(([name]) =>
        [name, form[name] === '' || form[name] == null ? null : Number(form[name])]));
      values.qoyod_base_url = form.qoyod_base_url;
      values.auto_sync_enabled = form.auto_sync_enabled;
      if (form.qoyod_api_key.trim()) values.qoyod_api_key = form.qoyod_api_key.trim();
      await q(supabase.from('system_settings').update(values).eq('id', 1));
      set('qoyod_api_key', '');
      reload();
      return 'تم الحفظ';
    });
  };
  const sync = () => run(async () => {
    try {
      const result = await callFunction('sync-products');
      return `تمت مزامنة ${result.synced} منتج`;
    } finally {
      reload();
    }
  });

  return (
    <form className="space-y-3" onSubmit={save}>
      <section className="card space-y-3">
        <h2 className="text-lg font-bold">ربط قيود</h2>
        <label className="block">
          <span className="label">مفتاح API {saved.has_qoyod_key && '(محفوظ ✓)'}</span>
          <input type="password" autoComplete="off" dir="ltr" className="field" value={form.qoyod_api_key}
            placeholder={saved.has_qoyod_key ? 'اتركه فارغاً للإبقاء على الحالي' : ''}
            onChange={(e) => set('qoyod_api_key', e.target.value)} />
        </label>
        <label className="block"><span className="label">عنوان الخادم</span>
          <select dir="ltr" className="field" value={form.qoyod_base_url} onChange={(e) => set('qoyod_base_url', e.target.value)}>
            <option>https://api.qoyod.com/2.0</option>
            <option>https://www.qoyod.com/2.0</option>
          </select>
        </label>
        <label className="flex items-center gap-3 text-lg font-bold">
          <input type="checkbox" className="h-6 w-6" checked={form.auto_sync_enabled}
            onChange={(e) => set('auto_sync_enabled', e.target.checked)} />
          إرسال التسويات المخزنية لقيود
        </label>
      </section>
      <section className="card space-y-3">
        {NUMBERS.map(([name, label, min]) => (
          <label key={name} className="block"><span className="label">{label}</span>
            <input type="number" min={min ?? 1} step="1" required={min !== undefined} className="field"
              value={form[name] ?? ''} onChange={(e) => set(name, e.target.value)} /></label>
        ))}
      </section>
      <Notice message={message} />
      <button className="btn w-full" disabled={busy}>حفظ الإعدادات</button>
      <button type="button" className="btn btn-light w-full" disabled={busy || !saved.has_qoyod_key} onClick={sync}>
        <RefreshCw /> مزامنة المنتجات الآن
      </button>
      <p className="text-center text-slate-600">آخر مزامنة: {formatDate(saved.last_sync_at, true)}</p>
      <ErrorLine error={saved.last_sync_error} />
    </form>
  );
}

function QoyodSettings() {
  const { data, error, reload } = useLive(() => q(supabase.from('system_settings').select(COLUMNS).eq('id', 1).single()));
  return (
    <>
      <ErrorLine error={error} />
      {data && <SettingsForm saved={data} reload={reload} />}
    </>
  );
}

const TABS = [
  ['dashboard', 'المؤشرات', BarChart3, Dashboard],
  ['review', 'المراجعة', ClipboardCheck, Review],
  ['settings', 'الإعدادات', Settings, QoyodSettings],
];

export default function Admin({ profile }) {
  const [tab, setTab] = useState('dashboard');
  const [, title, , View] = TABS.find(([id]) => id === tab);
  return (
    <div className="mx-auto max-w-2xl pb-24">
      <header className="safe-top sticky top-0 z-10 flex items-center justify-between bg-slate-900 px-4 pb-3 text-white">
        <h1 className="text-xl font-bold">{title}</h1>
        <div className="flex items-center gap-2"><span>{profile.full_name}</span><SignOut /></div>
      </header>
      <main className="space-y-3 p-3"><View /></main>
      <nav className="safe-bottom fixed inset-x-0 bottom-0 grid grid-cols-3 border-t-2 border-slate-300 bg-white">
        {TABS.map(([id, label, Icon]) => (
          <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}
            className={`flex flex-col items-center pt-2 font-bold ${tab === id ? 'text-blue-700' : 'text-slate-500'}`}>
            <Icon />{label}
          </button>
        ))}
      </nav>
    </div>
  );
}
EOF

emit src/main.jsx <<'EOF'
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Admin from './Admin';
import './index.css';
import { q, supabase } from './lib';
import { Login, Setup } from './Login';
import Staff from './Staff';
import { Notice } from './ui';

function deviceId() {
  const id = localStorage.getItem('device_id') || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  localStorage.setItem('device_id', id);
  return id;
}

function App() {
  const [userId, setUserId] = useState();
  const [profile, setProfile] = useState();
  const [error, setError] = useState('');

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setUserId(session?.user.id ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    setProfile(undefined);
    setError('');
    if (!userId) return;
    q(supabase.from('users_profiles').select('id, full_name, role, is_active').eq('id', userId).single())
      .then((found) => {
        setProfile(found);
        if (found.is_active) supabase.rpc('register_device', { p_device_id: deviceId() }).then();
      })
      .catch((e) => setError(e.message));
  }, [userId]);

  if (userId === null) return <Login />;
  if (profile?.is_active) return profile.role === 'admin' ? <Admin profile={profile} /> : <Staff profile={profile} />;
  if (!profile && !error) return <p className="p-10 text-center text-xl">جارٍ التحميل…</p>;
  return (
    <main className="space-y-4 p-6">
      <Notice message={{ ok: false, text: error || 'الحساب غير مفعّل، تواصل مع المدير' }} />
      <button type="button" className="btn w-full" onClick={() => location.reload()}>إعادة المحاولة</button>
      <button type="button" className="btn btn-light w-full" onClick={() => supabase.auth.signOut()}>تسجيل الخروج</button>
    </main>
  );
}

createRoot(document.getElementById('root')).render(supabase ? <App /> : <Setup />);
EOF

# ---------------------------------------------------------------- web build
# Anything VITE_* ends up inside the APK: refuse secret keys.
if [[ -f .env ]]; then
  node --env-file=.env -e '
    const k = process.env.VITE_SUPABASE_ANON_KEY || "";
    let role = ""; try { role = JSON.parse(Buffer.from(k.split(".")[1], "base64url")).role; } catch {}
    if (k.startsWith("sb_secret_") || role === "service_role") { console.error("Secret key in .env: use the anon key"); process.exit(1); }'
else
  echo "note: no .env, the app will ask for the Supabase URL and anon key on first run"
fi
npm run build
npx cap sync android

# ---------------------------------------------------------------- toolchain
TC="${ZEBRA_TOOLCHAIN:-$HOME/.zebra-toolchain}"
BUILD_TOOLS=36.0.0

sha_ok() { echo "$2  $3" | shasum -a "$1" -c - >/dev/null || { echo "checksum mismatch: $3"; exit 1; }; }

install_jdk() {
  local os=mac arch=aarch64
  [[ $(uname -s) == Linux ]] && os=linux
  [[ $(uname -m) == x86_64 ]] && arch=x64
  local meta; meta=$(curl -fsSL "https://api.adoptium.net/v3/assets/latest/21/hotspot?architecture=$arch&image_type=jdk&os=$os&vendor=eclipse")
  local link sum
  read -r link sum < <(node -e 'const p=JSON.parse(process.argv[1])[0].binary.package; console.log(p.link, p.checksum)' "$meta")
  mkdir -p "$TC/jdk"
  curl -fL --progress-bar "$link" -o "$TC/jdk.tar.gz"
  sha_ok 256 "$sum" "$TC/jdk.tar.gz"
  tar -xzf "$TC/jdk.tar.gz" -C "$TC/jdk" --strip-components=1 && rm "$TC/jdk.tar.gz"
}

install_sdk() {
  local os=macosx; [[ $(uname -s) == Linux ]] && os=linux
  local xml; xml=$(curl -fsSL https://dl.google.com/android/repository/repository2-3.xml)
  local file sum
  read -r file sum < <(node -e '
    const [xml, os] = process.argv.slice(1);
    const pkg = xml.match(/<remotePackage path="cmdline-tools;latest">[\s\S]*?<\/remotePackage>/)[0];
    const a = pkg.split("</archive>").find((x) => x.includes(`<host-os>${os}</host-os>`));
    console.log(a.match(/<url>(.*?)<\/url>/)[1], a.match(/<checksum[^>]*>(.*?)<\/checksum>/)[1]);' "$xml" "$os")
  mkdir -p "$ANDROID_HOME/cmdline-tools"
  curl -fL --progress-bar "https://dl.google.com/android/repository/$file" -o "$TC/tools.zip"
  sha_ok 1 "$sum" "$TC/tools.zip"
  unzip -qo "$TC/tools.zip" -d "$TC/unzip" && mv "$TC/unzip/cmdline-tools" "$ANDROID_HOME/cmdline-tools/latest"
  rm -rf "$TC/tools.zip" "$TC/unzip"
}

java_home() {
  local d
  for d in "${JAVA_HOME:-}" "$TC/jdk/Contents/Home" "$TC/jdk" \
           "/Applications/Android Studio.app/Contents/jbr/Contents/Home" "$(/usr/libexec/java_home -v 21 2>/dev/null || true)"; do
    [[ -n "$d" && -x "$d/bin/javac" ]] && "$d/bin/javac" -version 2>&1 | grep -q ' 21' && { echo "$d"; return; }
  done
  return 0
}

if [[ "${INSTALL_TOOLCHAIN:-0}" == 1 && -z "$(java_home)" ]]; then install_jdk; fi
JAVA_HOME="$(java_home)"
export ANDROID_HOME="${ANDROID_HOME:-$([[ -d $HOME/Library/Android/sdk ]] && echo "$HOME/Library/Android/sdk" || echo "$TC/sdk")}"

if [[ -z "$JAVA_HOME" ]]; then
  echo "Web build done. APK skipped: JDK 21 not found. Run: INSTALL_TOOLCHAIN=1 ./build_ui.sh"; exit 2
fi
export JAVA_HOME PATH="$JAVA_HOME/bin:$PATH"

SDKMANAGER="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"
if [[ ! -x "$ANDROID_HOME/build-tools/$BUILD_TOOLS/apksigner" || ! -d "$ANDROID_HOME/platforms/android-36" ]]; then
  if [[ "${INSTALL_TOOLCHAIN:-0}" != 1 ]]; then
    echo "Web build done. APK skipped: Android SDK 36 not found. Run: INSTALL_TOOLCHAIN=1 ./build_ui.sh"; exit 2
  fi
  [[ -x "$SDKMANAGER" ]] || install_sdk
  # Google's SDK licenses: read and accept them yourself, or set ACCEPT_ANDROID_LICENSES=1.
  if [[ "${ACCEPT_ANDROID_LICENSES:-0}" == 1 ]]; then
    { yes || true; } | "$SDKMANAGER" --licenses >/dev/null
  else
    "$SDKMANAGER" --licenses
  fi
  "$SDKMANAGER" "platform-tools" "platforms;android-36" "build-tools;$BUILD_TOOLS"
fi

# ---------------------------------------------------------------- signed release APK
(cd android && ./gradlew --no-daemon -q assembleRelease)

# The signing key lives outside the project. Updates must be signed with the same key: back it up.
KEYS="$TC/keys"
if [[ ! -f "$KEYS/release.jks" ]]; then
  mkdir -p "$KEYS" && chmod 700 "$KEYS"
  (umask 077; openssl rand -hex 24 > "$KEYS/password")
  keytool -genkeypair -keystore "$KEYS/release.jks" -storepass:file "$KEYS/password" -alias zebra \
    -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=Zebra Cycle Count"
fi

mkdir -p release
APK=release/zebra-cycle-count.apk
"$ANDROID_HOME/build-tools/$BUILD_TOOLS/zipalign" -f -p 4 android/app/build/outputs/apk/release/app-release-unsigned.apk "$APK"
"$ANDROID_HOME/build-tools/$BUILD_TOOLS/apksigner" sign --ks "$KEYS/release.jks" --ks-key-alias zebra \
  --ks-pass "file:$KEYS/password" "$APK"
"$ANDROID_HOME/build-tools/$BUILD_TOOLS/apksigner" verify "$APK"
rm -f "$APK.idsig"
echo "APK ready: $APK ($(du -h "$APK" | cut -f1))"
echo "Signing key: $KEYS (keep a backup)"
