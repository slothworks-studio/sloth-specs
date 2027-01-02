# `sloth-specs` — System Architecture & Technical Specification

## 1. Product Vision & Target Environments

`sloth-specs` is a fast, local, zero-install web application for authoring **traceable system architecture and design requirements** — connecting data schemas, external/device resources, roles/personas, features & bulleted requirements, click-through square-grid UI wireframes, design systems, and deployable module maps — and exporting them as an AI-agent-ready **Markdown wiki ZIP bundle** or a **single combined Markdown spec**.

### Primary Devices & Runtime Modes
1. **Tablet (offline `file://` or browser):** Open a single self-contained `sloth-specs.html` file directly on device with zero installation and zero internet access. Must work smoothly with **mouse + keyboard**, **stylus**, and **touch**.
2. **Desktop (Linux/macOS/Windows PWA or browser):** Installable Progressive Web App served from HTTPS (e.g. `https://specs.slothworks.studio`) or locally with direct local file save/open support via the File System Access API when available in Chromium.

### Non-Negotiables
- **100% offline bundle:** Zero runtime CDN dependencies (`jszip`, icons, and styles must all be bundled locally; Mermaid syntax is emitted as pure text for Markdown exports).
- **Schema refs only (no embedding):** Schemas reference other schemas by `ref(SCH-XX)`, never by embedding inline sub-object copies. Only type validation is required.
- **Wireframes are NOT a design system:** Keep UI mockups intentionally coarse, fast, and grid-aligned (equal square cells with `sm` / `md` / `lg` density) to map layout regions, hotspots, schema bindings, and click-through navigation.
- **Traceability everywhere:** Easy cross-linking, live "Used by" backlinks on every entity, and an automated Health audit that catches orphans, gaps, and broken references.

---

## 2. Tech Stack & Build Targets

- **Frontend:** React 19 (or 18+) + TypeScript (strict mode) + Tailwind CSS + Vite
- **Icons:** `lucide-react` (bundled)
- **Diagrams:** `mermaid` (bundled locally; rendered to SVG client-side with zero CDN calls)
- **ZIP Export:** `jszip` (bundled locally)
- **Testing:** `vitest` (unit tests for core state, traceability engine, Mermaid generator, SVG wireframe renderer, and Markdown/ZIP exporters) + Playwright (or headless Chromium) for E2E verification
- **Build Targets:**
  - `npm run dev` — local dev server (`8120` dev, `8121` PWA preview, configured in `vite.base.ts`).
  - `npm run build:cli` — Node 22 ESM CLI bundle (`dist-cli/sloth-specs.mjs`) exposing `validate`, `sync`, and `schema`.
  - `npm run generate:schema` — emits Draft 2020-12 JSON Schemas to `public/schema/v6.json` and `public/schema/work-queue-v1.json` (while keeping `public/schema/v4.json` and `public/schema/v5.json` hosted for backwards compatibility).
  - `npm run build:singlefile` — Vite build with `vite-plugin-singlefile` producing a single portable `dist-singlefile/sloth-specs.html` that works when opened directly via `file://` or hosted anywhere with zero external network requests.
  - `npm run build:pwa` — Standard Vite build with `vite-plugin-pwa` producing `dist/` with Web App Manifest, icons, hosted `/schema/*`, and offline Service Worker.
  - `npm run typecheck` — `tsc --noEmit`
  - `npm test` — `vitest run`

---

## 3. Core Data Model & Stable Traceable IDs

All project data lives in a single versioned JSON document (`schemaVersion: 1`). Every entity receives a **permanent, auto-incremented human-readable ID** that never changes when its title is edited.

### Stable ID Conventions
| Entity | Format | Example |
| :--- | :--- | :--- |
| Schema | `SCH-NN` | `SCH-01` |
| Resource | `RES-NN` | `RES-01` |
| Resource Function | `RES-NN.<fnName>` (internal id `FN-NN`) | `RES-01.readTemp` |
| Role / Persona | `ROLE-NN` | `ROLE-01` |
| Feature | `FEAT-NN` | `FEAT-01` |
| Requirement | `REQ-NN.M` (scoped to Feature `NN`) | `REQ-01.2` |
| Shell | `SHL-NN` | `SHL-01` |
| Shell Area | `AREA-NN` (scoped to Shell) | `SHL-01/AREA-01` |
| Component | `CMP-NN` | `CMP-01` |
| Module | `MOD-NN` | `MOD-01` |
| Architecture Decision | `ADR-NN` | `ADR-01` |

### TypeScript Interfaces

