import { BarChart3, ClipboardCheck, Clock, RefreshCw, Send, Settings, Target, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { callFunction, formatDate, q, supabase, useAction, useLive } from './lib';
import { ErrorLine, Notice, Progress, Ring, SignOut } from './ui';

const glass = 'rounded-3xl bg-white/10 p-4';
const pill = 'inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-base font-black disabled:opacity-40';
const pillLime = `${pill} bg-lime-300 text-slate-900 active:bg-lime-400`;
const pillGhost = `${pill} bg-white/10 text-white active:bg-white/20`;
const darkField = 'w-full rounded-xl bg-white/10 px-3 py-3 text-white placeholder:text-emerald-200/40 focus:outline-none focus:ring-2 focus:ring-lime-300';

const Stat = ({ label, value, alert }) => (
  <div className={`rounded-3xl p-4 text-center ${alert ? 'bg-amber-300 text-slate-900' : 'bg-white/10'}`}>
    <p className="text-4xl font-black">{value}</p>
    <p className={`text-sm font-bold ${alert ? 'text-slate-800' : 'text-emerald-100'}`}>{label}</p>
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
    <li className={`${glass} space-y-3`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-lg font-black">{user.full_name}</span>
        <button type="button" disabled={busy} className={`rounded-full px-4 py-1.5 text-sm font-black ${user.is_active ? 'bg-white/10 text-white' : 'bg-lime-300 text-slate-900'}`}
          onClick={() => update({ is_active: !user.is_active }, user.is_active ? 'تم الإيقاف' : 'تم التفعيل')}>
          {user.is_active ? 'إيقاف' : 'تفعيل'}
        </button>
      </div>
      {user.is_active && (
        <>
          <p className="text-sm text-emerald-100">أنجز {today?.completed ?? 0} من {today?.assigned ?? 0} اليوم</p>
          <Progress dark value={today?.completed ?? 0} total={today?.assigned ?? 0} />
          <div className="flex gap-2">
            <input type="number" min="0" max="500" className={darkField} aria-label="عدد المهام اليومية"
              placeholder={`الافتراضي ${fallback}`} value={quota} onChange={(e) => setQuota(e.target.value)} />
            <button type="button" className={pillLime} disabled={busy}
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
    <form className={`${glass} space-y-2`} onSubmit={send}>
      <h2 className="text-lg font-black">إشعار إلزامي فوري</h2>
      <select className={darkField} value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })}>
        <option value="all" className="text-slate-900">كل الموظفين</option>
        {staff.map((u) => <option key={u.id} value={u.id} className="text-slate-900">{u.full_name}</option>)}
      </select>
      <textarea className={darkField} rows="2" maxLength={300} required placeholder="نص الإشعار"
        value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
      <button className={`${pillLime} w-full`} disabled={busy || !form.message.trim()}><Send className="h-5 w-5" /> إرسال</button>
    </form>
  );
}

