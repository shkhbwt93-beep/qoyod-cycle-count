-- Zebra x Qoyod cycle counting: tables, RLS, RPCs, cycle algorithm, cron.

create table public.users_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role text not null default 'staff' check (role in ('admin','staff')),
  device_id text,
  is_active boolean not null default false,
  daily_quota int check (daily_quota between 0 and 500)  -- null = system default
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  qoyod_product_id bigint unique,
  sku text,
  barcode text,
  name text not null,
  category text,
  location_rack text,
  system_qty numeric not null default 0,
  unit_cost numeric,
  is_active boolean not null default true,
  last_counted_at timestamptz,
  cycle_number int not null default 0      -- last cycle in which the product was counted
);
create index on public.products (barcode);
create index on public.products (sku);
create index on public.products (cycle_number) where is_active;

create table public.daily_tasks (
  id uuid primary key default gen_random_uuid(),
  task_date date not null,
  assigned_to uuid not null references public.users_profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','completed')),
  created_at timestamptz not null default now()
);
create unique index daily_tasks_one_pending on public.daily_tasks (product_id) where status = 'pending';
create index on public.daily_tasks (assigned_to, task_date);
create index on public.daily_tasks (product_id, task_date);

create table public.inventory_counts (
  id uuid primary key default gen_random_uuid(),
  task_id uuid unique references public.daily_tasks(id) on delete set null,
  product_id uuid not null references public.products(id),
  counted_by uuid not null references public.users_profiles(id),
  actual_qty numeric not null check (actual_qty >= 0),
  system_qty_snapshot numeric not null,
  variance numeric generated always as (actual_qty - system_qty_snapshot) stored,
  expiry_date date,
  production_date date,
  storage_condition text not null default 'good'
    check (storage_condition in ('good','damaged','near_expiry','bad_storage')),
  notes text,
  attachments jsonb not null default '[]'::jsonb check (jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) <= 6),
  admin_status text not null default 'pending_approval'
    check (admin_status in ('pending_approval','approved','rejected')),
  approved_by uuid references public.users_profiles(id),
  approved_at timestamptz,
  synced_to_qoyod boolean not null default false,
  sync_status text not null default 'not_sent'
    check (sync_status in ('not_sent','sending','sent','not_needed','failed','unknown')),
  sync_error text,
  qoyod_adjustment_id bigint,
  counted_at timestamptz not null default now(),
  check (expiry_date is null or production_date is null or expiry_date >= production_date)
);
create index on public.inventory_counts (admin_status, counted_at desc);
create index on public.inventory_counts (expiry_date) where expiry_date is not null;

create table public.system_settings (
  id int primary key default 1 check (id = 1),
  tasks_per_staff_daily int not null default 20 check (tasks_per_staff_daily between 1 and 500),
  cycle_target_days int not null default 30 check (cycle_target_days > 0),
  near_expiry_alert_days int not null default 90 check (near_expiry_alert_days >= 0),
  qoyod_api_key text,
  qoyod_base_url text not null default 'https://api.qoyod.com/2.0'
    check (qoyod_base_url ~ '^https://(api|www)\.qoyod\.com/2\.0$'),  -- the key is never sent elsewhere
  auto_sync_enabled boolean not null default false,
  qoyod_inventory_id bigint,
  qoyod_revenue_account_id bigint,
  qoyod_expense_account_id bigint,
  current_cycle int not null default 1,
  last_sync_at timestamptz,
  last_sync_error text,
  has_qoyod_key boolean generated always as (coalesce(qoyod_api_key, '') <> '') stored
);
insert into public.system_settings (id) values (1);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users_profiles(id) on delete cascade,
  title text not null,
  message text not null,
  is_mandatory boolean not null default false,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.notifications (user_id, is_read, created_at desc);

---------------------------------------------------------------- helpers
create function public.riyadh_today() returns date language sql stable
  as $$ select (now() at time zone 'Asia/Riyadh')::date $$;

