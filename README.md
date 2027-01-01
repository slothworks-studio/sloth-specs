# Sloth Specs

**A 100% offline, local-first system architecture, traceable requirements, design system, and click-through wireframe studio.**

Author data schemas, external resources, user roles, nested features & requirements, square-grid wireframes, flat design tokens, reference mockups, and deployable module maps — all linked by stable `@ID` tokens with live backlinks, interactive graphs, health checks, and AI-agent-ready Markdown/SVG/ZIP exports.

- **Hosted PWA:** [https://specs.slothworks.studio](https://specs.slothworks.studio)
- **Portable Offline Single-File HTML:** [Download `sloth-specs.html`](https://specs.slothworks.studio/downloads/sloth-specs.html) (open directly via `file://` on any tablet or laptop with zero install and zero internet access)
- **Source & Issues:** [https://github.com/slothworks-studio/sloth-specs](https://github.com/slothworks-studio/sloth-specs)
- **License:** [MIT](./LICENSE) — do whatever you want with it, just give credit.

---

## Privacy & Local-First Guarantee

- **Zero backend, zero accounts, zero telemetry.** Your specs live entirely in your browser (`IndexedDB`, with `localStorage` fallback) or in `.slothspecs.json` files on disk.
- **Zero runtime CDN dependencies.** The standalone single-file build (`dist-singlefile/sloth-specs.html`) contains zero external `<script>`, `<link>`, or `@import` URLs.
- **Browser origin note:** Browser storage is scoped per origin (`https://specs.slothworks.studio` and a local `file://` copy keep separate stores). Use **Export / Import `.slothspecs.json`** (legacy `.quickspecs.json` and older `schemaVersion` files automatically migrate on open/import) to back up or move specs across devices.

---

## Key Features

- **Unified Traceability & `@ID` Engine:** Stable, never-reused IDs (`SCH-01`, `RES-01.fn`, `ROLE-01`, `FEAT-01`, `REQ-01.1`, `SHL-01`, `CMP-01`, `MOD-01`, `ADR-01`, `CLR-01`, `TOK-01`, `RULE-01`, `AST-01`, `DOC-01`, `SCR-01`) with inline `@` autocomplete, clickable badges, deep links (`#p=<slug>&id=<ID>`), Quick Search (`Ctrl/Cmd+K`), and live **Used by** backlinks.
- **Interactive System, Schema & Module Graphs:** Pan, zoom, auto-layout, filter by node type, inspect relationships (including `slot` embedding and 1-level sub-features), and jump directly to edit any node.
- **Structured Specs Without Bloat:**
  - **Overview, Terminology, Pages, Scripts & Queue:** Flexible bulleted tech stack/cross-cutting concerns, ADRs, standalone Glossary, catch-all Markdown **Pages** (`DOC-XX`), free-form **Scripts & Utilities** (`SCR-XX`) with 1-click Copy command buttons, and a **Work Queue** (`Bug` / `Change` / `Draft`) stored in `IndexedDB` (plus optional gitignored `.sloth-specs/work-queue.json` folder sync) with `WI-XX` deep links, 4-step status cycling, and batch agent prompt generation including **Design Rules (`RULE-XX`)**.
  - **Schemas:** Tabular `TypeRef` editor with `ref(SCH-XX)` (reference-only, never duplicated sub-objects).
  - **Resources & Roles:** External APIs/hardware/services with typed function inputs/returns, plus persona boundaries.
  - **Features & Requirements:** 3-pane editor with optional 1-level Sub-Features, Requirement status cycling (`Open` / `Done` / `Deferred` powering checked `FEAT-XX.md` checkboxes & deferred-warning suppression), tags/virtual groups, and `Group by Tag`.
- **Equal-Square Grid Wireframes & Click-Through Preview:** Unified `PointerEvents` (`touch-action: none`) for mouse, finger touch, and stylus across `sm` (`12×8`), `md` (`16×10`), and `lg` (`24×15`) densities, with component `slot` nesting, linked mockup assets, live swap/shell-switch/modal/resource-call preview, and an Active Trace drawer.
- **Flat Design System & Reference Mockups:** Light/dark color palette with live WCAG contrast badges, custom CSS token table + `:root`/`.dark` CSS generator, bulleted design rules, and uploadable SVG/PNG/JPG/WebP/GIF assets with Lightbox preview.
- **Traceability Health Audit:** 7 automated audit rules catching broken refs, orphan schemas, unbacked features/reqs, unmounted components, unpackaged entities, unused roles, and empty modules — with one-click jump-to-fix.
- **Agent-Ready Export Studio, Folder Sync, Adopt Prompt, CLI & Dual-Mode Eject:** Interactive rendered Markdown wiki preview (clickable internal links, inline SVGs, Back/Forward navigation, `Preview`/`Raw` toggle), optional Chromium repo folder binding with configurable `docsDir` (`docs` or branded `docs/sloth-specs`), `<!-- sloth-specs:generated -->` overwrite protection, hosted Draft 2020-12 `$schema` (`v5.json` + backwards-compatible `v4.json`), staged **Adopt Existing Repo** 3-pass prompt (plus 1-click **Verify** shortcut for `needs-review` requirements), gitignored `.sloth-specs/work-queue.json`, local `sloth-specs validate` / `sync` CLI (`dist-cli/sloth-specs.mjs`), dual-mode **Eject** (**Remove completely** vs. **Detach to plain docs**), deterministic SVG wireframes/graphs, Wiki ZIP bundle, and Combined Single-File Markdown.

---

## Quick Start (Local Development)

Requires **Node.js 22+**.

```bash
npm install
npm run dev              # Dev server on http://localhost:8120
```

### Build & Verify Commands

| Command | Purpose |
| :--- | :--- |
| `npm run typecheck` | Run strict TypeScript check (`tsc --noEmit`) |
| `npm test` | Run Vitest unit test suite |
| `npm run build:cli` | Build standalone Node 22 CLI (`dist-cli/sloth-specs.mjs`) |
| `npm run generate:schema` | Emit `public/schema/v5.json` and `public/schema/work-queue-v1.json` (keeping `v4.json` hosted) |
| `npm run build:singlefile` | Build standalone `dist-singlefile/sloth-specs.html` |
| `npm run build:pwa` | Build installable PWA bundle in `dist/` |
| `npm run build` / `build:deploy` | Build CLI + schemas + single-file + PWA + copy `dist/downloads/sloth-specs.html` |
| `npm run cli -- validate [path]` | Validate `docs/sloth-specs.json`, counters, asset paths, and Health Audit |
| `npm run cli -- sync [dir]` | Validate, repair counters, and regenerate `docs/*.md`, SVGs, and `AGENTS.md` |
| `npm run verify:all` | Typecheck + unit tests + deploy build + CLI, zero-CDN & manifest audits |
| `npm run verify:e2e` | Run headless Chromium E2E suite (requires Chromium installed) |
| `npm run preview` | Preview built PWA on `http://localhost:8121` |
| `npm run ship -- -m "<msg>"` | Verify, commit, push, deploy to Cloudflare Workers, and smoke-test live site (`scripts/ship.mjs`) |

---

## Documentation

- **[User Guide](./docs/user-guide.md)** — Offline/PWA modes, storage & backups, complete tour of every view, shortcuts, and troubleshooting.
- **[Contributing Policy](./CONTRIBUTING.md)** — Bug reports, feature requests, PR checklist, and honest sloth-paced maintainer expectations.
- **[Technical Specification](./docs/spec.md)** — Authoritative data model, ID conventions, traceability rules, and export contracts.
- **[License (MIT)](./LICENSE)** — `Copyright (c) 2026 Slothworks Studio`.
