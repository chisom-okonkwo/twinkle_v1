-- Synthetic, rollback-only. No provider calls, tokens or real-note text.
begin;
select set_config('test.home_u',gen_random_uuid()::text,true),set_config('test.home_v',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('test.home_u')::uuid),(current_setting('test.home_v')::uuid);
insert into public.context_preferences(user_id,enabled) values(current_setting('test.home_u')::uuid,true),(current_setting('test.home_v')::uuid,true);
insert into public.recall_preferences(user_id,timezone) values(current_setting('test.home_u')::uuid,'America/New_York');
insert into public.notes(user_id,title,content,created_at)
select current_setting('test.home_u')::uuid,title,content,now()-age from(values
 ('Waiting to write','I wait for a whole afternoon before writing an essay.',interval '100 days'),
 ('Short sessions','Short breakfast sessions helped me finish a draft.',interval '90 days'),
 ('Essay observations','I gather small observations on walks for my essays.',interval '1 day'),
 ('Another approach','I want to combine a short session with observations from a walk.',interval '2 days')
)v(title,content,age);
insert into public.notes(user_id,title,content) values(current_setting('test.home_v')::uuid,'Another owner','This is a different owner’s ordinary thought.');
update private.note_embeddings set status='ready',embedding=('[1,'||repeat('0,',1534)||'0]')::extensions.vector,completed_at=now() where user_id in(current_setting('test.home_u')::uuid,current_setting('test.home_v')::uuid);
set local role service_role;
do $$
declare u uuid=current_setting('test.home_u')::uuid;v uuid=current_setting('test.home_v')::uuid;a uuid;b uuid;c uuid;other_id uuid;run uuid;job jsonb;id1 uuid;id2 uuid;subset uuid;fingerprints jsonb;res jsonb;g jsonb;
begin
 select id into a from public.notes where user_id=u and title='Waiting to write';select id into b from public.notes where user_id=u and title='Short sessions';select id into c from public.notes where user_id=u and title='Essay observations';
 select id into other_id from public.notes where user_id=v;
 run=(public.claim_semantic_run(u)->>'token')::uuid;
 g=public.home_discovery_anchor(u);
 if g is null or jsonb_array_length(g->'nodes')>13 or exists(select 1 from jsonb_array_elements(g->'nodes')n where (n->>'id')::uuid=other_id) then raise exception 'Owner-bounded existing retrieval failed';end if;
 begin perform public.home_discovery_debug(u);raise exception 'Production development inspector is enabled';exception when insufficient_privilege then null;end;
 begin perform public.trigger_home_discovery_debug(u);raise exception 'Production development trigger is enabled';exception when insufficient_privilege then null;end;
 fingerprints=jsonb_build_object(a,private.home_fingerprint(a,u),b,private.home_fingerprint(b,u));
 id1=public.enqueue_home_discovery(u,a,'older_collection',array[a,b],fingerprints);
 if id1 is null then raise exception 'Candidate not persisted';end if;
 if public.enqueue_home_discovery(u,a,'recent_recurring',array[b,a],fingerprints) is not null then raise exception 'Unchanged set caused duplicate work';end if;
 if public.enqueue_home_discovery(u,a,'older_collection',array[a,other_id],jsonb_build_object(a,private.home_fingerprint(a,u),other_id,private.home_fingerprint(other_id,v))) is not null then raise exception 'Cross-owner source accepted';end if;
 job=public.claim_home_discovery(u,run);
 if job->>'id'<>id1::text then raise exception 'Claim did not acquire bounded job';end if;
 res=jsonb_build_object('status','verified','observation',jsonb_build_object('card_text','You wrote about making room for short creative practice.','kind','connection','observation','These notes contrast waiting for an afternoon with drafting in short sessions.',
 'explanation','The recorded approaches provide two concrete ways of making space for writing.','why_now',null,'uncertainty','The notes alone do not establish whether either approach is still used.','facet','waiting-for-afternoons-versus-short-writing-sessions',
 'evidence',jsonb_build_array(jsonb_build_object('id',a,'field','content','quote','I wait for a whole afternoon before writing an essay.'),jsonb_build_object('id',b,'field','content','quote','Short breakfast sessions helped me finish a draft.'))),
 'verification',jsonb_build_object('card_text_supported',true,'observation_supported',true,'evidence_supported',true,'why_now_supported',true,'chronology_supported',true,'uncertainty_sufficient',true,'evidence_strength','qualified','usefulness','specific_continuity','equivalent_to',null));
 if not public.finish_home_discovery(u,id1,(job->>'token')::uuid,res) or not public.finish_home_discovery(u,id1,(job->>'token')::uuid,res) then raise exception 'Persistence replay failed';end if;
 if public.reassess_home_discovery(u)<>id1 then raise exception 'No selected evidence-grounded card';end if;
 id2=public.enqueue_home_discovery(u,b,'recent_older',array[b,c],jsonb_build_object(b,private.home_fingerprint(b,u),c,private.home_fingerprint(c,u)));
 job=public.claim_home_discovery(u,run);
 res=jsonb_set(res,'{observation}',jsonb_build_object('card_text','Your writing notes connect gathering ideas with making time.','kind','connection','observation','One note records short drafting sessions; another proposes gathering essay material on walks.',
 'explanation','Together they distinguish making material for an essay from making time to draft it.','why_now','One of these thoughts was captured recently.','uncertainty',null,'facet','essay-material-gathering-and-short-drafting-sessions',
 'evidence',jsonb_build_array(jsonb_build_object('id',b,'field','content','quote','Short breakfast sessions helped me finish a draft.'),jsonb_build_object('id',c,'field','content','quote','I gather small observations on walks for my essays.'))));
 res=jsonb_set(res,'{verification,evidence_strength}','"explicit"');res=jsonb_set(res,'{verification,usefulness}','"complementary_detail"');
 if not public.finish_home_discovery(u,id2,(job->>'token')::uuid,res) then raise exception 'Complementary candidate not persisted';end if;
 -- An explicit wording-only refresh exposes the current verified core, not a
 -- new interpretation. It retains ownership, evidence and presentation history.
 update private.home_discoveries set status='pending' where id=id1;
 job=public.claim_home_discovery(u,run);
 if job->'existing'->>'observation' is distinct from (select observation from private.home_discoveries where id=id1) then raise exception 'Verified core lost during card formatting';end if;
 res=jsonb_build_object('status','verified','observation',((job->'existing')-'verification')||jsonb_build_object('card_text','You wrote about waiting for a free afternoon and trying short sessions.'),'verification',job->'existing'->'verification');
 if not public.finish_home_discovery(u,id1,(job->>'token')::uuid,res) then raise exception 'Wording-only persistence failed';end if;
 subset=public.enqueue_home_discovery(u,c,'older_collection',array[a,b,c],jsonb_build_object(a,private.home_fingerprint(a,u),b,private.home_fingerprint(b,u),c,private.home_fingerprint(c,u)));
 job=public.claim_home_discovery(u,run);
 perform public.finish_home_discovery(u,subset,(job->>'token')::uuid,res);
 if (select source_count<>2 or not anchor_id=any(array[a,b]) from private.home_discoveries where id=subset) then raise exception 'Supported historical subset retained unused anchor';end if;
 if private.choose_home_discovery(u,now()+interval '3 days')<>id1 then raise exception 'Unseen Home card was replaced';end if;
 update private.home_discoveries set first_shown_at=now(),first_viewed_at=now() where id=id1;
 if private.choose_home_discovery(u,now()+interval '23 hours')<>id1 then raise exception '24-hour view cooldown ignored';end if;
 if private.choose_home_discovery(u,now()+interval '49 hours')<>id2 then raise exception 'Meaningful candidate improvement ignored';end if;
 perform set_config('test.home_first',id1::text,true);perform set_config('test.home_second',id2::text,true);perform set_config('test.home_source',b::text,true);
 if (select count(*) from private.home_discovery_sources where discovery_id=id2)<>2 then raise exception 'Supporting-note count is not distinct records';end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.home_u'),'role','authenticated')::text,true);