```ts
export type ScalarType =
  | 'string'
  | 'number'
  | 'boolean'
  | 'datetime'
  | 'enum'
  | 'binary'
  | 'any';

export interface TypeRef {
  kind: 'scalar' | 'ref';
  scalarType?: ScalarType;     // when kind === 'scalar'
  enumValues?: string[];       // optional when scalarType === 'enum'
  refSchemaId?: string;        // when kind === 'ref' (e.g. 'SCH-02')
  isList: boolean;             // renders as Type[]
  optional: boolean;           // renders as Type?
}

export interface SchemaProp {
  id: string;
  name: string;
  type: TypeRef;
  notes?: string;
}

export interface SchemaDef {
  id: string;                  // 'SCH-01'
  title: string;
  description: string;
  props: SchemaProp[];
}

export type ResourceKind =
  | 'External API'
  | 'Device Sensor'
  | 'Local Service'
  | 'Database/Store'
  | 'Hardware/IO'
  | 'Other';

export interface TypedParam {
  id: string;
  name: string;
  type: TypeRef;
}

export interface ResourceFunction {
  id: string;                  // 'FN-01' (display ref: `${resource.id}.${fn.name}`)
  name: string;                // identifier-safe slug, e.g. 'fetchReadings'
  description: string;
  inputs: TypedParam[];
  returns?: TypeRef;
}

export interface ResourceDef {
  id: string;                  // 'RES-01'
  title: string;
  kind: ResourceKind;
  description: string;
  functions: ResourceFunction[];
}

export interface RoleDef {
  id: string;                  // 'ROLE-01'
  title: string;
  relationship: string;        // relationship to system/app/solution
  goals: string;
  permissions: string;         // what they can do
  outOfScope?: string;         // what they cannot do
}

export type SpecStatus = 'proposed' | 'open' | 'done' | 'deferred' | 'superseded';
export type RequirementStatus = SpecStatus;
export type FeatureKind = 'ui' | 'library' | 'concept';

export interface RequirementDef {
  id: string;                  // 'REQ-01.1'
  text: string;                // supports inline @ID chips
  status?: SpecStatus;         // defaults to 'open'
  replacedBy?: string[];       // required when status === 'superseded'
  tags?: string[];
  schemaIds: string[];
  resourceRefs: string[];      // 'RES-01' or 'RES-01.fnName'
  roleIds: string[];
  componentIds: string[];
}

export interface FeatureDef {
  id: string;                  // 'FEAT-01'
  title: string;
  description: string;         // supports inline @ID chips
  priority: 'must' | 'should' | 'nice';
  kind?: FeatureKind;          // defaults to 'ui'
  status?: SpecStatus;         // defaults to 'open'
  replacedBy?: string[];       // required when status === 'superseded'
  sortOrder?: number;          // display order preserved across split JSON files
  parentFeatureId?: string;
  roleIds: string[];
  schemaIds: string[];
  resourceRefs: string[];
  requirements: RequirementDef[];
}

export type GridDensity = 'sm' | 'md' | 'lg';

export interface GridRect {
  x: number;                   // 0-indexed column
  y: number;                   // 0-indexed row
  w: number;                   // width in square cells (>= 1)
  h: number;                   // height in square cells (>= 1)
}

export interface ShellArea extends GridRect {
  id: string;                  // 'AREA-01'
  name: string;                // e.g. 'TopBar', 'Sidebar', 'Main', 'Inspector'
  defaultComponentId?: string; // 'CMP-01'
  featureIds: string[];
  schemaIds: string[];
}

export interface NavRule {
  id: string;
  trigger: string;             // e.g. 'On app launch', 'When unauthenticated', 'Route /settings'
  roleIds: string[];
  targetShellId?: string;
  targetAreaId?: string;
  loadComponentId?: string;
  notes?: string;
}

export interface ShellDef {
  id: string;                  // 'SHL-01'
  title: string;
  description: string;
  status?: SpecStatus;         // defaults to 'open'
  replacedBy?: string[];       // required when status === 'superseded'
  sortOrder?: number;
  density: GridDensity;
  areas: ShellArea[];
  navRules: NavRule[];
  roleIds: string[];
  featureIds: string[];
  assetIds?: string[];
}

export type ControlType =
  | 'heading'
  | 'button'
  | 'input'
  | 'select'
  | 'toggle'
  | 'list'
  | 'card'
  | 'nav'
  | 'tabs'
  | 'media'
  | 'hotspot'
  | 'slot';

export type BlockAction =
  | { type: 'load_component'; targetAreaId: string; componentId: string; targetShellId?: string }
  | { type: 'switch_shell'; targetShellId: string }
  | { type: 'open_modal'; componentId: string }
  | { type: 'call_resource'; resourceRef: string };

export interface WireframeBlock extends GridRect {
  id: string;
  controlType: ControlType;
  label: string;
  schemaId?: string;           // optional binding to SCH-XX
  schemaProp?: string;         // optional property name within SCH-XX
  featureIds: string[];
  reqIds: string[];
  action?: BlockAction;        // click-through interaction rule
  notes?: string;
}

export type ComponentKind = 'Page' | 'Menu/Nav' | 'Form' | 'Modal/Sheet' | 'Widget/Panel';

export interface ComponentDef {
  id: string;                  // 'CMP-01'
  title: string;
  kind: ComponentKind;
  description: string;
  status?: SpecStatus;         // defaults to 'open'
  replacedBy?: string[];       // required when status === 'superseded'
  sortOrder?: number;
  density: GridDensity;
  blocks: WireframeBlock[];
  featureIds: string[];
  schemaIds: string[];
  assetIds?: string[];
}

export interface ModuleDependency {
  moduleId: string;            // target MOD-XX
  via?: string;                // e.g. 'HTTPS / JSON', 'BLE', 'Local IPC'
}

export interface ModuleDef {
  id: string;                  // 'MOD-01'
  title: string;
  platform: string;            // e.g. 'Web PWA', 'Android Tablet', 'Linux Daemon', 'Cloud API', 'Edge/MCU', 'Shared Lib'
  description: string;
  doesNotOwn?: string;
  featureIds: string[];
  shellIds: string[];
  componentIds: string[];
  resourceIds: string[];
  schemaIds: string[];
  roleIds: string[];
  dependsOn: ModuleDependency[];
}

export interface DecisionRecord {
  id: string;                  // 'ADR-01'
  title: string;
  decision: string;
  rationale: string;
}

export type StackCategory =
  | 'Frontend'
  | 'Backend'
  | 'Database / Storage'
  | 'Auth / Identity'
  | 'Infrastructure / Deploy'
  | 'Mobile / Desktop'
  | 'Hardware / Firmware'
  | 'Messaging / Protocol'
  | 'Observability / Testing'
  | 'Other';

export interface StackEntry {
  id: string;                  // 'STK-01'
  category: StackCategory;
  name: string;
}

export type CrossCuttingCategory =
  | 'Authentication & Authorization'
  | 'Error Handling & Retry'
  | 'Testing Strategy'
  | 'Security & Privacy'
  | 'Logging & Observability'
  | 'Performance & Caching'
  | 'Offline & Sync'
  | 'Accessibility & i18n'
  | 'Compliance & Audit'
  | 'Other';

export interface CrossCuttingEntry {
  id: string;                  // 'CCC-01'
  category: CrossCuttingCategory;
  details: string;             // supports inline @ID mentions
}

export interface ProjectOverview {
  summary: string;
  stackItems: StackEntry[];
  /** @deprecated Legacy v1 fixed-slot tech stack migrated automatically to stackItems */
  stack?: {
    frontend: string;
    backend: string;
    database: string;
    auth: string;
    deployment: string;
  };
  nonNegotiables: string[];
  crossCuttingItems: CrossCuttingEntry[];
  /** @deprecated Legacy v1 fixed-slot cross-cutting concerns migrated automatically to crossCuttingItems */
  crossCutting?: {
    auth: string;
    errorHandling: string;
    testing: string;
    security: string;
  };
  decisions: DecisionRecord[];
}

export interface SlothSpecsProject {
  schemaVersion: 6;            // CURRENT_SCHEMA_VERSION (v1–v5 projects auto-migrate on open/import)
  docsDir?: string;            // optional relative docs directory (e.g. 'docs' or 'docs/sloth-specs')
  id: string;
  name: string;
  slug: string;
  updatedAt: string;
  counters: Record<string, number>; // monotonic counters per ID prefix so deleted IDs are never reused
  overview: ProjectOverview;
  schemas: SchemaDef[];
  resources: ResourceDef[];
  roles: RoleDef[];
  features: FeatureDef[];
  shells: ShellDef[];
  components: ComponentDef[];
  modules: ModuleDef[];
}
```

