import {
  ArrowRight, BellRing, CalendarClock, Camera, Check, Delete, Film, Keyboard, Lock, Mic, Minus, PackageX,
  Plus, ScanBarcode, ShieldCheck, Sparkles, Square, ThermometerSun, Video, X,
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

// DataWedge types the barcode as keystrokes, usually followed by Enter. The page does not wait for
// Enter: a code that matches a product opens at once, and anything else is taken after a short pause.
// Listening on the window means a scan is caught whichever control has focus.
function useScanner(onScan, onNfc, isKnown) {
  const handler = useRef(onScan);
  handler.current = onScan;
  const nfc = useRef(onNfc);
  nfc.current = onNfc;
  const known = useRef(isKnown);
  known.current = isKnown;
  useEffect(() => {
    let buffer = '';
    let last = 0;
    let fired = 0;
    let timer;
    const fire = () => {
      clearTimeout(timer);
      const code = buffer.trim();
      buffer = '';
      if (code.length < 3) return;
      fired = Date.now();
      document.activeElement?.blur?.();
      handler.current(code);
    };
    const onKey = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      const at = Date.now();
      if (at - last > 300) buffer = '';
      last = at;
      if (e.key === 'Enter' || e.key === 'Tab') {
        // Enter after a scan must never press whatever button has focus.
        if (buffer.trim().length >= 3 || at - fired < 600) { e.preventDefault(); e.stopPropagation(); }
        fire();
      } else if (e.key.length === 1) {
        buffer += e.key;
        clearTimeout(timer);
        if (known.current(buffer.trim())) fire();
        else timer = setTimeout(() => buffer.trim().length >= 6 && fire(), 150);
      }
    };
    const onTag = (e) => nfc.current(e.detail?.text?.trim() || '', e.detail?.uid);
    const onWedge = (e) => { const code = String(e.detail || '').trim(); if (code.length >= 3) { fired = Date.now(); document.activeElement?.blur?.(); handler.current(code); } };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('nfc-tag', onTag);
    window.addEventListener('dw-scan', onWedge);
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('nfc-tag', onTag); window.removeEventListener('dw-scan', onWedge); clearTimeout(timer); };
  }, []);
}

const MAX_MEDIA = 6;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const EXT = { 'image/jpeg': 'jpg', 'video/mp4': 'mp4', 'video/3gpp': '3gp', 'video/webm': 'webm', 'audio/webm': 'webm',
  'audio/mp4': 'm4a', 'audio/ogg': 'ogg' };
const extFor = (mime) => EXT[mime.split(';')[0]] || 'bin';
const fmtSize = (bytes) => (bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

// Photos are shrunk before upload: a shelf photo needs ~1280px, not 12 MP.
async function shrinkImage(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('تعذّر قراءة الصورة'))), 'image/jpeg', 0.72));
}

