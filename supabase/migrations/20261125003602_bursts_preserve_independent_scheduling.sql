-- Keep Bursts deployable independently of the separate Home discovery feature.
-- Preserve its scheduling check whenever that feature is installed.
create or replace function private.run_semantic_schedule() returns void language plpgsql security definer set search_path='' as $$
declare endpoint text;credential text;home_pending boolean=false;
begin
 begin perform public.prepare_bursts_backlog();exception when others then null;end;
 if to_regprocedure('public.home_discovery_backlog()') is not null then
  execute 'select jsonb_array_length(public.home_discovery_backlog())>0' into home_pending;
 end if;
 if not exists(select 1 from private.semantic_scopes where needs_work and available_at<=now()) and not home_pending then return;end if;
 select project_url into endpoint from private.recall_config where id;if endpoint is null then return;end if;
 select decrypted_secret into credential from vault.decrypted_secrets where name='twinkle_semantic_worker';
 perform net.http_post(url:=endpoint||'/functions/v1/semantic-worker',headers:=jsonb_build_object('Content-Type','application/json','x-semantic-secret',credential),body:='{}',timeout_milliseconds:=10000);
exception when others then null;
end $$;