---

## 4. Storage, Multi-Project, Undo/Redo & Sample Project

- **Multi-project IndexedDB store:** Auto-saves active project on every change (debounced ~300ms). Top-bar project switcher allows creating, duplicating, renaming, and deleting projects.
- **Undo / Redo:** In-memory history stack (up to 50 snapshots) bound to `Ctrl/Cmd+Z` and `Ctrl/Cmd+Shift+Z` plus toolbar buttons.
- **Versioned Auto-Migration on Open & Import (`src/model/migrations.ts`):** Every structural schema change increments `CURRENT_SCHEMA_VERSION` and appends an ordered migration step (`v1 -> v2`, etc.). Loading projects from IndexedDB/localStorage automatically migrates any older `schemaVersion` to the current version and persists the upgraded copy back to storage; JSON import/open runs the same pipeline for `.slothspecs.json` and legacy `.quickspecs.json` files.
- **Portable JSON I/O:**
  - **Export `.slothspecs.json`** and **Import `.slothspecs.json`** (also accepts legacy `.quickspecs.json`; validates `schemaVersion` within `1..CURRENT_SCHEMA_VERSION`, auto-migrates older versions, and reports clear errors on malformed or unsupported future versions).
  - **Desktop File System Access API (progressive enhancement):** When `window.showSaveFilePicker` / `showOpenFilePicker` is available (Chromium desktop browsers), offer "Save to File" / "Open File" so edits can overwrite a local `.slothspecs.json` directly.