// WhatsApp-style bar: a text note plus photo, video and voice attachments.
function Composer({ session, set, onError }) {
  const { note, media } = session;
  const photo = useRef(null);
  const clip = useRef(null);
  const recorder = useRef(null);
  const [seconds, setSeconds] = useState(null); // null = not recording
  const full = media.length >= MAX_MEDIA;
  const add = (item) => set({ media: [...session.media, { id: crypto.randomUUID(), ...item, url: URL.createObjectURL(item.blob) }] });
  const remove = (item) => { URL.revokeObjectURL(item.url); set({ media: media.filter((m) => m.id !== item.id) }); };

  const pick = (kind) => async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (kind === 'image') {
        const blob = await shrinkImage(file);
        add({ kind, blob, mime: 'image/jpeg', size: blob.size });
      } else {
        if (file.size > MAX_VIDEO_BYTES) throw new Error('الفيديو أكبر من 50 ميغابايت. صوّر مقطعًا أقصر');
        add({ kind, blob: file, mime: file.type || 'video/mp4', size: file.size });
      }
    } catch (err) { onError(err.message); }
  };

  useEffect(() => {
    if (seconds === null) return undefined;
    if (seconds >= 120) { recorder.current?.stop(); return undefined; }
    const t = setTimeout(() => setSeconds(seconds + 1), 1000);
    return () => clearTimeout(t);
  }, [seconds]);
  useEffect(() => () => recorder.current?.state === 'recording' && recorder.current.stop(), []);

  const toggleRecord = async () => {
    if (recorder.current?.state === 'recording') return recorder.current.stop();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported(m));
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks = [];
      rec.ondataavailable = (ev) => ev.data.size && chunks.push(ev.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setSeconds(null);
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        if (blob.size) add({ kind: 'audio', blob, mime: blob.type, size: blob.size });
      };
      recorder.current = rec;
      rec.start();
      setSeconds(0);
    } catch { onError('لم يُسمح باستخدام المايكروفون. فعّل الإذن من إعدادات التطبيق'); }
  };

  const round = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full disabled:opacity-30';
  return (
    <div className="space-y-2">
      <p className="text-sm font-extrabold text-emerald-100">ملاحظة <span className="font-normal text-emerald-200/60">(اختياري)</span></p>
      {media.length > 0 && (
        <ul className="flex gap-2 overflow-x-auto pb-1">
          {media.map((m) => (
            <li key={m.id} className="relative shrink-0">
              {m.kind === 'image' ? <img src={m.url} alt="" className="h-16 w-16 rounded-xl object-cover" /> : (
                <span className="flex h-16 w-16 flex-col items-center justify-center rounded-xl bg-white/10 text-[10px] font-bold text-emerald-100">
                  {m.kind === 'video' ? <Film className="h-6 w-6" /> : <Mic className="h-6 w-6" />}<span dir="ltr">{fmtSize(m.size)}</span>
                </span>
              )}
              <button type="button" aria-label="حذف المرفق" onClick={() => remove(m)}
                className="absolute -top-1.5 -end-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-rose-500 text-white"><X className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-1.5 rounded-full bg-white/10 p-1.5">
        {seconds === null ? (
          <input value={note} maxLength={500} onChange={(e) => set({ note: e.target.value })} placeholder="اكتب ملاحظة…" aria-label="ملاحظة"
            className="min-w-0 flex-1 bg-transparent px-3 py-2 text-white placeholder:text-emerald-200/40 focus:outline-none" />
        ) : (
          <span className="flex-1 px-3 font-bold text-rose-300"><span className="animate-pulse">●</span> يسجّل… <span dir="ltr">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span></span>
        )}
        <input ref={photo} type="file" accept="image/*" capture="environment" hidden onChange={pick('image')} />
        <input ref={clip} type="file" accept="video/*" capture="environment" hidden onChange={pick('video')} />
        <button type="button" aria-label="إرفاق صورة" disabled={full || seconds !== null} onClick={() => photo.current.click()} className={`${round} bg-white/10 text-white`}><Camera /></button>
        <button type="button" aria-label="إرفاق فيديو" disabled={full || seconds !== null} onClick={() => clip.current.click()} className={`${round} bg-white/10 text-white`}><Video /></button>
        <button type="button" aria-label={seconds === null ? 'تسجيل صوتي' : 'إيقاف التسجيل'} disabled={full && seconds === null} onClick={toggleRecord}
          className={`${round} ${seconds === null ? 'bg-lime-300 text-slate-900' : 'bg-rose-500 text-white'}`}>{seconds === null ? <Mic /> : <Square className="h-5 w-5" />}</button>
      </div>
    </div>
  );
}

function CountScreen({ session, set, busy, error, onSave, onBack, onMediaError }) {
  const { task, qty, typed, expiry, condition, touched } = session;
  const shown = typed ?? String(qty);
  const ready = (qty > 0 || touched) && expiry !== null && typed === null;
  const bump = (n) => set({ qty: Math.min(MAX_QTY, Math.max(0, qty + n)), touched: true });
  const press = (k) => {
    const base = k === 'del' ? (typed ?? '').slice(0, -1) : k === 'clr' ? '' : (typed ?? '') + k;
    set({ typed: base.replace(/^0+(?=\d)/, '').slice(0, 5), touched: true });
  };
  const commit = () => set({ qty: Number(typed || 0), typed: null });
  const label = busy ? (session.progress || 'جارٍ الحفظ…') : typed !== null ? 'اضغط تم لتثبيت الرقم'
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

      <Composer session={session} set={set} onError={onMediaError} />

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
      const { task, qty, expiry, condition, manual, touched, note } = session;
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ id: task.task_id, qty, expiry, condition, manual, touched, note }));
    }
  }, [session]);
  useEffect(() => {
    if (session || !tasks.data) return;
    try {
      const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      const task = draft && pending.find((t) => t.task_id === draft.id);
      if (task) setSession({ task, typed: null, note: '', media: [], ...draft });
      else if (draft) localStorage.removeItem(DRAFT_KEY);
    } catch { localStorage.removeItem(DRAFT_KEY); }
  }, [tasks.data]);

  const patch = (changes) => setSession((s) => (s ? { ...s, ...changes } : s));
  const close = () => {
    localStorage.removeItem(DRAFT_KEY);
    session?.media.forEach((m) => URL.revokeObjectURL(m.url));
    setSession(null);
    setSaveError('');
  };
  const open = (task, manual, qty = 0) => {
    setMessage(null);
    setSaveError('');
    setSession({ task, manual, qty, typed: null, expiry: null, condition: 'good', touched: qty > 0, note: '', media: [] });
  };

  const onScan = (raw) => {
    if (alert || busy || flash) return;
    const known = (c) => list.some((t) => t.barcode === c || t.sku === c);
    // A sticker may hold a link or a sentence ending in the code.
    const tail = raw.split(/[\s/?=&#:]+/).filter(Boolean).pop();
    const code = !known(raw) && tail && known(tail) ? tail : raw;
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
  const onNfc = (text, uid) => {
    if (text) return onScan(text);
    beep(false);
    setMessage({ ok: false, text: `ملصق NFC بلا بيانات (${uid}). اكتب عليه باركود المنتج أو رمزه` });
  };
  useScanner(onScan, onNfc, (c) => list.some((t) => t.barcode === c || t.sku === c));

  const startUpload = (m, taskId) => {
    if (m.path) return Promise.resolve();
    if (!m.promise) {
      const path = `${profile.id}/${taskId}/${m.id}.${extFor(m.mime)}`;
      m.promise = supabase.storage.from('count-media').upload(path, m.blob, { contentType: m.mime.split(';')[0], upsert: false })
        .then(({ error }) => {
          // A retry after a lost response finds the file already there; that is fine.
          if (error && !/already exists|duplicate/i.test(error.message)) throw new Error(error.message);
          m.path = path;
        })
        .catch((e) => { m.promise = null; throw e; });
    }
    return m.promise;
  };
  useEffect(() => {
    if (!session?.task) return;
    session.media.forEach((m) => { if (!m.path && !m.promise) startUpload(m, session.task.task_id).catch(() => {}); });
  }, [session?.media]);

  const save = async () => {
    if (busy) return;
    const { task, qty, expiry, condition, manual, note, media } = session;
    setBusy(true);
    setSaveError('');
    try {
      if (expiry && new Date(expiry) < new Date(Date.now() - 86_400_000) && condition === 'good') {
        throw new Error('تاريخ الانتهاء مضى. غيّر الحالة إلى "قارب الانتهاء" أو "تالف" أو صحّح التاريخ');
      }
      // Files start uploading the moment they are attached; here we only wait for any still running.
      patch({ progress: 'جارٍ رفع المرفقات…' });
      await Promise.all(media.map((m) => startUpload(m, task.task_id)));
      await q(supabase.rpc('submit_count', {
        p_task_id: task.task_id, p_actual_qty: qty, p_expiry: expiry || null, p_production: null,
        p_condition: condition, p_notes: [manual && '[اختيار يدوي بدون مسح]', note.trim()].filter(Boolean).join(' ') || null,
        p_attachments: media.map(({ kind, path, mime, size }) => ({ kind, path, mime: mime.split(';')[0], size })),
      }));
      beep();
      localStorage.removeItem(DRAFT_KEY);
      media.forEach((m) => URL.revokeObjectURL(m.url));
      setSession(null);
      setFlash(task);
      tasks.reload();
    } catch (e) {
      beep(false);
      patch({ progress: '' });
      setSaveError(friendly(e.message));
    } finally {
      setBusy(false);
    }
  };

  const acknowledge = async () => {
    await supabase.rpc('mark_notification_read', { p_id: alert.id });
    alerts.reload();
  };
  // Typing a full code opens the product straight away; Enter is only needed for odd codes.
  const typeCode = (value) => {
    const code = value.trim();
    if (code && list.some((t) => t.barcode === code || t.sku === code)) { setTyping(''); return onScan(code); }
    setTyping(value);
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
          <CountScreen session={session} set={patch} busy={busy} error={saveError} onSave={save} onBack={close} onMediaError={setSaveError} />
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

                <button type="button" onClick={() => window.ZebraScan?.softScan()}
                  className="flex h-24 w-full flex-col items-center justify-center gap-1 rounded-3xl border-2 border-dashed border-lime-300/60 text-lime-200 active:bg-lime-300/10">
                  <ScanBarcode className="h-8 w-8" />
                  <span className="text-sm font-black">امسح باركود المنتج</span>
                </button>

                <form onSubmit={typedScan} className="flex gap-2">
                  <input value={typing} onChange={(e) => typeCode(e.target.value)} dir="ltr" inputMode="numeric"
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
