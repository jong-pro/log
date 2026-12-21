-- paifuvision: each submitted session's title ("Season 5 Session 1"), set on /submit or the session's page. Each
-- game's Kai title starts with it, then the game's four teams. Null: the service's template, from the session's
-- name (s5_session1). The app role already selects and updates this table; a new column is covered by those grants.
alter table paifuvision.videos add column if not exists title text;
