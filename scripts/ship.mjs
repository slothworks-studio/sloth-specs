#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE_URL = 'https://specs.slothworks.studio';
const HTTP_SITE_URL = 'http://specs.slothworks.studio';

function printHelp() {
  console.log(`Usage: scripts/ship.mjs [options] [commit-message]

Verify, commit, push, deploy to Cloudflare Workers, and smoke-test ${SITE_URL}.

Options:
  -m, --message <msg>  Commit message (required when working tree has changes)
      --e2e            Also run headless Chromium E2E checks (verify-e2e)
      --no-verify      Skip verify-all (typecheck, unit tests, builds)
      --no-push        Skip git push origin HEAD
      --no-deploy      Skip wrangler deploy (and live smoke test)
      --no-smoke       Skip post-deploy live smoke checks
      --dry-run        Do not commit or push; run wrangler deploy --dry-run
  -h, --help           Show this help message
`);
}

function parseArgs(argv) {
  const opts = {
    message: '',
    e2e: false,
    verify: true,
    push: true,
    deploy: true,
    smoke: true,
    dryRun: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else if (arg === '-m' || arg === '--message') {
      const next = argv[i + 1];
      if (next === undefined) {
        console.error(`ERROR: Missing value for ${arg}`);
        process.exit(1);
      }
      opts.message = next;
      i += 1;
    } else if (arg.startsWith('--message=')) {
      opts.message = arg.slice('--message='.length);
    } else if (arg === '--e2e') {
      opts.e2e = true;
    } else if (arg === '--no-verify') {
      opts.verify = false;
    } else if (arg === '--no-push') {
      opts.push = false;
    } else if (arg === '--no-deploy') {
      opts.deploy = false;
    } else if (arg === '--no-smoke') {
      opts.smoke = false;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg.startsWith('-')) {
      console.error(`ERROR: Unknown option: ${arg}`);
      process.exit(1);
    } else if (!opts.message) {
      opts.message = arg;
    } else {
      console.error(`ERROR: Unexpected extra argument: ${arg}`);
      process.exit(1);
    }
  }

  return opts;
}

