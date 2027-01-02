import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

const ROOT = process.cwd();
const SINGLEFILE_PATH = path.join(ROOT, 'dist-singlefile', 'sloth-specs.html');
const PWA_DIR = path.join(ROOT, 'dist');
const CHROMIUM_EXEC = '/usr/bin/chromium';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const fullPath = path.join(PWA_DIR, rel);
      if (!fullPath.startsWith(PWA_DIR) || !fs.existsSync(fullPath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(fullPath);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(fullPath).pipe(res);
    });
    server.listen(8121, '127.0.0.1', () => resolve(server));
  });
}

async function assertSquareGrid(page, densityLabel, expectedCols, expectedRows) {
  await page.getByRole('button', { name: densityLabel }).click();
  await page.waitForTimeout(120);
  const metrics = await page.getByTestId('square-grid-canvas').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      width: r.width,
      height: r.height,
      cols: Number(el.getAttribute('data-cols')),
      rows: Number(el.getAttribute('data-rows')),
    };
  });
  assert.equal(metrics.cols, expectedCols, `Expected cols=${expectedCols} for ${densityLabel}`);
  assert.equal(metrics.rows, expectedRows, `Expected rows=${expectedRows} for ${densityLabel}`);
  const cellW = metrics.width / metrics.cols;
  const cellH = metrics.height / metrics.rows;
  assert.ok(
    Math.abs(cellW - cellH) < 1.5,
    `Grid cells not square for ${densityLabel}: cellW=${cellW.toFixed(2)}, cellH=${cellH.toFixed(2)}`,
  );
  console.log(`  OK: Square grid ${densityLabel} -> ${cellW.toFixed(1)}x${cellH.toFixed(1)} px per cell`);
}

async function assertNoOverlaps(page, viewName) {
  const issues = await page.evaluate(() => {
    const problems = [];
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      const st = getComputedStyle(el);
      return st.display !== 'none' && st.visibility !== 'hidden';
    };

    for (const grid of document.querySelectorAll('.grid')) {
      if (!visible(grid)) continue;
      if (grid.closest('[data-testid="square-grid-canvas"]')) continue;
      const children = Array.from(grid.children).filter(visible);
      for (let i = 0; i < children.length; i += 1) {
        const a = children[i].getBoundingClientRect();
        for (let j = i + 1; j < children.length; j += 1) {
          const b = children[j].getBoundingClientRect();
          const overlapW = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const overlapH = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (overlapW > 2 && overlapH > 2) {
            problems.push(
              `Grid child overlap (${overlapW.toFixed(0)}x${overlapH.toFixed(0)}px): "${children[i].textContent?.trim().slice(0, 30)}" vs "${children[j].textContent?.trim().slice(0, 30)}"`,
            );
          }
        }
      }
    }

    for (const badge of document.querySelectorAll('[data-entity-badge]')) {
      if (!visible(badge)) continue;
      if (badge.closest('[data-testid="square-grid-canvas"]')) continue;
      const br = badge.getBoundingClientRect();
      if (br.height > 34) {
        problems.push(
          `Badge wrapped tall (${br.height.toFixed(0)}px): "${badge.getAttribute('data-entity-badge')}" -> "${badge.textContent?.trim().slice(0, 40)}"`,
        );
      }
      const container = badge.closest('[data-link-picker]') || badge.parentElement;
      if (container && visible(container)) {
        const cr = container.getBoundingClientRect();
        if (br.right > cr.right + 2) {
          problems.push(
            `Badge overflowed parent right edge by ${(br.right - cr.right).toFixed(0)}px: "${badge.getAttribute('data-entity-badge')}"`,
          );
        }
      }
    }

    return problems;
  });

  assert.equal(issues.length, 0, `Layout overlap issues in ${viewName}:\n  - ${issues.join('\n  - ')}`);
  console.log(`  OK: No overlaps or wrapped badges in ${viewName}`);
}

