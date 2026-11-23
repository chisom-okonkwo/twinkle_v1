-- Resolve only the source/attachment identifiers for this note. Avoid scanning
-- the owner's entire capture library for each card in a collection page.
create or replace function private.note_card_media(note public.notes)
returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'has_photo', note.capture_method = 'image' or coalesce(bool_or(c.kind = 'image'), false),
    'has_audio', note.capture_method = 'audio' or coalesce(bool_or(c.kind = 'audio'), false),
    'photo_capture_id', (array_agg(c.id order by c.created_at, c.id) filter (where c.kind = 'image'))[1]
  )
  from (
    select note.source_capture_id as capture_id
    union
    select a.capture_id from public.note_attachments a
    where a.note_id = note.id and a.user_id = note.user_id
  ) refs
  join public.note_captures c on c.id = refs.capture_id and c.user_id = note.user_id;
$$;
