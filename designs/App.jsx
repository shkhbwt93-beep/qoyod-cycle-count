// Design gallery: five visual directions with mock data. No server, no Qoyod.
import { useEffect, useState } from 'react';
import Rafif from '../v3/App';

const ITEMS = [
  ['زيت زيتون 500مل', 'A-12', '🫒'], ['عسل سدر 1كجم', 'B-04', '🍯'], ['شوفان 750جم', 'C-09', '🌾'],
  ['قهوة إثيوبية 250جم', 'D-01', '☕'], ['تمر سكري 500جم', 'B-11', '🌴'], ['زبدة لوز 350جم', 'A-03', '🥜'],
].map(([name, rack, emoji], id) => ({ id, name, rack, emoji }));
const STAFF = [['أحمد', 18, 20], ['سارة', 20, 20], ['خالد', 9, 20], ['نورة', 14, 20]];
const WEEK = [['سبت', 62], ['أحد', 80], ['اثنين', 74], ['ثلاثاء', 91], ['أربعاء', 68], ['خميس', 85]];
const ALERTS = [['دبس تمر 400جم', '−4', 'ينتهي بعد 58 يوم'], ['بذور شيا 200جم', '+2', 'سليم'], ['لبنة 1كجم', '−1', 'تالف']];

/** Shared demo state: tap an item, pick a quantity, save. */
function useCount() {
  const [done, setDone] = useState([1]);
  const [active, setActive] = useState(null);
  const [qty, setQty] = useState(12);
  return {
    done, active, qty,
    pending: ITEMS.filter((i) => !done.includes(i.id)),
    open: (item) => { setActive(item); setQty(12); },
    step: (n) => setQty((q) => Math.max(0, q + n)),
    save: () => { setDone((d) => [...d, active.id]); setActive(null); },
    close: () => setActive(null),
    reset: () => { setDone([]); setActive(null); },
  };
}

const Phone = ({ frame, screen, children }) => (
  <div className={`mx-auto w-full max-w-[370px] shrink-0 rounded-[42px] p-2.5 shadow-2xl ${frame}`}>
    <div className={`h-[700px] overflow-y-auto rounded-[32px] ${screen}`}>{children}</div>
  </div>
);
const Stage = ({ className, phone, children }) => (
  <div className={`min-h-screen p-5 ${className}`}>
    <div className="mx-auto flex max-w-[1300px] flex-col items-start gap-6 lg:flex-row">
      {phone}
      <div className="min-w-0 flex-1 self-stretch">{children}</div>
    </div>
  </div>
);

