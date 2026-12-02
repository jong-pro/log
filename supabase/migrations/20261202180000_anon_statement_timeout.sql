-- Public pages read through the anon role, whose default statement timeout (3 s) cancels a heavy player's page
-- when the data isn't cached in memory (cold reads after a restart or for rarely viewed players), so the page
-- failed instead of loading slowly. 8 s matches the authenticated role. The queries themselves were trimmed in
-- the same change (player page: table-mates only for shown games).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    alter role anon set statement_timeout = '8s';
  end if;
end;
$$;
notify pgrst, 'reload config';
