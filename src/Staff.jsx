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
      <input ref={input} key={String(typing)} className="field border-emerald-700 text-center" dir="ltr"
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
      <header className="safe-top sticky top-0 z-10 space-y-2 bg-emerald-950 px-4 pb-3 text-white">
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