// Per-employee performance over the last 30 days, worked out from their counts.
function Performance({ users, rows }) {
  const stats = users.map((u) => {
    const mine = rows.filter((r) => r.counted_by === u.id && r.admin_status !== 'rejected');
    const rejected = rows.filter((r) => r.counted_by === u.id && r.admin_status === 'rejected').length;
    const exact = mine.filter((r) => Number(r.variance) === 0).length;
    const days = new Set(mine.map((r) => r.counted_at.slice(0, 10))).size;
    return {
      id: u.id, name: u.full_name, total: mine.length, rejected, days,
      accuracy: mine.length ? Math.round((100 * exact) / mine.length) : null,
      perDay: days ? Math.round((10 * mine.length) / days) / 10 : 0,
    };
  }).sort((a, b) => b.total - a.total);
  const best = stats[0]?.total ? stats[0].id : null;
  return (
    <section className="space-y-2">
      <h2 className="flex items-center gap-2 text-lg font-black"><Trophy className="h-5 w-5 text-lime-300" /> أداء كل موظف <span className="text-sm font-bold text-emerald-200/70">آخر 30 يوماً</span></h2>
      {!stats.length && <p className={`${glass} text-center`}>لا يوجد موظفون</p>}
      <ul className="space-y-2">
        {stats.map((s) => (
          <li key={s.id} className={`${glass} space-y-3`}>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-base font-black">{s.name}
                {s.id === best && <span className="rounded-full bg-lime-300 px-2 py-0.5 text-[11px] font-black text-slate-900">الأفضل</span>}</span>
              <span className="text-sm font-bold text-emerald-100">{s.total} جرد</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-2xl bg-white/10 p-2"><Target className="mx-auto h-4 w-4 text-lime-300" />
                <b className="block text-xl" dir="ltr">{s.accuracy === null ? '—' : `${s.accuracy}%`}</b><span className="text-[11px] text-emerald-100">الدقة</span></div>
              <div className="rounded-2xl bg-white/10 p-2"><Clock className="mx-auto h-4 w-4 text-lime-300" />
                <b className="block text-xl">{s.perDay}</b><span className="text-[11px] text-emerald-100">في اليوم</span></div>
              <div className="rounded-2xl bg-white/10 p-2"><RefreshCw className="mx-auto h-4 w-4 text-lime-300" />
                <b className="block text-xl">{s.rejected}</b><span className="text-[11px] text-emerald-100">أُعيد جردها</span></div>
            </div>
            <Progress dark value={s.accuracy ?? 0} total={100} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Dashboard() {
  const { data, error, reload } = useLive(async () => {
    const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const [stats, users, settings, counts] = await Promise.all([
      q(supabase.rpc('admin_dashboard')),
      q(supabase.from('users_profiles').select('id, full_name, is_active, daily_quota').eq('role', 'staff').order('full_name')),
      q(supabase.from('system_settings').select('tasks_per_staff_daily').eq('id', 1).single()),
      q(supabase.from('inventory_counts').select('counted_by, counted_at, variance, admin_status').gte('counted_at', since).limit(5000)),
    ]);
    return { stats, users, settings, counts };
  }, ['daily_tasks', 'inventory_counts']);
  const { busy, message, run } = useAction();
  if (!data) return <ErrorLine dark error={error} />;
  const { stats, users, settings, counts } = data;
  const active = users.filter((u) => u.is_active);
  const teamQuota = active.reduce((sum, u) => sum + (u.daily_quota ?? settings.tasks_per_staff_daily), 0);

  return (
    <>
      <ErrorLine dark error={error} />
      <Notice dark message={message} />
      <section className="flex items-center gap-4 rounded-3xl bg-white p-4 text-slate-900">
        <Ring light value={stats.counted_in_cycle} total={stats.total_products} />
        <div className="min-w-0 flex-1 space-y-1">
          <h2 className="text-lg font-black">الدورة رقم {stats.cycle}</h2>
          <p className="text-sm text-slate-600">تم جرد {stats.counted_in_cycle} من {stats.total_products} منتج</p>
          {teamQuota < stats.required_per_day && (
            <p className="text-sm font-bold text-rose-700">
              حصة الفريق {teamQuota} يومياً، والمطلوب لإنهاء الدورة في موعدها {stats.required_per_day}
            </p>
          )}
        </div>
      </section>
      <div className="grid grid-cols-2 gap-3">
        <Stat label="بانتظار الاعتماد" value={stats.pending_approval} alert={stats.pending_approval > 0} />
        <Stat label="قرب انتهاء أو منتهية" value={stats.near_expiry} alert={stats.near_expiry > 0} />
      </div>
      <button type="button" className={`${pillGhost} w-full border-2 border-dashed border-lime-300/60 text-lime-200`} disabled={busy} onClick={() => run(async () => {
        const result = await callFunction('generate-daily-tasks');
        reload();
        return `تم توزيع ${result.assigned} مهمة جديدة`;
      })}><RefreshCw className="h-5 w-5" /> توزيع مهام اليوم الآن</button>
      <ul className="space-y-2">
        {users.map((u) => (
          <StaffRow key={u.id} user={u} today={stats.staff.find((s) => s.id === u.id)}
            fallback={settings.tasks_per_staff_daily} run={run} busy={busy} reload={reload} />
        ))}
      </ul>
      <NotifyForm staff={active} run={run} busy={busy} />
      <Performance users={users} rows={counts} />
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

// Files sit in a private bucket; the admin gets short-lived signed links.
function Attachments({ items }) {
  const [urls, setUrls] = useState([]);
  useEffect(() => {
    let live = true;
    supabase.storage.from('count-media').createSignedUrls(items.map((i) => i.path), 3600)
      .then(({ data }) => live && setUrls(data?.map((d) => d.signedUrl) ?? []));
    return () => { live = false; };
  }, [items]);
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((item, i) => (urls[i] ? (
        item.kind === 'image' ? <a key={item.path} href={urls[i]} target="_blank" rel="noreferrer"><img src={urls[i]} alt="مرفق" className="h-24 w-24 rounded-lg object-cover" /></a>
          : item.kind === 'video' ? <video key={item.path} src={urls[i]} controls preload="metadata" className="h-32 rounded-lg" />
            : <audio key={item.path} src={urls[i]} controls preload="metadata" className="h-10 w-full" />
      ) : <span key={item.path} className="h-24 w-24 animate-pulse rounded-lg bg-slate-200" />))}
    </div>
  );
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
          <button key={value} type="button" className={`rounded-2xl px-2 py-3 text-sm font-black ${filter === value ? 'bg-lime-300 text-slate-900' : 'bg-white/10 text-emerald-100'}`}
            onClick={() => setFilter(value)}>{label}</button>
        ))}
      </div>
      <ErrorLine dark error={error} />
      <Notice dark message={message} />
      {rows && !rows.length && <p className={`${glass} text-center font-bold`}>لا توجد سجلات</p>}
      {rows?.length === 200 && <p className="text-center text-sm text-emerald-200/70">تظهر أول 200 سجل</p>}
      <ul className="space-y-3">
        {rows?.map((row) => (
          <li key={row.id} className="space-y-3 rounded-3xl bg-white p-4 text-slate-900">
            <div>
              <h3 className="text-lg font-black">{row.products.name}</h3>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-500">
                {row.products.location_rack && <span dir="ltr" className="rounded-md bg-emerald-950 px-2 py-0.5 text-xs font-black text-lime-200">{row.products.location_rack}</span>}
                <span>{[row.products.sku, row.counter?.full_name, formatDate(row.counted_at, true)].filter(Boolean).join(' · ')}</span>
              </p>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <p className="rounded-2xl bg-stone-100 p-2 text-xs font-bold text-slate-500">قيود<b className="block text-xl text-slate-900">{row.system_qty_snapshot}</b></p>
              <p className="rounded-2xl bg-stone-100 p-2 text-xs font-bold text-slate-500">الفعلي<b className="block text-xl text-slate-900">{row.actual_qty}</b></p>
              <p className={`rounded-2xl p-2 text-xs font-bold ${row.variance < 0 ? 'bg-rose-100 text-rose-800' : row.variance > 0 ? 'bg-amber-100 text-amber-800' : 'bg-lime-200 text-emerald-900'}`}>الفرق
                <b dir="ltr" className="block text-xl">{row.variance > 0 ? '+' : ''}{row.variance}</b></p>
            </div>
            <p className="text-sm">الإنتاج: {formatDate(row.production_date)} · الانتهاء: <b>{formatDate(row.expiry_date)}</b></p>
            <p className="text-sm">الحالة: <b>{CONDITION[row.storage_condition]}</b>{row.notes && ` · ${row.notes}`}</p>
            {row.attachments?.length > 0 && <Attachments items={row.attachments} />}
            {row.admin_status === 'approved' && <p className="text-sm font-black text-emerald-800">{SYNC[row.sync_status]}</p>}
            {row.sync_error && <p className="text-sm text-rose-700">{row.sync_error}</p>}
            <div className="flex gap-2">
              {(row.admin_status === 'pending_approval'
                || (row.admin_status === 'approved' && ['not_sent', 'failed'].includes(row.sync_status))) && (
                <button type="button" className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-emerald-900 px-4 py-3 text-base font-black text-lime-200 disabled:opacity-40" disabled={busy} onClick={() => approve(row)}>
                  <Send className="h-5 w-5" /> اعتماد وإرسال لقيود
                </button>
              )}
              {row.admin_status === 'pending_approval' && (
                <button type="button" className="rounded-2xl bg-rose-100 px-5 py-3 text-base font-black text-rose-800 disabled:opacity-40" disabled={busy} onClick={() => reject(row)}>رفض</button>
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

  const lbl = 'mb-1 block text-sm font-bold text-emerald-100';
  return (
    <form className="space-y-3" onSubmit={save}>
      <section className={`${glass} space-y-3`}>
        <h2 className="text-lg font-black">ربط قيود</h2>
        <label className="block">
          <span className={lbl}>مفتاح API {saved.has_qoyod_key && '(محفوظ ✓)'}</span>
          <input type="password" autoComplete="off" dir="ltr" className={darkField} value={form.qoyod_api_key}
            placeholder={saved.has_qoyod_key ? 'اتركه فارغاً للإبقاء على الحالي' : ''}
            onChange={(e) => set('qoyod_api_key', e.target.value)} />
        </label>
        <label className="block"><span className={lbl}>عنوان الخادم</span>
          <select dir="ltr" className={darkField} value={form.qoyod_base_url} onChange={(e) => set('qoyod_base_url', e.target.value)}>
            <option className="text-slate-900">https://api.qoyod.com/2.0</option>
            <option className="text-slate-900">https://www.qoyod.com/2.0</option>
          </select>
        </label>
        <label className="flex items-center gap-3 text-base font-black">
          <input type="checkbox" className="h-6 w-6 accent-lime-300" checked={form.auto_sync_enabled}
            onChange={(e) => set('auto_sync_enabled', e.target.checked)} />
          إرسال التسويات المخزنية لقيود
        </label>
      </section>
      <section className={`${glass} space-y-3`}>
        {NUMBERS.map(([name, label, min]) => (
          <label key={name} className="block"><span className={lbl}>{label}</span>
            <input type="number" min={min ?? 1} step="1" required={min !== undefined} className={darkField}
              value={form[name] ?? ''} onChange={(e) => set(name, e.target.value)} /></label>
        ))}
      </section>
      <Notice dark message={message} />
      <button className={`${pillLime} w-full`} disabled={busy}>حفظ الإعدادات</button>
      <button type="button" className={`${pillGhost} w-full`} disabled={busy || !saved.has_qoyod_key} onClick={sync}>
        <RefreshCw className="h-5 w-5" /> مزامنة المنتجات الآن
      </button>
      <p className="text-center text-sm text-emerald-200/70">آخر مزامنة: {formatDate(saved.last_sync_at, true)}</p>
      <ErrorLine dark error={saved.last_sync_error} />
    </form>
  );
}

function QoyodSettings() {
  const { data, error, reload } = useLive(() => q(supabase.from('system_settings').select(COLUMNS).eq('id', 1).single()));
  return (
    <>
      <ErrorLine dark error={error} />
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
  const light = false;
  return (
    <div className={`min-h-screen ${light ? '' : 'bg-gradient-to-b from-emerald-950 to-slate-950 text-white'}`}>
      <div className="mx-auto max-w-2xl pb-24">
        <header className={`safe-top sticky top-0 z-10 flex items-center justify-between px-4 pb-3 text-white ${light ? 'bg-emerald-950' : 'bg-emerald-950/95 backdrop-blur'}`}>
          <h1 className="text-xl font-bold">{title}</h1>
          <div className="flex items-center gap-2"><span>{profile.full_name}</span><SignOut /></div>
        </header>
        <main className="space-y-3 p-3"><View /></main>
      </div>
      <nav className={`safe-bottom fixed inset-x-0 bottom-0 grid grid-cols-3 border-t ${light ? 'border-t-2 border-slate-300 bg-white' : 'border-white/10 bg-slate-950/95 backdrop-blur'}`}>
        {TABS.map(([id, label, Icon]) => (
          <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}
            className={`flex flex-col items-center pt-2 text-sm font-bold ${tab === id ? (light ? 'text-emerald-800' : 'text-lime-300') : (light ? 'text-slate-500' : 'text-emerald-100/60')}`}>
            <Icon />{label}
          </button>
        ))}
      </nav>
    </div>
  );
}
