// Runs schema.sql on an in-process Postgres with minimal Supabase stand-ins (no pg_cron/realtime).
import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { before } from 'node:test';

const db = new PGlite();
const [ADMIN, S1, S2] = [1, 2, 3].map((n) => `00000000-0000-0000-0000-00000000000${n}`);
const rows = async (sql, args) => (await db.query(sql, args)).rows;
const one = async (sql, args) => (await rows(sql, args))[0];

async function as(user, fn, role = 'authenticated') {
  await db.exec(`set request.jwt.claim.sub = '${user}'; set role ${role}`);
  try { return await fn(); } finally { await db.exec('reset role; reset request.jwt.claim.sub'); }
}
const generate = async () => (await one('select generate_daily_tasks() as r')).r;
const countAll = (user) => as(user, async () => {
  const tasks = (await rows('select * from get_my_tasks()')).filter((t) => t.status === 'pending');
  for (const t of tasks) await db.query('select submit_count($1, 8)', [t.task_id]);
  return tasks.map((t) => t.product_id);
});
const nextDay = () => db.exec('update daily_tasks set task_date = task_date - 1');

before(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;`);
  await db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${ADMIN}', 'a@x', '{"role":"admin"}'), ('${S1}', 's1@x', null), ('${S2}', 's2@x', null);`);
  assert.equal((await one(`select count(*)::int as n from users_profiles where role = 'admin' or is_active`)).n, 0);
  await db.exec(`
    update users_profiles set is_active = true;
    update users_profiles set role = 'admin' where id = '${ADMIN}';
    update system_settings set tasks_per_staff_daily = 40, qoyod_api_key = 'secret';
    insert into products (qoyod_product_id, name, system_qty)
      select g, 'p' || g, 10 from generate_series(1, 100) g;`);
});

test('quota assignment is idempotent, notifies, and follows quota changes', async () => {
  assert.equal((await generate()).assigned, 80);
  assert.equal((await generate()).assigned, 0);
  assert.equal((await one('select count(*)::int as n from notifications where is_mandatory')).n, 2);
  await db.exec(`update users_profiles set daily_quota = 10 where id = '${S1}'`);
  await generate();
  assert.equal((await one(`select count(*)::int as n from daily_tasks where assigned_to = '${S1}'`)).n, 10);
  await db.exec('update users_profiles set daily_quota = null');
  await generate();
});

test('staff count blind and cannot escalate', async () => {
  await as(S1, async () => {
    for (const table of ['products', 'inventory_counts', 'system_settings']) {
      const found = await rows(`select id from ${table}`);
      assert.equal(found.length, 0, table);
    }
    const task = (await rows('select * from get_my_tasks()'))[0];
    assert.ok(!('system_qty' in task));
    const submit = () => one('select submit_count($1, 7) as id', [task.task_id]);
    assert.equal((await submit()).id, (await submit()).id);
    await db.exec(`update users_profiles set role = 'admin' where id = '${S1}'`);
    await assert.rejects(rows('select generate_daily_tasks()'), /permission denied/);
    await assert.rejects(rows('select admin_dashboard()'), /not allowed/);
    await assert.rejects(rows('select qoyod_api_key from system_settings'), /permission denied/);
  });
  await as('', () => assert.rejects(rows('select * from get_my_tasks()'), /permission denied/), 'anon');
  assert.equal((await one(`select role from users_profiles where id = '${S1}'`)).role, 'staff');
  const count = await one('select system_qty_snapshot, variance from inventory_counts');
  assert.deepEqual([Number(count.system_qty_snapshot), Number(count.variance)], [10, -3]);
});

test('admin reviews, rejects, and never reads the API key', async () => {
  await as(ADMIN, async () => {
    await assert.rejects(rows('select qoyod_api_key from system_settings'), /permission denied/);
    assert.equal((await one('select has_qoyod_key from system_settings')).has_qoyod_key, true);
    const { r } = await one('select admin_dashboard() as r');
    assert.equal(r.total_products, 100);
    assert.equal(r.counted_in_cycle, 1);
    const c = await one('select id, product_id from inventory_counts');
    await db.query('select reject_count($1)', [c.id]);
    assert.equal((await one('select cycle_number from products where id = $1', [c.product_id])).cycle_number, 0);
  });
});

test('a cycle covers every product once, then reshuffles', async () => {
  await db.exec(`
    delete from inventory_counts; delete from daily_tasks;
    update products set cycle_number = 0; update system_settings set current_cycle = 1;`);
  const order = { 1: [], 2: [] };
  for (let day = 0; day < 6; day++) {
    const { cycle } = await generate();
    if (cycle > 2) break;
    for (const user of [S1, S2]) {
      const counted = await countAll(user);
      const now = (await one('select current_cycle from system_settings')).current_cycle;
      order[now]?.push(...counted);
    }
    await nextDay();
  }
  assert.equal(order[1].length, 100);
  assert.equal(new Set(order[1]).size, 100);
  assert.ok(order[2].length > 0);
  assert.equal(new Set(order[2]).size, order[2].length);
  assert.notDeepEqual(order[2], order[1].slice(0, order[2].length));
});
