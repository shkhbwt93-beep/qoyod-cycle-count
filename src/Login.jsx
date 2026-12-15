import { ScanBarcode } from 'lucide-react';
import { useState } from 'react';
import { isSecretKey, supabase, useAction } from './lib';
import { Notice } from './ui';

const Shell = ({ title, onSubmit, children }) => (
  <main className="flex min-h-screen items-center justify-center p-4">
    <form className="card w-full max-w-sm space-y-4" onSubmit={onSubmit}>
      <ScanBarcode className="mx-auto h-16 w-16 text-emerald-800" />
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
