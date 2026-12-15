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
