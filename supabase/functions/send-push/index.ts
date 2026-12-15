import { HttpError, must, serve } from '../_shared/http.ts';

// Delivers one notification to the recipient's devices through Firebase Cloud Messaging (HTTP v1).
// FIREBASE_SERVICE_ACCOUNT holds the service-account JSON as a function secret.
const b64 = (data: ArrayBuffer | string) => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

async function accessToken(account: { client_email: string; private_key: string }) {
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64(JSON.stringify({
    iss: account.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  }))}`;
  const pem = account.private_key.replace(/-----[^-]+-----|\s/g, '');
  const key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64(signature)}` }),
  });
  const body = await res.json();
  if (!body.access_token) throw new Error(`google auth failed: ${body.error_description ?? body.error}`);
  return body.access_token as string;
}

serve(async (req, { db }) => {
  const { notification_id } = await req.json();
  const raw = Deno.env.get('FIREBASE_SERVICE_ACCOUNT');
  if (!raw) throw new HttpError(500, 'FIREBASE_SERVICE_ACCOUNT is not set');
  const account = JSON.parse(raw);
  const note = must(await db.from('notifications').select('user_id, title, message').eq('id', notification_id).single());
  const tokens = must(await db.from('device_tokens').select('token').eq('user_id', note.user_id)).map((t) => t.token);
  if (!tokens.length) return { sent: 0 };
  const bearer = await accessToken(account);
  let sent = 0;
  for (const token of tokens) {
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
      method: 'POST', headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: { token, data: { title: note.title, message: note.message }, android: { priority: 'HIGH' } } }),
    });
    if (res.ok) sent++;
    else if (res.status === 404 || res.status === 400) await db.from('device_tokens').delete().eq('token', token); // stale token
    else console.error('fcm', res.status, await res.text());
  }
  return { sent };
}, { allowCron: true });