/* 2 ─ Neon: dark mission control */
function Neon() {
  const c = useCount();
  const pct = Math.round((c.done.length / ITEMS.length) * 100);
  const glass = 'rounded-2xl border border-cyan-400/25 bg-cyan-400/5 p-4 shadow-[0_0_30px_-12px_#22d3ee]';
  const phone = (
    <Phone frame="bg-gradient-to-b from-cyan-400 to-fuchsia-500" screen="bg-[#07081a] p-4 text-cyan-50">
      <p className="font-mono text-[10px] tracking-[0.4em] text-cyan-400">SCANNER // ONLINE</p>
      <p className="mt-1 text-5xl font-black">{pct}<span className="text-xl text-fuchsia-400">%</span></p>
      <div className="my-3 flex gap-1">{ITEMS.map((i) => (
        <span key={i.id} className={`h-2 flex-1 -skew-x-12 ${c.done.includes(i.id) ? 'bg-cyan-300 shadow-[0_0_10px_#67e8f9]' : 'bg-white/10'}`} />
      ))}</div>
      {c.active ? (
        <div className="animate-slide space-y-4 pt-6 text-center">
          <p className="text-6xl">{c.active.emoji}</p>
          <p className="text-lg font-black">{c.active.name}</p>
          <div className="flex items-center justify-center gap-5" dir="ltr">
            <button type="button" onClick={() => c.step(-1)} className="h-16 w-16 rounded-full border-2 border-fuchsia-400 text-3xl">−</button>
            <span className="w-24 text-6xl font-black tabular-nums text-cyan-300">{c.qty}</span>
            <button type="button" onClick={() => c.step(1)} className="h-16 w-16 rounded-full border-2 border-cyan-300 text-3xl">+</button>
          </div>
          <button type="button" onClick={c.save} className="w-full rounded-full bg-gradient-to-l from-cyan-300 to-fuchsia-400 py-4 font-black text-slate-950">تأكيد الجرد ⚡</button>
          <button type="button" onClick={c.close} className="text-xs text-cyan-400">إلغاء</button>
        </div>
      ) : (
        <ul className="space-y-2">{ITEMS.map((i) => (
          <li key={i.id}><button type="button" disabled={c.done.includes(i.id)} onClick={() => c.open(i)}
            className={`${glass} flex w-full items-center gap-3 p-3 text-start disabled:opacity-30`}>
            <span className="text-2xl">{i.emoji}</span><span className="flex-1 text-sm font-bold">{i.name}</span>
            <span dir="ltr" className="font-mono text-xs text-fuchsia-300">{c.done.includes(i.id) ? '✓' : i.rack}</span>
          </button></li>
        ))}</ul>
      )}
    </Phone>
  );
  return (
    <Stage className="bg-[#04050f] text-cyan-50" phone={phone}>
      <h2 className="mb-4 font-mono text-xs tracking-[0.3em] text-fuchsia-400">MISSION CONTROL</h2>
      <div className="grid gap-4 sm:grid-cols-3">
        {[['منتج في الدورة', `${480 + c.done.length}`], ['بانتظار الاعتماد', '7'], ['تنبيه صلاحية', '12']].map(([l, v]) => (
          <div key={l} className={glass}><p className="text-4xl font-black text-cyan-300">{v}</p><p className="text-xs text-cyan-100/60">{l}</p></div>
        ))}
      </div>
      <div className={`${glass} mt-4`}>
        <p className="mb-3 text-sm font-black">نشاط الأسبوع</p>
        <div className="flex h-44 items-end gap-3">{WEEK.map(([d, v]) => (
          <div key={d} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <span className="text-xs text-cyan-200">{v}</span>
            <div className="w-full max-w-[24px] rounded-t bg-gradient-to-t from-fuchsia-500 to-cyan-300" style={{ height: `${v * 0.75}%` }} />
            <span className="text-[10px] text-cyan-100/50">{d}</span>
          </div>
        ))}</div>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">{ALERTS.map(([n, diff, note]) => (
        <div key={n} className={`${glass} flex items-center justify-between`}>
          <div><p className="text-sm font-bold">{n}</p><p className="text-xs text-cyan-100/50">{note}</p></div>
          <span dir="ltr" className="font-mono text-2xl font-black text-fuchsia-400">{diff}</span>
        </div>
      ))}</div>
    </Stage>
  );
}