create function public.is_active_user() returns boolean
language sql stable security definer set search_path = public, pg_temp
  as $$ select exists (select 1 from users_profiles where id = auth.uid() and is_active) $$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp
  as $$ select exists (select 1 from users_profiles where id = auth.uid() and is_active and role = 'admin') $$;

-- New accounts start inactive; an admin activates them. Sign-up metadata never sets the role.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into users_profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.email, ''));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

---------------------------------------------------------------- RLS and grants
alter table public.users_profiles   enable row level security;
alter table public.products         enable row level security;
alter table public.daily_tasks      enable row level security;
alter table public.inventory_counts enable row level security;
alter table public.system_settings  enable row level security;
alter table public.notifications    enable row level security;

revoke all on public.users_profiles, public.products, public.daily_tasks,
  public.inventory_counts, public.system_settings, public.notifications from anon, authenticated;
grant all on public.users_profiles, public.products, public.daily_tasks,
  public.inventory_counts, public.system_settings, public.notifications to service_role;

grant select, update (full_name, role, is_active, device_id, daily_quota) on public.users_profiles to authenticated;
create policy profiles_read on public.users_profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
create policy profiles_admin_update on public.users_profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Blind count: staff have no policy on products or inventory_counts.
grant select, update (location_rack) on public.products to authenticated;  -- the rest comes from Qoyod
create policy products_admin on public.products for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select on public.daily_tasks, public.inventory_counts to authenticated;
create policy tasks_read on public.daily_tasks for select to authenticated
  using (public.is_admin() or (assigned_to = auth.uid() and public.is_active_user()));
create policy counts_admin_read on public.inventory_counts for select to authenticated
  using (public.is_admin());

-- The API key column is write-only for clients; only Edge Functions (service_role) read it.
grant select (id, tasks_per_staff_daily, cycle_target_days, near_expiry_alert_days, qoyod_base_url,
  auto_sync_enabled, qoyod_inventory_id, qoyod_revenue_account_id, qoyod_expense_account_id,
  current_cycle, last_sync_at, last_sync_error, has_qoyod_key) on public.system_settings to authenticated;
grant update (tasks_per_staff_daily, cycle_target_days, near_expiry_alert_days, qoyod_api_key,
  qoyod_base_url, auto_sync_enabled, qoyod_inventory_id, qoyod_revenue_account_id,
  qoyod_expense_account_id) on public.system_settings to authenticated;
create policy settings_admin on public.system_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select, insert (user_id, title, message, is_mandatory) on public.notifications to authenticated;
create policy notif_read on public.notifications for select to authenticated
  using (public.is_admin() or (user_id = auth.uid() and public.is_active_user()));
create policy notif_admin_insert on public.notifications for insert to authenticated
  with check (public.is_admin());

---------------------------------------------------------------- staff RPCs
create function public.get_my_tasks()
returns table (task_id uuid, status text, product_id uuid, name text, sku text,
               barcode text, category text, location_rack text)
language sql stable security definer set search_path = public, pg_temp as $$
  select t.id, t.status, p.id, p.name, p.sku, p.barcode, p.category, p.location_rack
  from daily_tasks t join products p on p.id = t.product_id
  where t.assigned_to = auth.uid() and is_active_user()
    and (t.status = 'pending' or t.task_date = riyadh_today())
  order by t.status desc, p.location_rack nulls last, p.name
$$;

