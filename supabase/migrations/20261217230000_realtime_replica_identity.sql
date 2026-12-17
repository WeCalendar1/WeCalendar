-- Filtered postgres_changes (group_id=eq.*) drop UPDATE/DELETE unless WAL
-- includes the filter column. REPLICA IDENTITY FULL matches places/notifications.

alter table public.events replica identity full;
alter table public.tags replica identity full;
alter table public.event_tags replica identity full;
alter table public.note_folders replica identity full;
alter table public.notes replica identity full;
alter table public.lists replica identity full;
alter table public.list_items replica identity full;
alter table public.group_members replica identity full;

do $$
begin
  alter publication supabase_realtime add table public.group_members;
exception when duplicate_object then null;
end $$;
