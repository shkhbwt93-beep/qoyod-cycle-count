// Local preview only: a minimal Supabase stand-in that runs the real schema.sql (RLS, RPCs, cycle
// algorithm) in memory, then starts `npm run dev` against it. Data resets on every start.
// Not emulated: Qoyod, Realtime (the UI still refreshes every minute and on tab focus).
import { PGlite } from '@electric-sql/pglite';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const API_PORT = 54321;
const PASSWORD = 'demo1234';
const USERS = {
  'admin@demo.local': { id: '00000000-0000-0000-0000-000000000001', name: 'المدير التجريبي', role: 'admin' },
  'staff@demo.local': { id: '00000000-0000-0000-0000-000000000002', name: 'موظف تجريبي', role: 'staff' },
  'staff2@demo.local': { id: '00000000-0000-0000-0000-000000000003', name: 'موظف ثانٍ', role: 'staff' },
};

const db = new PGlite();
const query = async (sql, args) => (await db.query(sql, args)).rows;
const json = async (sql, args) =>
  (await query(`select coalesce(jsonb_agg(t), '[]') as r from (${sql}) t`, args))[0].r;

let queue = Promise.resolve();
const exclusive = (fn) => (queue = queue.then(fn, fn));
async function as(uid, fn) {
  await db.exec(`set request.jwt.claim.sub = '${uid}'; set role authenticated`);
  try { return await fn(); } finally { await db.exec('reset role; reset request.jwt.claim.sub'); }
}

