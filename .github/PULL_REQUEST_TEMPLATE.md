## Summary
What does this PR change and why?

> **Sloth-paced notice:** Thanks for contributing! Reviews happen at sloth speed (days, weeks, or longer). Feel free to keep the PR small and self-contained.

## Related Issue
Closes # (optional)

## Checklist
- [ ] Runs 100% offline with zero external CDN `<script>`/`<link>` tags or `@import url(http...)` rules
- [ ] No raw unstyled native `<select>` elements introduced (uses `src/components/common/Select.tsx`)
- [ ] Existing `.slothspecs.json` (and legacy `.quickspecs.json`) imports remain compatible
- [ ] No personal paths, credentials, or workstation-specific config committed
- [ ] `node scripts/ss.mjs verify-all` passes (typecheck, unit tests, single-file + PWA + download builds)
- [ ] `node scripts/ss.mjs verify-e2e` passed locally (if UI or export behavior changed)
