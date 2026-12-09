---
name: github-org
description: Since 2026-12-09 the jong.pro repos live in the GitHub org jong-pro, named after their subdomains
metadata:
  type: project
---
The owner moved the repos into the GitHub org **jong-pro** on 2026-12-09 to mirror the deployed layout:
`jong-pro/jong.pro` → jong.pro (static landing page, Pages from main), `jong-pro/log` → log.jong.pro + l.jong.pro
(was joshk0/anyriichi; Vercel), `jong-pro/kai` → kai.jong.pro (was joshk0/kai; Pages via Actions).
triplehelix.org/kai is a forwarder page in joshk0/joshk0.github.io that keeps the `#…` of old share links.

**Why:** one brand (jong.pro); the owner wanted repos grouped like the sites.
**How to apply:** use `gh … -R jong-pro/<repo>`; the backlog Project stays at users/joshk0/projects/1. Internal
names (Go module path, packages, cloud projects) still say anyriichi on purpose.