/* 3 ─ Paper: editorial stock ledger */
function Paper() {
  const c = useCount();
  const phone = (
    <Phone frame="bg-stone-800" screen="bg-[#fbf7ec] p-5 font-serif text-stone-900">
      <div className="border-y-4 border-double border-stone-900 py-2 text-center">
        <p className="text-2xl font-black">دفتر الجرد</p>
        <p className="text-[11px]">ورقة اليوم · أحمد</p>
      </div>
      {c.active ? (
        <div className="animate-slide mt-6 text-center">
          <p className="text-sm">الرف <b dir="ltr">{c.active.rack}</b></p>
          <p className="text-2xl font-black">{c.active.name}</p>
          <div aria-hidden className="mx-auto my-4 h-14 w-56 bg-[repeating-linear-gradient(90deg,#1c1917_0_2px,transparent_2px_4px,#1c1917_4px_8px,transparent_8px_11px)]" />
          <p className="text-[110px] font-black leading-none">{c.qty}</p>
          <div className="my-4 grid grid-cols-4 gap-2" dir="ltr">{[-10, -1, 1, 10].map((n) => (
            <button key={n} type="button" onClick={() => c.step(n)} className="border-2 border-stone-900 py-2 font-black">{n > 0 ? `+${n}` : n}</button>
          ))}</div>
          <button type="button" onClick={c.save} className="w-full bg-stone-900 py-3 text-lg font-black text-[#fbf7ec]">خَتْم وحفظ</button>
          <button type="button" onClick={c.close} className="mt-2 text-sm underline">رجوع</button>
        </div>
      ) : (
        <ol className="mt-3">{ITEMS.map((i, n) => (
          <li key={i.id} className="border-b border-dashed border-stone-400">
            <button type="button" disabled={c.done.includes(i.id)} onClick={() => c.open(i)} className="flex w-full items-center gap-3 py-4 text-start">
              <span className="w-6 text-2xl font-black text-stone-400">{n + 1}</span>
              <span className={`flex-1 text-lg font-bold ${c.done.includes(i.id) ? 'line-through opacity-50' : ''}`}>{i.name}</span>
              {c.done.includes(i.id)
                ? <span className="-rotate-12 rounded border-2 border-red-700 px-2 text-xs font-black text-red-700">جُرد</span>
                : <span dir="ltr" className="text-sm">{i.rack}</span>}
            </button>
          </li>
        ))}</ol>
      )}
    </Phone>
  );
  return (
    <Stage className="bg-[#efe8d6] font-serif text-stone-900" phone={phone}>
      <div className="border-b-4 border-double border-stone-900 pb-2">
        <h2 className="text-4xl font-black">تقرير المدير</h2>
        <p className="text-sm">الدورة الثانية — {480 + c.done.length} من 1,200 صنفًا</p>
      </div>
      <p className="mt-4 text-8xl font-black">{Math.round((480 + c.done.length) / 12)}٪</p>
      <p className="max-w-md text-lg">أُنجز من الدورة. سارة أتمّت حصتها، وخالد يحتاج متابعة.</p>
      <table className="mt-6 w-full text-start">
        <thead><tr className="border-b-2 border-stone-900 text-sm"><th className="py-2 text-start">الموظف</th><th className="text-start">المنجز</th><th className="text-start">التقدم</th></tr></thead>
        <tbody>{STAFF.map(([name, value, total]) => (
          <tr key={name} className="border-b border-stone-400">
            <td className="py-3 text-lg font-bold">{name}</td><td dir="ltr" className="text-end">{value}/{total}</td>
            <td className="w-1/2 ps-4"><div className="h-3 border border-stone-900"><div className="h-full bg-stone-900" style={{ width: `${(value / total) * 100}%` }} /></div></td>
          </tr>
        ))}</tbody>
      </table>
      <h3 className="mt-6 text-xl font-black">ملاحظات تستحق النظر</h3>
      {ALERTS.map(([n, diff, note]) => <p key={n} className="border-b border-dashed border-stone-400 py-2">{n} — {note} <b dir="ltr">({diff})</b></p>)}
    </Stage>
  );
}

