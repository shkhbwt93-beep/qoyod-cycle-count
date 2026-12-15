import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

export const serviceClient = () =>
  createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

export type Db = ReturnType<typeof serviceClient>;
export type Caller = { db: Db; userId: string | null };

async function authorize(req: Request, db: Db, allowCron: boolean): Promise<string | null> {
  const secret = Deno.env.get('CRON_SECRET');
  if (allowCron && secret && req.headers.get('x-cron-secret') === secret) return null;
  const token = req.headers.get('Authorization')?.replace(/^Bearer /, '');
  if (!token) throw new HttpError(401, 'unauthorized');
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'unauthorized');
  const { data: profile } = await db.from('users_profiles')
    .select('role, is_active').eq('id', data.user.id).single();
  if (!profile?.is_active || profile.role !== 'admin') throw new HttpError(403, 'admin only');
  return data.user.id;
}

export function serve(handler: (req: Request, caller: Caller) => Promise<unknown>, { allowCron = false } = {}) {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
    try {
      const db = serviceClient();
      const userId = await authorize(req, db, allowCron);
      return json(await handler(req, { db, userId }));
    } catch (e) {
      console.error(e);
      return json({ error: (e as Error).message }, e instanceof HttpError ? e.status : 500);
    }
  });
}

export function must<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data;
}