- **Built-in "Load Sample Project" button:** Loads a clean, realistic starter project (**RustCalc** — a simple Rust + `egui` / `eframe` desktop calculator without unit conversion) containing:
  - 3 Schemas (`SCH-01 CalcState` referencing `SCH-02[]`, `SCH-02 HistoryEntry`, `SCH-03 CalcInput`)
  - 2 Resources (`RES-01 CalcEngine` with `applyInput` / `clearHistory`, `RES-02 ClipboardBridge` with `copyDisplay`)
  - 1 Role (`ROLE-01 Desktop User`)
  - 4 Terminology entries, 2 Additional Pages (`DOC-01 Keyboard Shortcuts`, `DOC-02 Precision & Formatting Rules`), and 4 free-form Scripts (`SCR-01..04`)
  - 4 Features (`FEAT-01..03` + nested sub-feature `FEAT-04`) with bulleted Requirements, tags, inline `@ID` mentions, and 1 intentional Health Audit warning (`REQ-03.3`)
  - 2 Shells (`SHL-01 Calculator Window`, `SHL-02 Compact Mini Mode`) and 4 Components (`CMP-01..04`) wired for live click-through navigation
  - 2 Deployable Modules (`MOD-01 rustcalc-ui`, `MOD-02 rustcalc-core`) with explicit `dependsOn` edge
  - Full Design System (5 colors, 4 tokens, 2 rules, 1 SVG mockup `AST-01-calculator-layout-mockup.svg`)

---

## 5. Screen-by-Screen Functional Specification

### Persistent App Shell
- **Left Navigation Rail** (collapsible on narrow tablet viewports) with entity counts & Health badge:
  1. `Overview` — project summary, stack, non-negotiables, cross-cutting concerns, ADRs
  2. `Schemas` — data shape designer
  3. `Resources` — external APIs, sensors, services & typed functions
  4. `Roles` — user roles & personas
  5. `Features` — features + bulleted requirements (`REQ-XX.Y`)
  6. `UI / UX` — segmented switcher for **Shells**, **Components**, and **Click-Through Preview**
  7. `Module Map` — deployable module containers + live Mermaid architecture preview
  8. `Health` — Traceability Matrix & automated orphan/gap/broken-ref audit (badge shows issue count)
  9. `Export` — live preview of generated Markdown wiki files, single-file MD copy, and ZIP download
- **Top Bar:** Project switcher, Quick Search (`Ctrl/Cmd+K` jump to any entity by ID or title), Undo/Redo, Load Sample, JSON Import/Export, Dark/Light theme toggle.
- **Reusable Backlinks ("Used by") Drawer/Section:** Present in the detail/inspector pane of every entity (`Schema`, `Resource`, `Role`, `Feature`, `Shell`, `Component`, `Module`), listing all incoming references grouped by type with one-click jump navigation.

- **Schema v3 additions:**
  - `DocPageDef` (`DOC-XX`): `{ id, title, summary, content }` — catch-all Markdown docs exported under `docs/pages/` and listed in `AGENTS.md` under **Additional Details**.
  - `ScriptDef` (`SCR-XX`): `{ id, name, usage, command, parameters?, notes }` — free-form scripts/utilities (no enum/dropdown for `usage`) exported to `docs/scripts.md` and summarized in `AGENTS.md`.
  - `specAppUrl?: string` — optional base URL (default `https://specs.slothworks.studio`) used in `AGENTS.md` deep-link instructions (`#p=<slug>&id=<ID>`).
  - Optional Repo Folder Sync (`docs/sloth-specs.json` canonical JSON + diff-only `docs/**` writes + fenced `<!-- sloth-specs:start --> ... <!-- sloth-specs:end -->` `AGENTS.md` merge + external edit polling + counter self-healing in `syncAllCounters`).
  - One-time **Eject** flow removing `docs/sloth-specs.json` and Sloth Specs agent rules while keeping all docs, scripts, pages, wireframes, assets, and custom `AGENTS.md` content.
  - Export Studio interactive rendered **Wiki Preview** (`Preview` / `Raw` toggle, internal link navigation, inline SVGs/images, anchor scrolling, Back/Forward/Home history, and grouped sidebar filter).

- **Work Queue (IndexedDB + optional local gitignored `.sloth-specs/work-queue.json`):**
  - Stored in a dedicated `workItems` IndexedDB object store (`sloth-specs-db` v3, with `localStorage` fallback) — never written into `docs/sloth-specs.json` or exported into `docs/*.md`.
  - When a local repo folder is linked and the queue is non-empty (or `.sloth-specs/work-queue.json` already exists), Sloth Specs auto-appends `.sloth-specs/` to `.gitignore` and two-way syncs `WI-XX` items so local coding agents can read and update `status` / `resolutionNote` without polluting Git.
  - Kind-neutral `WorkItem` (`WI-XX`): `kind` (`'bug' | 'change' | 'draft'`), `status` (`'open' | 'queued' | 'in_progress' | 'done'`), `title`, `description` (Markdown + `@ID`), `linkedIds`, optional `expectedBehavior` and `resolutionNote`, plus deep links (`#p=<slug>&id=WI-XX`).
  - Includes a deterministic 4-mode Prompt Generator (`fix_bugs`, `spec_and_audit`, `spec_audit_and_build`, `formalize_drafts`) resolving full context snippets, deep links, Non-Negotiables, ADRs, **Design Rules (`RULE-XX`)**, and documented scripts.