function run(bin, args, { capture = false } = {}) {
  const result = spawnSync(bin, args, {
    cwd: ROOT,
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    encoding: capture ? 'utf8' : undefined,
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
  });
  if (result.error) {
    console.error(`ERROR: Failed to run ${bin}: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    if (capture && result.stderr) console.error(result.stderr);
    process.exit(result.status ?? 1);
  }
  return capture ? (result.stdout ?? '') : '';
}

function ensureNoEnvFiles(statusOutput) {
  const lines = statusOutput
    .split('\n')
    .map((line) => line.trimEnd())
    .filter(Boolean);
  for (const line of lines) {
    // Porcelain format: XY path (or XY old -> new)
    const filePart = line.slice(3).trim();
    const candidates = filePart.split(' -> ').map((p) => path.basename(p.trim()));
    for (const name of candidates) {
      if (name === '.env' || name.startsWith('.env.')) {
        console.error(`ERROR: Refusing to stage sensitive file "${filePart}". Remove or ignore it first.`);
        process.exit(1);
      }
    }
  }
}

async function runSmokeChecks() {
  console.log(`\n==> Live smoke checks against ${SITE_URL} ...`);

  // 1) HTTP -> HTTPS 301 redirect
  const httpRes = await fetch(`${HTTP_SITE_URL}/`, { redirect: 'manual' });
  const location = httpRes.headers.get('location') ?? '';
  if (httpRes.status !== 301 || !location.startsWith(`${SITE_URL}/`)) {
    throw new Error(`Expected 301 redirect from ${HTTP_SITE_URL}/ to ${SITE_URL}/, got ${httpRes.status} (location: "${location}")`);
  }
  console.log(`  OK: ${HTTP_SITE_URL}/ -> ${httpRes.status} ${location}`);

  // 2) HTTPS root /
  const rootRes = await fetch(`${SITE_URL}/`);
  const rootCache = rootRes.headers.get('cache-control') ?? '';
  const rootHtml = await rootRes.text();
  if (rootRes.status !== 200) throw new Error(`Expected 200 for /, got ${rootRes.status}`);
  if (!rootCache.includes('max-age=0')) throw new Error(`Expected max-age=0 on /, got "${rootCache}"`);
  if (!rootHtml.includes('<title>Sloth Specs</title>')) throw new Error('Root HTML missing <title>Sloth Specs</title>');
  console.log(`  OK: ${SITE_URL}/ -> 200 (${rootCache})`);

  // 3) Manifest
  const manifestRes = await fetch(`${SITE_URL}/manifest.webmanifest`);
  const manifestCache = manifestRes.headers.get('cache-control') ?? '';
  if (manifestRes.status !== 200) throw new Error(`Expected 200 for /manifest.webmanifest, got ${manifestRes.status}`);
  if (!manifestCache.includes('max-age=0')) throw new Error(`Expected max-age=0 on manifest, got "${manifestCache}"`);
  const manifest = await manifestRes.json();
  if (manifest.name !== 'Sloth Specs' || manifest.id !== '/' || manifest.start_url !== '/' || manifest.scope !== '/') {
    throw new Error(`Manifest mismatch: ${JSON.stringify(manifest)}`);
  }
  console.log(`  OK: ${SITE_URL}/manifest.webmanifest -> 200 (${manifest.name}, scope: ${manifest.scope})`);

  // 4) Service worker
  const swRes = await fetch(`${SITE_URL}/sw.js`);
  const swCache = swRes.headers.get('cache-control') ?? '';
  if (swRes.status !== 200) throw new Error(`Expected 200 for /sw.js, got ${swRes.status}`);
  if (!swCache.includes('max-age=0')) throw new Error(`Expected max-age=0 on /sw.js, got "${swCache}"`);
  console.log(`  OK: ${SITE_URL}/sw.js -> 200 (${swCache})`);

  // 5) Hosted JSON Schemas (keep v4.json & v5.json backwards-compatible alongside v6.json)
  for (const schemaPath of ['/schema/v6.json', '/schema/v5.json', '/schema/v4.json']) {
    const schemaRes = await fetch(`${SITE_URL}${schemaPath}`);
    const schemaCache = schemaRes.headers.get('cache-control') ?? '';
    if (schemaRes.status !== 200) throw new Error(`Expected 200 for ${schemaPath}, got ${schemaRes.status}`);
    if (!schemaCache.includes('max-age=0')) throw new Error(`Expected max-age=0 on ${schemaPath}, got "${schemaCache}"`);
    const schemaJson = await schemaRes.json();
    if (schemaJson.title !== 'SlothSpecsProject') {
      throw new Error(`Schema title mismatch on ${schemaPath}: ${schemaJson.title}`);
    }
    console.log(`  OK: ${SITE_URL}${schemaPath} -> 200 (${schemaJson.title})`);
  }

  // 6) Single-file download + exact byte size match (with brief retry for edge propagation)
  const localDownload = path.join(ROOT, 'dist', 'downloads', 'sloth-specs.html');
  const localSize = fs.statSync(localDownload).size;
  let dlBytes = new Uint8Array(0);
  let lastErr = '';
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const dlRes = await fetch(`${SITE_URL}/downloads/sloth-specs.html`);
    const dlDisp = dlRes.headers.get('content-disposition') ?? '';
    const dlCache = dlRes.headers.get('cache-control') ?? '';
    dlBytes = new Uint8Array(await dlRes.arrayBuffer());
    if (dlRes.status !== 200) {
      lastErr = `Expected 200 for /downloads/sloth-specs.html, got ${dlRes.status}`;
    } else if (!dlDisp.toLowerCase().includes('attachment')) {
      lastErr = `Expected attachment header on download, got "${dlDisp}"`;
    } else if (!dlCache.includes('max-age=0')) {
      lastErr = `Expected max-age=0 on download, got "${dlCache}"`;
    } else if (dlBytes.byteLength !== localSize) {
      lastErr = `Download byte mismatch: live=${dlBytes.byteLength}, local=${localSize}`;
    } else {
      lastErr = '';
      break;
    }
    if (attempt < 3) await new Promise((r) => setTimeout(r, 1500));
  }
  if (lastErr) throw new Error(lastErr);
  console.log(`  OK: ${SITE_URL}/downloads/sloth-specs.html -> 200 (${dlBytes.byteLength} bytes, attachment)`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  if (opts.verify) {
    console.log('==> Running verify-all ...');
    run(process.execPath, [path.join(ROOT, 'scripts', 'ss.mjs'), 'verify-all']);
  }

  if (opts.e2e) {
    console.log('\n==> Running verify-e2e ...');
    run(process.execPath, [path.join(ROOT, 'scripts', 'ss.mjs'), 'verify-e2e']);
  }

  const statusOutput = run('git', ['status', '--porcelain'], { capture: true });
  ensureNoEnvFiles(statusOutput);
  const hasChanges = statusOutput.trim().length > 0;

  if (hasChanges) {
    if (opts.dryRun) {
      console.log('\n==> [dry-run] Skipping git add/commit. Pending changes:');
      console.log(statusOutput.trimEnd());
    } else {
      const msg = opts.message.trim();
      if (!msg) {
        console.error('ERROR: Working tree has uncommitted changes. Provide -m "<commit message>" (or use --dry-run).');
        process.exit(1);
      }
      console.log('\n==> Staging and committing changes ...');
      run('git', ['add', '-A']);
      run('git', ['commit', '-m', msg]);
    }
  } else {
    console.log('\n==> Working tree clean — skipping commit.');
  }

  if (opts.push) {
    if (opts.dryRun) {
      console.log('\n==> [dry-run] Skipping git push.');
    } else {
      console.log('\n==> Pushing to origin HEAD ...');
      run('git', ['push', 'origin', 'HEAD']);
    }
  }

  if (opts.deploy) {
    const wranglerBin = path.join(ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
    if (!fs.existsSync(wranglerBin)) {
      console.error(`ERROR: Missing ${wranglerBin}. Run npm ci first.`);
      process.exit(1);
    }
    const deployArgs = opts.dryRun ? [wranglerBin, 'deploy', '--dry-run'] : [wranglerBin, 'deploy'];
    console.log(`\n==> Running wrangler ${opts.dryRun ? 'deploy --dry-run' : 'deploy'} ...`);
    run(process.execPath, deployArgs);
  }

  if (opts.deploy && opts.smoke && !opts.dryRun) {
    await runSmokeChecks();
  }

  const headSha = run('git', ['rev-parse', '--short', 'HEAD'], { capture: true }).trim();
  const branch = run('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { capture: true }).trim();
  console.log(`\nDONE: branch=${branch} HEAD=${headSha}${opts.dryRun ? ' (dry-run)' : ''}`);
}

main().catch((err) => {
  console.error(`ERROR: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