async function main() {
  assert.ok(fs.existsSync(SINGLEFILE_PATH), `Missing ${SINGLEFILE_PATH}`);
  assert.ok(fs.existsSync(path.join(PWA_DIR, 'index.html')), `Missing ${PWA_DIR}/index.html`);
  assert.ok(fs.existsSync(path.join(PWA_DIR, '_headers')), `Missing ${PWA_DIR}/_headers`);
  assert.ok(
    fs.existsSync(path.join(PWA_DIR, 'downloads', 'sloth-specs.html')),
    `Missing ${PWA_DIR}/downloads/sloth-specs.html`,
  );

  const xdgBaseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sloth-specs-e2e-xdg-'));
  const xdgConfigHome = path.join(xdgBaseDir, 'config');
  const xdgCacheHome = path.join(xdgBaseDir, 'cache');
  fs.mkdirSync(xdgConfigHome, { recursive: true });
  fs.mkdirSync(xdgCacheHome, { recursive: true });

  try {
    const browser = await chromium.launch({
      executablePath: fs.existsSync(CHROMIUM_EXEC) ? CHROMIUM_EXEC : undefined,
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      env: {
        ...process.env,
        XDG_CONFIG_HOME: xdgConfigHome,
        XDG_CACHE_HOME: xdgCacheHome,
      },
    });

    try {
      // --- 1. Single-file offline file:// test ---
      console.log('1) Testing single-file build via file:// ...');
      const sfContext = await browser.newContext({ viewport: { width: 1366, height: 900 } });
      const sfPage = await sfContext.newPage();
      sfPage.setDefaultTimeout(10000);
      const sfErrors = [];
      const sfExternalReqs = [];
      sfPage.on('console', (msg) => {
        if (msg.type() === 'error') sfErrors.push(msg.text());
      });
      sfPage.on('pageerror', (err) => sfErrors.push(err.message));
      sfPage.on('request', (req) => {
        const url = req.url();
        if (/^https?:\/\//i.test(url)) sfExternalReqs.push(url);
      });

      await sfPage.goto(`file://${SINGLEFILE_PATH}`, { waitUntil: 'load' });
      await sfPage.getByRole('button', { name: 'Load Sample', exact: true }).waitFor({ state: 'visible' });
      await sfPage.getByRole('button', { name: 'Load Sample', exact: true }).click();
      await sfPage.waitForTimeout(250);
      const projectName = await sfPage.getByLabel('Project name').inputValue();
      assert.equal(projectName, 'RustCalc', 'Expected RustCalc sample project loaded in single-file build');
      assert.equal(sfExternalReqs.length, 0, `Single-file made external requests: ${sfExternalReqs.join(', ')}`);
      assert.equal(sfErrors.length, 0, `Single-file console/page errors: ${sfErrors.join(' | ')}`);
      console.log('  OK: Single-file file:// booted offline with 0 external requests & 0 errors');
      await sfContext.close();

      // --- 2. PWA HTTP build full E2E walkthrough ---
      console.log('2) Testing PWA build served on http://127.0.0.1:8121 ...');
      const server = await startStaticServer();
      try {
        const pwaContext = await browser.newContext({
          viewport: { width: 1440, height: 960 },
          acceptDownloads: true,
        });
        const page = await pwaContext.newPage();
        page.setDefaultTimeout(10000);
        const errors = [];
        page.on('console', (msg) => {
          if (msg.type() === 'error') errors.push(msg.text());
        });
        page.on('pageerror', (err) => errors.push(err.message));

        await page.goto('http://127.0.0.1:8121/', { waitUntil: 'networkidle' });
        await page.getByRole('heading', { name: 'No specs yet' }).waitFor({ state: 'visible' });
        await page.getByRole('button', { name: 'No specs', exact: true }).waitFor({ state: 'visible' });
        // Verify Adopt Existing Repo prompt modal from empty state
        await page.getByTestId('adopt-repo-btn').click();
        const adoptModal = page.getByTestId('adopt-repo-modal');
        await adoptModal.waitFor({ state: 'visible' });
        const adoptText = await adoptModal.getByLabel('Adopt existing repo prompt').inputValue();
        assert.ok(adoptText.includes('docs/sloth-specs'), 'Expected branded docs/sloth-specs in adopt prompt');
        assert.ok(adoptText.includes('Pass 1') && adoptText.includes('Pass 2') && adoptText.includes('Pass 3'));
        assert.ok(adoptText.includes('"status": "proposed"') && adoptText.includes('discovered'));
        assert.ok(adoptText.includes('.sloth-specs/work-queue.json'));
        await adoptModal.getByRole('button', { name: 'Close adopt repo dialog' }).click();
        await adoptModal.waitFor({ state: 'hidden' });
        console.log('  OK: Adopt Existing Repo 3-pass prompt modal verified');

        await page.getByLabel('New Spec').fill('Temp Spec');
        await page.getByRole('button', { name: 'Create Spec' }).click();
        assert.equal(await page.getByLabel('Project name').inputValue(), 'Temp Spec');
        await page.getByRole('button', { name: 'Temp Spec', exact: true }).click();
        await page.getByRole('button', { name: 'Delete project Temp Spec' }).click();
        await page.getByRole('heading', { name: 'No specs yet' }).waitFor({ state: 'visible' });
        await page.waitForTimeout(250);
        await page.reload({ waitUntil: 'networkidle' });
        await page.getByRole('heading', { name: 'No specs yet' }).waitFor({ state: 'visible' });
        console.log('  OK: Zero-spec empty state, last-spec deletion, and reload persistence verified');

        await page.getByRole('button', { name: 'Load Sample', exact: true }).click();
        await page.waitForTimeout(450);
        assert.equal(await page.getByLabel('Project name').inputValue(), 'RustCalc');
        const idbNames = await page.evaluate(async () => {
          if (typeof indexedDB.databases !== 'function') return ['sloth-specs-db'];
          const dbs = await indexedDB.databases();
          return dbs.map((d) => d.name);
        });
        assert.ok(idbNames.includes('sloth-specs-db'), `Expected IndexedDB sloth-specs-db, found: ${idbNames.join(', ')}`);
        await page.getByRole('button', { name: 'Help & Shortcuts' }).click();
        await page.getByRole('heading', { name: 'Sloth Specs — Quick Help' }).waitFor({ state: 'visible' });
        await page.getByRole('link', { name: 'Offline Single-File HTML' }).waitFor({ state: 'visible' });
        await page.getByRole('button', { name: 'Close help' }).click();
        await page.getByRole('heading', { name: 'Sloth Specs — Quick Help' }).waitFor({ state: 'hidden' });
        console.log('  OK: Loaded RustCalc, verified sloth-specs-db & Quick Help modal');

        // Responsive hamburger check
        assert.equal(await page.getByRole('button', { name: 'Open menu' }).isVisible(), false, 'Hamburger must be hidden on desktop');
        await page.setViewportSize({ width: 768, height: 1024 });
        await page.waitForTimeout(120);
        await page.getByRole('button', { name: 'Open menu' }).waitFor({ state: 'visible' });
        await page.getByRole('button', { name: 'Open menu' }).click();
        await page.getByRole('button', { name: 'Close navigation' }).waitFor({ state: 'visible' });
        await page.getByRole('button', { name: 'Close navigation' }).click();
        await page.setViewportSize({ width: 1440, height: 960 });
        await page.waitForTimeout(120);
        console.log('  OK: Hamburger menu hidden on desktop and opens drawer on tablet portrait');

        // Flexible Tech Stack & styled Select dropdown
        assert.equal(await page.locator('select').count(), 0, 'Expected zero unstyled native <select> elements');
        await page.getByRole('combobox', { name: 'New stack category' }).click();
        const stackListbox = page.getByRole('listbox', { name: 'New stack category' });
        await stackListbox.waitFor({ state: 'visible' });
        const listboxBg = await stackListbox.evaluate((el) => getComputedStyle(el).backgroundColor);
        assert.notEqual(listboxBg, 'rgb(255, 255, 255)', `Expected dark-mode styled listbox, got ${listboxBg}`);
        await stackListbox.getByRole('option', { name: 'Hardware / Firmware' }).click();
        await page.getByLabel('New product or technology name').fill('ESP32-S3');
        await page.locator('section', { hasText: 'Tech Stack & Supported Products' }).getByRole('button', { name: 'Add', exact: true }).click();
        await page.getByRole('button', { name: 'Remove ESP32-S3' }).waitFor({ state: 'visible' });
        await page.getByRole('button', { name: 'Remove ESP32-S3' }).click();
        console.log(`  OK: Flexible bulleted Tech Stack & styled dark-mode Select (${listboxBg}) verified`);

        // Read-only Overview cards + Markdown rendering (snake_case safe) + drawer edit/remove
        assert.equal(await page.locator('textarea:visible').count(), 0, 'Expected zero visible <textarea> boxes on Overview before opening drawer');
        await page.getByRole('button', { name: 'Edit project summary' }).click();
        await page.getByTestId('editor-drawer').waitFor({ state: 'visible' });
        const summaryTextarea = page.getByTestId('editor-drawer').locator('textarea:visible');
        assert.equal(await summaryTextarea.count(), 1, 'Expected auto-growing textarea inside summary drawer');
        const originalSummary = await summaryTextarea.inputValue();
        await summaryTextarea.fill('Overview **bold** with `code`:\n\n* rustcalc_core\n* rustcalc_[tbd]');
        await page.keyboard.press('Escape');
        await page.getByTestId('editor-drawer').waitFor({ state: 'hidden' });
        const summaryCard = page.getByRole('button', { name: 'Edit project summary' });
        assert.equal(await summaryCard.locator('strong', { hasText: 'bold' }).count(), 1, 'Expected bold Markdown rendered');
        assert.equal(await summaryCard.locator('code', { hasText: 'code' }).count(), 1, 'Expected inline code rendered');
        assert.equal(await summaryCard.locator('ul li').count(), 2, 'Expected bullet list rendered');
        assert.equal(await summaryCard.locator('em').count(), 0, 'Expected snake_case underscores NOT italicized');
        await summaryCard.click();
        await page.getByTestId('editor-drawer').waitFor({ state: 'visible' });
        await page.getByTestId('editor-drawer').locator('textarea:visible').fill(originalSummary);
        await page.keyboard.press('Escape');
        await page.getByTestId('editor-drawer').waitFor({ state: 'hidden' });

        await page.getByRole('button', { name: 'Add Concern' }).click();
        const cccDrawer = page.getByTestId('editor-drawer');
        await cccDrawer.waitFor({ state: 'visible' });
        await cccDrawer.getByRole('combobox', { name: 'Cross-cutting concern category' }).click();
        const crossListbox = page.getByRole('listbox', { name: 'Cross-cutting concern category' });
        await crossListbox.waitFor({ state: 'visible' });
        await crossListbox.getByRole('option', { name: 'Logging & Observability' }).click();
        await cccDrawer.getByLabel('Cross-cutting concern details').fill('Emit structured trace logs for @RES-01 calls.');
        await cccDrawer.getByRole('button', { name: 'Close editor' }).click();
        await cccDrawer.waitFor({ state: 'hidden' });
        const cccCard = page.locator('[data-ccc-card]').filter({ hasText: 'Logging & Observability' });
        await cccCard.waitFor({ state: 'visible' });
        await cccCard.click();
        await cccDrawer.waitFor({ state: 'visible' });
        await cccDrawer.getByRole('button', { name: /Remove Logging & Observability/ }).click();
        await cccDrawer.waitFor({ state: 'hidden' });
        assert.equal(await page.locator('[data-ccc-card]').filter({ hasText: 'Logging & Observability' }).count(), 0);
        await assertNoOverlaps(page, 'Overview');

        // Terminology standalone read-only table + animated drag-and-drop
        await page.locator('aside nav').getByRole('button', { name: /Terminology/ }).click();
        await page.getByRole('heading', { name: 'Terminology' }).waitFor({ state: 'visible' });
        assert.equal(await page.locator('[data-terminology-row]').count(), 4, 'Expected 4 RustCalc terminology rows');
        assert.equal(await page.locator('[data-terminology-row] input, [data-terminology-row] textarea').count(), 0);
        await page.getByRole('button', { name: 'Add Term' }).first().click();
        const termDrawer = page.getByTestId('editor-drawer');
        await termDrawer.waitFor({ state: 'visible' });
        await termDrawer.getByLabel('Term', { exact: true }).fill('Radix');
        await termDrawer.getByLabel('Meaning', { exact: true }).fill('Numeric base of a positional number system.');
        await termDrawer.getByRole('button', { name: 'Done', exact: true }).click();
        await termDrawer.waitFor({ state: 'hidden' });
        const radixRow = page.locator('[data-terminology-row]').filter({ hasText: 'Radix' });
        await radixRow.waitFor({ state: 'visible' });
        await assertNoOverlaps(page, 'Terminology');

        const termRows = page.locator('[data-terminology-row]');
        const firstTermBefore = await termRows.nth(0).innerText();
        const secondTermBefore = await termRows.nth(1).innerText();
        const handleBox = await termRows.nth(0).locator('[data-drag-handle]').boundingBox();
        const targetBox = await termRows.nth(1).boundingBox();
        assert.ok(handleBox && targetBox, 'Expected bounding boxes for drag reorder test');
        const startX = handleBox.x + handleBox.width / 2;
        const startY = handleBox.y + handleBox.height / 2;
        const endY = targetBox.y + targetBox.height + 6;
        await page.mouse.move(startX, startY);
        await page.mouse.down();
        await page.mouse.move(startX, endY, { steps: 6 });
        await page.locator('[data-drag-ghost="true"]').waitFor({ state: 'visible' });
        const siblingTransform = await termRows.nth(1).evaluate((el) => el.style.transform);
        assert.ok(siblingTransform && siblingTransform.includes('translate3d'), `Expected live sibling swap transform, got "${siblingTransform}"`);
        await page.mouse.up();
        await page.waitForTimeout(150);
        assert.equal(await page.locator('[data-drag-ghost="true"]').count(), 0);
        assert.equal(await termRows.nth(0).innerText(), secondTermBefore);
        assert.equal(await termRows.nth(1).innerText(), firstTermBefore);
        console.log('  OK: Animated drag-and-drop ghost preview & live position swap verified');

        await radixRow.click();
        await termDrawer.waitFor({ state: 'visible' });
        await termDrawer.getByRole('button', { name: 'Delete term' }).click();
        await termDrawer.waitFor({ state: 'hidden' });
        assert.equal(await page.locator('[data-terminology-row]').count(), 4);

        // Additional Pages view (DOC-01..02)
        await page.locator('aside nav').getByRole('button', { name: /Pages/ }).click();
        await page.getByRole('heading', { name: 'Additional Pages' }).waitFor({ state: 'visible' });
        assert.equal(await page.locator('[data-page-card]').count(), 2, 'Expected 2 RustCalc pages');
        await page.getByRole('button', { name: 'Add Page' }).first().click();
        const pageDrawer = page.getByTestId('editor-drawer');
        await pageDrawer.waitFor({ state: 'visible' });
        await pageDrawer.getByLabel('Page title').fill('Error Handling Notes');
        await pageDrawer.getByLabel('Page summary').fill('Notes on divide-by-zero recovery.');
        await pageDrawer.getByLabel('Page content').fill('Never panic on @SCH-01 division by zero.');
        await pageDrawer.getByRole('button', { name: 'Done', exact: true }).click();
        await pageDrawer.waitFor({ state: 'hidden' });
        const newPageCard = page.locator('[data-page-card]').filter({ hasText: 'Error Handling Notes' });
        await newPageCard.waitFor({ state: 'visible' });
        await assertNoOverlaps(page, 'Pages');
        await newPageCard.click();
        await pageDrawer.waitFor({ state: 'visible' });
        await pageDrawer.getByRole('button', { name: 'Delete page' }).click();
        await pageDrawer.waitFor({ state: 'hidden' });
        assert.equal(await page.locator('[data-page-card]').count(), 2);
        console.log('  OK: Additional Pages (DOC-XX) view & drawer CRUD verified');

        // Scripts & Utilities view (SCR-01..04) — zero dropdowns, 1-click Copy
        await page.locator('aside nav').getByRole('button', { name: /Scripts/ }).click();
        await page.getByRole('heading', { name: 'Scripts & Utilities' }).waitFor({ state: 'visible' });
        assert.equal(await page.locator('[data-script-card]').count(), 4, 'Expected 4 RustCalc scripts');
        assert.equal(await page.locator('select').count(), 0, 'Expected zero <select> elements in Scripts');
        assert.equal(await page.getByRole('combobox').count(), 0, 'Expected zero enum comboboxes in Scripts');
        await page.locator('[data-copy-script="SCR-01"]').click();
        await page.locator('[data-copy-script="SCR-01"]').getByText('Copied').waitFor({ state: 'visible' });
        await page.getByRole('button', { name: 'Add Script' }).first().click();
        const scriptDrawer = page.getByTestId('editor-drawer');
        await scriptDrawer.waitFor({ state: 'visible' });
        await scriptDrawer.getByLabel('Script name').fill('Watch Build');
        await scriptDrawer.getByLabel('Script usage').fill('Dev loop');
        await scriptDrawer.getByLabel('Script command').fill('cargo watch -x test');
        await scriptDrawer.getByRole('button', { name: 'Done', exact: true }).click();
        await scriptDrawer.waitFor({ state: 'hidden' });
        const newScriptCard = page.locator('[data-script-card]').filter({ hasText: 'Watch Build' });
        await newScriptCard.waitFor({ state: 'visible' });
        await assertNoOverlaps(page, 'Scripts');
        await newScriptCard.getByRole('heading', { name: 'Watch Build' }).click();
        await scriptDrawer.waitFor({ state: 'visible' });
        await scriptDrawer.getByRole('button', { name: 'Delete script' }).click();
        await scriptDrawer.waitFor({ state: 'hidden' });
        assert.equal(await page.locator('[data-script-card]').count(), 4);
        console.log('  OK: Scripts & Utilities (SCR-XX) free-form view, 1-click copy & drawer CRUD verified');

        // Work Queue (browser-local bugs, changes, drafts + status cycling + prompt generator)
        await page.locator('aside nav').getByRole('button', { name: /Queue/ }).click();
        await page.getByRole('heading', { name: 'Work Queue' }).waitFor({ state: 'visible' });
        assert.equal(await page.locator('select').count(), 0, 'Expected zero unstyled <select> in Queue');
        await page.getByRole('button', { name: 'Bug', exact: true }).click();
        const queueDrawer = page.getByTestId('editor-drawer');
        await queueDrawer.waitFor({ state: 'visible' });
        await queueDrawer.getByLabel('Work item title').fill('Divide by zero leaves pending operator');
        await queueDrawer.getByLabel('Work item description').fill('Fails on @SCH-01 when pressing equals.');
        await queueDrawer.getByLabel('Expected behavior').fill('Clear pendingOp on error.');
        await queueDrawer.getByRole('button', { name: /Tag @REQ/ }).click();
        await queueDrawer.getByPlaceholder('Filter by name or ID...').fill('REQ-01.2');
        await queueDrawer.getByRole('button', { name: /REQ-01\.2/ }).click();
        await queueDrawer.getByRole('button', { name: 'Close editor' }).click();
        await queueDrawer.waitFor({ state: 'hidden' });

        // 1-click status cycle Open -> Queued -> In Progress -> Done -> Open
        const wi1StatusBtn = page.locator('[data-status-toggle="WI-01"]');
        assert.equal((await wi1StatusBtn.innerText()).trim(), 'Open');
        await wi1StatusBtn.click();
        assert.equal((await wi1StatusBtn.innerText()).trim(), 'Queued');
        await wi1StatusBtn.click();
        assert.equal((await wi1StatusBtn.innerText()).trim(), 'In Progress');
        await wi1StatusBtn.click();
        assert.equal((await wi1StatusBtn.innerText()).trim(), 'Done');
        await wi1StatusBtn.click();
        assert.equal((await wi1StatusBtn.innerText()).trim(), 'Open');

        // Add a Change item and test batch prompt generation
        await page.getByRole('button', { name: 'Change', exact: true }).click();
        await queueDrawer.waitFor({ state: 'visible' });
        await queueDrawer.getByLabel('Work item title').fill('Add unit converter panel');
        await queueDrawer.getByLabel('Work item description').fill('Extend @FEAT-01 and @SHL-01.');
        await queueDrawer.getByRole('button', { name: 'Close editor' }).click();
        await queueDrawer.waitFor({ state: 'hidden' });
        await assertNoOverlaps(page, 'Work Queue');

        await page.getByTestId('generate-prompt-btn').click();
        const promptModal = page.getByTestId('prompt-preview-modal');
        await promptModal.waitFor({ state: 'visible' });
        const promptVal = await promptModal.getByLabel('Generated agent prompt').inputValue();
        assert.ok(promptVal.includes('WI-01') && promptVal.includes('WI-02'), 'Expected both items in batch prompt');
        assert.ok(promptVal.includes('**REQ-01.2**') && promptVal.includes('**SCH-01 — CalcState**'), 'Expected resolved spec context');
        assert.ok(promptVal.includes('#p=rustcalc&id=REQ-01.2'), 'Expected deep link inside prompt');
        assert.ok(promptVal.includes('#p=rustcalc&id=WI-01'), 'Expected WI-01 deep link inside prompt');
        assert.ok(promptVal.includes('## Design Rules') && promptVal.includes('RULE-01'), 'Expected Design Rules inside prompt');
        await promptModal.locator('[data-prompt-mode="fix_bugs"]').click();
        assert.ok((await promptModal.getByLabel('Generated agent prompt').inputValue()).includes('Do **not** silently alter requirements'));
        await promptModal.getByTestId('copy-generated-prompt-btn').click();
        await promptModal.getByRole('button', { name: 'Copied', exact: true }).waitFor({ state: 'visible' });
        await promptModal.getByRole('button', { name: 'Close prompt preview' }).click();
        await promptModal.waitFor({ state: 'hidden' });

        // WI-01 deep link opens Queue and opens WI-01 editor drawer
        await page.locator('aside nav').getByRole('button', { name: /Overview/ }).click();
        await page.evaluate(() => {
          window.location.hash = '#p=rustcalc&id=WI-01';
        });
        await page.waitForTimeout(200);
        await queueDrawer.waitFor({ state: 'visible' });
        assert.equal(await queueDrawer.getByLabel('Work item title').inputValue(), 'Divide by zero leaves pending operator');
        await queueDrawer.getByRole('button', { name: 'Close editor' }).click();
        await queueDrawer.waitFor({ state: 'hidden' });

        // Fix Bugs defaults to marking copied items In Progress -> verify Hide Done / Clear Done cleanly
        await page.locator('[data-status-toggle="WI-01"]').click(); // Done
        await page.locator('[data-status-toggle="WI-02"]').click(); // Done
        await page.getByRole('button', { name: /Hide Done/ }).click();
        assert.equal(await page.locator('[data-work-item]').count(), 0);
        await page.getByRole('button', { name: /Hide Done/ }).click();
        await page.getByRole('button', { name: 'Clear Done', exact: true }).click();
        assert.equal(await page.locator('[data-work-item]').count(), 0);
        console.log('  OK: Work Queue CRUD, tagging, 4-step status cycling, batch prompt generator & Hide/Clear Done verified');

        // Deep link hash navigation checks
        await page.evaluate(() => {
          window.location.hash = '#p=rustcalc&id=REQ-01.2';
        });
        await page.waitForTimeout(200);
        await page.getByTestId('requirement-inspector').waitFor({ state: 'visible' });
        assert.ok((await page.getByTestId('requirement-inspector').innerText()).includes('REQ-01.2'));
        await page.evaluate(() => {
          window.location.hash = '#p=rustcalc&id=SCR-01';
        });
        await page.waitForTimeout(200);
        await page.getByRole('heading', { name: 'Scripts & Utilities' }).waitFor({ state: 'visible' });
        await page.evaluate(() => {
          window.location.hash = '#p=rustcalc&id=DOC-01';
        });
        await page.waitForTimeout(200);
        await page.getByRole('heading', { name: 'Additional Pages' }).waitFor({ state: 'visible' });
        console.log('  OK: Hash deep links (#p=rustcalc&id=REQ-01.2 / SCR-01 / DOC-01) verified');

        // System Graph view
        await page.locator('aside nav').getByRole('button', { name: /System Graph/ }).click();
        await page.getByTestId('interactive-graph-svg').waitFor({ state: 'visible' });
        await page.locator('[data-graph-node="FEAT-01"]').waitFor({ state: 'visible' });
        assert.equal(await page.locator('[data-graph-node="AST-01"]').count(), 0, 'Assets should be OFF by default');
        assert.equal(await page.locator('[data-graph-node="RULE-01"]').count(), 0, 'Design Rules should be OFF by default');
        await page.locator('[data-graph-filter="asset"]').click();
        await page.locator('[data-graph-node="AST-01"]').waitFor({ state: 'visible' });
        await page.getByRole('button', { name: 'Architecture' }).click();
        assert.equal(await page.locator('[data-graph-node="AST-01"]').count(), 0);
        await page.getByRole('button', { name: 'Schemas Only' }).click();
        await page.locator('[data-graph-node="SCH-01"]').waitFor({ state: 'visible' });
        assert.equal(await page.locator('[data-graph-node="FEAT-01"]').count(), 0);
        await page.getByRole('button', { name: 'Schemas + Usage' }).click();
        await page.locator('[data-graph-node="REQ-01.1"]').waitFor({ state: 'visible' });
        await page.getByRole('button', { name: 'Auto-Layout' }).click();
        await page.getByRole('button', { name: 'Architecture' }).click();
        await page.locator('[data-graph-edit="FEAT-01"]').click();
        await page.waitForTimeout(150);
        assert.equal(await page.getByLabel('Feature title').inputValue(), 'Basic Arithmetic Evaluation');
        console.log('  OK: System Graph defaults (Assets/Rules OFF), toggles, auto-layout, and Edit jump verified');

        // Schemas + Schema Graph
        await page.locator('aside nav').getByRole('button', { name: /Schemas/ }).click();
        await page.locator('[data-schema-prop-row]').first().waitFor({ state: 'visible' });
        assert.equal(await page.locator('select').count(), 0);
        await page.getByRole('combobox', { name: 'Field type' }).first().click();
        const fieldTypeBox = page.getByRole('listbox', { name: 'Field type' });
        await fieldTypeBox.waitFor({ state: 'visible' });
        const fieldTypeText = await fieldTypeBox.innerText();
        assert.ok(fieldTypeText.includes('SCALAR TYPES') && fieldTypeText.includes('SCHEMA REFERENCES'));
        await page.keyboard.press('Escape');
        await fieldTypeBox.waitFor({ state: 'hidden' });
        await assertNoOverlaps(page, 'Schemas (Table)');
        await page.getByRole('button', { name: 'Schema Graph' }).click();
        await page.getByTestId('interactive-graph-svg').waitFor({ state: 'visible' });
        await page.locator('[data-graph-node="SCH-02"]').waitFor({ state: 'visible' });
        await page.getByRole('button', { name: 'Zoom In' }).click();
        await page.getByRole('button', { name: 'Auto-Layout' }).click();
        await page.locator('[data-graph-edit="SCH-01"]').click();
        await page.waitForTimeout(150);
        assert.equal(await page.getByLabel('Schema title').inputValue(), 'CalcState');
        console.log('  OK: Schemas tabular editor & Schema Graph pan/zoom/edit verified');

        // Resources + Roles
        await page.locator('aside nav').getByRole('button', { name: /Resources/ }).click();
        await page.waitForTimeout(100);
        await assertNoOverlaps(page, 'Resources');
        await page.locator('aside nav').getByRole('button', { name: /Roles/ }).click();
        await page.waitForTimeout(100);
        await assertNoOverlaps(page, 'Roles');

        // Features 3-pane calm layout + priority pill cycling + default Must
        await page.locator('aside nav').getByRole('button', { name: /Features/ }).click();
        await page.waitForTimeout(150);
        assert.equal(await page.getByTestId('requirement-inspector').count(), 0);

        const feat1PriorityBtn = page.locator('[data-priority-toggle="FEAT-01"]');
        const priorityCombo = page.getByRole('combobox', { name: 'Feature priority' });
        assert.equal((await feat1PriorityBtn.innerText()).trim(), 'Must');
        assert.ok((await priorityCombo.innerText()).includes('Must have'));
        await feat1PriorityBtn.click();
        assert.equal((await feat1PriorityBtn.innerText()).trim(), 'Should');
        assert.ok((await priorityCombo.innerText()).includes('Should have'));
        await feat1PriorityBtn.click();
        assert.equal((await feat1PriorityBtn.innerText()).trim(), 'Nice');
        assert.ok((await priorityCombo.innerText()).includes('Nice to have'));
        await feat1PriorityBtn.click();
        assert.equal((await feat1PriorityBtn.innerText()).trim(), 'Must');
        assert.ok((await priorityCombo.innerText()).includes('Must have'));

        await page.locator('div.p-3', { hasText: /^Features \(/ }).getByRole('button', { name: 'Add', exact: true }).click();
        await page.locator('[data-priority-toggle="FEAT-05"]').waitFor({ state: 'visible' });
        assert.equal((await page.locator('[data-priority-toggle="FEAT-05"]').innerText()).trim(), 'Must');
        assert.ok((await priorityCombo.innerText()).includes('Must have'));
        await page.getByRole('button', { name: 'Undo', exact: true }).click();
        await page.locator('[data-feature-row="FEAT-01"]').click();
        await page.waitForTimeout(100);
        console.log('  OK: Feature priority pill cycling & default Must priority verified');

        assert.equal(await page.locator('[data-req-row="REQ-01.1"] [data-drag-handle]').count(), 1);
        await page.getByRole('button', { name: 'Group by Tag' }).click();
        await page.locator('[data-req-row="REQ-01.1"]').click();
        await page.getByTestId('requirement-inspector').waitFor({ state: 'visible' });
        await page.getByLabel('Add requirement tag').fill('MVP');
        await page.getByTestId('requirement-inspector').getByRole('button', { name: 'Add', exact: true }).click();
        await page.getByRole('button', { name: 'Remove tag MVP' }).waitFor({ state: 'visible' });
        await page.getByRole('button', { name: 'Remove tag MVP' }).click();
        // 1-click Verify & clear needs-review tag + Approve button + clickable tag chip & global tag filter
        await page.getByLabel('Add requirement tag').fill('needs-review');
        await page.getByTestId('requirement-inspector').getByRole('button', { name: 'Add', exact: true }).click();
        await page.locator('[data-req-approve="REQ-01.1"]').waitFor({ state: 'visible' });
        await page.locator('[data-req-verify="REQ-01.1"]').waitFor({ state: 'visible' });
        await page.locator('[data-req-verify="REQ-01.1"]').click();
        assert.equal(await page.locator('[data-req-verify="REQ-01.1"]').count(), 0);
        assert.equal((await page.locator('[data-req-status-toggle="REQ-01.1"]').innerText()).trim(), 'Done');
        await page.locator('[data-req-status-toggle="REQ-01.1"]').click(); // Deferred
        await page.locator('[data-req-status-toggle="REQ-01.1"]').click(); // Proposed
        await page.locator('[data-req-status-toggle="REQ-01.1"]').click(); // Open
        assert.equal((await page.locator('[data-req-status-toggle="REQ-01.1"]').innerText()).trim(), 'Open');

        // Global cross-feature tag filter & clickable tag chips on requirement rows
        await page.locator('[data-req-row="REQ-01.1"] [data-req-tag-chip]').first().waitFor({ state: 'visible' });
        const sampleChipTag = await page.locator('[data-req-row="REQ-01.1"] [data-req-tag-chip]').first().getAttribute('data-req-tag-chip');
        await page.locator('[data-req-row="REQ-01.1"] [data-req-tag-chip]').first().click();
        assert.ok(sampleChipTag, 'Expected tag attribute on chip');
        await page.locator(`[data-global-tag-clear="true"]`).waitFor({ state: 'visible' });
        assert.ok((await page.locator('[data-feature-row]').count()) >= 1);
        await page.locator(`[data-global-tag-clear="true"]`).click();
        assert.equal(await page.locator('[data-feature-row]').count(), 4);

        // Superseded strikethrough + replacedBy & Feature kind selector
        await page.getByTestId('requirement-inspector').locator('[data-req-inspector-status="superseded"]').click();
        assert.ok((await page.getByTestId('requirement-inspector').innerText()).includes('Pick at least one replacement ID'));
        await page.getByTestId('requirement-inspector').getByRole('button', { name: /Pick replacement ID/ }).click();
        await page.getByTestId('requirement-inspector').getByPlaceholder('Filter by name or ID...').fill('REQ-01.2');
        await page.getByTestId('requirement-inspector').getByRole('button', { name: /REQ-01\.2/ }).click();
        assert.ok((await page.locator('[data-req-row="REQ-01.1"]').innerText()).includes('Replaced by:'));
        await page.locator('[data-req-status-toggle="REQ-01.1"]').click(); // Reopen from superseded
        assert.equal((await page.locator('[data-req-status-toggle="REQ-01.1"]').innerText()).trim(), 'Open');
        await page.getByRole('combobox', { name: 'Feature kind' }).click();
        await page.getByRole('listbox', { name: 'Feature kind' }).getByRole('option', { name: 'Library' }).click();
        assert.ok((await page.locator('[data-feature-row="FEAT-01"]').innerText()).includes('Lib'));
        await page.getByRole('combobox', { name: 'Feature kind' }).click();
        await page.getByRole('listbox', { name: 'Feature kind' }).getByRole('option', { name: 'UI' }).click();
        console.log('  OK: Global tag filter, superseded strikethrough/replacedBy & feature kind verified');
        assert.equal(await page.locator('select').count(), 0);
        await assertNoOverlaps(page, 'Features + Requirement Inspector (1440x960)');
        await page.setViewportSize({ width: 1024, height: 768 });
        await page.waitForTimeout(120);
        await assertNoOverlaps(page, 'Features + Requirement Inspector (1024x768)');
        await page.setViewportSize({ width: 1440, height: 960 });
        await page.waitForTimeout(120);
        await page.getByRole('button', { name: /@SCH-01/ }).first().click();
        await page.waitForTimeout(150);
        assert.equal(await page.getByTestId('editor-drawer').count(), 0);
        assert.equal(await page.getByLabel('Schema title').inputValue(), 'CalcState');
        console.log('  OK: 3-pane Features/Requirements inspector, drag handles & @SCH-01 jump verified');

        // UI/UX Shells equal-square check + Undo + Lightbox
        await page.locator('aside nav').getByRole('button', { name: /UI \/ UX/ }).click();
        await assertSquareGrid(page, 'SM (12×8)', 12, 8);
        await assertSquareGrid(page, 'LG (24×15)', 24, 15);
        await assertSquareGrid(page, 'MD (16×10)', 16, 10);
        await page.getByRole('button', { name: 'Undo', exact: true }).click();
        await page.getByRole('button', { name: 'Undo', exact: true }).click();
        await page.getByRole('button', { name: 'Undo', exact: true }).click();
        await page.waitForTimeout(100);
        await assertNoOverlaps(page, 'UI/UX Shells');
        await page.locator('[data-asset-thumb="AST-01"]').first().click();
        await page.getByTestId('asset-lightbox').waitFor({ state: 'visible' });
        await page.keyboard.press('Escape');
        await page.getByTestId('asset-lightbox').waitFor({ state: 'hidden' });
        await page.getByRole('combobox', { name: 'Shell status' }).waitFor({ state: 'visible' });

        // Components
        await page.getByRole('button', { name: 'Components', exact: true }).click();
        await page.getByRole('combobox', { name: 'Component status' }).waitFor({ state: 'visible' });
        await page.locator('[data-grid-item-id="BLK-03"]').waitFor({ state: 'visible' });
        await page.locator('[data-grid-item-id="BLK-03"]').click();
        await page.getByRole('button', { name: 'Increase W' }).click();
        await assertNoOverlaps(page, 'UI/UX Components');

        // Click-Through Preview walkthrough
        await page.getByRole('button', { name: 'Click-Through Preview' }).click();
        await page.waitForTimeout(200);
        await page.locator('[data-preview-area="AREA-01"]').getByRole('button', { name: /History/ }).click();
        await page.waitForTimeout(150);
        const area2TextAfterHistory = await page.locator('[data-preview-area="AREA-02"]').innerText();
        assert.ok(area2TextAfterHistory.includes('CMP-03'), `Expected CMP-03 mounted in AREA-02, got: ${area2TextAfterHistory}`);
        await page.locator('[data-preview-area="AREA-02"]').getByRole('button', { name: /Clear History/ }).click();
        const bannerText = await page.getByTestId('resource-call-banner').innerText();
        assert.ok(bannerText.includes('RES-01.clearHistory'), `Expected RES-01.clearHistory banner, got: ${bannerText}`);
        await page.getByRole('button', { name: /Back \(1\)/ }).click();
        await page.waitForTimeout(150);
        assert.ok((await page.locator('[data-preview-area="AREA-02"]').innerText()).includes('CMP-02'));
        await page.locator('[data-preview-area="AREA-01"]').getByRole('button', { name: /Shortcuts/ }).click();
        await page.getByRole('dialog', { name: 'Modal CMP-04' }).waitFor({ state: 'visible' });
        await page.keyboard.press('Escape');
        await page.getByRole('dialog', { name: 'Modal CMP-04' }).waitFor({ state: 'hidden' });
        await page.locator('[data-preview-area="AREA-01"]').getByRole('button', { name: /Mini Mode/ }).click();
        await page.waitForTimeout(150);
        await page.locator('[data-preview-area="AREA-03"]').waitFor({ state: 'visible' });
        await page.locator('[data-preview-area="AREA-03"]').getByRole('button', { name: /Full Window/ }).click();
        await page.waitForTimeout(150);
        await page.locator('[data-preview-area="AREA-02"]').waitFor({ state: 'visible' });
        const traceText = await page.locator('aside', { hasText: 'Active Trace' }).innerText();
        assert.ok(traceText.includes('CMP-02') && traceText.includes('FEAT-01') && traceText.includes('SCH-01'));
        console.log('  OK: Click-Through Preview executed load_component, call_resource, Back, open_modal, switch_shell & Active Trace');

        // Design System
        await page.locator('aside nav').getByRole('button', { name: /Design/ }).click();
        await page.waitForTimeout(100);
        assert.equal(await page.locator('select').count(), 0);
        await assertNoOverlaps(page, 'Design (Palette)');
        await page.getByRole('button', { name: /Tokens/ }).click();
        await page.getByRole('button', { name: 'Add Token', exact: true }).click();
        await page.getByRole('button', { name: 'CSS Variables' }).click();
        await assertNoOverlaps(page, 'Design (Tokens)');
        await page.getByRole('button', { name: /Rules/ }).click();
        await page.locator('[data-rule-card]').first().click();
        await page.getByTestId('editor-drawer').waitFor({ state: 'visible' });
        await page.keyboard.press('Escape');
        await page.getByTestId('editor-drawer').waitFor({ state: 'hidden' });
        await assertNoOverlaps(page, 'Design (Rules)');
        await page.getByRole('button', { name: /Assets/ }).click();
        await page.locator('input[type="file"][accept*=".svg"]').setInputFiles({
          name: 'sketch-widget.svg',
          mimeType: 'image/svg+xml',
          buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 60"><rect width="120" height="60" fill="#1e293b"/></svg>'),
        });
        await page.locator('[data-asset-thumb="AST-02"]').waitFor({ state: 'visible' });
        await page.locator('[data-asset-thumb="AST-02"]').click();
        await page.getByTestId('asset-lightbox').waitFor({ state: 'visible' });
        await page.keyboard.press('Escape');
        // Upload HTML Prototype asset and verify sandboxed iframe (NO allow-same-origin)
        await page.locator('input[type="file"][accept*=".html"]').setInputFiles({
          name: 'calc-proto.html',
          mimeType: 'text/html',
          buffer: Buffer.from('<!doctype html><html><body><h1>Calc Proto</h1></body></html>'),
        });
        await page.locator('[data-asset-thumb="AST-03"]').waitFor({ state: 'visible' });
        await page.locator('[data-asset-thumb="AST-03"]').click();
        const protoFrame = page.getByTestId('html-prototype-iframe');
        await protoFrame.waitFor({ state: 'visible' });
        assert.equal(await protoFrame.getAttribute('sandbox'), 'allow-scripts', 'HTML Prototype iframe must NOT allow-same-origin');
        await page.getByTestId('open-prototype-tab-btn').waitFor({ state: 'visible' });
        await page.keyboard.press('Escape');
        await page.getByTestId('asset-lightbox').waitFor({ state: 'hidden' });
        console.log('  OK: HTML Prototype upload & sandboxed iframe Lightbox verified');
        await assertNoOverlaps(page, 'Design (Assets)');

        // Module Map
        await page.locator('aside nav').getByRole('button', { name: /Module Map/ }).click();
        await page.getByTestId('interactive-graph-svg').waitFor({ state: 'visible' });
        await page.locator('[data-graph-node="MOD-01"]').waitFor({ state: 'visible' });
        await page.getByRole('button', { name: 'Modules + Owned' }).click();
        await page.locator('[data-graph-node="FEAT-01"]').waitFor({ state: 'visible' });
        await page.getByRole('button', { name: 'Modules Only' }).click();
        await assertNoOverlaps(page, 'Module Map');

        // Health Audit -> REQ-03.3 -> Jump to fix -> cycle status Open -> Done -> Deferred -> verify warning clears -> restore Open
        await page.locator('aside nav').getByRole('button', { name: /Health/ }).click();
        await page.locator('[data-audit-entity="REQ-03.3"]').waitFor({ state: 'visible' });
        await assertNoOverlaps(page, 'Health');
        await page.locator('[data-audit-entity="REQ-03.3"]').getByRole('button', { name: /Jump to fix/ }).click();
        await page.waitForTimeout(150);
        assert.equal(await page.getByLabel('Feature title').inputValue(), 'Calculation History Tape');
        await page.getByTestId('requirement-inspector').waitFor({ state: 'visible' });
        assert.ok((await page.getByTestId('requirement-inspector').innerText()).includes('REQ-03.3'));
        const req33StatusBtn = page.locator('[data-req-status-toggle="REQ-03.3"]');
        assert.equal((await req33StatusBtn.innerText()).trim(), 'Open');
        await req33StatusBtn.click();
        assert.equal((await req33StatusBtn.innerText()).trim(), 'Done');
        await req33StatusBtn.click();
        assert.equal((await req33StatusBtn.innerText()).trim(), 'Deferred');
        await page.locator('aside nav').getByRole('button', { name: /Health/ }).click();
        await page.waitForTimeout(120);
        assert.equal(await page.locator('[data-audit-entity="REQ-03.3"]').count(), 0, 'Deferred REQ-03.3 should suppress unlinked warning');
        await page.locator('aside nav').getByRole('button', { name: /Features/ }).click();
        await page.locator('[data-feature-row="FEAT-03"]').click();
        await page.locator('[data-req-status-toggle="REQ-03.3"]').click(); // Proposed
        await page.locator('[data-req-status-toggle="REQ-03.3"]').click(); // back to Open
        await page.locator('[data-req-status-toggle="REQ-03.1"]').click(); // Done -> check Export Studio renders [x]
        await page.locator('aside nav').getByRole('button', { name: /Export/ }).click();
        const feat3ExportBtn = page.locator('aside').filter({ has: page.getByLabel('Filter export files') }).getByRole('button', { name: 'docs/features/FEAT-03-calculation-history-tape.md' });
        await page.getByRole('button', { name: 'Raw', exact: true }).click();
        await feat3ExportBtn.click();
        assert.ok((await page.getByTestId('export-code-preview').innerText()).includes('- [x] `REQ-03.1`'), 'Expected checked checkbox for done requirement');
        await page.getByRole('button', { name: 'Preview', exact: true }).click();
        await page.locator('aside nav').getByRole('button', { name: /Features/ }).click();
        await page.locator('[data-feature-row="FEAT-03"]').click();
        await page.locator('[data-req-status-toggle="REQ-03.1"]').click(); // Deferred
        await page.locator('[data-req-status-toggle="REQ-03.1"]').click(); // Proposed
        await page.locator('[data-req-status-toggle="REQ-03.1"]').click(); // back to Open
        await page.locator('[data-req-row="REQ-03.3"]').click();
        const backlinksHeading = page.getByRole('heading', { name: /Used by \(/ }).first();
        await backlinksHeading.waitFor({ state: 'visible' });
        const backlinksSection = backlinksHeading.locator('..').locator('..');
        await backlinksSection.getByRole('button', { name: /MOD-01/ }).first().click();
        await page.waitForTimeout(150);
        await page.getByRole('heading', { name: 'Module Map' }).waitFor({ state: 'visible' });
        console.log('  OK: Requirement status cycling (Open/Done/Deferred), deferred warning suppression, [x] export & Backlink jump verified');

        // Verify hosted JSON Schemas (v6, v5, and backwards-compatible v4) on local preview server
        const schemaCheck = await page.evaluate(async () => {
          const r6 = await fetch('/schema/v6.json');
          const r5 = await fetch('/schema/v5.json');
          const r4 = await fetch('/schema/v4.json');
          return {
            s6: r6.status, j6: await r6.json(),
            s5: r5.status, j5: await r5.json(),
            s4: r4.status, j4: await r4.json(),
          };
        });
        assert.equal(schemaCheck.s6, 200);
        assert.equal(schemaCheck.j6.title, 'SlothSpecsProject');
        assert.equal(schemaCheck.s5, 200);
        assert.equal(schemaCheck.j5.title, 'SlothSpecsProject');
        assert.equal(schemaCheck.s4, 200);
        assert.equal(schemaCheck.j4.title, 'SlothSpecsProject');
        console.log('  OK: /schema/v6.json, /schema/v5.json, and /schema/v4.json served cleanly');

        // Export Studio: Rendered Wiki Preview navigation + inline SVG + Raw toggle + Eject modal + ZIP download
        await page.locator('aside nav').getByRole('button', { name: /Export/ }).click();
        await page.getByTestId('export-doc-preview').waitFor({ state: 'visible' });
        assert.ok((await page.getByTestId('export-doc-preview').innerText()).includes('RustCalc — Agent Instructions'));

        // Click internal link inside rendered AGENTS.md preview -> docs/architecture.md -> Back
        await page.locator('[data-wiki-link="docs/architecture.md"]').first().click();
        await page.waitForTimeout(120);
        assert.ok((await page.getByTestId('export-doc-preview').innerText()).includes('Module Responsibilities'));
        await page.getByRole('button', { name: 'Previous doc' }).click();
        await page.waitForTimeout(120);
        assert.ok((await page.getByTestId('export-doc-preview').innerText()).includes('RustCalc — Agent Instructions'));

        const exportSidebar = page.locator('aside').filter({ has: page.getByLabel('Filter export files') });

        // Inline rendered wireframe SVG inside docs/ui-ux.md Preview mode
        await exportSidebar.getByRole('button', { name: 'docs/ui-ux.md' }).click();
        await page.getByTestId('export-doc-preview').locator('svg').first().waitFor({ state: 'visible' });

        // Raw mode inspection
        await page.getByRole('button', { name: 'Raw', exact: true }).click();
        await exportSidebar.getByRole('button', { name: 'docs/terminology.md' }).click();
        const termPreview = await page.getByTestId('export-code-preview').innerText();
        assert.ok(termPreview.includes('| Term | Meaning |') && termPreview.includes('**Accumulator**'));
        await exportSidebar.getByRole('button', { name: 'docs/scripts.md' }).click();
        assert.ok((await page.getByTestId('export-code-preview').innerText()).includes('cargo run'));
        await exportSidebar.getByRole('button', { name: 'docs/sloth-specs.json' }).click();
        assert.ok((await page.getByTestId('export-code-preview').innerText()).includes('"layout": "split"'));
        await exportSidebar.getByRole('button', { name: 'docs/features/FEAT-01.json' }).click();
        assert.ok((await page.getByTestId('export-code-preview').innerText()).includes('"id": "FEAT-01"'));
        await exportSidebar.getByRole('button', { name: 'docs/components/CMP-01.json' }).click();
        assert.ok((await page.getByTestId('export-code-preview').innerText()).includes('"id": "CMP-01"'));
        await exportSidebar.getByRole('button', { name: 'docs/shells/SHL-01.json' }).click();
        assert.ok((await page.getByTestId('export-code-preview').innerText()).includes('"id": "SHL-01"'));
        await exportSidebar.getByRole('button', { name: 'docs/assets/AST-03-calc-proto.html' }).click();
        await page.getByRole('button', { name: 'Preview', exact: true }).click();
        assert.equal(await page.getByTestId('export-html-preview').getAttribute('sandbox'), 'allow-scripts');
        await page.getByRole('button', { name: 'Raw', exact: true }).click();
        await exportSidebar.getByRole('button', { name: 'docs/wireframes/SHL-01-calculator-window.svg' }).click();
        await page.getByTestId('export-svg-preview').locator('svg').waitFor({ state: 'visible' });
        await exportSidebar.getByRole('button', { name: 'docs/wireframes/architecture-modules.svg' }).click();
        await page.getByTestId('export-svg-preview').locator('svg').waitFor({ state: 'visible' });
        await exportSidebar.getByRole('button', { name: 'docs/assets/AST-01-calculator-layout-mockup.svg' }).click();
        await page.getByTestId('export-svg-preview').locator('svg').waitFor({ state: 'visible' });
        await assertNoOverlaps(page, 'Export Studio');

        // Export Studio: Docs Folder preset toggle (docs/sloth-specs <-> docs)
        await page.locator('[data-docs-dir-preset="docs/sloth-specs"]').click();
        await page.waitForTimeout(100);
        await exportSidebar.getByRole('button', { name: 'docs/sloth-specs/sloth-specs.json' }).waitFor({ state: 'visible' });
        await exportSidebar.getByRole('button', { name: 'docs/sloth-specs/architecture.md' }).waitFor({ state: 'visible' });
        await page.locator('[data-docs-dir-preset="docs"]').click();
        await page.waitForTimeout(100);
        await exportSidebar.getByRole('button', { name: 'docs/sloth-specs.json' }).waitFor({ state: 'visible' });
        console.log('  OK: Export Studio Docs Folder preset (docs/sloth-specs <-> docs) verified');

        await exportSidebar.getByRole('button', { name: 'Combined Single-File Markdown' }).click();
        assert.ok((await page.getByTestId('export-code-preview').innerText()).includes('RustCalc — Combined System Specification'));
        await page.getByRole('button', { name: 'Copy Single-File MD' }).click();
        await page.getByRole('button', { name: 'Copied MD' }).waitFor({ state: 'visible' });

        // Eject modal confirmation gate + standalone ZIP download
        await page.getByTestId('eject-trigger-btn').click();
        const confirmEjectBtn = page.getByTestId('confirm-eject-btn');
        await confirmEjectBtn.waitFor({ state: 'visible' });
        assert.equal(await confirmEjectBtn.isDisabled(), true, 'Eject button must stay disabled until checkbox checked');
        await page.locator('[role="dialog"] input[type="checkbox"]').check();
        assert.equal(await confirmEjectBtn.isDisabled(), false);
        const [ejectedDownload] = await Promise.all([
          page.waitForEvent('download'),
          confirmEjectBtn.click(),
        ]);
        assert.equal(ejectedDownload.suggestedFilename(), 'rustcalc-docs-standalone.zip');
        console.log('  OK: Export Studio rendered wiki preview, back/forward, Raw toggle, and Eject standalone ZIP verified');

        const [download] = await Promise.all([
          page.waitForEvent('download'),
          page.getByRole('button', { name: 'Download Wiki ZIP' }).click(),
        ]);
        assert.equal(download.suggestedFilename(), 'rustcalc-specs.zip');
        const dlPath = await download.path();
        const stat = fs.statSync(dlPath);
        assert.ok(stat.size > 5000, `Expected non-empty ZIP, got ${stat.size} bytes`);
        console.log(`  OK: Export Studio downloaded ${download.suggestedFilename()} (${stat.size} bytes)`);

        assert.equal(errors.length, 0, `PWA console/page errors: ${errors.join(' | ')}`);

        // Verify IndexedDB v1 -> v2 upgrade (existing sloth-specs-db with v2 project upgrades cleanly past loading screen)
        const upgradeContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const upPage = await upgradeContext.newPage();
        upPage.setDefaultTimeout(10000);
        const upErrors = [];

        await upPage.goto('http://127.0.0.1:8121/manifest.webmanifest', { waitUntil: 'load' });
        await upPage.evaluate(async () => {
          await new Promise((resolve, reject) => {
            const req = indexedDB.open('sloth-specs-db', 1);
            req.onupgradeneeded = () => {
              const db = req.result;
              db.createObjectStore('projects', { keyPath: 'id' });
              db.createObjectStore('meta', { keyPath: 'key' });
            };
            req.onsuccess = () => {
              const db = req.result;
              const tx = db.transaction(['projects', 'meta'], 'readwrite');
              tx.objectStore('projects').put({
                id: 'legacy-v1-idb',
                schemaVersion: 2,
                name: 'Upgraded Calc',
                slug: 'upgraded-calc',
                updatedAt: '2026-12-01T00:00:00.000Z',
                counters: { SCH: 0 },
                overview: {
                  summary: 'Pre-upgrade v2 project',
                  stackItems: [],
                  nonNegotiables: [],
                  crossCuttingItems: [],
                  decisions: [],
                },
                schemas: [],
                resources: [],
                roles: [],
                features: [],
                shells: [],
                components: [],
                modules: [],
              });
              tx.objectStore('meta').put({ key: 'activeProjectId', value: 'legacy-v1-idb' });
              tx.oncomplete = () => {
                db.close();
                resolve();
              };
              tx.onerror = () => reject(tx.error);
            };
            req.onerror = () => reject(req.error);
          });
        });

        upPage.on('console', (msg) => {
          if (msg.type() === 'error') upErrors.push(msg.text());
        });
        upPage.on('pageerror', (err) => upErrors.push(err.message));

        await upPage.goto('http://127.0.0.1:8121/', { waitUntil: 'networkidle' });
        assert.equal(await upPage.getByLabel('Project name').inputValue(), 'Upgraded Calc');
        const idbInfo = await upPage.evaluate(async () => {
          return new Promise((resolve, reject) => {
            const req = indexedDB.open('sloth-specs-db');
            req.onsuccess = () => {
              const db = req.result;
              const stores = Array.from(db.objectStoreNames);
              const tx = db.transaction('projects', 'readonly');
              const getReq = tx.objectStore('projects').get('legacy-v1-idb');
              getReq.onsuccess = () => {
                const proj = getReq.result;
                db.close();
                resolve({ version: db.version, stores, schemaVersion: proj?.schemaVersion });
              };
              getReq.onerror = () => reject(getReq.error);
            };
            req.onerror = () => reject(req.error);
          });
        });
        assert.equal(idbInfo.version, 3, `Expected IndexedDB v3, got ${idbInfo.version}`);
        assert.ok(idbInfo.stores.includes('folderHandles'), `Expected folderHandles store, got: ${idbInfo.stores.join(', ')}`);
        assert.ok(idbInfo.stores.includes('workItems'), `Expected workItems store, got: ${idbInfo.stores.join(', ')}`);
        assert.equal(idbInfo.schemaVersion, 6, `Expected project upgraded to schemaVersion 6, got ${idbInfo.schemaVersion}`);
        assert.equal(upErrors.length, 0, `IDB upgrade errors: ${upErrors.join(' | ')}`);
        console.log('  OK: IndexedDB v1 -> v3 upgrade (folderHandles + workItems) & v2 -> v6 project auto-migration verified');
        await upgradeContext.close();
      } finally {
        server.close();
      }
    } finally {
      await browser.close();
    }
  } finally {
    fs.rmSync(xdgBaseDir, { recursive: true, force: true });
  }

  console.log('ALL E2E CHECKS PASSED');
}

main().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});
