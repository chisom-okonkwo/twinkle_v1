-- Rollback-only synthetic lifecycle/novelty evaluation; no provider requests.
begin;
set local statement_timeout='30s';
select set_config('test.home_lifecycle',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('test.home_lifecycle')::uuid);
insert into public.context_preferences(user_id,enabled) values(current_setting('test.home_lifecycle')::uuid,true);
insert into public.notes(user_id,title,content,created_at,import_metadata) values
(current_setting('test.home_lifecycle')::uuid,'Morning practice','I plan a short painting practice before breakfast.',now()-interval '90 days',null),
(current_setting('test.home_lifecycle')::uuid,'Sketching habit','A little sketching each morning keeps my painting practice going.',now()-interval '1 day',null),
(current_setting('test.home_lifecycle')::uuid,'Art material','I gather observations on walks for drawings.',now()-interval '40 days',null),
(current_setting('test.home_lifecycle')::uuid,'Unknown imported date','I try short drawing sessions.',now(),jsonb_build_object('imported_at',now(),'date_basis','import'));
update private.note_embeddings set status='ready',embedding=('[1,'||repeat('0,',1534)||'0]')::extensions.vector where user_id=current_setting('test.home_lifecycle')::uuid;
set local role service_role;
do $$
declare u uuid=current_setting('test.home_lifecycle')::uuid;a uuid;b uuid;c uuid;x uuid;t uuid;j jsonb;id1 uuid;id2 uuid;id3 uuid;res jsonb;
begin
 select id into a from public.notes where user_id=u and title='Morning practice';select id into b from public.notes where user_id=u and title='Sketching habit';select id into c from public.notes where user_id=u and title='Art material';select id into x from public.notes where user_id=u and title='Unknown imported date';
 if private.home_note(x,u)->>'captured_at' is not null or (private.home_note(x,u)->>'recent_activity')::boolean then raise exception 'Import date treated as historical or recent capture';end if;
 t=(public.claim_semantic_run(u)->>'token')::uuid;
 id1=public.enqueue_home_discovery(u,a,'recent_older',array[a,b],jsonb_build_object(a,private.home_fingerprint(a,u),b,private.home_fingerprint(b,u)));
 j=public.claim_home_discovery(u,t);
 res=jsonb_build_object('status','verified','observation',jsonb_build_object('card_text','You wrote about making room for short creative practice.','kind','connection','observation','These notes connect brief morning sketches with maintaining a painting practice.',
 'explanation','One text proposes a short morning practice; the other describes using brief sketches to sustain it.','why_now',null,'uncertainty',null,'facet','morning-sketches-sustaining-painting-practice',
 'evidence',jsonb_build_array(jsonb_build_object('id',a,'field','content','quote','I plan a short painting practice before breakfast.'),jsonb_build_object('id',b,'field','content','quote','A little sketching each morning keeps my painting practice going.'))),
 'verification',jsonb_build_object('card_text_supported',true,'observation_supported',true,'evidence_supported',true,'why_now_supported',true,'chronology_supported',true,'uncertainty_sufficient',true,'evidence_strength','explicit','usefulness','complementary_detail','equivalent_to',null));
 perform public.finish_home_discovery(u,id1,(j->>'token')::uuid,res);
 update private.home_discoveries set feedback='dismissed',feedback_at=now() where id=id1;
 id2=public.enqueue_home_discovery(u,a,'group_extension',array[a,b,c],jsonb_build_object(a,private.home_fingerprint(a,u),b,private.home_fingerprint(b,u),c,private.home_fingerprint(c,u)));
 j=public.claim_home_discovery(u,t);
 -- A rewording with a different proposed facet must inherit the independently
 -- verified history family, even if it used a larger candidate set.
 res=jsonb_set(res,'{observation,facet}','"short-sessions-and-painting-consistency"');
 res=jsonb_set(res,'{verification,equivalent_to}',to_jsonb(id1::text));
 perform public.finish_home_discovery(u,id2,(j->>'token')::uuid,res);
 if (select rejection_code from private.home_discoveries where id=id2)<>'equivalent_feedback' then raise exception 'Paraphrase erased dismissal';end if;
 id3=public.enqueue_home_discovery(u,c,'older_collection',array[a,c],jsonb_build_object(a,private.home_fingerprint(a,u),c,private.home_fingerprint(c,u)));
 j=public.claim_home_discovery(u,t);
 res=jsonb_set(res,'{observation}',jsonb_build_object('card_text','Your writing notes connect gathering ideas with making time.','kind','connection','observation','These notes distinguish collecting drawing material on walks from reserving time for practice.',
 'explanation','They describe complementary parts of making art: gathering material and finding practice time.','why_now',null,'uncertainty',null,'facet','collecting-drawing-material-versus-practice-time',
 'evidence',jsonb_build_array(jsonb_build_object('id',a,'field','content','quote','I plan a short painting practice before breakfast.'),jsonb_build_object('id',c,'field','content','quote','I gather observations on walks for drawings.'))));
 res=jsonb_set(res,'{verification,equivalent_to}','null');perform public.finish_home_discovery(u,id3,(j->>'token')::uuid,res);
 if not private.home_candidate_valid(id3,u) then raise exception 'Different facet blocked solely for shared source';end if;
 insert into public.flashback_exclusions(note_id,user_id) values(c,u);
 if private.home_candidate_valid(id3,u) then raise exception 'Excluded source still eligible';end if;
 delete from public.flashback_exclusions where note_id=c and user_id=u;
 update private.note_embeddings set status='ready',embedding=('[1,'||repeat('0,',1534)||'0]')::extensions.vector where note_id=c and user_id=u;
 if not private.home_candidate_valid(id3,u) then raise exception 'Unchanged verified evidence was not reusable after restored eligibility';end if;
 if private.home_candidate_valid(id1,u) then raise exception 'Restoration lost dismissal';end if;
 -- Last hourly attempt fails after an edit while the provider is in flight.
 id2=public.enqueue_home_discovery(u,b,'older_collection',array[b,x],jsonb_build_object(b,private.home_fingerprint(b,u),x,private.home_fingerprint(x,u)));
 j=public.claim_home_discovery(u,t);
 update public.notes set content='I am now writing about replacing a bicycle cable.' where id=b and user_id=u;
 if public.finish_home_discovery(u,id2,(j->>'token')::uuid,res) then raise exception 'Delayed response survived a source edit';end if;
 if public.home_discovery_budget(u) then raise exception 'Four-attempt hourly Home limit exceeded';end if;
 -- Missing or fabricated excerpts are independently rejected by persistence,
 -- in addition to the TypeScript validator. A stale token cannot alter records.
 if public.finish_home_discovery(u,id3,gen_random_uuid(),res) then raise exception 'Incorrect claim token accepted';end if;
end $$;
reset role;set constraints all immediate;
select 'PASS: import-date honesty, paraphrase dismissal, distinct overlapping facets, exclusion/restore, stale-response CAS and hourly bound' as result;
rollback;
