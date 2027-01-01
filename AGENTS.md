# `sloth-specs` — Agent Instructions

## Source of Truth
- **Product & Technical Specification:** [docs/spec.md](./docs/spec.md)
- **End-User Guide:** [docs/user-guide.md](./docs/user-guide.md)
- **Contributing Policy:** [CONTRIBUTING.md](./CONTRIBUTING.md)

Always follow [docs/spec.md](./docs/spec.md) as the authoritative contract for data shapes, stable IDs, UI workflows, traceability rules, and export outputs.

## Core Engineering Rules
1. **Build in verified vertical slices:** Keep `npm run typecheck` and `npm test` green after every change, and run `node scripts/ss.mjs verify-all` before submitting PRs.
2. **100% offline single-file HTML guarantee:** `npm run build:singlefile` MUST produce a standalone `dist-singlefile/sloth-specs.html` (sole file in `dist-singlefile/`) with zero external CDN `<script>` or `<link>` dependencies or `@import url(http...)` rules (bundle `jszip`, icons, and styles locally).
3. **Tablet + desktop input parity:** The square-grid Shell and Component designers MUST use `PointerEvents` (`touch-action: none`) so mouse, stylus, and finger touch all work smoothly, paired with keyboard shortcuts (nudge/resize/delete/undo) and inspector `X/Y/W/H` steppers.
4. **Traceability is first-class:** Every entity keeps a stable ID (`SCH-01`, `RES-01`, `RES-01.fn`, `ROLE-01`, `FEAT-01`, `REQ-01.1`, `SHL-01`, `AREA-01`, `CMP-01`, `MOD-01`, `ADR-01`, `CLR-01`, `TOK-01`, `RULE-01`, `AST-01`, `DOC-01`, `SCR-01`). Both explicit link pickers and inline `@ID` tokens feed one unified reference index powering live Backlinks and the Traceability Health audit.
5. **Local Dev & Preview Ports:** Vite dev defaults to port `8120` and PWA preview/E2E to port `8121` (configured in [vite.base.ts](./vite.base.ts)).
6. **Styled Dropdowns Always:** Never use raw unstyled native `<select>` elements in UI views; always use the themed portal-positioned [Select.tsx](./src/components/common/Select.tsx) component (matching dark/light tokens, keyboard + touch parity, viewport-clamped positioning) and preserve `color-scheme` + baseline `select`/`option`/`optgroup` styles in [index.css](./src/index.css).
7. **Deployment & Storage Compatibility:** Preserve `base: '/'`, root manifest scope (`id: '/'`, `start_url: '/'`, `scope: '/'`), hosted `/schema/*` JSON Schemas (Draft 2020-12 with CORS + `max-age=0`), and `public/_headers` (no-cache on `sw.js`/`registerSW.js`/`manifest.webmanifest`/`index.html`/`schema/*`; no CSP blocking `data:` images or `blob:` downloads). Preserve legacy `.quickspecs.json` import compatibility and `quick-specs-db` migration in [storage.ts](./src/store/storage.ts).
8. **Backwards-Compatible Schema Migrations Always:** Whenever project data shapes change in a breaking or structural way, increment `CURRENT_SCHEMA_VERSION` in [types.ts](./src/model/types.ts), append an ordered step in [migrations.ts](./src/model/migrations.ts) so every prior `schemaVersion` upgrades cleanly in sequence, auto-migrate and persist existing stored projects when they open (via `loadAllProjectsWithMigrationInfo` in [storage.ts](./src/store/storage.ts)) as well as on JSON import, regenerate the new `public/schema/vN.json` via `npm run generate:schema` (preserving older hosted `v*.json` files), and add unit tests covering each migration path.
9. **Node-Clean Shared Modules for CLI:** Keep `src/cli/*`, `src/model/*` (including `workQueue.ts`), `src/engine/*`, and `src/store/folderSync.ts` free of browser-only globals/React imports so `npm run build:cli` bundles `dist-cli/sloth-specs.mjs` cleanly for Node 22.
10. **Always Update Documentation:** Whenever new features are added or existing features/data shapes are altered or deprecated, update [docs/spec.md](./docs/spec.md), [docs/user-guide.md](./docs/user-guide.md), and any affected repo/contributor docs (`README.md`, `AGENTS.md`, `CONTRIBUTING.md`) in the same commit.
