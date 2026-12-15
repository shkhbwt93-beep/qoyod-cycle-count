import { BarChart3, ClipboardCheck, RefreshCw, Send, Settings } from 'lucide-react';
import { useEffect, useState } from 'react';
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
            {row.attachments?.length > 0 && <Attachments items={row.attachments} />}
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
      <header className="safe-top sticky top-0 z-10 flex items-center justify-between bg-emerald-950 px-4 pb-3 text-white">
        <h1 className="text-xl font-bold">{title}</h1>
        <div className="flex items-center gap-2"><span>{profile.full_name}</span><SignOut /></div>
      </header>
      <main className="space-y-3 p-3"><View /></main>
      <nav className="safe-bottom fixed inset-x-0 bottom-0 grid grid-cols-3 border-t-2 border-slate-300 bg-white">
        {TABS.map(([id, label, Icon]) => (
          <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}
            className={`flex flex-col items-center pt-2 font-bold ${tab === id ? 'text-emerald-800' : 'text-slate-500'}`}>
            <Icon />{label}
          </button>
        ))}
      </nav>
    </div>
  );
}
