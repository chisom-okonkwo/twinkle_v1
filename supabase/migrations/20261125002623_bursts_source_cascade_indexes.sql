-- Cover source-owner foreign keys so deletions do not scan derived collections.
create index burst_excerpt_source_fk on private.burst_excerpts(note_id,user_id);
create index burst_hidden_source_fk on private.burst_hidden(note_id,user_id);
create index burst_work_source_fk on private.burst_work(note_id,user_id);
