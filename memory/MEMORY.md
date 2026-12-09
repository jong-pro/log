# anyRiichi memory index

- [Owner working style](owner-working-style.md) — propose & get confirmation before designing/building; questions welcome
- [Majsoul via Amae Koromo first](majsoul-via-amae-koromo.md) — owner prefers piggybacking on Amae Koromo before running our own Majsoul crawler
- [Free-tier cost sensitivity](cost-sensitivity.md) — owner wants free/cheap infra; challenged "idle cost" assumptions; GCE e2-micro free tier for worker
- [Mockups mirrored in repo](mockups-mirrored-in-repo.md) — after any design-canvas change, sync files into docs/design/web/mockups
- [Republish canvas always](republish-canvas-always.md) — pre-authorized: republish the design canvas immediately on any mockup change
- [Git workflow pre-prototype](git-workflow-pre-prototype.md) — push batched work straight to main until a prototype exists; PRs after
- [Credit in THANKS.md](credit-in-thanks.md) — every reused project/site gets a THANKS.md entry in the same change
- [No backward compat before beta](no-backward-compat-pre-beta.md) — until public beta, drop old formats/fallbacks; only DB consistency matters
- [DB tests need local Postgres](db-tests-need-local-postgres.md) — worker DB tests skip silently without TEST_DATABASE_URL; local PG17 on :5433
- [GitHub org jong-pro](github-org.md) — repo is jong-pro/log (was joshk0/anyriichi); siblings jong-pro/kai, jong-pro/jong.pro
