-- Ingest health for monitoring (D-075): /api/health/ingest turns this into 200/503 for a Cloud Monitoring uptime
-- check that emails the owner. Only timestamps and queue sizes, no user data. All reads are small: the raw file
-- list (~2k rows), worker_state, pending jobs (partial index), the replay queue.
create or replace function public.ingest_health() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'now', now(),
    'last_hourly_file_at', (select max(processed_at) from private.tenhou_raw_files where file not like '%/%'),
    'last_poll_at', (select (value->>'at')::timestamptz from private.worker_state where key = 'tenhou.raw.last_poll'),
    'last_archive_sync_at', (select (value->>'at')::timestamptz from private.worker_state where key = 'tenhou.raw.last_archive_sync'),
    'pending_jobs', (select count(*) from queue.jobs where state = 'pending'),
    'oldest_pending_job_at', (select min(created_at) from queue.jobs where state = 'pending'),
    'failed_jobs_24h', (select count(*) from queue.jobs where state = 'failed' and updated_at > now() - interval '24 hours'),
    'replay_backlog', (select count(*) from private.rank_replay_queue)
  );
$$;
revoke all on function public.ingest_health() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    grant execute on function public.ingest_health() to anon;
  end if;
end;
$$;