/* 4 ─ Game: levels, points and a podium */
function Game() {
  const c = useCount();
  const xp = c.done.length * 50;
  const phone = (
    <Phone frame="bg-violet-600" screen="bg-gradient-to-b from-violet-100 to-pink-100 p-4 text-violet-950">
      <div className="rounded-3xl bg-violet-600 p-4 text-white shadow-[0_6px_0_#4c1d95]">
        <div className="flex justify-between font-black"><span>المستوى 7 🏆</span><span>{xp} نقطة</span></div>
        <div className="mt-2 h-4 overflow-hidden rounded-full bg-violet-900"><div className="h-full rounded-full bg-yellow-300 transition-all" style={{ width: `${(c.done.length / ITEMS.length) * 100}%` }} /></div>
      </div>
      {c.active ? (
        <div className="animate-pop mt-5 rounded-[32px] bg-white p-5 text-center shadow-[0_8px_0_#c4b5fd]">
          <p className="text-8xl">{c.active.emoji}</p>
          <p className="text-lg font-black">{c.active.name}</p>
          <p className="my-3 text-7xl font-black text-violet-600">{c.qty}</p>
          <input type="range" min="0" max="80" value={c.qty} onChange={(e) => c.step(Number(e.target.value) - c.qty)} aria-label="الكمية" className="w-full accent-violet-600" />
          <button type="button" onClick={c.save} className="mt-4 w-full rounded-2xl bg-lime-400 py-4 text-lg font-black text-lime-950 shadow-[0_6px_0_#4d7c0f] active:translate-y-1 active:shadow-none">اجمع +50 ⭐</button>
          <button type="button" onClick={c.close} className="mt-4 text-sm font-bold text-violet-500">لاحقًا</button>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-2 gap-4">{ITEMS.map((i) => (
          <button key={i.id} type="button" disabled={c.done.includes(i.id)} onClick={() => c.open(i)}
            className={`rounded-3xl p-4 text-center transition-transform active:scale-95 ${c.done.includes(i.id) ? 'bg-lime-300' : 'bg-white shadow-[0_6px_0_#c4b5fd]'}`}>
            <span className="block text-5xl">{c.done.includes(i.id) ? '✅' : i.emoji}</span>
            <span className="mt-1 block text-xs font-black">{i.name}</span>
            <span dir="ltr" className="text-[11px] font-bold text-violet-500">{i.rack}</span>
          </button>
        ))}</div>
      )}
    </Phone>
  );
  const podium = [[STAFF[0], 'h-28 bg-slate-300', '🥈'], [STAFF[1], 'h-40 bg-yellow-300', '🥇'], [STAFF[3], 'h-20 bg-orange-300', '🥉']];
  return (
    <Stage className="bg-violet-50 text-violet-950" phone={phone}>
      <h2 className="text-3xl font-black">سباق الجرد 🚀</h2>
      <div className="mt-6 flex items-end justify-center gap-3 rounded-[32px] bg-white p-6 shadow-[0_8px_0_#ddd6fe]">
        {podium.map(([[name, value], style, medal]) => (
          <div key={name} className="w-28 text-center">
            <p className="text-4xl">{medal}</p><p className="font-black">{name}</p>
            <div className={`mt-2 flex items-center justify-center rounded-t-2xl text-2xl font-black ${style}`}>{value}</div>
          </div>
        ))}
      </div>
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        {[['🎯', 'الدورة', `${Math.round((480 + c.done.length) / 12)}%`, 'bg-pink-200'], ['⏳', 'بانتظارك', '7', 'bg-yellow-200'], ['⚠️', 'قرب الانتهاء', '12', 'bg-sky-200']].map(([icon, label, value, bg]) => (
          <div key={label} className={`rounded-3xl p-5 ${bg}`}><p className="text-3xl">{icon}</p><p className="text-4xl font-black">{value}</p><p className="font-bold">{label}</p></div>
        ))}
      </div>
      <div className="mt-6 space-y-3">{ALERTS.map(([n, diff, note]) => (
        <div key={n} className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-[0_5px_0_#ddd6fe]">
          <span className="flex-1 font-black">{n}<span className="block text-xs font-bold text-violet-400">{note}</span></span>
          <b dir="ltr" className="text-xl">{diff}</b>
          <button type="button" className="rounded-xl bg-violet-600 px-4 py-2 text-sm font-black text-white">اعتمد</button>
        </div>
      ))}</div>
    </Stage>
  );
}

