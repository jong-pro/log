-- Where "view log" links open (D-076): Kai (kai.jong.pro, default) or Tenhou's own viewer.
alter table public.profiles add column log_viewer text not null default 'kai' check (log_viewer in ('kai', 'tenhou'));
grant update (log_viewer) on public.profiles to authenticated;
