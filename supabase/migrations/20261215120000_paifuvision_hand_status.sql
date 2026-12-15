-- paifuvision: each hand's Ask summary (open questions; its kyoku once settled), worked out from the hand's reads
-- and answers. Kept here so every Cloud Run instance's menu can list the hands without loading their reads
-- (~10 MB a hand). A cache: the service rewrites a row whenever the hand's answers, reads or code change.
create table paifuvision.hand_status (
  run     text primary key,
  status  jsonb not null,          -- {key, open, kyoku, replay, names}; key: what it was worked out from
  at      timestamptz not null default now()
);

alter table paifuvision.hand_status enable row level security;
create policy app_all on paifuvision.hand_status for all to paifuvision_app using (true) with check (true);
grant select, insert, update on paifuvision.hand_status to paifuvision_app;
