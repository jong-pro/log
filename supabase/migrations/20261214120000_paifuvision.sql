-- paifuvision (the N-League broadcast → tenhou6 labeler, its own repo and GCP project) keeps its data here so it
-- signs in with the same accounts as log.jong.pro. Its tables live in their own schema, which the public API never
-- exposes: anon and authenticated get nothing; the service connects as paifuvision_app over the pooler.
--
-- After this migration, give the role a password once (SQL editor, not in a migration):
--   alter role paifuvision_app with login password '…';
-- The service then connects as paifuvision_app.<project ref> on the session pooler (port 5432).

create schema if not exists paifuvision;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'paifuvision_app') then
    create role paifuvision_app nologin noinherit;
  end if;
end;
$$;

-- Who may use paifuvision at all: signed-in log.jong.pro accounts whose email is listed here.
create table paifuvision.members (
  email     text primary key check (email = lower(email)),
  role      text not null default 'labeler' check (role in ('admin', 'labeler')),
  added_at  timestamptz not null default now()
);

-- A broadcast submitted for labeling: the video in the bucket, its overlay page, and the reader output made from
-- it on a Mac (`paifuvision publish`).
create table paifuvision.videos (
  id            bigint generated always as identity primary key,
  session       text not null unique check (session ~ '^[a-z0-9_]+$'),
  video_object  text not null,          -- videos/<file> in the media bucket
  reads_object  text,                   -- reads/<session>.tar.gz, null until published
  overlay_url   text,                   -- n-league-overlay-v2 …/overlay/<id> (read-only page)
  youtube_url   text,
  submitted_by  text not null,
  submitted_at  timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- Each hand's labels (the document the pages save) with its revision; a save names the revision it started from.
create table paifuvision.labels (
  run  text primary key,
  rev  integer not null,
  doc  jsonb not null,
  who  text not null,
  at   timestamptz not null default now()
);

-- Every save, append-only.
create table paifuvision.edits (
  id   bigint generated always as identity primary key,
  run  text not null,
  rev  integer not null,
  who  text not null,
  at   timestamptz not null default now(),
  doc  jsonb not null
);
create index edits_run_rev on paifuvision.edits (run, rev);

alter table paifuvision.members enable row level security;
alter table paifuvision.videos  enable row level security;
alter table paifuvision.labels  enable row level security;
alter table paifuvision.edits   enable row level security;

create policy app_all on paifuvision.members for select to paifuvision_app using (true);
create policy app_all on paifuvision.videos  for all    to paifuvision_app using (true) with check (true);
create policy app_all on paifuvision.labels  for all    to paifuvision_app using (true) with check (true);
create policy app_all on paifuvision.edits   for all    to paifuvision_app using (true) with check (true);

do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on schema paifuvision from %I', r);
      execute format('revoke all on all tables in schema paifuvision from %I', r);
      execute format('alter default privileges in schema paifuvision revoke all on tables from %I', r);
    end if;
  end loop;
end;
$$;

grant usage on schema paifuvision to paifuvision_app;
grant select on paifuvision.members to paifuvision_app;               -- the allowlist is edited by hand
grant select, insert, update on paifuvision.videos, paifuvision.labels to paifuvision_app;
grant select, insert on paifuvision.edits to paifuvision_app;          -- append-only for the service
grant usage on all sequences in schema paifuvision to paifuvision_app;