- **Schema v4 additions:**
  - `RequirementDef.status?: 'open' | 'done' | 'deferred'` — defaults to `'open'`; flip to `'done'` when verified so `docs/features/FEAT-XX-*.md` renders `- [x]`, or `'deferred'` to suppress false-positive `unbacked_feature_or_req` audit warnings.
  - `DesignAsset.assetPath?: string` — canonical `docs/sloth-specs.json` omits inline base64 `dataUrl` blobs and stores `assetPath: "docs/assets/AST-XX-..."` instead; folder sync re-hydrates bytes from `docs/assets/*` automatically, while standalone `.slothspecs.json` backups retain inline `dataUrl`.
  - Hosted Draft 2020-12 JSON Schemas served at `/schema/v4.json` and `/schema/work-queue-v1.json` (with `Access-Control-Allow-Origin: *` and `max-age=0, must-revalidate`), referenced via `"$schema"` in generated JSON files.
  - Compact **Canonical JSON Edit Checklist** inside managed `AGENTS.md` markers.
  - Local CLI (`dist-cli/sloth-specs.mjs` / `bin.sloth-specs`): `validate [path] [--strict] [--json]`, `sync [dir] [--strict] [--dry-run] [--json]`, and `schema [--work-queue] [--out <file>]`.

- **Schema v5 additions:**
  - `SlothSpecsProject.docsDir?: string` — optional repository-relative docs directory (`docs` default, or branded `docs/sloth-specs` to keep existing hand-written repo docs isolated). Folder sync and the CLI auto-discover `docs/sloth-specs/sloth-specs.json`, `docs/sloth-specs.json`, `sloth-specs.json`, or a custom path hinted in `AGENTS.md`.
  - **Overwrite protection (`<!-- sloth-specs:generated -->`):** Every generated non-standalone Markdown file (line 1) and wireframe/graph SVG (immediately after `<svg ...>`) carries an invisible marker. Folder sync & CLI `sync` refuse to overwrite or prune unmarked hand-written files (`protectedPaths`).
  - **Dual-mode Eject (`detach` | `remove`):** Folder eject supports **Remove completely** (strips only fenced `<!-- sloth-specs:start/end -->` block from `AGENTS.md`, removes `sloth-specs.json`, `.sloth-specs/work-queue.json`, and ONLY files tagged `<!-- sloth-specs:generated -->`, leaving all non-Sloth-Specs rules and docs untouched) alongside **Detach to plain standalone docs**.
  - **Adopt Existing Repo Prompt (`AdoptRepoModal`):** Staged 3-pass prompt (Pass 1 inventory/skeleton, Pass 2 documented features tagged `needs-review`, optional Pass 3 undocumented/shadow feature discovery tagged `discovered` or staged as `draft` items in `.sloth-specs/work-queue.json`). Paired with a 1-click **Verify** shortcut in `FeaturesView` (`status: 'done'` + clears `'needs-review'`).
  - Hosted Draft 2020-12 schema at `/schema/v5.json` (`v4.json` remains hosted for backwards compatibility).

- **Schema v6 additions:**
  - **Expanded 5-state lifecycle `status` + `replacedBy`:** Features (`FEAT-XX`), Requirements (`REQ-XX.Y`), Components (`CMP-XX`), and Shells (`SHL-XX`) all support `status: 'proposed' | 'open' | 'done' | 'deferred' | 'superseded'` and `replacedBy?: string[]`. `superseded` renders struck-through with clickable replacement links and requires non-empty `replacedBy` (Rule 8 audit error). Migration `v5 -> v6` converts `superseded` tags to `status: 'superseded'` and parses `Replaced by <ID>...` into `replacedBy`.
  - **Split JSON repository layout:** Repo folders, CLI `sync`, Export Studio, and Wiki ZIPs store `<docsDir>/sloth-specs.json` (manifest with `"layout": "split"`), `<docsDir>/features/FEAT-XX.json`, `<docsDir>/components/CMP-XX.json`, and `<docsDir>/shells/SHL-XX.json` with deterministically sorted keys and 2-space pretty-printing (`sortOrder` preserves order). IndexedDB and `.slothspecs.json` backups stay single-file, and legacy single-file `sloth-specs.json` remains readable. In split layout, lagging `counters` are a **warning** (exit `0` unless `--strict`), auto-repaired by `sloth-specs sync` and browser reload.
  - **HTML Prototype assets:** `AssetKind` adds `'Prototype'` for `.html`/`.htm` (`text/html`) files stored under `<docsDir>/assets/` as UTF-8 HTML, previewed in a sandboxed `<iframe sandbox="allow-scripts">` (NO `allow-same-origin`) plus **Open in New Tab** (`Blob` URL).
  - **Non-screen Feature `kind`:** `FeatureDef.kind?: 'ui' | 'library' | 'concept'` (default `'ui'`). `library` and `concept` features (and their requirements) skip Rule 3 `unbacked_feature_or_req` when owned by a `MOD-XX`.
  - **Global viewer tag filter:** Clickable tag chips on requirement rows + cross-feature global tag filter bar above the left Features list.
  - **Unified Review flow:** `buildAdoptRepoPrompt` sets `status: "proposed"` on extracted requirements; 1-click **Approve** (`→ open`) and **Verify** (`→ done`) handle both `status === 'proposed'` and legacy `needs-review` tags.
  - Hosted Draft 2020-12 schema at `/schema/v6.json` (`v4.json` and `v5.json` remain hosted for backwards compatibility).

