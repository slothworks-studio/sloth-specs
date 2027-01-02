import {
  formatSyncReport,
  formatValidateReport,
  runSchemaCommand,
  runSyncCommand,
  runValidateCommand,
} from './commands';
import { CURRENT_SCHEMA_VERSION } from '../model/types';

const CLI_VERSION = `1.0.0 (schema v${CURRENT_SCHEMA_VERSION})`;

function printHelp(): void {
  console.log(`Usage: sloth-specs <command> [options]

Commands:
  validate [path]          Validate split/single sloth-specs.json, counters, assets, and 8-rule Health Audit
  sync [dir]               Validate, repair counters, migrate to split layout, and regenerate docs/SVGs/AGENTS.md
  schema                   Output the JSON Schema (Draft 2020-12) for docs/sloth-specs.json

Options:
  --strict                 Exit with code 1 if any Health Audit or split counter warnings are present
  --dry-run                (sync) Preview files that would be written or pruned without touching disk
  --json                   Output machine-readable JSON result
  --work-queue             (schema) Output the schema for .sloth-specs/work-queue.json
  --out <file>             (schema) Write schema JSON to a file instead of stdout
  -v, --version            Print CLI and schema version
  -h, --help               Show this help message
`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes('-h') || args.includes('--help')) {
    printHelp();
    return;
  }
  if (args.includes('-v') || args.includes('--version')) {
    console.log(CLI_VERSION);
    return;
  }

  const command = args[0];
  const rest = args.slice(1);
  const strict = rest.includes('--strict');
  const dryRun = rest.includes('--dry-run');
  const asJson = rest.includes('--json');
  const workQueue = rest.includes('--work-queue');

  let outPath: string | undefined;
  const positional: string[] = [];
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === '--out') {
      outPath = rest[i + 1];
      if (!outPath) {
        console.error('ERROR: Missing path after --out');
        process.exit(1);
      }
      i += 1;
    } else if (arg.startsWith('--out=')) {
      outPath = arg.slice('--out='.length);
    } else if (!arg.startsWith('-')) {
      positional.push(arg);
    } else if (!['--strict', '--dry-run', '--json', '--work-queue'].includes(arg)) {
      console.error(`ERROR: Unknown option "${arg}"`);
      process.exit(1);
    }
  }

  if (command === 'validate') {
    const target = positional[0] ?? process.cwd();
    const res = await runValidateCommand(target, { strict });
    console.log(asJson ? JSON.stringify(res, null, 2) : formatValidateReport(res));
    process.exit(res.exitCode);
  }

  if (command === 'sync') {
    const targetDir = positional[0] ?? process.cwd();
    const res = await runSyncCommand(targetDir, { strict, dryRun });
    console.log(asJson ? JSON.stringify(res, null, 2) : formatSyncReport(res));
    process.exit(res.exitCode);
  }

  if (command === 'schema') {
    const json = runSchemaCommand({ workQueue, outPath });
    if (!outPath) {
      process.stdout.write(json);
    }
    return;
  }

  console.error(`ERROR: Unknown command "${command}"\n`);
  printHelp();
  process.exit(1);
}

main().catch((err) => {
  console.error(`ERROR: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
