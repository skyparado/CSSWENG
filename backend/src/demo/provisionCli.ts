import { prisma } from '../prisma.js';
import {
  ProvisionError,
  provisionDemoAccounts,
  provisioningConfigured,
  readProvisionInput,
  temporaryPasswordsPresent,
} from './provisionAccounts.js';
import { consoleOutput, ExitCode, safeErrorSummary, type StepOutput } from './safeLog.js';

/**
 * Entry point for provisioning the demo doctor and secretary.
 *
 *   npm run db:provision-demo --workspace backend
 *       By hand, with the DEMO_DOCTOR_* and DEMO_SECRETARY_* variables set.
 *
 *   node dist/demo/provisionCli.js --if-configured
 *       Used at container start. Skips (exit 0) unless a DEMO_*_PASSWORD is set.
 *
 * Every run ends with exactly one line starting "[demo-provisioning]" and one
 * of these words, and the matching exit code:
 *
 *   SUCCESS   both accounts were created                          exit 0
 *   NO CHANGE both accounts already exist; nothing was written     exit 0
 *   SKIPPED   --if-configured and no temporary password is set    exit 0
 *   FAILED (invalid configuration)  a variable is missing or wrong exit 2
 *   FAILED (conflict)   partial state or a taken username/email     exit 3
 *   FAILED (unexpected error)  database or other problem            exit 1
 *
 * On Render the start command tolerates a non-zero exit so the site still
 * starts (package.json "start:render"); the FAILED line stays in the logs.
 * Nothing printed here contains a password, and database errors are never
 * printed as they are, since they can echo submitted values.
 */
const TAG = '[demo-provisioning]';

export type ProvisionOutcome =
  | 'created'
  | 'already-provisioned'
  | 'skipped'
  | 'invalid-config'
  | 'conflict'
  | 'failed';

export interface ProvisionRun {
  outcome: ProvisionOutcome;
  exitCode: ExitCode;
}

export async function runProvisioning(
  env: NodeJS.ProcessEnv = process.env,
  out: StepOutput = consoleOutput,
  options: { ifConfigured?: boolean; provision?: typeof provisionDemoAccounts } = {},
): Promise<ProvisionRun> {
  const provision = options.provision ?? provisionDemoAccounts;

  if (options.ifConfigured && !provisioningConfigured(env)) {
    out.log(
      `${TAG} SKIPPED: DEMO_DOCTOR_PASSWORD and DEMO_SECRETARY_PASSWORD are not set, so nothing was checked or changed. ` +
        'Existing accounts are not affected.',
    );
    return { outcome: 'skipped', exitCode: ExitCode.OK };
  }

  const reminder = () => {
    if (!temporaryPasswordsPresent(env)) return;
    out.error(
      `${TAG} ACTION NEEDED: a temporary password is still set in the environment. Once both accounts can sign in, ` +
        'delete DEMO_DOCTOR_PASSWORD and DEMO_SECRETARY_PASSWORD (and the two DEMO_*_EMAIL variables) from the Render ' +
        'Environment page. Removing them does not change or delete the accounts.',
    );
  };

  try {
    const result = await provision(readProvisionInput(env), (m) => out.log(`${TAG} ${m}`));
    if (result.status === 'created') {
      out.log(`${TAG} SUCCESS: both demo accounts were created. Next: sign in with each one (see DEV4-DEMO.md).`);
    } else {
      out.log(`${TAG} NO CHANGE: both demo accounts already exist. Nothing was written.`);
    }
    reminder();
    return { outcome: result.status, exitCode: ExitCode.OK };
  } catch (e) {
    if (e instanceof ProvisionError) {
      const label = e.kind === 'conflict' ? 'conflict' : 'invalid configuration';
      out.error(`${TAG} FAILED (${label}): ${e.message} No account was created or changed. Recovery steps: DEV4-DEMO.md, "If provisioning fails".`);
      reminder();
      return e.kind === 'conflict'
        ? { outcome: 'conflict', exitCode: ExitCode.CONFLICT }
        : { outcome: 'invalid-config', exitCode: ExitCode.INVALID_CONFIG };
    }
    out.error(
      `${TAG} FAILED (unexpected error: ${safeErrorSummary(e)}). No account was created or changed: ` +
        'the accounts are written in one transaction. Check that the database is reachable and migrated, then redeploy.',
    );
    reminder();
    return { outcome: 'failed', exitCode: ExitCode.UNEXPECTED };
  }
}

async function main() {
  const run = await runProvisioning(process.env, consoleOutput, {
    ifConfigured: process.argv.includes('--if-configured'),
  });
  process.exitCode = run.exitCode;
}

const isEntryPoint = process.argv[1]?.replace(/\\/g, '/').match(/provisionCli\.(ts|js)$/);
if (isEntryPoint) {
  main()
    .catch((e) => {
      console.error(`${TAG} FAILED (unexpected error: ${safeErrorSummary(e)}).`);
      process.exitCode = ExitCode.UNEXPECTED;
    })
    .finally(() => prisma.$disconnect());
}
