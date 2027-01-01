# Contributing to Sloth Specs

First, thank you for taking the time to report a bug, suggest a feature, open a pull request, or improve the docs!

## Maintainer Pace: Sloth Speed

This project is maintained by a sloth. Contributions and ideas are genuinely welcome, **but responses are slow**:

- Issue triage, feature-request replies, and PR reviews may take **days, weeks, or occasionally longer**.
- There is **no SLA** and no guaranteed roadmap timeline.
- A slow reply does not mean your issue or PR is ignored or unwanted — it just means things move slowly around here.
- Sloth Specs is [MIT licensed](./LICENSE). If you urgently need a fix or custom feature that can't wait, **please feel free to fork it** and run with it (just keep the copyright/license credit).

---

## What Fits Sloth Specs

Before proposing a big feature, keep the project's core principles in mind:

1. **100% offline & local-first:** No mandatory accounts, backend services, telemetry, or runtime CDN dependencies.
2. **Fast, coarse blueprints over pixel-perfect design:** Wireframes stay grid-aligned and lightweight; the Design System stays flat and practical.
3. **Traceability is first-class:** New entity relationships should stay compatible with stable IDs, inline `@ID` mentions, backlinks, Health checks, and exports.
4. **Tablet + desktop parity:** Interactive canvases and controls should work smoothly with mouse, touch, and stylus.
5. **Themed UI consistency:** Never introduce raw unstyled native `<select>` elements — always use `src/components/common/Select.tsx` and keep dark/light theme support intact.
6. **Automatic schema migrations:** Always provide a versioned migration path in `src/model/migrations.ts` from every previous `schemaVersion` and automatically upgrade and persist stored/imported projects on open.
7. **Docs stay in sync:** Always update `docs/spec.md`, `docs/user-guide.md`, and any affected repository documentation whenever features are added, altered, or deprecated.

---

## Filing Issues & Feature Requests

- **Bug reports:** Use the [Bug Report template](./.github/ISSUE_TEMPLATE/bug_report.md). Include whether you're using the hosted PWA (`https://specs.slothworks.studio`), the standalone `sloth-specs.html` (`file://`), or local dev, plus browser/OS details and reproduction steps.
- **Feature requests:** Use the [Feature Request template](./.github/ISSUE_TEMPLATE/feature_request.md). Explain the problem you're trying to solve and how it fits the offline/local-first design. For larger features, opening an issue before writing a big PR is appreciated.

---

## Pull Request Workflow

1. Fork the repository and create a branch from `main`.
2. Keep changes focused and minimal.
3. Run the verification suite before submitting:
   ```bash
   node scripts/ss.mjs verify-all
   ```
   (And `node scripts/ss.mjs verify-e2e` if you have Chromium installed and changed UI or export views.)
4. Make sure:
   - `dist-singlefile/sloth-specs.html` still builds cleanly as a single file with **zero** external CDN `<script>`/`<link>` tags or `@import url(http...)` rules.
   - No raw `<select>` elements were added in `src/`.
   - Storage and schema changes include an ordered migration step in `src/model/migrations.ts` that upgrades and persists projects automatically on open/import (never silently break existing `.slothspecs.json` or legacy `.quickspecs.json` files).
   - Documentation (`docs/spec.md`, `docs/user-guide.md`, and any affected repo docs) is updated alongside added, altered, or deprecated features.
   - No personal paths, credentials, or workstation-specific config are committed.
5. Submit your PR using the PR template and hang tight while the sloth wakes up to review it.

---

## Licensing of Contributions

By submitting a contribution (PR or patch), you agree that your contribution will be licensed under the project's [MIT License](./LICENSE).
