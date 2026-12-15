-- Push notifications: one row per device, and a trigger that asks the send-push function to deliver
-- every new notification to the recipient's devices (so alerts arrive while the app is closed).
create table if not exists public.device_tokens (
  token text primary key,
  user_id uuid not null references public.users_profiles(id) on delete cascade,
  updated_at timestamptz not null default now()
);
create index if not exists device_tokens_user on public.device_tokens (user_id);
alter table public.device_tokens enable row level security;
-- No direct policies: devices are registered through register_push_token below, tokens are read by the function only.

create or replace function public.register_push_token(p_token text) returns void
language sql security definer set search_path = public as $$
  insert into device_tokens (token, user_id) select p_token, id from users_profiles
   where id = auth.uid() and is_active and length(p_token) between 20 and 4096
  on conflict (token) do update set user_id = excluded.user_id, updated_at = now();
$$;
revoke all on function public.register_push_token(text) from public, anon;
grant execute on function public.register_push_token(text) to authenticated;

create or replace function public.push_notification() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/send-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := jsonb_build_object('notification_id', new.id), timeout_milliseconds := 10000);
  return new;
exception when others then
  return new; -- a failed push must never block creating the notification
end $$;

drop trigger if exists notifications_push on public.notifications;
create trigger notifications_push after insert on public.notifications
  for each row execute function public.push_notification();

grant select, delete on public.device_tokens to service_role;
