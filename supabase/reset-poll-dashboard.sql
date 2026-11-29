create or replace function public.reset_poll_dashboard()
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.polls where status = 'completed';
  update public.chaos_meter set value = 0 where id = 1;
  if not found then raise exception 'chaos_meter_not_initialized'; end if;
  return true;
end;
$$;

revoke all on function public.reset_poll_dashboard() from public, anon, authenticated;
grant execute on function public.reset_poll_dashboard() to service_role;
