-- Authentication-owned wrapper: source opening rechecks current evidence without a client-chosen owner.
create function public.validate_twin_evidence(references_json jsonb) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and public.twin_validate(auth.uid(),references_json)
$$;
revoke all on function public.validate_twin_evidence(jsonb) from public,anon;grant execute on function public.validate_twin_evidence(jsonb) to authenticated;
