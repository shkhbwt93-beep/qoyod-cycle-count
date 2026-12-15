-- Attachments on counts: photo, video, voice note.
alter table public.inventory_counts add column attachments jsonb not null default '[]'::jsonb
  check (jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) <= 6);
drop function public.submit_count(uuid, numeric, date, date, text, text);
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

grant execute on function public.submit_count(uuid, numeric, date, date, text, text, jsonb) to authenticated;

-- Count attachments (photo / video / voice). Private bucket: staff write into their own folder, admins read.
insert into storage.buckets (id, name, public, file_size_limit)
values ('count-media', 'count-media', false, 52428800) on conflict (id) do nothing;

create policy count_media_staff_insert on storage.objects for insert to authenticated
with check (bucket_id = 'count-media' and (storage.foldername(name))[1] = auth.uid()::text and public.is_active_user());
create policy count_media_admin_read on storage.objects for select to authenticated
using (bucket_id = 'count-media' and public.is_admin());
