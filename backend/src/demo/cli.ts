import { prisma } from '../prisma.js';
import { DemoSeedRefusedError, DemoStaffMissingError, printSummary, seedDemo } from './seedDemo.js';
import { consoleOutput, ExitCode, safeErrorSummary, type StepOutput } from './safeLog.js';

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
 *
 * Every run that does anything ends with one line starting "[demo-seed]" and
 * one of SUCCESS, NO CHANGE, SKIPPED, REFUSED or FAILED. A problem here never
 * stops the site from starting on Render: the start command tolerates a
 * non-zero exit ("start:render" in package.json), and the FAILED line stays in
 * the logs. Error messages from the database are never printed as they are:
 * they can echo patient fields from the query that failed.
 */
const TAG = '[demo-seed]';

export type SeedOutcome = 'disabled' | 'seeded' | 'already-seeded' | 'skipped' | 'refused' | 'failed';

export async function runDemoSeed(
  env: NodeJS.ProcessEnv = process.env,
  out: StepOutput = consoleOutput,
  options: { ifEnabled?: boolean; seed?: typeof seedDemo } = {},
): Promise<{ outcome: SeedOutcome; exitCode: ExitCode }> {
  const seed = options.seed ?? seedDemo;
  const enabled = env.DEMO_SEED === 'true';

  if (options.ifEnabled && !enabled) return { outcome: 'disabled', exitCode: ExitCode.OK };
  if (env.NODE_ENV === 'production' && !enabled) {
    out.error(`${TAG} REFUSED: will not load demo data in production unless DEMO_SEED=true is set.`);
    return { outcome: 'refused', exitCode: ExitCode.INVALID_CONFIG };
  }

  try {
    const result = await seed((m) => out.log(`${TAG} ${m}`));
    if (result === 'already-seeded') {
      out.log(`${TAG} NO CHANGE: demo data is already loaded. (To start over, rebuild the database: scripts/rebuild-demo-db.sh)`);
      return { outcome: 'already-seeded', exitCode: ExitCode.OK };
    }
    printSummary(result, (m) => out.log(m));
    out.log(`${TAG} SUCCESS: loaded ${result.patients} demo patients.`);
    return { outcome: 'seeded', exitCode: ExitCode.OK };
  } catch (e) {
    if (e instanceof DemoStaffMissingError) {
      // Waiting for provisioning, not broken. By hand, though, nothing loading is a failure.
      const line = `${TAG} SKIPPED: ${e.message}`;
      if (options.ifEnabled) out.log(line);
      else out.error(line);
      return { outcome: 'skipped', exitCode: options.ifEnabled ? ExitCode.OK : ExitCode.INVALID_CONFIG };
    }
    if (e instanceof DemoSeedRefusedError) {
      out.error(`${TAG} REFUSED: ${e.message} Nothing was loaded.`);
      return { outcome: 'refused', exitCode: ExitCode.CONFLICT };
    }
    out.error(
      `${TAG} FAILED (unexpected error: ${safeErrorSummary(e)}). The demo data may be partly loaded. ` +
        'The site still starts. See docs/DEPLOYMENT.md, "Demo data", to rebuild the demo database.',
    );
    return { outcome: 'failed', exitCode: ExitCode.UNEXPECTED };
  }
}

const isEntryPoint = process.argv[1]?.replace(/\\/g, '/').match(/demo\/cli\.(ts|js)$/);
if (isEntryPoint) {
  runDemoSeed(process.env, consoleOutput, { ifEnabled: process.argv.includes('--if-enabled') })
    .then((run) => {
      process.exitCode = run.exitCode;
    })
    .catch((e) => {
      console.error(`${TAG} FAILED (unexpected error: ${safeErrorSummary(e)}).`);
      process.exitCode = ExitCode.UNEXPECTED;
    })
    .finally(() => prisma.$disconnect());
}