### Screen Details
1. **Schema Designer:**
   - Master-detail list of Schemas (`SCH-XX`) + live mini Mermaid ER preview toggle.
   - Add/remove/reorder properties inline: `name`, `scalar` vs `ref(SCH-XX)`, `enum` values input (when scalar = `enum`), `[]` list toggle, `?` optional toggle, `notes`.
   - Type-only validation (no regex/min/max clutter). Self-references and cyclic refs are permitted.
2. **Resources View:**
   - Master-detail list of Resources (`RES-XX`) with `kind` badge and description.
   - Functions table/cards: add/remove functions, edit `name`, `description`, typed `inputs` (reusing the exact same `TypeRef` picker — scalar or `ref(SCH-XX)` + `[]`/`?`), and typed `returns`.
3. **Roles & Personas:**
   - Card/master-detail list of Roles (`ROLE-XX`): title, relationship to system, goals, permissions, out-of-scope constraints, plus automatic Backlinks showing every Feature, Shell, and Module linked to that Role.
4. **Feature Design:**
   - Master-detail list of Features (`FEAT-XX`): title, priority (`must`/`should`/`nice`, defaulting to `must` for new features and sub-features; clicking the priority pill in the feature list cycles `must` → `should` → `nice` → `must`), description (supports `@ID` autocomplete), structured link pickers for Roles, Schemas, Resources/Functions.
   - **Bulleted Requirements list (`REQ-XX.1`, `REQ-XX.2`, ...):** Add/remove/reorder bullets; each requirement has rich text input with `@ID` inline autocomplete & clickable chips, plus quick inline chips to attach Schemas, Resources/Functions, Roles, and UI Components.
5. **UI/UX — Shell Designer, Component Designer & Click-Through Preview:**
   - Detailed in Section 6 below.
6. **Module Map:**
   - Structured responsive board of **Deployable Module cards (`MOD-XX`)**: edit title, target platform/architecture tag (preset dropdown + custom input), description, "Does NOT own" boundary, multi-select assigners for Features, Shells, Components, Resources, Schemas, and Roles, plus `Depends on` module selector with optional protocol/edge label (`via`).
   - Collapsible **Unassigned Tray** showing Features, Shells, Components, and Resources not yet placed in any Module (one-click assign).
   - **Live Mermaid Architecture Diagram** side/split panel rendered client-side via bundled `mermaid`, updating live as modules and dependencies change.
7. **Traceability Health:**
   - Summary KPI bar (Total Entities, Total Links, Errors, Warnings).
   - Categorized audit findings list (8 rules from Section 7) with one-click "Jump to item" button.
   - Searchable/filterable **Traceability Matrix** table mapping `Feature → Roles → Schemas → Resources → Components/Shells → Modules`.
8. **Export Studio:**
   - File tree preview of every generated file in the Wiki ZIP (`AGENTS.md`, `docs/architecture.md`, `docs/data-model.md`, ..., `docs/wireframes/*.svg`), with live Markdown/SVG preview on selection.
   - Action buttons: **Download Wiki ZIP**, **Download Single-File Markdown**, **Copy Single-File Markdown**.

---

## 6. Square-Grid Wireframe Engine & Click-Through Preview

### Equal-Square Grid Geometry
| Density | Columns × Rows | Intended Use |
| :--- | :--- | :--- |
| `sm` | `12 × 8` | Coarse high-level layout / mobile-first shells / simple menus |
| `md` | `16 × 10` | Balanced default for tablet & desktop pages/forms |
| `lg` | `24 × 15` | Dense dashboards or complex multi-area desktop shells |

- Cells MUST always render as **equal 1:1 squares** (compute uniform cell size from container width/height or use CSS `aspect-ratio: cols / rows` with an explicit `cols × rows` CSS grid so every cell is geometrically square at any viewport size).
- Changing density clamps existing rects safely inside the new grid bounds without data loss.

### Input Handling (Mouse + S-Pen Stylus + Touch + Keyboard)
- Use unified **`PointerEvents`** (`onPointerDown`, `onPointerMove`, `onPointerUp`, `setPointerCapture`) with `touch-action: none` on the grid canvas.
- **Draw:** Pointer-down + drag on empty cells creates a new Area (Shell) or Control Block (Component) snapped to grid cells (minimum `1×1`).
- **Move:** Drag the body of a selected item to reposition it on the grid.
- **Resize:** Drag bottom-right (and edge) resize handles to adjust `w` and `h`.
- **Keyboard (when canvas item selected):** Arrow keys move by 1 cell; `Shift + Arrow` resizes by 1 cell; `Delete` / `Backspace` deletes; `Escape` deselects.
- **Inspector Steppers:** Selected item's inspector panel provides numeric `X`, `Y`, `W`, `H` `- / +` stepper controls for quick single-hand touch adjustments.

