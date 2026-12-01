-- Close an audio room without deleting its history or related moderation records.
create or replace function public.iqzodiac_end_audio_room(p_room_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if auth.uid() is null then
    raise exception 'authentication_required';
  end if;

  update public.audio_rooms
  set status = 'closed', updated_at = now()
  where id = p_room_id
    and host_user_id = auth.uid()
    and status = 'open';

  return found;
end;
$$;

revoke all on function public.iqzodiac_end_audio_room(uuid) from public, anon;
grant execute on function public.iqzodiac_end_audio_room(uuid) to authenticated;
