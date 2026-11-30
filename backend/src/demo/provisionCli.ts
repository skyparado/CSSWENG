import { prisma } from '../prisma.js';
import {
  ProvisionError,
  provisionDemoAccounts,
  provisioningConfigured,
  readProvisionInput,
  temporaryPasswordsPresent,
} from './provisionAccounts.js';

/**
 * Entry point for provisioning the demo doctor and secretary.
 *
 *   npm run db:provision-demo --workspace backend
 *       By hand, with the DEMO_DOCTOR_* and DEMO_SECRETARY_* variables set.
 *       Exits non-zero on any problem.
 *
 *   node dist/demo/provisionCli.js --if-configured
 *       Used at container start. Does nothing unless a DEMO_*_PASSWORD is set.
 *       Never stops the site from starting.
 *
 * Nothing printed here contains a password, and database errors are not
 * printed as they are, since they can echo submitted values.
 */
const ifConfigured = process.argv.includes('--if-configured');

export async function runProvisioning(
  env: NodeJS.ProcessEnv = process.env,
  out: { log: (m: string) => void; warn: (m: string) => void } = console,
): Promise<boolean> {
  try {
    const result = await provisionDemoAccounts(readProvisionInput(env), out.log);
    if (temporaryPasswordsPresent(env)) {
      out.warn(
        'Remove DEMO_DOCTOR_PASSWORD and DEMO_SECRETARY_PASSWORD from the environment now ' +
          (result.status === 'created' ? 'that the accounts exist.' : '(the accounts already exist; they are not used again).'),
      );
    }
    return true;
  } catch (e) {
    const reason = e instanceof ProvisionError ? e.message : 'Check the database connection and settings.';
    out.warn(`Demo account provisioning failed. ${reason}`);
    return false;
  }
}

async function main() {
  if (ifConfigured && !provisioningConfigured()) return;
  const ok = await runProvisioning();
  if (!ok && !ifConfigured) process.exitCode = 1;
}

const isEntryPoint = process.argv[1]?.replace(/\\/g, '/').match(/provisionCli\.(ts|js)$/);
if (isEntryPoint) {
  main().finally(() => prisma.$disconnect());
}