create function public.submit_count(
  p_task_id uuid, p_actual_qty numeric, p_expiry date default null, p_production date default null,
  p_condition text default 'good', p_notes text default null, p_attachments jsonb default '[]')
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_task daily_tasks; v_id uuid; v_item jsonb;
begin
  if not is_active_user() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into v_task from daily_tasks where id = p_task_id and assigned_to = auth.uid() for update;
  if not found then raise exception 'task not found' using errcode = 'P0002'; end if;
  if v_task.status = 'completed' then  -- retry after a lost response
    select id into v_id from inventory_counts where task_id = p_task_id;
    return v_id;
  end if;
  if jsonb_typeof(coalesce(p_attachments, '[]')) <> 'array' or jsonb_array_length(coalesce(p_attachments, '[]')) > 6 then
    raise exception 'invalid attachments' using errcode = '22023';
  end if;
  -- Files live in the staff member's own folder and are only readable by admins.
  for v_item in select * from jsonb_array_elements(coalesce(p_attachments, '[]')) loop
    if v_item->>'kind' not in ('image', 'video', 'audio')
       or left(coalesce(v_item->>'path', ''), 37) <> auth.uid()::text || '/'
       or v_item->>'path' like '%..%' then
      raise exception 'invalid attachments' using errcode = '22023';
    end if;
  end loop;

  insert into inventory_counts (task_id, product_id, counted_by, actual_qty, system_qty_snapshot,
                                expiry_date, production_date, storage_condition, notes, attachments)
  select p_task_id, id, auth.uid(), p_actual_qty, system_qty, p_expiry, p_production,
         p_condition, nullif(left(trim(coalesce(p_notes, '')), 500), ''), coalesce(p_attachments, '[]')
  from products where id = v_task.product_id
  returning id into v_id;

  update daily_tasks set status = 'completed' where id = p_task_id;
  update products set last_counted_at = now(),
         cycle_number = (select current_cycle from system_settings where id = 1)
   where id = v_task.product_id;
  return v_id;
end $$;