async function seed() {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;`);
  await db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  for (const [email, u] of Object.entries(USERS)) {
    await query('insert into auth.users values ($1, $2, $3)', [u.id, email, { full_name: u.name }]);
    await query('update users_profiles set role = $2, is_active = true where id = $1', [u.id, u.role]);
  }
  await db.exec(`
    insert into products (qoyod_product_id, sku, barcode, name, category, location_rack, system_qty)
    select g, 'SKU-' || lpad(g::text, 4, '0'), '628100' || lpad(g::text, 7, '0'),
           item || ' ' || size || ' #' || g, category,
           chr(65 + g % 6) || '-' || lpad((g % 24 + 1)::text, 2, '0'), 5 + g % 40
    from generate_series(1, 1200) g
    cross join lateral (select
      (array['حليب','أرز بسمتي','زيت دوار الشمس','سكر','شاي','قهوة عربية','تمر','مكرونة','تونة','عسل'])[g % 10 + 1] as item,
      (array['250 جم','500 جم','1 كجم','2 كجم','1 لتر'])[g % 5 + 1] as size,
      (array['ألبان','حبوب','زيوت','بقالة','مشروبات'])[g % 5 + 1] as category) x;
    select generate_daily_tasks();`);

  // A few finished counts from the second employee so the review screen has content.
  const second = USERS['staff2@demo.local'].id;
  await as(second, async () => {
    const tasks = await query('select task_id from get_my_tasks() limit 6');
    const samples = [[-3, 20, 'good'], [0, 200, 'good'], [2, 400, 'good'], [-1, -5, 'damaged'],
      [0, 45, 'near_expiry'], [-6, 300, 'bad_storage']];
    for (const [i, t] of tasks.entries()) {
      const [delta, days, condition] = samples[i];
      await db.exec('reset role');
      const [{ qty }] = await query(
        'select system_qty as qty from products p join daily_tasks d on d.product_id = p.id where d.id = $1', [t.task_id]);
      await db.exec('set role authenticated');
      await query('select submit_count($1, $2, current_date + $3::int, null, $4)',
        [t.task_id, Math.max(Number(qty) + delta, 0), days, condition]);
    }
  });
}

const ident = (name) => {
  if (!/^[a-z_]+$/.test(name)) throw new Error(`bad identifier: ${name}`);
  return name;
};

// The PostgREST filters this UI uses: eq, neq, lte, order, limit.
function clauses(params, args, alias) {
  const where = [];
  let tail = '';
  for (const [key, value] of params) {
    if (key === 'select' || key === 'columns') continue;
    if (key === 'order') { const [col, dir] = value.split('.'); tail = ` order by ${alias}.${ident(col)} ${dir === 'desc' ? 'desc' : 'asc'}${tail}`; continue; }
    if (key === 'limit') { tail += ` limit ${Number(value) || 200}`; continue; }
    const [op, ...rest] = value.split('.');
    args.push(rest.join('.'));
    where.push(`${alias}.${ident(key)} ${{ eq: '=', neq: '<>', lte: '<=' }[op]} $${args.length}`);
  }
  return (where.length ? ` where ${where.join(' and ')}` : '') + tail;
}

async function table(method, name, params, body) {
  const t = ident(name);
  const args = [];
  if (method === 'GET') {
    if (t === 'inventory_counts') {
      return json(`select c.*, jsonb_build_object('name', p.name, 'sku', p.sku, 'location_rack', p.location_rack) as products,
          jsonb_build_object('full_name', u.full_name) as counter
        from inventory_counts c join products p on p.id = c.product_id
        join users_profiles u on u.id = c.counted_by${clauses(params, args, 'c')}`, args);
    }
    const columns = (params.get('select') || '*').split(',').map((c) => c.trim()).map((c) => (c === '*' ? c : ident(c)));
    return json(`select ${columns.join(', ')} from ${t} x${clauses(params, args, 'x')}`, args);
  }
  if (method === 'PATCH') {
    const set = Object.entries(body).map(([k, v]) => `${ident(k)} = $${args.push(v)}`);
    await query(`update ${t} x set ${set.join(', ')}${clauses(params, args, 'x')}`, args);
    return [];
  }
  for (const row of [body].flat()) {
    const keys = Object.keys(row).map(ident);
    await query(`insert into ${t} (${keys}) values (${keys.map((_, i) => `$${i + 1}`)})`, Object.values(row));
  }
  return [];
}

async function rpc(name, body) {
  const keys = Object.keys(body);
  const call = `${ident(name)}(${keys.map((k, i) => `${ident(k)} => $${i + 1}`).join(', ')})`;
  if (name === 'get_my_tasks') return json(`select * from ${call}`);
  return (await query(`select ${call} as r`, Object.values(body)))[0].r;
}

// Stand-ins for the Edge Functions. Nothing is ever sent to Qoyod.
async function edge(uid, name, body) {
  const [me] = await query('select role from users_profiles where id = $1 and is_active', [uid]);
  if (me?.role !== 'admin') return [403, { error: 'admin only' }];
  if (name === 'generate-daily-tasks') return [200, (await query('select generate_daily_tasks() as r'))[0].r];
  if (name === 'sync-products') return [400, { error: 'وضع تجريبي: لا يوجد اتصال بقيود' }];
  await query(`update inventory_counts set admin_status = 'approved', approved_by = $2, approved_at = now()
               where id = $1 and admin_status = 'pending_approval'`, [body.count_id, uid]);
  const [s] = await query('select auto_sync_enabled from system_settings');
  if (!s.auto_sync_enabled) return [200, { approved: true, sync_status: 'not_sent', note: 'إرسال التسويات معطّل' }];
  await query(`update inventory_counts set sync_status = 'sent', synced_to_qoyod = true where id = $1`, [body.count_id]);
  return [200, { approved: true, sync_status: 'sent', note: 'محاكاة فقط: لم يُرسل شيء إلى قيود' }];
}

const session = (email) => {
  const { id } = USERS[email];
  const token = `demo.${id}.local`;
  return { access_token: token, refresh_token: token, token_type: 'bearer', expires_in: 86400,
    user: { id, email, aud: 'authenticated' } };
};

async function route(req, url, body) {
  if (url.pathname === '/auth/v1/token') {
    const email = body.email?.trim().toLowerCase()
      ?? Object.keys(USERS).find((e) => body.refresh_token?.includes(USERS[e].id));
    if (!USERS[email] || (body.email && body.password !== PASSWORD)) {
      return [400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' }];
    }
    return [200, session(email)];
  }
  if (url.pathname === '/auth/v1/logout') return [204];
  const uid = req.headers.authorization?.split('.')[1];
  if (!Object.values(USERS).some((u) => u.id === uid)) return [401, { message: 'unauthorized' }];
  const [, area, , first, second] = url.pathname.split('/');
  return exclusive(async () => {
    if (area === 'functions') return edge(uid, first, body);
    return as(uid, async () => {
      if (first === 'rpc') return [200, await rpc(second, body)];
      const rows = await table(req.method, first, url.searchParams, body);
      return [200, req.headers.accept?.includes('pgrst.object') ? rows[0] : rows];
    });
  });
}

await seed();

createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] || '*');
  if (req.method === 'OPTIONS') return res.writeHead(204).end();
  let status, data;
  try {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    [status, data] = await route(req, new URL(req.url, 'http://localhost'), raw ? JSON.parse(raw) : {});
  } catch (e) {
    console.error(req.method, req.url, e.message);
    [status, data] = [400, { message: e.message }];
  }
  res.writeHead(status, { 'Content-Type': 'application/json' }).end(status === 204 ? undefined : JSON.stringify(data ?? null));
}).listen(API_PORT, '127.0.0.1', () => {
  console.log(`demo API ready on ${API_PORT}; accounts: ${Object.keys(USERS).join(', ')} / ${PASSWORD}`);
  const vite = spawn('npm', ['run', 'dev', '--', '--host', '127.0.0.1', '--port', '5180', '--strictPort', '--bypass-lock'], {
    stdio: 'inherit',
    env: { ...process.env, VITE_SUPABASE_URL: `http://127.0.0.1:${API_PORT}`, VITE_SUPABASE_ANON_KEY: 'demo' },
  });
  vite.on('exit', (code) => process.exit(code ?? 0));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => vite.kill(signal));
});
