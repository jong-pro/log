-- paifuvision: the Ask page's own records, kept with the answers (a Cloud Run instance's disk goes with it):
-- kind 'timing' (active seconds spent per question, and how it ended) and 'feedback' (a person's verdict on a
-- question's quality). Append-only for the service.
create table paifuvision.page_log (
  id    bigint generated always as identity primary key,
  kind  text not null check (kind in ('timing', 'feedback')),
  run   text not null,
  rec   jsonb not null,
  at    timestamptz not null default now()
);
create index page_log_kind_run on paifuvision.page_log (kind, run);

alter table paifuvision.page_log enable row level security;
create policy app_all on paifuvision.page_log for all to paifuvision_app using (true) with check (true);
grant select, insert on paifuvision.page_log to paifuvision_app;
grant usage on all sequences in schema paifuvision to paifuvision_app;
