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
// Medium-quiet tone plus a very light buzz: a scan is confirmed without being loud.
export function beep(ok = true) {
  navigator.vibrate?.(ok ? 25 : [35, 70, 35]);
  audio ??= new AudioContext();
  audio.resume();
  (ok ? [[1200, 0]] : [[300, 0], [300, 0.2]]).forEach(([frequency, at]) => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    const start = audio.currentTime + at;
    gain.gain.setValueAtTime(0.06, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.14);
    osc.connect(gain).connect(audio.destination);
    osc.start(start);
    osc.stop(start + 0.15);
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