/* 5 ─ Field: maximum contrast, glove-sized targets */
function Field() {
  const c = useCount();
  const next = c.pending[0];
  const shown = c.active;
  const phone = (
    <Phone frame="bg-yellow-400" screen="bg-black text-white">
      <div className="flex items-center justify-between bg-yellow-400 px-4 py-3 text-black">
        <span className="text-lg font-black">باقي</span><span className="text-5xl font-black">{c.pending.length}</span>
      </div>
      <div className="p-4 text-center">
        {shown ? (
          <>
            <p className="text-2xl font-black">{shown.name}</p>
            <p className="my-4 rounded-2xl border-4 border-white py-4 text-8xl font-black">{c.qty}</p>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" onClick={() => c.step(-1)} aria-label="إنقاص" className="rounded-2xl bg-zinc-800 py-6 text-6xl font-black">−</button>
              <button type="button" onClick={() => c.step(1)} aria-label="زيادة" className="rounded-2xl bg-zinc-800 py-6 text-6xl font-black">+</button>
            </div>
            <button type="button" onClick={c.save} className="mt-3 w-full rounded-2xl bg-green-500 py-7 text-3xl font-black text-black">✓ حفظ</button>
            <button type="button" onClick={c.close} className="mt-3 w-full rounded-2xl border-2 border-zinc-600 py-3 font-bold">رجوع</button>
          </>
        ) : next ? (
          <>
            <p className="mt-4 text-xl text-zinc-400">اذهب إلى الرف</p>
            <p dir="ltr" className="text-[96px] font-black leading-tight text-yellow-400">{next.rack}</p>
            <p className="text-3xl font-black">{next.name}</p>
            <p className="my-6 text-7xl">{next.emoji}</p>
            <button type="button" onClick={() => c.open(next)} className="w-full rounded-3xl bg-yellow-400 py-8 text-3xl font-black text-black">امسح الآن</button>
          </>
        ) : (
          <div className="pt-24"><p className="text-8xl">👍</p><p className="text-4xl font-black text-green-400">خلصت!</p>
            <button type="button" onClick={c.reset} className="mt-8 rounded-2xl border-2 border-white px-6 py-3 font-bold">من جديد</button></div>
        )}
      </div>
    </Phone>
  );
  return (
    <Stage className="bg-zinc-100 text-black" phone={phone}>
      <h2 className="text-3xl font-black">لوحة المدير — نظرة سريعة</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">{STAFF.map(([name, value, total]) => (
        <div key={name} className={`rounded-2xl border-4 border-black p-4 ${value === total ? 'bg-green-400' : value < total / 2 ? 'bg-red-400' : 'bg-yellow-300'}`}>
          <div className="flex justify-between text-2xl font-black"><span>{name}</span><span dir="ltr">{value}/{total}</span></div>
          <p className="font-bold">{value === total ? '✓ أنهى' : value < total / 2 ? '! متأخر' : '… يعمل'}</p>
        </div>
      ))}</div>
      <div className="mt-4 rounded-2xl border-4 border-black bg-white">{ALERTS.map(([n, diff, note]) => (
        <div key={n} className="flex items-center gap-4 border-b-2 border-black p-4 last:border-0">
          <b dir="ltr" className="w-14 text-3xl">{diff}</b>
          <span className="flex-1 text-xl font-black">{n}<span className="block text-sm font-bold text-zinc-500">{note}</span></span>
          <button type="button" className="rounded-xl bg-black px-5 py-3 font-black text-white">اعتماد</button>
        </div>
      ))}</div>
    </Stage>
  );
}

const DESIGNS = [['رَفّ العضوي', Rafif], ['نيون ليلي', Neon], ['دفتر ورقي', Paper], ['لعبة وتحدي', Game], ['ميداني ضخم', Field]];
const fromHash = () => Math.min(DESIGNS.length, Math.max(1, Number(location.hash.slice(1)) || 1)) - 1;

export default function Gallery() {
  const [index, setIndex] = useState(fromHash);
  useEffect(() => {
    const sync = () => setIndex(fromHash());
    addEventListener('hashchange', sync);
    return () => removeEventListener('hashchange', sync);
  }, []);
  const View = DESIGNS[index][1];
  return (
    <>
      <nav className="relative z-40 flex flex-wrap items-center justify-center gap-2 bg-black px-3 py-2">
        <span className="text-xs font-bold text-zinc-400">اختر التصميم:</span>
        {DESIGNS.map(([name], i) => (
          <a key={name} href={`#${i + 1}`} aria-current={i === index ? 'page' : undefined}
            className={`rounded-full px-3 py-1.5 text-xs font-black ${i === index ? 'bg-white text-black' : 'bg-zinc-800 text-zinc-200'}`}>
            {i + 1}. {name}
          </a>
        ))}
      </nav>
      <View />
    </>
  );
}
