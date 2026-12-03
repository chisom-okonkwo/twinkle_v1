-- Operator-only synthetic evaluation aggregates; never reads the Auth catalog.
create function public.twin_evaluation_usage(owner uuid) returns jsonb language sql stable set search_path='' as $$select jsonb_build_object('requests',count(*),'calls',sum(calls),'embedding_tokens',sum(query_embedding_tokens),'input_tokens',sum(input_tokens),'output_tokens',sum(output_tokens),'max_latency_ms',max(elapsed_ms)) from private.twin_usage where user_id=owner$$;
revoke all on function public.twin_evaluation_usage(uuid) from public,anon,authenticated;
grant execute on function public.twin_evaluation_usage(uuid) to service_role;