create function public.mark_notification_read(p_id uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  update notifications set is_read = true where id = p_id and user_id = auth.uid()
$$;

create function public.register_device(p_device_id text) returns void
language sql security definer set search_path = public, pg_temp as $$
  update users_profiles set device_id = left(p_device_id, 100) where id = auth.uid() and is_active
$$;

---------------------------------------------------------------- admin RPCs
create function public.reject_count(p_count_id uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v inventory_counts;
begin
  if not is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  update inventory_counts set admin_status = 'rejected', approved_by = auth.uid(), approved_at = now()
   where id = p_count_id and admin_status = 'pending_approval' returning * into v;
  if not found then raise exception 'count is not pending'; end if;
  update products set cycle_number = greatest((select current_cycle from system_settings) - 1, 0)
   where id = v.product_id;  -- eligible to be counted again
  insert into notifications (user_id, title, message, is_mandatory)
  select v.counted_by, 'إعادة جرد مطلوبة',
         'رُفض جرد المنتج: ' || name || coalesce(' — ' || nullif(trim(p_reason), ''), ''), true
  from products where id = v.product_id;
end $$;

create function public.admin_dashboard() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare s system_settings; v jsonb;
begin
  if not is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into s from system_settings where id = 1;
  select jsonb_build_object(
    'cycle', s.current_cycle,
    'total_products', count(*),
    'counted_in_cycle', count(*) filter (where cycle_number >= s.current_cycle),
    'required_per_day', ceil(count(*)::numeric / s.cycle_target_days)
  ) into v from products where is_active;
  return v || jsonb_build_object(
    'pending_approval', (select count(*) from inventory_counts where admin_status = 'pending_approval'),
    'near_expiry', (select count(*) from inventory_counts where admin_status <> 'rejected'
                     and expiry_date <= riyadh_today() + s.near_expiry_alert_days),
    'staff', (select coalesce(jsonb_agg(x order by x.full_name), '[]') from (
        select u.id, u.full_name, coalesce(u.daily_quota, s.tasks_per_staff_daily) as quota,
               count(t.id) as assigned, count(t.id) filter (where t.status = 'completed') as completed
        from users_profiles u
        left join daily_tasks t on t.assigned_to = u.id and t.task_date = riyadh_today()
        where u.is_active and u.role = 'staff' group by u.id) x));
end $$;

---------------------------------------------------------------- continuous cycle algorithm
-- Safe to run repeatedly: tops every active staff member up (or trims) to their quota for today.
create function public.generate_daily_tasks() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s system_settings; u record; v_today date := riyadh_today();
  v_quota int; v_have int; v_added int; v_new int; v_carried int; v_total int := 0;
begin
  perform pg_advisory_xact_lock(hashtext('generate_daily_tasks'));
  select * into s from system_settings where id = 1 for update;

  delete from daily_tasks t where t.status = 'pending' and (
    not exists (select 1 from users_profiles p where p.id = t.assigned_to and p.is_active and p.role = 'staff')
    or not exists (select 1 from products p where p.id = t.product_id and p.is_active));

  for u in select id, daily_quota from users_profiles
           where is_active and role = 'staff' order by random() loop
    update daily_tasks set task_date = v_today
     where assigned_to = u.id and status = 'pending' and task_date < v_today;
    get diagnostics v_carried = row_count;

    v_quota := coalesce(u.daily_quota, s.tasks_per_staff_daily);
    select count(*) into v_have from daily_tasks where assigned_to = u.id and task_date = v_today;

    if v_have > v_quota then
      delete from daily_tasks where id in (
        select id from daily_tasks where assigned_to = u.id and task_date = v_today and status = 'pending'
        order by random() limit v_have - v_quota);
    end if;

    v_added := 0;
    loop
      exit when v_have + v_added >= v_quota;
      insert into daily_tasks (task_date, assigned_to, product_id)
      select v_today, u.id, p.id from products p
       where p.is_active and p.cycle_number < s.current_cycle
         and not exists (select 1 from daily_tasks t where t.product_id = p.id
                          and (t.status = 'pending' or t.task_date = v_today))
       order by random()
       limit v_quota - v_have - v_added;
      get diagnostics v_new = row_count;
      v_added := v_added + v_new;
      exit when v_have + v_added >= v_quota;
      -- A new cycle starts only once every active product has been counted in this one.
      exit when not exists (select 1 from products where is_active)
             or exists (select 1 from products where is_active and cycle_number < s.current_cycle);
      -- Everything counted today: wait for tomorrow instead of spinning through empty cycles.
      exit when not exists (select 1 from products p where p.is_active and not exists
                 (select 1 from daily_tasks t where t.product_id = p.id and t.task_date = v_today));
      s.current_cycle := s.current_cycle + 1;
      update system_settings set current_cycle = s.current_cycle where id = 1;
    end loop;

    v_total := v_total + v_added;
    if v_added + v_carried > 0 then
      insert into notifications (user_id, title, message, is_mandatory)
      values (u.id, 'مهام الجرد اليومية',
              format('لديك %s منتج للجرد اليوم', (select count(*) from daily_tasks
                      where assigned_to = u.id and status = 'pending')), true);
    end if;
  end loop;

  return jsonb_build_object('date', v_today, 'cycle', s.current_cycle, 'assigned', v_total);
end $$;

---------------------------------------------------------------- function privileges
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.is_admin(), public.is_active_user(), public.riyadh_today(), public.get_my_tasks(),
  public.submit_count(uuid, numeric, date, date, text, text, jsonb), public.mark_notification_read(uuid),
  public.register_device(text), public.reject_count(uuid, text), public.admin_dashboard()
  to authenticated;
grant execute on all functions in schema public to service_role;

---------------------------------------------------------------- realtime
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['notifications', 'daily_tasks', 'inventory_counts'] loop
      execute format('alter publication supabase_realtime add table public.%I', t);
    end loop;
  end if;
end $$;

---------------------------------------------------------------- cron (UTC; Riyadh = UTC+3)
-- Needs two Vault secrets, see README: project_url and cron_secret.
do $$
declare job record;
begin
  if (select count(*) from pg_available_extensions where name in ('pg_cron', 'pg_net')) < 2 then
    raise notice 'pg_cron/pg_net unavailable: jobs not scheduled';
    return;
  end if;
  create extension if not exists pg_cron;
  create extension if not exists pg_net;
  for job in select * from (values
      ('sync-products',        '45 3-18 * * *'),  -- hourly 06:45-21:45 Riyadh
      ('generate-daily-tasks', '0 4 * * *')       -- 07:00 Riyadh
    ) as j(name, at) loop
    perform cron.schedule(job.name, job.at, format($cmd$
      select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/%s',
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret',
          (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
        body := '{}'::jsonb, timeout_milliseconds := 60000)
    $cmd$, job.name));
  end loop;
end $$;