### Shell Designer Specifics
- Draw named **Areas** (`AREA-01`: e.g. `Header`, `Sidebar`, `Main`, `Drawer`).
- Each Area can set a `defaultComponentId`, linked Features, and linked Schemas.
- **Navigation Rules** list below/beside canvas: add/remove rules (`Trigger`, `Roles`, `Target Shell`, `Target Area`, `Load Component`, `Notes`).

### Component Designer Specifics
- Pick component `kind` (`Page`, `Menu/Nav`, `Form`, `Modal/Sheet`, `Widget/Panel`).
- Control palette with visual wireframe glyphs (coarse, blueprint-style, non-design-system): `Heading/Text`, `Button/Action`, `Text Input`, `Select/Dropdown`, `Toggle/Checkbox`, `List/Table`, `Card`, `Nav/Menu`, `Tabs`, `Media/Chart`, `Hotspot/Region`, `Slot`.
- Each block's inspector lets you bind:
  - `label`
  - Optional `Schema` (`SCH-XX`) and optional `property` (`SCH-XX.prop`) — displayed as a subtle monospace badge on the block
  - Linked Features / Requirements
  - Optional **Click-Through Action**:
    - `Load Component into Shell Area` (`targetAreaId` + `componentId`, optional `targetShellId`)
    - `Switch to Shell` (`targetShellId`)
    - `Open Modal Component` (`componentId`)
    - `Call Resource Function` (`RES-XX.fnName`)

### Interactive Click-Through Preview Mode
- Choose a starting Shell (`SHL-XX`) and optionally simulate a Role (`ROLE-XX`).
- Renders the Shell's Areas at their exact grid coordinates, with each Area rendering its currently mounted Component's grid inside it.
- Interactive blocks (those with an `action`) display a subtle hotspot indicator (toggleable "Show Hotspots" highlight).
- Clicking/tapping a block executes its action live:
  - `load_component`: swaps the Component mounted in the target Area (or switches Shell first if `targetShellId` is set) and pushes onto the preview Back stack.
  - `switch_shell`: transitions to the target Shell with its default Area Components.
  - `open_modal`: renders the target Component inside a wireframe modal overlay (dismissible with close button or `Escape`).
  - `call_resource`: displays a live simulated action banner/log entry (`Called RES-01.readSample() -> Reading`).
- Collapsible **Active Trace** sidebar shows all Features, Requirements, Schemas, and Resources referenced by the active Shell + currently mounted Components.

### Deterministic SVG Wireframe Exporter
- A pure TypeScript function `renderShellToSvg(shell, components)` and `renderComponentToSvg(component)` generates crisp, self-contained monochrome/blueprint SVGs showing the square grid, named Areas/Blocks, control type icons/wireframe shapes, Schema badges (`SCH-01`), and hotspot markers — saved into `docs/wireframes/<id>-<slug>.svg` inside the exported ZIP.

---

## 7. Traceability & Health Audit Engine

### Inline `@ID` Mention System
- Regex parser extracts `@((?:SCH|RES|ROLE|FEAT|SHL|CMP|MOD|ADR)-\d+(?:\.[A-Za-z0-9_]+)?|REQ-\d+\.\d+)` from all prose fields (Feature descriptions, Requirement text, NavRule notes, Block notes).
- Reusable `MentionTextarea` / `MentionInput` component opens a keyboard- and touch-navigable autocomplete popover whenever the user types `@`, filtering all entities and resource functions by ID or title.
- Rendered prose displays valid `@ID` tokens as clickable colored chips (jumping straight to that entity) and invalid/deleted `@ID` tokens as red warning chips.

### Unified Reference Index & Backlinks
- Pure function `buildTraceabilityIndex(project)` returns:
  - `entityMap`: map of every valid ID → `{ id, kind, title, parentId? }`
  - `outgoing`: `Map<EntityId, ReferenceEdge[]>` (combining structured picker IDs + inline `@ID` tokens)
  - `incoming`: `Map<EntityId, ReferenceEdge[]>` (powers live **Backlinks / "Used by"** everywhere)
  - `audit`: `AuditIssue[]`

### Automated Health Audit Rules
1. **Broken Reference (`error`):** Any structured link, `replacedBy` ID, or inline `@ID` pointing to a non-existent/deleted ID.
2. **Orphan Schema (`warning`):** A `SCH-XX` not referenced by any other Schema, Resource Function, Feature, Requirement, Shell Area, or Component Block.
3. **Unbacked Feature / Requirement (`warning`):** An active `ui` Feature or Requirement linked to zero UI Components AND zero Resources/Functions (`deferred` / `superseded` items, all-inactive features, and `library` / `concept` features owned by a `MOD-XX` are skipped).
4. **Unmounted Component (`warning`):** An active `CMP-XX` that is neither a Shell Area default nor targeted by any Component click-through action or Shell Nav Rule (`deferred` / `superseded` skipped).
5. **Unpackaged Entity (`warning`):** An active Feature, Shell, Component, or Resource not assigned to any Deployable Module (`MOD-XX`) (`deferred` / `superseded` features/shells/components skipped).
6. **Unused Role (`warning`):** A `ROLE-XX` not linked to any Feature, Requirement, Shell, Nav Rule, or Module.
7. **Empty Module (`warning`):** A `MOD-XX` containing zero assigned entities.
8. **Missing Replacement (`error`):** A Feature, Requirement, Shell, or Component marked `status: 'superseded'` with an empty `replacedBy` array.

