import { prisma } from '../prisma.js';
import { printSummary, seedDemo } from './seedDemo.js';

/**
 * Entry point for the demo data (sample patients only; it creates no account
 * that can sign in and prints no password).
 *
 *   npm run db:seed:demo --workspace backend
 *       Loads the demo data. In production it also needs DEMO_SEED=true, so it
 *       can never run by accident on a live clinic's database.
 *
 *   node dist/demo/cli.js --if-enabled
 *       Used at container start. Does nothing unless DEMO_SEED=true, and does
 *       nothing if the demo data is already there, so it is safe on every restart.
 *       A problem here never stops the site from starting: it is reported and
 *       the data loads on a later start once the cause is fixed.
 */
const ifEnabled = process.argv.includes('--if-enabled');
const enabled = process.env.DEMO_SEED === 'true';

async function main() {
  if (ifEnabled && !enabled) return;
  if (process.env.NODE_ENV === 'production' && !enabled) {
    console.error('Refusing to load demo data in production unless DEMO_SEED=true is set.');
    process.exitCode = 1;
    return;
  }

  let result;
  try {
    result = await seedDemo();
  } catch (e) {
    const message = e instanceof Error ? e.message : 'unknown error';
    if (ifEnabled) {
      console.warn(`Demo data NOT loaded: ${message}`);
      return;
    }
    throw e;
  }
  if (result === 'already-seeded') {
    console.log('Demo data is already loaded. Nothing to do. (To start over, rebuild the database: scripts/rebuild-demo-db.sh)');
    return;
  }
  printSummary(result);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
