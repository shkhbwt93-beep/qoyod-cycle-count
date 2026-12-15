import { LogOut } from 'lucide-react';
import { supabase } from './lib';

export const Notice = ({ message, dark }) => message && (
  <p role="status" className={dark ? `rounded-2xl p-3 text-sm font-bold ${message.ok ? 'bg-lime-300/20 text-lime-100' : 'bg-rose-500/20 text-rose-100'}`
    : `rounded-lg border-2 p-3 font-bold ${message.ok
    ? 'border-green-700 bg-green-100 text-green-900' : 'border-red-700 bg-red-100 text-red-900'}`}>
    {message.text}
  </p>
);

export const ErrorLine = ({ error, dark }) => (error ? <Notice dark={dark} message={{ ok: false, text: error }} /> : null);

export const Progress = ({ value, total, dark }) => (
  <div className={`h-3 overflow-hidden rounded-full ${dark ? 'bg-white/15' : 'bg-emerald-900/20'}`}>
    <div className="h-full bg-lime-400 transition-all" style={{ width: `${total ? (100 * value) / total : 0}%` }} />
  </div>
);

export const SignOut = () => (
  <button type="button" className="p-2" aria-label="تسجيل الخروج" onClick={() => supabase.auth.signOut()}>
    <LogOut />
  </button>
);

export function Ring({ value, total, size = 84, stroke = 9, light }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={light ? '#0b3d2e1f' : '#ffffff1a'} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={light ? '#65a30d' : '#bef264'} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - (total ? value / total : 0))} className="transition-all duration-700" />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span dir="ltr" className={`text-xl font-black ${light ? 'text-emerald-950' : 'text-white'}`}>{value}/{total}</span>
      </div>
    </div>
  );
}
