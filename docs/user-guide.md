# Sloth Specs — User Guide

Welcome to **Sloth Specs**, an offline, local-first studio for writing traceable system specs, flat design systems, and click-through wireframes that export cleanly for humans and AI coding agents.

---

## 1. Two Ways to Run Sloth Specs

### Option A: Hosted PWA (`https://specs.slothworks.studio`)
- Open [https://specs.slothworks.studio](https://specs.slothworks.studio) in any modern browser.
- After the first load, the Service Worker caches the app so it works offline and can be installed to your desktop or home screen as a standalone app.
- Because it runs over HTTPS, Chromium-based browsers can also use **Open / Save** (File System Access API) to edit `.slothspecs.json` files directly on disk, and the browser can grant persistent storage to resist eviction.

### Option B: Portable Single-File HTML (`sloth-specs.html`)
- Download [`sloth-specs.html`](https://specs.slothworks.studio/downloads/sloth-specs.html) (or build it yourself with `npm run build:singlefile`).
- Transfer the single `.html` file to a tablet, laptop, or air-gapped machine and open it directly in a browser via `file://`.
- Everything (scripts, styles, icons, ZIP builder, SVG renderers) is inlined — zero network access is ever required.

---

## 2. Storage, Browser Origins & Backups

Sloth Specs has **no backend server and no cloud sync**. Your work auto-saves locally (debounced ~300ms) using:
1. **`IndexedDB`** (`sloth-specs-db`) — primary store on desktop and mobile browsers.
2. **`localStorage`** (`sloth-specs:projects:v1`) — automatic fallback under restrictive `file://` policies.
3. **In-memory** — last-resort fallback if browser storage is completely disabled (export JSON before closing the tab!).

### Important: Browser Origins Are Separate
Browsers isolate storage by exact origin (`scheme + host + port`). That means:
- Projects saved on `https://specs.slothworks.studio` stay on `https://specs.slothworks.studio`.
- Projects saved on a local `file:///.../sloth-specs.html` copy stay on that browser's `file://` origin.
- Projects saved on `http://localhost:8121` stay on `http://localhost:8121`.

### Moving & Backing Up Projects
- **Export JSON / Import JSON:** Download or import `<slug>.slothspecs.json` files from the Top Bar. Legacy `.quickspecs.json` files are also supported automatically.
- **Open / Save Local File (Chromium):** On HTTPS or `localhost`, Chromium's File System Access API lets you overwrite a `.slothspecs.json` file directly.
- **Delete Everything Cleanly:** You can delete specs down to zero from the Project Switcher dropdown in the Top Bar. From the empty screen you can create a blank spec, load the **RustCalc** sample project (a Rust + `egui` desktop calculator), open a linked repo folder, or import a JSON file.

> Tip: If you previously used an older build under `quick-specs-db` on the same origin, Sloth Specs automatically copies your existing projects and theme preference into `sloth-specs-db` once on startup.

---

## 3. Inline `@ID` Traceability & Quick Search

Every item receives a permanent, monotonically increasing ID that never changes when renamed and is never reused after deletion:

| Prefix | Meaning | Example |
| :--- | :--- | :--- |
| `SCH-NN` | Data Schema | `SCH-02` |
| `RES-NN` / `RES-NN.fn` | Resource / Typed Function | `RES-01.scanNodes` |
| `ROLE-NN` | User Role / Persona | `ROLE-01` |
| `FEAT-NN` | Feature (optional 1-level parent) | `FEAT-01` |
| `REQ-NN.Y` | Requirement under Feature | `REQ-01.1` |
| `SHL-NN` / `AREA-NN` | UI Shell / Named Grid Area | `SHL-01`, `AREA-02` |
| `CMP-NN` | UI Component | `CMP-02` |
| `MOD-NN` | Deployable Module | `MOD-01` |
| `ADR-NN` | Architecture Decision Record | `ADR-01` |
| `CLR-NN` | Color Swatch | `CLR-01` |
| `TOK-NN` | Design Token | `TOK-01` |
| `RULE-NN` | Design Rule | `RULE-01` |
| `AST-NN` | Reference Mockup Asset | `AST-01` |
| `DOC-NN` | Additional Doc Page | `DOC-01` |
| `SCR-NN` | Script / Utility Entry | `SCR-01` |

- Deep links use `#p=<project-slug>&id=<ENTITY-ID>` (e.g. `https://specs.slothworks.studio/#p=rustcalc&id=REQ-01.2`), jumping straight to the project, view, and item inside an already-open tab via `BroadcastChannel` + PWA `launch_handler`. Click the link button on any card/header (or Top Bar) to copy a deep link back into chat.

- Type `@` inside supported text fields (descriptions, requirements, ADRs, design rules) to pick an entity from the fuzzy autocomplete popover.
- Every reference—whether typed as `@ID` or chosen in a link picker—feeds the live **Used by** backlinks panel, the System Graph, and Health audits.
- Press **`Ctrl/Cmd+K`** anywhere to open Quick Search and jump straight to any ID or title.
- Clicking a referenced item's badge jumps directly to its editor.

---

## 4. Workspace Tour

### Overview
- Project summary, **flexible bulleted Tech Stack** (choose a category from the styled dropdown and enter any product/tool name freely), Non-Negotiables, **flexible bulleted Cross-Cutting Concerns** (choose a category such as Auth, Error Handling, Testing, Security, Observability, Performance, Offline & Sync, etc. and write notes with `@ID` mentions), and Architecture Decision Records (`ADR-XX`).
- Verbose text fields render as clean **read-only cards** supporting basic Markdown (headings, bullet and numbered lists, bold/italic/strikethrough, inline/fenced code, blockquotes, and `http(s)` links, while keeping `snake_case` names literal) alongside clickable `@ID` badges; click any card or row to edit comfortably inside the auto-saved **slide-over Editor Drawer** (auto-expanding textboxes with no inner scrollbars), and drag the grip handle (`⋮⋮`) with mouse, touch, or stylus (or press Arrow Up/Down when focused) to reorder lists with a live floating preview and snap-in animation.
- Projects saved in older schema versions (e.g., v1 fixed-slot Tech Stack / Cross-Cutting Concerns) are **automatically migrated and saved** when opened or imported.

### Terminology
- Standalone two-column **Term / Meaning** table for project vocabulary and acronyms. Click any row to edit in the side drawer, or drag handles to reorder.
- Terms are intentionally **not linked or cross-referenced** elsewhere (not indexed in `@ID` mentions, graphs, or Health audits) and export cleanly to `docs/terminology.md`.

### Pages (`DOC-XX`)
- Catch-all Markdown documentation pages for runbooks, shortcut tables, formatting rules, or extra context you want agents to read.
- Supports `@ID` mentions, drag-and-drop reorder, deep links, and exports to `docs/pages/DOC-XX-<slug>.md` with automatic links under **Additional Details** in `AGENTS.md`.

### Scripts (`SCR-XX`)
- Free-form cheat sheet of project scripts, dev servers, tests, CI, and deployment commands — intentionally **no dropdowns or enums** for usage.
- Includes a prominent monospace command bar with a 1-click **Copy** button, optional parameters/flags, Markdown notes (`@ID`-enabled), search filter, and drag-and-drop reorder. Exports to `docs/scripts.md` and summarizes in `AGENTS.md`.

### Queue (Work Queue — Browser-Local + Optional Gitignored Folder Sync)
- Lightweight scratchpad for **Bugs**, **Changes**, and rough **Drafts** (`WI-XX`) stored in your browser's `IndexedDB` (`workItems` store) — **never touches `docs/sloth-specs.json` or Git**.
- When a local repo folder is connected and you have queue items, Sloth Specs also syncs them to a gitignored **`.sloth-specs/work-queue.json`** file (auto-adding `.sloth-specs/` to `.gitignore`) so local coding agents can read and update `status` and `resolutionNote` without committing scratchpad items.
- Tag affected requirements (`REQ-XX.Y`), features, schemas, rules, or ADRs via `@ID` mentions or the link picker, copy **`WI-XX` deep links**, reorder via drag handles, and click the status pill to cycle **`Open` → `Queued` → `In Progress` → `Done`**.
- Select one item or a batch and click **Generate Prompt** to build a paste-ready agent prompt in any of 4 modes (**Fix Bugs**, **Spec & Audit First**, **Spec, Audit & Build**, **Formalize Drafts**) with resolved spec context, deep links, Non-Negotiables, **Design Rules (`RULE-XX`)**, ADRs, and documented scripts. Optional local JSON export/import buttons back up your queue across devices.

### System Graph
- Interactive pan, zoom, drag, and auto-layout graph showing how entities connect across the whole system.
- Use filter chips or presets (`Schemas Only`, `Schemas + Usage`, `Architecture`, `All (+ Design)`).
- Design System **Assets** and **Rules** are **off by default** to keep architectural views clean; toggle them on whenever needed.
- Select any node and click **Edit** to jump directly to its editor.

### Schemas
- **Table view:** Fast spreadsheet-style editable rows with `TypeRef` support (`string`, `number`, `boolean`, `datetime`, `enum`, `binary`, `any`, or `ref(SCH-XX)`, plus `[]` list and `?` optional flags).
- Schemas reference other schemas strictly by `ref(SCH-XX)` — never duplicated embedded sub-objects.
- **Schema Graph view:** Inspect entity relationships (including cyclic/self-references) with pan, zoom, auto-layout, and **Edit** jump back to the Table editor.

### Resources
- External APIs, hardware radios, local databases, queues, or services.
- Define typed function signatures (`inputs` and `return` `TypeRef`) that can be referenced as `@RES-01.fnName` and triggered in Click-Through Preview actions.

### Roles
- User personas with relationship, goals, permissions, and explicit **out-of-scope** boundaries ("Cannot Do").

### Features & Requirements
- **3-pane layout:** Features list (left) · Selected Feature & Requirements list (center) · Requirement Details Inspector (right).
- **Quick priority cycling:** New features and sub-features default to **Must** priority. Click any feature's **Must** / **Should** / **Nice** pill in the left list to cycle its priority directly (`Must` → `Should` → `Nice` → `Must`), or use the priority dropdown in the feature header.
- **5-state status & `replacedBy` lifecycle:** Features, requirements, components, and shells share `proposed | open | done | deferred | superseded`. Click a requirement's status pill to cycle **`Proposed` → `Open` → `Done` → `Deferred`**, or pick any status (including **`Superseded`** with required **`Replaced by`** ID links) in the inspector/header. Superseded items appear struck through with clickable replacement links, `Done` renders `- [x]` in Markdown, and `Deferred`/`Superseded` skip unlinked/unmounted/unassigned warnings. Requirements that are `Proposed` or tagged `needs-review` show 1-click **Approve** (`→ open`) and **Verify** (`→ done`) pills.
- **Feature `kind` (`ui` | `library` | `concept`):** Mark non-screen features as **Library** or **Concept** so they skip missing-UI warnings as long as they are assigned to a Module.
- **1-level Sub-Features:** Assign an optional `Parent Feature` (or click **Add Sub-Feature**) to nest sub-features one level deep (`↳`).
- **Tags / Virtual Groups & Global Tag Filter:** Click any tag chip on a requirement row (or the tag filter bar above the left Features list) to filter across all features. Inside a feature, enable **Group by Tag** to organize large requirement sets (also exported as `### <Tag>` headings in Markdown).

### UI / UX (Shells, Components & Click-Through Preview)
- **Equal-square grid canvas:** Switch densities between **`SM` (`12×8`)**, **`MD` (`16×10`)**, and **`LG` (`24×15`)**.
- Built on unified `PointerEvents` (`touch-action: none`) so drag-to-draw, drag-to-move, and handle-to-resize work smoothly with mouse, finger touch, and stylus. Use keyboard arrows/steppers (`X`/`Y`/`W`/`H`) for exact placement.
- **Shell Designer:** Place named Areas (`AREA-XX`), assign default Components, link Features/Schemas/Assets, and define Navigation Rules.
- **Component Designer:** Drop coarse blueprint controls (`heading`, `button`, `input`, `select`, `toggle`, `list`, `card`, `nav`, `tabs`, `media`, `hotspot`, `slot`), bind Schema properties, link Mockup Assets, and wire click-through actions:
  - `load_component` into a Shell Area
  - `switch_shell`
  - `open_modal`
  - `call_resource` function
- **Component `slot` nesting:** Select a child Component inside any `slot` block to compose reusable nested UI. Circular references are guarded automatically during preview.
- **Click-Through Preview:** Test navigation live with mounted default Areas, clickable hotspots, Back/Reset controls, simulated resource-call banners, and a collapsible **Active Trace** drawer.

### Design System (`Design`)
- **Palette (`CLR-XX`):** Light and dark hex swatches, semantic roles, usage notes, presets, live WCAG contrast ratios vs. Surface, and backlinks.
- **Tokens (`TOK-XX`):** Flat custom token list supporting free-form names and preset/custom categories, plus a copyable **CSS Custom Properties** (`:root` + `.dark`) output.
- **Rules (`RULE-XX`):** Bulleted visual/UX rules with `@ID` mentions, categories, reordering, and backlinks.
- **Assets (`AST-XX`):** Drag-and-drop upload for SVG, PNG, JPG, WebP, GIF mockups, and interactive **`.html` Prototypes** (`kind: "Prototype"`, UTF-8 HTML in `<docsDir>/assets/`), with optional raster resizing up to 1600px and size warnings over 2 MB. Link assets directly to Shells and Components and inspect images or sandboxed interactive HTML Prototypes (`sandbox="allow-scripts"`, plus **Open in New Tab**) in the full-screen Lightbox.

### Module Map
- Structured cards for deployable modules (`MOD-XX`) with target platform, explicit **"Does NOT own"** boundaries, owned entity assignments, an Unassigned tray, and `dependsOn` edges with `via` labels.
- Paired with an interactive **Module Architecture Graph** (`Modules Only`, `Modules + Owned`, `All`).

### Traceability Health
Evaluates **8 automated audit rules** continuously:
1. Broken references (dangling IDs, `replacedBy` targets, or `@ID` tokens)
2. Orphan schemas (not referenced anywhere)
3. Unbacked UI features & requirements (skips `deferred`/`superseded` and Module-owned `library`/`concept` features)
4. Unmounted active components (not default-loaded, navigated to, or embedded in a `slot`)
5. Unpackaged active entities (not owned by any Module)
6. Unused roles
7. Empty modules
8. Missing replacement (`superseded` feature, requirement, shell, or component with empty `replacedBy`)

Use **Jump to fix** to open the exact item and inspect the filterable Traceability Matrix table.

### Export Studio, Repo Folder Sync & Eject
Generates 100% client-side exports with **interactive rendered Preview mode** by default (`Preview` / `Raw` toggle):
- **Navigate the full doc set:** Click links inside rendered `AGENTS.md` or any `docs/*.md` page to jump between docs, view inline wireframe/graph SVGs and assets, scroll to `#anchor` sections, and use **Back / Forward / Home** buttons plus the grouped sidebar filter.
- **Deep-Link Base URL:** Customize the base URL (default `https://specs.slothworks.studio`) embedded in `AGENTS.md` deep-link instructions if you self-host.
- **Optional Repo Folder Sync (Chromium):** Click **Link Repo Folder** in the Top Bar or Export Studio to bind a project directly to a local Git repository folder:
  - Choose **`docs`** (default) or a branded **`docs/sloth-specs`** folder (or any custom relative path) in Export Studio so Sloth Specs stays isolated from pre-existing hand-written repo docs.
  - Writes a **split JSON layout** to avoid multi-agent merge conflicts: manifest `<docsDir>/sloth-specs.json` (with `"layout": "split"`, `"$schema": ".../schema/v6.json"`, and externalized `assetPath` references — no inline base64 blobs) plus `<docsDir>/features/FEAT-XX.json`, `<docsDir>/components/CMP-XX.json`, and `<docsDir>/shells/SHL-XX.json` (sorted keys, 2-space pretty-printed). Legacy single-file `sloth-specs.json` still loads cleanly. Stamps generated Markdown/SVG files with `<!-- sloth-specs:generated -->` (refusing to overwrite or prune unmarked hand-written files) and merges only inside `<!-- sloth-specs:start --> ... <!-- sloth-specs:end -->` in `AGENTS.md`.
  - Diff-only writes avoid unnecessary `git diff` churn and auto-detect edits made by local agents across all split JSON files (and local gitignored `.sloth-specs/work-queue.json`).
- **Adopt Existing Repo Prompt:** Available from the empty start screen, Project Switcher menu, and Export Studio. Generates a staged 3-pass prompt (Inventory → Documented Features with `status: "proposed"` → optional Pass 3 scanning code for undocumented features) targeting `docs/sloth-specs` split layout by default so you never overwrite existing docs.
- **Local CLI (`sloth-specs validate` / `sync` / `schema`):** Build with `npm run build:cli` (output `dist-cli/sloth-specs.mjs`) so coding agents can validate split/single JSON specs, asset paths, overwrite protection, and the 8-rule Health Audit right in the terminal (lagging `counters` in split layout are warnings auto-repaired by `sync`; `--strict` fails on warnings or protected files, `--dry-run` previews `sync` diffs).
- **Dual-Mode Eject Sloth Specs:** In folder mode, choose between **Remove completely** (default — strips only the fenced `<!-- sloth-specs:start/end -->` block from `AGENTS.md`, deletes `sloth-specs.json`, split `FEAT-*.json`/`CMP-*.json`/`SHL-*.json`, `.sloth-specs/work-queue.json`, and ONLY `<!-- sloth-specs:generated -->` files, preserving all non-Sloth-Specs rules and hand-written docs) or **Detach to plain standalone docs** (keeps generated docs/wireframes without Sloth Specs markers or tooling rules).
- **Wiki ZIP Bundle (`<slug>-specs.zip`):**
  - `AGENTS.md` (entry point for AI coding agents, fenced with managed markers)
  - `docs/sloth-specs.json` (manifest) + `docs/features/FEAT-XX.json`, `docs/components/CMP-XX.json`, `docs/shells/SHL-XX.json` (split canonical JSON; omitted when ejected)
  - `docs/architecture.md`, `terminology.md`, `scripts.md`, `data-model.md`, `resources.md`, `roles.md`, `modules.md`, `ui-ux.md`, `design-system.md`, `traceability.md`
  - `docs/pages/DOC-XX-<slug>.md` (additional catch-all documentation pages)
  - `docs/features/FEAT-XX-<slug>.md` (with parent/sub-feature links and tag subheadings)
  - `docs/wireframes/*.svg` (deterministic Shell, Component, `architecture-modules.svg`, `data-model-er.svg`, and `system-overview.svg`)
  - `docs/assets/AST-XX-<slug>.<ext>` (clean UTF-8 SVG or binary image files — no base64 dumped into Markdown)
  - Mermaid fenced blocks inside Markdown documents for human-editable text diagrams
- **Combined Single-File Markdown (`<slug>-spec.md`):** One-click Copy to Clipboard or Download `.md`.

---

## 5. Keyboard Shortcuts & Controls

| Shortcut | Action |
| :--- | :--- |
| `Ctrl/Cmd + K` | Open Quick Search |
| `Ctrl/Cmd + Z` | Undo (up to 50 snapshots) |
| `Ctrl/Cmd + Shift + Z` | Redo |
| `Arrow Keys` | Nudge selected wireframe Area/Block by 1 cell |
| `Shift + Arrow Keys` | Resize selected wireframe Area/Block by 1 cell |
| `Delete` / `Backspace` | Delete selected wireframe Area/Block (when canvas focused) |
| `Escape` | Close active modal, popover, or Lightbox |

---

## 6. Troubleshooting

- **I opened `sloth-specs.html` on a tablet and don't see specs from the web app.**
  This is expected browser security behavior: `file://` and `https://specs.slothworks.studio` have separate storage origins. Export `.slothspecs.json` from one and import it into the other.
- **Large image assets are making my JSON backups big.**
  Enable raster optimization when uploading PNG/JPG/WebP mockups in **Design → Assets**, or prefer compact SVGs. Browser `IndexedDB` handles larger blobs better than `localStorage`.
- **The hosted PWA isn't showing the latest release.**
  Reload once or twice while online; `/sw.js`, `/registerSW.js`, `/manifest.webmanifest`, and `/index.html` are served with `max-age=0, must-revalidate` so updates activate quickly.
- **Safe deletion warnings:** Deleting an entity referenced elsewhere shows its backlinks so you can clean up links or cancel before breaking traceability.