do $$declare card jsonb;begin
 card=public.read_home_discovery(current_setting('test.home_second')::uuid);
 if card->>'status'<>'ready' or jsonb_array_length(card->'discovery'->'sources')<>2 then raise exception 'Owner could not inspect source evidence';end if;
 perform public.respond_home_discovery(current_setting('test.home_second')::uuid,'viewed');
 perform public.respond_home_discovery(current_setting('test.home_second')::uuid,'not_useful');
 if public.read_home_discovery(current_setting('test.home_second')::uuid)->>'status'<>'unavailable' then raise exception 'Dismissed discovery remained accessible';end if;
 begin perform public.home_discovery_backlog();raise exception 'Owner read private processing backlog';exception when insufficient_privilege then null;end;
 begin perform public.claim_home_discovery(auth.uid(),gen_random_uuid());raise exception 'Owner bypassed server processing';exception when insufficient_privilege then null;end;
 begin perform public.home_discovery_debug(auth.uid());raise exception 'Owner accessed development inspector';exception when insufficient_privilege then null;end;
 begin perform public.trigger_home_discovery_debug(auth.uid());raise exception 'Owner accessed development trigger';exception when insufficient_privilege then null;end;
 begin perform * from private.home_discoveries;raise exception 'Owner accessed private pipeline table';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.home_v'),'role','authenticated')::text,true);
do $$begin
 if public.read_home_discovery(current_setting('test.home_first')::uuid)->>'status'<>'unavailable' then raise exception 'Cross-owner discovery contents leaked';end if;
 begin perform public.respond_home_discovery(current_setting('test.home_first')::uuid,'dismissed');raise exception 'Cross-owner feedback accepted';exception when no_data_found then null;end;
end $$;
reset role;select set_config('request.jwt.claims','{}',true);
update public.notes set content='This note now discusses an unrelated bicycle repair.' where id=current_setting('test.home_source')::uuid;
do $$begin if private.home_candidate_valid(current_setting('test.home_first')::uuid,current_setting('test.home_u')::uuid) then raise exception 'Edited evidence remained valid';end if;end $$;
delete from public.notes where id=current_setting('test.home_source')::uuid;
do $$begin if exists(select 1 from private.home_discovery_sources where note_id=current_setting('test.home_source')::uuid) then raise exception 'Deleted source retained a link';end if;end $$;
update public.context_preferences set enabled=false where user_id=current_setting('test.home_u')::uuid;
set local role authenticated;select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.home_u'),'role','authenticated')::text,true);
do $$begin if public.read_home_discovery()->>'status'<>'disabled' then raise exception 'Consent disabled but Home remained enabled';end if;end $$;
set local role anon;select set_config('request.jwt.claims','{}',true);
do $$begin begin perform public.read_home_discovery();raise exception 'Anonymous Home access allowed';exception when insufficient_privilege then null;end;end $$;
reset role;set constraints all immediate;
select 'PASS: bounded owner-only retrieval, deduplication, independent evidence persistence, card stability/cadence, feedback, CAS invalidation, deletion, consent and private service gates' as result;
rollback;
