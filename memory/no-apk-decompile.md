---
name: no-apk-decompile
description: Third-party apps (e.g. the Tenhou APK) may be inspected for behaviour, never decompiled/recompiled or repackaged
metadata:
  type: feedback
---
When working from a third-party app such as the official Tenhou APK, look at it only to understand what a browser
frame needs (manifest, config, bundled web assets). Don't decompile, patch or repackage its code; build our own app instead.

**Why:** the owner stopped an attempt to modify the Tenhou APK directly (2026-12-10); `apps/android` is a new app as a result.

**How to apply:** for Tenhou or other platforms' apps, read their assets or configuration for facts, credit them in THANKS.md as "inspected only", and write the implementation from scratch.
