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

    // 1) Check direct children inside CSS grids (excluding wireframe canvas)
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

    // 2) Check badges stay single-line (<= 34px) and don't overflow right edge of their immediate block/picker parent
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
    assert.equal(projectName, 'FieldNote Sensor Hub', 'Expected sample project loaded in single-file build');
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
      // Verify 0-spec empty state, create one, delete the last remaining spec, and confirm persistence across reload
      await page.getByRole('heading', { name: 'No specs yet' }).waitFor({ state: 'visible' });
      await page.getByRole('button', { name: 'No specs', exact: true }).waitFor({ state: 'visible' });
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
      assert.equal(await page.getByLabel('Project name').inputValue(), 'FieldNote Sensor Hub');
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
      console.log('  OK: Loaded FieldNote Sensor Hub, verified sloth-specs-db & Quick Help modal');

      // Verify hamburger menu fix: hidden on desktop (1440px), visible and opens drawer on tablet portrait (768px)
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

      // Verify flexible bulleted Tech Stack in Overview + styled custom Select dropdown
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

      // Verify read-only cards on Overview (zero open textareas) + Markdown rendering (snake_case safe) + drawer edit/remove
      assert.equal(await page.locator('textarea:visible').count(), 0, 'Expected zero visible <textarea> boxes on Overview before opening drawer');
      await page.getByRole('button', { name: 'Edit project summary' }).click();
      await page.getByTestId('editor-drawer').waitFor({ state: 'visible' });
      const summaryTextarea = page.getByTestId('editor-drawer').locator('textarea:visible');
      assert.equal(await summaryTextarea.count(), 1, 'Expected auto-growing textarea inside summary drawer');
      const originalSummary = await summaryTextarea.inputValue();
      await summaryTextarea.fill('Overview **bold** with `code`:\n\n* interact_studio\n* interact_[name tbd]');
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
      await cccDrawer.getByLabel('Cross-cutting concern details').fill('Emit structured JSON logs for @RES-02 calls.');
      await cccDrawer.getByRole('button', { name: 'Close editor' }).click();
      await cccDrawer.waitFor({ state: 'hidden' });
      const cccCard = page.locator('[data-ccc-card]').filter({ hasText: 'Logging & Observability' });
      await cccCard.waitFor({ state: 'visible' });
      await cccCard.click();
      await cccDrawer.waitFor({ state: 'visible' });
      await cccDrawer.getByRole('button', { name: /Remove Logging & Observability/ }).click();
      await cccDrawer.waitFor({ state: 'hidden' });
      assert.equal(await page.locator('[data-ccc-card]').filter({ hasText: 'Logging & Observability' }).count(), 0);
      console.log('  OK: Read-only Overview cards, Summary drawer & Cross-Cutting Concerns drawer add/edit/remove verified');

      await assertNoOverlaps(page, 'Overview');

      // Terminology standalone read-only two-column table view + EditorDrawer
      await page.locator('aside nav').getByRole('button', { name: /Terminology/ }).click();
      await page.getByRole('heading', { name: 'Terminology' }).waitFor({ state: 'visible' });
      assert.equal(await page.locator('[data-terminology-row]').count(), 3, 'Expected 3 sample terminology rows');
      assert.equal(await page.locator('[data-terminology-row] input, [data-terminology-row] textarea').count(), 0, 'Expected read-only Terminology rows without inline inputs');
      await page.getByRole('button', { name: 'Add Term' }).first().click();
      const termDrawer = page.getByTestId('editor-drawer');
      await termDrawer.waitFor({ state: 'visible' });
      assert.equal(await page.locator('[data-terminology-row]').count(), 4, 'Expected 4 terminology rows after Add Term');
      await termDrawer.getByLabel('Term', { exact: true }).fill('RSSI');
      await termDrawer.getByLabel('Meaning', { exact: true }).fill('Received signal strength indicator in dBm.');
      await termDrawer.getByRole('button', { name: 'Done', exact: true }).click();
      await termDrawer.waitFor({ state: 'hidden' });
      const rssiRow = page.locator('[data-terminology-row]').filter({ hasText: 'RSSI' });
      await rssiRow.waitFor({ state: 'visible' });
      await assertNoOverlaps(page, 'Terminology');

      // Test animated pointer drag-and-drop reorder with floating ghost & live sibling swap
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
      assert.equal(await page.locator('[data-drag-ghost="true"]').count(), 0, 'Expected ghost removed after drop');
      assert.equal(await termRows.nth(0).innerText(), secondTermBefore, 'Expected second row moved into first position');
      assert.equal(await termRows.nth(1).innerText(), firstTermBefore, 'Expected first row moved into second position');
      console.log('  OK: Animated drag-and-drop ghost preview & live position swap verified');

      await rssiRow.click();
      await termDrawer.waitFor({ state: 'visible' });
      await termDrawer.getByRole('button', { name: 'Delete term' }).click();
      await termDrawer.waitFor({ state: 'hidden' });
      assert.equal(await page.locator('[data-terminology-row]').count(), 3, 'Expected 3 terminology rows after delete');
      console.log('  OK: Terminology read-only table & EditorDrawer add/edit/delete verified');

      // System Graph view (full overview graph + Assets/Design Rules OFF by default + toggle ON + Edit jump)
      await page.locator('aside nav').getByRole('button', { name: /System Graph/ }).click();
      await page.getByTestId('interactive-graph-svg').waitFor({ state: 'visible' });
      await page.locator('[data-graph-node="FEAT-01"]').waitFor({ state: 'visible' });
      // Assets & Design Rules must start OFF by default
      assert.equal(await page.locator('[data-graph-node="AST-01"]').count(), 0, 'Assets should be OFF by default in System Graph');
      assert.equal(await page.locator('[data-graph-node="RULE-01"]').count(), 0, 'Design Rules should be OFF by default in System Graph');
      await page.locator('[data-graph-filter="asset"]').click();
      await page.locator('[data-graph-node="AST-01"]').waitFor({ state: 'visible' });
      await page.getByRole('button', { name: 'Architecture' }).click();
      assert.equal(await page.locator('[data-graph-node="AST-01"]').count(), 0);
      await page.getByRole('button', { name: 'Schemas Only' }).click();
      await page.locator('[data-graph-node="SCH-02"]').waitFor({ state: 'visible' });
      assert.equal(await page.locator('[data-graph-node="FEAT-01"]').count(), 0);
      await page.getByRole('button', { name: 'Schemas + Usage' }).click();
      await page.locator('[data-graph-node="REQ-01.1"]').waitFor({ state: 'visible' });
      await page.getByRole('button', { name: 'Auto-Layout' }).click();
      await page.getByRole('button', { name: 'Architecture' }).click();
      await page.locator('[data-graph-edit="FEAT-01"]').click();
      await page.waitForTimeout(150);
      assert.equal(await page.getByLabel('Feature title').inputValue(), 'Discover Nearby Sensors');
      console.log('  OK: System Graph defaults (Assets/Rules OFF), toggles, auto-layout, and Edit jump verified');

      // Schemas tabular editor + grouped styled Field type Select + Schema Graph tab
      await page.locator('aside nav').getByRole('button', { name: /Schemas/ }).click();
      await page.locator('[data-schema-prop-row]').first().waitFor({ state: 'visible' });
      assert.equal(await page.locator('select').count(), 0, 'Expected zero unstyled native <select> elements in Schemas');
      await page.getByRole('combobox', { name: 'Field type' }).first().click();
      const fieldTypeBox = page.getByRole('listbox', { name: 'Field type' });
      await fieldTypeBox.waitFor({ state: 'visible' });
      const fieldTypeText = await fieldTypeBox.innerText();
      assert.ok(fieldTypeText.includes('SCALAR TYPES') && fieldTypeText.includes('SCHEMA REFERENCES'), `Expected grouped Field type menu, got: ${fieldTypeText}`);
      await page.keyboard.press('Escape');
      await fieldTypeBox.waitFor({ state: 'hidden' });
      await assertNoOverlaps(page, 'Schemas (Table)');
      await page.getByRole('button', { name: 'Schema Graph' }).click();
      await page.getByTestId('interactive-graph-svg').waitFor({ state: 'visible' });
      await page.locator('[data-graph-node="SCH-03"]').waitFor({ state: 'visible' });
      await page.getByRole('button', { name: 'Zoom In' }).click();
      await page.getByRole('button', { name: 'Auto-Layout' }).click();
      await page.locator('[data-graph-edit="SCH-02"]').click();
      await page.waitForTimeout(150);
      assert.equal(await page.getByLabel('Schema title').inputValue(), 'SensorNode');
      console.log('  OK: Schemas tabular editor & Schema Graph pan/zoom/edit verified');

      // Resources + Roles overlap check
      await page.locator('aside nav').getByRole('button', { name: /Resources/ }).click();
      await page.waitForTimeout(100);
      await assertNoOverlaps(page, 'Resources');
      await page.locator('aside nav').getByRole('button', { name: /Roles/ }).click();
      await page.waitForTimeout(100);
      await assertNoOverlaps(page, 'Roles');

      // Features 3-pane calm layout + priority pill cycling + default Must + requirement tags + Group by Tag + 1-level parent feature
      await page.locator('aside nav').getByRole('button', { name: /Features/ }).click();
      await page.waitForTimeout(150);
      assert.equal(await page.getByTestId('requirement-inspector').count(), 0, 'Expected requirement inspector closed initially');

      // Verify 1-click priority pill cycling stays in sync with center-pane priority Select
      const feat1PriorityBtn = page.locator('[data-priority-toggle="FEAT-01"]');
      const priorityCombo = page.getByRole('combobox', { name: 'Feature priority' });
      assert.equal((await feat1PriorityBtn.innerText()).trim(), 'Must');
      assert.ok((await priorityCombo.innerText()).includes('Must have'), 'Expected FEAT-01 combobox to show Must have');
      await feat1PriorityBtn.click();
      assert.equal((await feat1PriorityBtn.innerText()).trim(), 'Should');
      assert.ok((await priorityCombo.innerText()).includes('Should have'), 'Expected combobox synced to Should have');
      await feat1PriorityBtn.click();
      assert.equal((await feat1PriorityBtn.innerText()).trim(), 'Nice');
      assert.ok((await priorityCombo.innerText()).includes('Nice to have'), 'Expected combobox synced to Nice to have');
      await feat1PriorityBtn.click();
      assert.equal((await feat1PriorityBtn.innerText()).trim(), 'Must');
      assert.ok((await priorityCombo.innerText()).includes('Must have'), 'Expected combobox cycled back to Must have');

      // Verify new feature defaults to Must priority, then undo cleanly
      await page.locator('div.p-3', { hasText: /^Features \(/ }).getByRole('button', { name: 'Add', exact: true }).click();
      await page.locator('[data-priority-toggle="FEAT-04"]').waitFor({ state: 'visible' });
      assert.equal((await page.locator('[data-priority-toggle="FEAT-04"]').innerText()).trim(), 'Must', 'Expected new feature to default to Must');
      assert.ok((await priorityCombo.innerText()).includes('Must have'), 'Expected new feature combobox to default to Must have');
      await page.getByRole('button', { name: 'Undo', exact: true }).click();
      await page.locator('[data-feature-row="FEAT-01"]').click();
      await page.waitForTimeout(100);
      console.log('  OK: Feature priority pill cycling & default Must priority verified');

      assert.ok((await page.locator('[data-req-row="REQ-01.1"] [data-drag-handle]').count()) === 1, 'Expected drag handle on requirement row');
      assert.equal(await page.getByRole('button', { name: 'Move requirement up' }).count(), 0, 'Expected no up/down arrow reorder buttons in Features');
      await page.getByRole('button', { name: 'Group by Tag' }).click();
      await page.locator('[data-req-row="REQ-01.1"]').click();
      await page.getByTestId('requirement-inspector').waitFor({ state: 'visible' });
      await page.getByLabel('Add requirement tag').fill('BLE');
      await page.getByTestId('requirement-inspector').getByRole('button', { name: 'Add', exact: true }).click();
      await page.getByRole('button', { name: 'Remove tag BLE' }).waitFor({ state: 'visible' });
      await page.getByRole('button', { name: 'Remove tag BLE' }).click();
      assert.equal(await page.locator('select').count(), 0, 'Expected zero raw <select> in Features');
      await assertNoOverlaps(page, 'Features + Requirement Inspector (1440x960)');
      // Check tablet viewport width as well
      await page.setViewportSize({ width: 1024, height: 768 });
      await page.waitForTimeout(120);
      await assertNoOverlaps(page, 'Features + Requirement Inspector (1024x768)');
      await page.setViewportSize({ width: 1440, height: 960 });
      await page.waitForTimeout(120);
      // Click human-first @SCH-02 mention chip inside read-only feature description card (must jump without opening drawer)
      await page.getByRole('button', { name: /@SCH-02/ }).first().click();
      await page.waitForTimeout(150);
      assert.equal(await page.getByTestId('editor-drawer').count(), 0, 'Expected @SCH-02 chip click not to open EditorDrawer');
      assert.equal(await page.getByLabel('Schema title').inputValue(), 'SensorNode');
      console.log('  OK: 3-pane Features/Requirements inspector, drag handles & @SCH-02 jump verified');

      // UI/UX -> Shells equal-square check on sm, md, lg
      await page.locator('aside nav').getByRole('button', { name: /UI \/ UX/ }).click();
      await assertSquareGrid(page, 'SM (12×8)', 12, 8);
      await assertSquareGrid(page, 'LG (24×15)', 24, 15);
      await assertSquareGrid(page, 'MD (16×10)', 16, 10);
      // Restore SHL-01 original non-overlapping area positions via Undo (also verifies Undo end-to-end)
      await page.getByRole('button', { name: 'Undo', exact: true }).click();
      await page.getByRole('button', { name: 'Undo', exact: true }).click();
      await page.getByRole('button', { name: 'Undo', exact: true }).click();
      await page.waitForTimeout(100);
      await assertNoOverlaps(page, 'UI/UX Shells');
      // Reference asset thumbnail opens Lightbox inside Shell Designer
      await page.locator('[data-asset-thumb="AST-01"]').first().click();
      await page.getByTestId('asset-lightbox').waitFor({ state: 'visible' });
      await page.keyboard.press('Escape');
      await page.getByTestId('asset-lightbox').waitFor({ state: 'hidden' });
      console.log('  OK: Undo restored SHL-01 layout & linked AST-01 Lightbox opened/closed cleanly');

      // Components check + X/Y/W/H stepper
      await page.getByRole('button', { name: 'Components', exact: true }).click();
      await page.locator('[data-grid-item-id="BLK-03"]').waitFor({ state: 'visible' });
      await page.locator('[data-grid-item-id="BLK-03"]').click();
      await page.getByRole('button', { name: 'Increase W' }).click();
      await assertNoOverlaps(page, 'UI/UX Components');
      console.log('  OK: Component designer rendered blocks & adjusted grid stepper');

      // Click-Through Preview walkthrough
      await page.getByRole('button', { name: 'Click-Through Preview' }).click();
      await page.waitForTimeout(200);
      // 1) load_component: Capture -> loads CMP-03 into AREA-02
      await page.locator('[data-preview-area="AREA-01"]').getByRole('button', { name: /Capture/ }).click();
      await page.waitForTimeout(150);
      const area2TextAfterCapture = await page.locator('[data-preview-area="AREA-02"]').innerText();
      assert.ok(area2TextAfterCapture.includes('CMP-03'), `Expected CMP-03 mounted in AREA-02, got: ${area2TextAfterCapture}`);
      // 2) call_resource: Read Sample
      await page.locator('[data-preview-area="AREA-02"]').getByRole('button', { name: /Read Sample/ }).click();
      const bannerText = await page.getByTestId('resource-call-banner').innerText();
      assert.ok(bannerText.includes('RES-01.readSample'), `Expected RES-01.readSample banner, got: ${bannerText}`);
      // 3) Back returns CMP-02
      await page.getByRole('button', { name: /Back \(1\)/ }).click();
      await page.waitForTimeout(150);
      const area2TextAfterBack = await page.locator('[data-preview-area="AREA-02"]').innerText();
      assert.ok(area2TextAfterBack.includes('CMP-02'), 'Expected Back to restore CMP-02');
      // 4) open_modal: Inspect Report -> Escape closes
      await page.locator('[data-preview-area="AREA-01"]').getByRole('button', { name: /Inspect Report/ }).click();
      await page.getByRole('dialog', { name: 'Modal CMP-04' }).waitFor({ state: 'visible' });
      await page.keyboard.press('Escape');
      await page.getByRole('dialog', { name: 'Modal CMP-04' }).waitFor({ state: 'hidden' });
      // 5) switch_shell: Sign Out -> SHL-02 -> Sign In -> SHL-01
      await page.locator('[data-preview-area="AREA-01"]').getByRole('button', { name: /Sign Out/ }).click();
      await page.waitForTimeout(150);
      await page.locator('[data-preview-area="AREA-04"]').waitFor({ state: 'visible' });
      await page.locator('[data-preview-area="AREA-04"]').getByRole('button', { name: /Sign In/ }).click();
      await page.waitForTimeout(150);
      await page.locator('[data-preview-area="AREA-02"]').waitFor({ state: 'visible' });
      // Verify Active Trace sidebar lists active traced IDs
      const traceText = await page.locator('aside', { hasText: 'Active Trace' }).innerText();
      assert.ok(
        traceText.includes('CMP-02') && traceText.includes('FEAT-01') && traceText.includes('SCH-02'),
        `Expected Active Trace to list CMP-02, FEAT-01, SCH-02, got: ${traceText}`,
      );
      console.log('  OK: Click-Through Preview executed load_component, call_resource, Back, open_modal, switch_shell & Active Trace');

      // Design System view: Palette, custom Tokens, Rules, and Assets upload
      await page.locator('aside nav').getByRole('button', { name: /Design/ }).click();
      await page.waitForTimeout(100);
      assert.equal(await page.locator('select').count(), 0, 'Expected zero raw <select> in Design Palette');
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
      await assertNoOverlaps(page, 'Design (Assets)');
      console.log('  OK: Design System (Palette, Custom Tokens, Rules, SVG Asset upload & Lightbox) verified');

      // Module Map + interactive Module Architecture Graph
      await page.locator('aside nav').getByRole('button', { name: /Module Map/ }).click();
      await page.getByTestId('interactive-graph-svg').waitFor({ state: 'visible' });
      await page.locator('[data-graph-node="MOD-01"]').waitFor({ state: 'visible' });
      await page.getByRole('button', { name: 'Modules + Owned' }).click();
      await page.locator('[data-graph-node="FEAT-01"]').waitFor({ state: 'visible' });
      await page.getByRole('button', { name: 'Modules Only' }).click();
      await assertNoOverlaps(page, 'Module Map');
      console.log('  OK: Module Map rendered interactive Module Architecture Graph');

      // Health view + intentional REQ-03.3 warning + Jump to fix opens Requirement Details panel + Backlinks
      await page.locator('aside nav').getByRole('button', { name: /Health/ }).click();
      await page.locator('[data-audit-entity="REQ-03.3"]').waitFor({ state: 'visible' });
      await assertNoOverlaps(page, 'Health');
      await page.locator('[data-audit-entity="REQ-03.3"]').getByRole('button', { name: /Jump to fix/ }).click();
      await page.waitForTimeout(150);
      assert.equal(await page.getByLabel('Feature title').inputValue(), 'Sync & Review Reports');
      await page.getByTestId('requirement-inspector').waitFor({ state: 'visible' });
      const inspectorText = await page.getByTestId('requirement-inspector').innerText();
      assert.ok(inspectorText.includes('REQ-03.3'), `Expected inspector open for REQ-03.3, got: ${inspectorText}`);
      const backlinksHeading = page.getByRole('heading', { name: /Used by \(/ }).first();
      await backlinksHeading.waitFor({ state: 'visible' });
      const backlinksSection = backlinksHeading.locator('..').locator('..');
      const backlinksText = await backlinksSection.innerText();
      assert.ok(
        backlinksText.includes('SHL-01') || backlinksText.includes('MOD-01'),
        `Expected Backlinks on FEAT-03 to include SHL-01 or MOD-01, got: ${backlinksText}`,
      );
      await backlinksSection.getByRole('button', { name: /MOD-01/ }).first().click();
      await page.waitForTimeout(150);
      await page.getByRole('heading', { name: 'Module Map' }).waitFor({ state: 'visible' });
      console.log('  OK: Health Audit flagged REQ-03.3, Jump to fix opened Requirement Details panel, and Backlink jumped to Module Map');

      // Export Studio: Graph SVG + Terminology MD + Design System MD + Asset preview + Single-File MD + Copy + ZIP download
      await page.locator('aside nav').getByRole('button', { name: /Export/ }).click();
      await page.getByRole('button', { name: 'docs/terminology.md' }).click();
      const termPreview = await page.getByTestId('export-code-preview').innerText();
      assert.ok(termPreview.includes('| Term | Meaning |') && termPreview.includes('**BLE**'), 'Expected terminology table in docs/terminology.md');
      await page.getByRole('button', { name: 'docs/wireframes/SHL-01-main-app-shell.svg' }).click();
      await page.getByTestId('export-svg-preview').locator('svg').waitFor({ state: 'visible' });
      await page.getByRole('button', { name: 'docs/wireframes/architecture-modules.svg' }).click();
      await page.getByTestId('export-svg-preview').locator('svg').waitFor({ state: 'visible' });
      await page.getByRole('button', { name: 'docs/assets/AST-01-field-dashboard-mockup.svg' }).click();
      await page.getByTestId('export-svg-preview').locator('svg').waitFor({ state: 'visible' });
      await page.getByRole('button', { name: 'docs/design-system.md' }).click();
      const dsPreview = await page.getByTestId('export-code-preview').innerText();
      assert.ok(dsPreview.includes('CSS Custom Properties'), 'Expected CSS block in docs/design-system.md');
      await assertNoOverlaps(page, 'Export Studio');
      await page.getByRole('button', { name: 'Combined Single-File Markdown' }).click();
      const mdPreview = await page.getByTestId('export-code-preview').innerText();
      assert.ok(mdPreview.includes('FieldNote Sensor Hub — Combined System Specification'));
      await page.getByRole('button', { name: 'Copy Single-File MD' }).click();
      await page.getByRole('button', { name: 'Copied MD' }).waitFor({ state: 'visible' });

      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Download Wiki ZIP' }).click(),
      ]);
      assert.equal(download.suggestedFilename(), 'fieldnote-sensor-hub-specs.zip');
      const dlPath = await download.path();
      assert.ok(dlPath && fs.statSync(dlPath).size > 2000, 'Expected non-empty ZIP download');
      console.log(`  OK: Export Studio previewed SVG/MD & downloaded ${download.suggestedFilename()} (${fs.statSync(dlPath).size} bytes)`);

      assert.equal(errors.length, 0, `PWA console/page errors: ${errors.join(' | ')}`);
      await pwaContext.close();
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
