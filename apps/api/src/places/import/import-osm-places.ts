/**
 * One-off import of OpenStreetMap vets, animal shelters and municipal kennels in Portugal into
 * `Place` — run by hand, never at runtime nor in the seed (docs/operacoes.md §10). No Nest:
 * a plain PrismaClient on DATABASE_URL.
 *
 *   pnpm --filter api places:import -- --dry-run            (local, apps/api/.env)
 *   docker compose exec api node apps/api/dist/places/import/import-osm-places.js --dry-run
 *
 * Flags: --dry-run (download, parse and report; write nothing), --allow-shrink (write even if
 * the answer has under 70% of the current rows), --file <overpass.json> (a saved response
 * instead of the network). Exit code ≠ 0 on any failure.
 */
import { readFile } from 'node:fs/promises';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client.js';
import { deleteMissingOsmPlaces, upsertOsmPlaces } from '../place-writes.js';
import { planImport, summarize } from './import-plan.js';
import { parseOverpass } from './osm-parser.js';
import { DEFAULT_OVERPASS_URL, fetchOverpass } from './overpass.js';

interface Args {
  dryRun: boolean;
  allowShrink: boolean;
  file: string | null;
}

function parseArgs(argv: string[]): Args {
  const args: Args = { dryRun: false, allowShrink: false, file: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') continue;
    else if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--allow-shrink') args.allowShrink = true;
    else if (arg === '--file') {
      const file = argv[i + 1];
      if (!file) throw new Error('--file needs a path');
      args.file = file;
      i += 1;
    } else throw new Error(`unknown argument ${arg}`);
  }
  return args;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  try {
    // Locally (apps/api); in the container DATABASE_URL is already in the environment.
    process.loadEnvFile('.env');
  } catch {
    // no .env here
  }

  const started = Date.now();
  const json: unknown = args.file
    ? JSON.parse(await readFile(args.file, 'utf8'))
    : await fetchOverpass({
        url: process.env.OVERPASS_URL || DEFAULT_OVERPASS_URL,
      });
  const { rows, skipped } = parseOverpass(json);
  const summary = summarize(rows);
  console.log(
    `Overpass: ${args.file ?? process.env.OVERPASS_URL ?? DEFAULT_OVERPASS_URL} (${((Date.now() - started) / 1000).toFixed(1)} s)`,
  );
  console.log(`parsed: ${summary.total}`);
  console.log(`skipped: ${JSON.stringify(skipped)}`);
  console.log(`by kind: ${JSON.stringify(summary.byKind)}`);
  console.log(`by region: ${JSON.stringify(summary.byRegion)}`);
  for (const region of ['madeira', 'azores'] as const) {
    if (summary.byRegion[region] === 0) {
      console.warn(
        `WARNING: no places in ${region} — check the Overpass area query`,
      );
    }
  }

  if (args.dryRun && !process.env.DATABASE_URL) {
    console.log('--dry-run without DATABASE_URL: nothing compared or written.');
    return;
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is not set');
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl }),
  });
  try {
    const existing = await prisma.place.count({ where: { osmId: { gt: 0n } } });
    const plan = planImport(existing, rows, { allowShrink: args.allowShrink });
    console.log(`in the database now: ${existing} imported places`);
    if (!plan.ok) throw new Error(`import refused: ${plan.reason}`);
    if (args.dryRun) {
      console.log('--dry-run: nothing written.');
      return;
    }
    const importedAt = new Date();
    const removed = await prisma.$transaction(
      async (tx) => {
        await upsertOsmPlaces(tx, rows, importedAt);
        return deleteMissingOsmPlaces(tx, rows);
      },
      { timeout: 300_000, maxWait: 10_000 },
    );
    console.log(`written: ${rows.length} upserted, ${removed} removed.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
