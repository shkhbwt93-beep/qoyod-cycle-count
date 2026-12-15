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
  <div className="h-3 overflow-hidden rounded-full bg-emerald-900/20">
    <div className="h-full bg-lime-400 transition-all" style={{ width: `${total ? (100 * value) / total : 0}%` }} />
  </div>
);

export const SignOut = () => (
  <button type="button" className="p-2" aria-label="تسجيل الخروج" onClick={() => supabase.auth.signOut()}>
    <LogOut />
  </button>
);
