---
name: no-backward-compat-pre-beta
description: Until public beta, don't keep backward compatibility (old cookie/URL/API formats, fallbacks) except for database consistency
type: feedback
---
Until anyRiichi reaches a public beta, ignore backward compatibility: when a format, cookie, URL, API shape or
extension message turns out wrong, change it and move on, with no fallback for the old form. The exception is
database consistency: migrations must still keep existing rows valid (backfill or convert them).

**Why:** owner, 2026-12-01, after a double-encoded claim cookie got a "tolerate both encodings" parser: there are
no real users to keep working yet, and compatibility shims add code for nothing.

**How to apply:** fix the producer, drop old-format handling, and don't mention migration paths for client state.
Still write data migrations that leave the database consistent. Revisit once the public beta starts.