---

## 8. Export Engine Specification

### A. Wiki ZIP Bundle (`<project-slug>-specs.zip`)
Generated purely client-side via `jszip`:
- `AGENTS.md` — concise orientation instructing coding agents to treat `docs/architecture.md` as the source of truth and execute in vertical slices.
- `docs/architecture.md` — Project Summary, Tech Stack & Hard Constraints, auto-generated **Mermaid Module Architecture Diagram (`flowchart LR`)**, Module Responsibility table (`Owns` / `Does NOT Own`), Cross-Cutting Concerns, Decision Log (`ADR-XX`), Wiki Index, and Feature Build Order.
- `docs/data-model.md` — auto-generated **Mermaid `erDiagram`** showing all Schemas and `ref` relationships (with cardinality for `isList`), followed by a Markdown property table per Schema (`SCH-XX`).
- `docs/resources.md` — all Resources (`RES-XX`) grouped/listed with kind, description, and typed function signature tables (linking back to `data-model.md` anchors).
- `docs/roles.md` — all Roles/Personas (`ROLE-XX`) with relationship, goals, permissions, out-of-scope constraints, and linked Features/Shells.
- `docs/modules.md` — all Deployable Modules (`MOD-XX`), target platforms, contained entities, dependency table, and ownership boundaries.
- `docs/ui-ux.md` — auto-generated **Mermaid Navigation Flowchart**, all Shells (`SHL-XX`) with Areas + Navigation Rules + embedded relative links to `wireframes/<id>-<slug>.svg`, and all Components (`CMP-XX`) with control tables, schema bindings, click-through actions, and links to `wireframes/<id>-<slug>.svg`.
- `docs/features/<id>-<slug>.md` — one file per Feature (`FEAT-XX`), including Priority, Roles, Schemas, Resources, bulleted Requirements (`REQ-XX.Y` with resolved Markdown links), linked UI Components/Shells, and Acceptance Criteria checklist.
- `docs/wireframes/<id>-<slug>.svg` — deterministic SVG snapshot for every Shell and every Component.
- `docs/traceability.md` — full Feature-to-Module traceability matrix table + current Traceability Health Audit summary.

### B. Single-File Markdown Export (`<project-slug>-spec.md`)
- Combines all sections above into one clean, well-anchored Markdown document (with inline Mermaid diagrams and compact Markdown/ASCII wireframe layout summaries) available via both **Copy to Clipboard** and **Download `.md`**.

---

## 9. Visual Design Direction

- **Default Theme:** Crisp technical dark mode (deep slate canvas, muted hairline borders, subtle blueprint grid lines, high-contrast typography, color-coded monospace ID pills by entity type: e.g., cyan for `SCH`, amber for `RES`, violet for `ROLE`, emerald for `FEAT`/`REQ`, sky for `SHL`/`CMP`, rose for `MOD`) with a one-click **Light Mode** toggle.
- **Responsive Layout:** Full desktop sidebar + master-detail + inspector layout on desktop; collapsible drawer + spacious touch targets (`>= 40px` interactive hit targets where practical) on tablets.

---

## 10. Verification & Definition of Done

Before considering `sloth-specs` complete:
1. `npm run typecheck` passes with 0 errors.
2. `npm test` passes unit tests covering:
   - Schema `ref` & `TypeRef` serialization (including list/optional/enum and cyclic refs)
   - Inline `@ID` tokenizer + unified Backlink index
   - All 7 Traceability Health audit rules (positive & negative cases)
   - Mermaid ER, Module Architecture, and Navigation diagram generators (valid Mermaid syntax, properly quoted labels)
   - Deterministic SVG wireframe generator (Shells + Components)
   - Wiki ZIP exporter (exact expected file tree) & Single-File Markdown exporter
3. `npm run build:singlefile` succeeds and outputs `dist-singlefile/sloth-specs.html` containing **zero** external `http://` or `https://` `<script>`/`<link>` CDN references.
4. `npm run build:pwa` succeeds and emits valid manifest + service worker assets.
5. Headless browser E2E verification confirms:
   - App loads cleanly with zero console/page errors
   - "Load Sample Project" populates all 7 entity types
   - Wireframe Shell & Component grids render equal square cells across `sm` / `md` / `lg` densities
   - Click-through preview executes component swap, shell switch, and modal actions cleanly
   - Traceability Health renders findings & Backlinks navigate between items
   - Export Studio previews files, copies single-file Markdown, and triggers valid `.zip` download
