import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const [, , command, ...extraArgs] = process.argv;

function run(bin, args) {
  const result = spawnSync(bin, args, {
    cwd: ROOT,
    stdio: 'inherit',
    env: process.env,
  });
  if (result.error) {
    console.error(`Failed to execute ${bin}: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function runNodeScript(relativePath, args = []) {
  const fullPath = path.join(ROOT, relativePath);
  if (!fs.existsSync(fullPath)) {
    console.error(`Missing required script or binary: ${fullPath}`);
    process.exit(1);
  }
  run(process.execPath, [fullPath, ...args]);
}

function verifySinglefile() {
  const outDir = path.join(ROOT, 'dist-singlefile');
  const htmlPath = path.join(outDir, 'sloth-specs.html');
  if (!fs.existsSync(htmlPath)) {
    console.error(`FAIL: Missing ${htmlPath}`);
    process.exit(1);
  }
  const entries = fs.readdirSync(outDir);
  if (entries.length !== 1 || entries[0] !== 'sloth-specs.html') {
    console.error(`FAIL: dist-singlefile must contain only sloth-specs.html, found: ${entries.join(', ')}`);
    process.exit(1);
  }
  const stat = fs.statSync(htmlPath);
  if (stat.size <= 0) {
    console.error('FAIL: dist-singlefile/sloth-specs.html is empty');
    process.exit(1);
  }
  const html = fs.readFileSync(htmlPath, 'utf8');
  if (!/<script\b[^>]*>[\s\S]+<\/script>/i.test(html)) {
    console.error('FAIL: Expected inline <script> in sloth-specs.html');
    process.exit(1);
  }
  if (!/<style\b[^>]*>[\s\S]+<\/style>/i.test(html)) {
    console.error('FAIL: Expected inline <style> in sloth-specs.html');
    process.exit(1);
  }

  const forbiddenPatterns = [
    { name: 'external <script src>', regex: /<script\b[^>]*\bsrc\s*=\s*["'][^"']+["']/gi },
    { name: 'external stylesheet <link>', regex: /<link\b[^>]*rel\s*=\s*["']stylesheet["'][^>]*\bhref\s*=/gi },
    { name: 'external http(s) <link href>', regex: /<link\b[^>]*\bhref\s*=\s*["']https?:\/\//gi },
    { name: 'external CSS @import url(http...)', regex: /@import\s+url\(\s*["']?https?:\/\//gi },
  ];
  for (const check of forbiddenPatterns) {
    const matches = html.match(check.regex);
    if (matches && matches.length > 0) {
      console.error(`FAIL: Found forbidden ${check.name}: ${matches.slice(0, 3).join(' | ')}`);
      process.exit(1);
    }
  }
  console.log(`OK: dist-singlefile/sloth-specs.html (${(stat.size / 1024 / 1024).toFixed(2)} MiB) — 100% standalone, zero external CDN tags`);
}

function verifyPwa() {
  const outDir = path.join(ROOT, 'dist');
  const required = [
    'index.html',
    'manifest.webmanifest',
    'sw.js',
    '_headers',
    'favicon.svg',
    'pwa-192x192.png',
    'pwa-512x512.png',
    'schema/v4.json',
    'schema/v5.json',
    'schema/v6.json',
    'schema/work-queue-v1.json',
  ];
  for (const rel of required) {
    const full = path.join(outDir, rel);
    if (!fs.existsSync(full) || fs.statSync(full).size <= 0) {
      console.error(`FAIL: Missing or empty PWA asset: ${full}`);
      process.exit(1);
    }
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(outDir, 'manifest.webmanifest'), 'utf8'));
  if (manifest.name !== 'Sloth Specs' || manifest.short_name !== 'Sloth Specs') {
    console.error(`FAIL: manifest.webmanifest name mismatch: name=${manifest.name}, short_name=${manifest.short_name}`);
    process.exit(1);
  }
  if (manifest.id !== '/' || manifest.start_url !== '/' || manifest.scope !== '/') {
    console.error(`FAIL: manifest.webmanifest root scope mismatch: id=${manifest.id}, start_url=${manifest.start_url}, scope=${manifest.scope}`);
    process.exit(1);
  }
  if (!Array.isArray(manifest.icons) || manifest.icons.length < 2) {
    console.error('FAIL: manifest.webmanifest missing required icons');
    process.exit(1);
  }
  console.log(`OK: dist/ PWA bundle verified (manifest: ${manifest.name}, scope: ${manifest.scope}, ${manifest.icons.length} icons, sw.js + _headers present)`);
}

function buildCli() {
  runNodeScript('node_modules/vite/bin/vite.js', ['build', '--config', 'vite.cli.config.ts']);
  const cliPath = path.join(ROOT, 'dist-cli', 'sloth-specs.mjs');
  if (!fs.existsSync(cliPath)) {
    console.error(`FAIL: Missing built CLI at ${cliPath}`);
    process.exit(1);
  }
  fs.chmodSync(cliPath, 0o755);
  console.log(`OK: dist-cli/sloth-specs.mjs (${(fs.statSync(cliPath).size / 1024).toFixed(1)} KiB)`);
}

function generateSchema() {
  const cliPath = path.join(ROOT, 'dist-cli', 'sloth-specs.mjs');
  if (!fs.existsSync(cliPath)) {
    buildCli();
  }
  const schemaOut = path.join(ROOT, 'public', 'schema', 'v6.json');
  const wqOut = path.join(ROOT, 'public', 'schema', 'work-queue-v1.json');
  run(process.execPath, [cliPath, 'schema', '--out', schemaOut]);
  run(process.execPath, [cliPath, 'schema', '--work-queue', '--out', wqOut]);
  console.log(`OK: Generated public/schema/v6.json & public/schema/work-queue-v1.json`);
}

function verifyCli() {
  const cliPath = path.join(ROOT, 'dist-cli', 'sloth-specs.mjs');
  if (!fs.existsSync(cliPath)) {
    console.error(`FAIL: Missing ${cliPath}`);
    process.exit(1);
  }
  const ver = spawnSync(process.execPath, [cliPath, '--version'], { cwd: ROOT, encoding: 'utf8' });
  if (ver.status !== 0 || !ver.stdout.includes('schema v6')) {
    console.error(`FAIL: CLI --version failed: ${ver.stdout} ${ver.stderr}`);
    process.exit(1);
  }
  const sch = spawnSync(process.execPath, [cliPath, 'schema'], { cwd: ROOT, encoding: 'utf8' });
  if (sch.status !== 0) {
    console.error(`FAIL: CLI schema failed: ${sch.stderr}`);
    process.exit(1);
  }
  const parsed = JSON.parse(sch.stdout);
  if (parsed.title !== 'SlothSpecsProject') {
    console.error(`FAIL: CLI schema title mismatch: ${parsed.title}`);
    process.exit(1);
  }
  console.log(`OK: CLI verified (${ver.stdout.trim()})`);
}

function buildDeploy() {
  buildCli();
  generateSchema();
  runNodeScript('node_modules/vite/bin/vite.js', ['build', '--config', 'vite.singlefile.config.ts']);
  verifySinglefile();
  runNodeScript('node_modules/vite/bin/vite.js', ['build', '--config', 'vite.pwa.config.ts']);
  const downloadsDir = path.join(ROOT, 'dist', 'downloads');
  fs.mkdirSync(downloadsDir, { recursive: true });
  const srcHtml = path.join(ROOT, 'dist-singlefile', 'sloth-specs.html');
  const destHtml = path.join(downloadsDir, 'sloth-specs.html');
  fs.copyFileSync(srcHtml, destHtml);
  if (!fs.existsSync(destHtml) || fs.statSync(destHtml).size <= 0) {
    console.error(`FAIL: Failed to copy standalone HTML to ${destHtml}`);
    process.exit(1);
  }
  verifyPwa();
  verifyCli();
  console.log(`OK: dist/downloads/sloth-specs.html (${(fs.statSync(destHtml).size / 1024 / 1024).toFixed(2)} MiB) copied`);
}

function runInstall() {
  const miseCheck = spawnSync('mise', ['--version'], { stdio: 'ignore' });
  if (miseCheck.status === 0) {
    run('mise', ['exec', '--', 'npm', 'install', ...extraArgs]);
    return;
  }
  run('npm', ['install', ...extraArgs]);
}

switch (command) {
  case 'install':
    runInstall();
    break;
  case 'generate-icons':
    runNodeScript('scripts/generate-icons.mjs', extraArgs);
    break;
  case 'generate-schema':
    generateSchema();
    break;
  case 'typecheck':
    runNodeScript('node_modules/typescript/bin/tsc', ['--noEmit', ...extraArgs]);
    break;
  case 'test':
    runNodeScript('node_modules/vitest/vitest.mjs', ['run', ...extraArgs]);
    break;
  case 'build-cli':
    buildCli();
    break;
  case 'build-singlefile':
    runNodeScript('node_modules/vite/bin/vite.js', ['build', '--config', 'vite.singlefile.config.ts', ...extraArgs]);
    break;
  case 'build-pwa':
    runNodeScript('node_modules/vite/bin/vite.js', ['build', '--config', 'vite.pwa.config.ts', ...extraArgs]);
    break;
  case 'build-deploy':
    buildDeploy();
    break;
  case 'verify-cli':
    verifyCli();
    break;
  case 'verify-singlefile':
    verifySinglefile();
    break;
  case 'verify-pwa':
    verifyPwa();
    break;
  case 'verify-e2e':
    runNodeScript('scripts/e2e-verify.mjs', extraArgs);
    break;
  case 'verify-all':
    runNodeScript('node_modules/typescript/bin/tsc', ['--noEmit']);
    runNodeScript('node_modules/vitest/vitest.mjs', ['run']);
    buildDeploy();
    break;
  case 'dev':
    runNodeScript('node_modules/vite/bin/vite.js', ['--config', 'vite.pwa.config.ts', ...extraArgs]);
    break;
  case 'preview':
    runNodeScript('node_modules/vite/bin/vite.js', ['preview', '--config', 'vite.pwa.config.ts', ...extraArgs]);
    break;
  default:
    console.error(
      'Usage: node scripts/ss.mjs <install|generate-icons|generate-schema|typecheck|test|build-cli|build-singlefile|build-pwa|build-deploy|verify-cli|verify-singlefile|verify-pwa|verify-e2e|verify-all|dev|preview> [args...]',
    );
    process.exit(1);
}
