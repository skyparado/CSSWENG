import { describe, expect, it, vi } from 'vitest';
import { describeConflicts, ProvisionError, readProvisionInput, type ProvisionInput } from './provisionAccounts.js';
import { runProvisioning } from './provisionCli.js';
import { runDemoSeed } from './cli.js';
import { DemoSeedRefusedError, DemoStaffMissingError, type SeedSummary } from './seedDemo.js';
import { safeErrorSummary } from './safeLog.js';

/**
 * What the two start-up steps print and which exit code they end with, for
 * every outcome: success, intentional no-op, invalid configuration, conflict
 * and unexpected failure. The database work is replaced by a stub here, so
 * these run without a database; provisionAccounts.test.ts and
 * provisionIntegrity.test.ts cover the same paths against a real one.
 */
const DOCTOR_PW = 'Kx7#mVq2!tRw9zLp';
const SECRETARY_PW = 'Hb4$nYe8@uQc3sJd';
const env = (over: Record<string, string | undefined> = {}): NodeJS.ProcessEnv => ({
  DEMO_DOCTOR_USERNAME: 'demo.md',
  DEMO_DOCTOR_EMAIL: 'demo.md@example.org',
  DEMO_DOCTOR_PASSWORD: DOCTOR_PW,
  DEMO_SECRETARY_USERNAME: 'demo.desk',
  DEMO_SECRETARY_EMAIL: 'demo.desk@example.org',
  DEMO_SECRETARY_PASSWORD: SECRETARY_PW,
  ...over,
});

/** Separates stdout from stderr, as Render's log viewer receives them. */
function capture() {
  const log: string[] = [];
  const error: string[] = [];
  return {
    log, error,
    all: () => [...log, ...error].join('\n'),
    out: { log: (m: string) => void log.push(m), error: (m: string) => void error.push(m) },
  };
}

const ok = (status: 'created' | 'already-provisioned') =>
  vi.fn(async () => (status === 'created'
    ? { status, doctorId: 'd', secretaryId: 's', clinicIds: [] }
    : { status, doctorId: 'd', secretaryId: 's' }));

/** An error shaped like Prisma's, whose message echoes submitted values the way Prisma's can. */
function leakyPrismaError(code: string) {
  class PrismaClientKnownRequestError extends Error { code = code; }
  return new PrismaClientKnownRequestError(
    `Invalid prisma.user.create() invocation: { passwordHash: "$argon2id$v=19$...", email: "demo.md@example.org", ` +
      `password: "${DOCTOR_PW}", patient: "Juan Dela Cruz" } postgresql://clinic:DbSecret99@dpg-abc/clinic`,
  );
}

function expectNoSecrets(text: string) {
  for (const secret of [DOCTOR_PW, SECRETARY_PW, 'DbSecret99', 'Juan Dela Cruz', '$argon2id', 'postgresql://']) {
    expect(text).not.toContain(secret);
  }
}

describe('runProvisioning outcomes', () => {
  it('SUCCESS: logs the created accounts and reminds the operator to remove the passwords', async () => {
    const c = capture();
    const provision = ok('created');
    expect(await runProvisioning(env(), c.out, { provision })).toEqual({ outcome: 'created', exitCode: 0 });
    expect(c.log.join('\n')).toMatch(/^\[demo-provisioning\] SUCCESS: both demo accounts were created/m);
    expect(c.error.join('\n')).toMatch(/\[demo-provisioning\] ACTION NEEDED: .*delete DEMO_DOCTOR_PASSWORD and DEMO_SECRETARY_PASSWORD/);
    expect(c.error.join('\n')).toMatch(/does not change or delete the accounts/);
    expect(c.all()).not.toMatch(/FAILED/);
    expectNoSecrets(c.all());
  });

  it('NO CHANGE: a repeat run with the passwords still set is a no-op, not a failure, and still asks for removal', async () => {
    const c = capture();
    expect(await runProvisioning(env(), c.out, { provision: ok('already-provisioned') }))
      .toEqual({ outcome: 'already-provisioned', exitCode: 0 });
    expect(c.log.join('\n')).toMatch(/\[demo-provisioning\] NO CHANGE: both demo accounts already exist/);
    expect(c.error.join('\n')).toMatch(/ACTION NEEDED/);
    expectNoSecrets(c.all());
  });

  it('SKIPPED: after the passwords are removed, the start step never touches the database', async () => {
    const c = capture();
    const provision = ok('created');
    const removed = env({ DEMO_DOCTOR_PASSWORD: undefined, DEMO_SECRETARY_PASSWORD: undefined, DEMO_DOCTOR_EMAIL: undefined, DEMO_SECRETARY_EMAIL: undefined });
    expect(await runProvisioning(removed, c.out, { ifConfigured: true, provision })).toEqual({ outcome: 'skipped', exitCode: 0 });
    expect(provision).not.toHaveBeenCalled();
    expect(c.log.join('\n')).toMatch(/\[demo-provisioning\] SKIPPED: .*Existing accounts are not affected/);
    expect(c.error).toEqual([]);
  });

  it('FAILED (invalid configuration): one password removed and the other left behind', async () => {
    const c = capture();
    const provision = ok('created');
    const half = env({ DEMO_DOCTOR_PASSWORD: undefined });
    expect(await runProvisioning(half, c.out, { ifConfigured: true, provision })).toEqual({ outcome: 'invalid-config', exitCode: 2 });
    expect(provision).not.toHaveBeenCalled();
    const printed = c.error.join('\n');
    expect(printed).toMatch(/\[demo-provisioning\] FAILED \(invalid configuration\): Missing DEMO_DOCTOR_PASSWORD\./);
    expect(printed).toMatch(/remove the remaining DEMO_\*_PASSWORD variable/);
    expect(printed).toMatch(/No account was created or changed/);
    expectNoSecrets(c.all());
  });

  it('FAILED (invalid configuration): an unknown clinic, reported by the provisioning step', async () => {
    const c = capture();
    const provision = vi.fn(async () => { throw new ProvisionError('DEMO_CLINIC_IDS (or DEMO_CLINIC_ID) lists clinics that do not exist or are inactive: nope.'); });
    expect(await runProvisioning(env({ DEMO_CLINIC_IDS: 'nope' }), c.out, { provision })).toEqual({ outcome: 'invalid-config', exitCode: 2 });
    expect(c.error.join('\n')).toMatch(/FAILED \(invalid configuration\): DEMO_CLINIC_IDS .* nope/);
  });

  it('FAILED (conflict): partial state or a taken identity has its own label and exit code', async () => {
    const c = capture();
    const provision = vi.fn(async () => { throw new ProvisionError('Partial state: the demo doctor account exists, but the demo secretary account does not. Nothing was changed.', 'conflict'); });
    expect(await runProvisioning(env(), c.out, { provision })).toEqual({ outcome: 'conflict', exitCode: 3 });
    expect(c.error.join('\n')).toMatch(/\[demo-provisioning\] FAILED \(conflict\): Partial state/);
    expect(c.error.join('\n')).toMatch(/If provisioning fails/);
  });

  it('FAILED (unexpected error): prints the error kind and code, never its message', async () => {
    const c = capture();
    const provision = vi.fn(async () => { throw leakyPrismaError('P1001'); });
    expect(await runProvisioning(env(), c.out, { provision })).toEqual({ outcome: 'failed', exitCode: 1 });
    const printed = c.error.join('\n');
    expect(printed).toMatch(/\[demo-provisioning\] FAILED \(unexpected error: PrismaClientKnownRequestError P1001 \(the database server could not be reached\)\)/);
    expect(printed).toMatch(/one transaction/);
    expectNoSecrets(c.all());
  });

  it('never reports SUCCESS for any failure', async () => {
    for (const thrown of [new ProvisionError('x'), new ProvisionError('y', 'conflict'), new Error('boom'), 'not an error']) {
      const c = capture();
      const run = await runProvisioning(env(), c.out, { provision: vi.fn(async () => { throw thrown; }) });
      expect(run.exitCode).not.toBe(0);
      expect(c.all()).not.toMatch(/SUCCESS|NO CHANGE/);
      expect(c.error.join('\n')).toMatch(/\[demo-provisioning\] FAILED/);
    }
  });
});

describe('describeConflicts (partial state, taken usernames and emails)', () => {
  const input: ProvisionInput = { ...readProvisionInput(env()), clinicIds: [] };
  const row = (over: Partial<{ id: string; username: string; email: string; role: string }>) =>
    ({ id: 'x', username: 'someone', email: 'someone@example.org', role: 'DOCTOR', ...over });

  it('names the partial state when only the doctor exists', () => {
    const doctor = row({ username: 'demo.md', email: 'demo.md@example.org' });
    const problems = describeConflicts(input, { doctor: [doctor], secretary: [] }, { doctor, secretary: null });
    expect(problems).toEqual([expect.stringMatching(/^Partial state: the demo doctor account exists, but the demo secretary account does not/)]);
  });

  it('names the partial state when only the secretary exists', () => {
    const sec = row({ username: 'demo.desk', email: 'demo.desk@example.org', role: 'SECRETARY' });
    const problems = describeConflicts(input, { doctor: [], secretary: [sec] }, { doctor: null, secretary: sec });
    expect(problems[0]).toMatch(/demo secretary account exists, but the demo doctor account does not/);
  });

  it('names a taken username by variable, and a taken email without printing it', () => {
    const takenUser = row({ username: 'demo.md', email: 'other.person@example.org', role: 'SECRETARY' });
    const takenMail = row({ username: 'old.desk', email: 'DEMO.DESK@example.org', role: 'SECRETARY' });
    const problems = describeConflicts(input, { doctor: [takenUser], secretary: [takenMail] }, { doctor: null, secretary: null });
    expect(problems).toEqual([
      'DEMO_DOCTOR_USERNAME "demo.md" is already used by an existing secretary account with a different email.',
      'DEMO_SECRETARY_EMAIL is already used by an existing secretary account (username "old.desk").',
    ]);
    expect(problems.join(' ')).not.toContain('other.person@example.org');
  });

  it('names an existing account with the right identity but the wrong role', () => {
    const wrongRole = row({ username: 'demo.md', email: 'demo.md@example.org', role: 'SECRETARY' });
    const [problem] = describeConflicts(input, { doctor: [wrongRole], secretary: [] }, { doctor: null, secretary: null });
    expect(problem).toMatch(/DEMO_DOCTOR_USERNAME and DEMO_DOCTOR_EMAIL match an existing secretary account, but the demo doctor must be a doctor account/);
  });
});

describe('runDemoSeed outcomes', () => {
  const summary: SeedSummary = {
    pendingApplicant: null, patients: 13, encounters: 30, signedNotes: 25, draftNotes: 5, labResults: 12, images: 4,
    imagesSkipped: false, medications: 9, alertCases: [], followUps: { overdue: 1, dueSoon: 1, later: 1, closed: 1 }, appointments: 6,
  };
  const on = { DEMO_SEED: 'true', NODE_ENV: 'production' };

  it('does nothing and prints nothing when DEMO_SEED is not true at start-up', async () => {
    const c = capture();
    const seed = vi.fn();
    expect(await runDemoSeed({ NODE_ENV: 'production' }, c.out, { ifEnabled: true, seed })).toEqual({ outcome: 'disabled', exitCode: 0 });
    expect(seed).not.toHaveBeenCalled();
    expect(c.all()).toBe('');
  });

  it('SUCCESS and NO CHANGE are logged as such', async () => {
    let c = capture();
    expect(await runDemoSeed(on, c.out, { ifEnabled: true, seed: vi.fn(async () => summary) })).toEqual({ outcome: 'seeded', exitCode: 0 });
    expect(c.log.join('\n')).toMatch(/\[demo-seed\] SUCCESS: loaded 13 demo patients/);
    c = capture();
    expect(await runDemoSeed(on, c.out, { ifEnabled: true, seed: vi.fn(async () => 'already-seeded' as const) })).toEqual({ outcome: 'already-seeded', exitCode: 0 });
    expect(c.log.join('\n')).toMatch(/\[demo-seed\] NO CHANGE/);
  });

  it('SKIPPED while the demo accounts are not provisioned: exit 0 at start-up, non-zero by hand', async () => {
    const seed = vi.fn(async () => { throw new DemoStaffMissingError('No active demo doctor and secretary yet.'); });
    let c = capture();
    expect(await runDemoSeed(on, c.out, { ifEnabled: true, seed })).toEqual({ outcome: 'skipped', exitCode: 0 });
    expect(c.log.join('\n')).toMatch(/\[demo-seed\] SKIPPED: No active demo doctor/);
    c = capture();
    expect((await runDemoSeed(on, c.out, { seed })).exitCode).not.toBe(0);
  });

  it('REFUSED on a database with real patients', async () => {
    const c = capture();
    const seed = vi.fn(async () => { throw new DemoSeedRefusedError('Refusing to load demo data: this database already holds 4 patient(s) that are not demo data.'); });
    expect(await runDemoSeed(on, c.out, { ifEnabled: true, seed })).toEqual({ outcome: 'refused', exitCode: 3 });
    expect(c.error.join('\n')).toMatch(/\[demo-seed\] REFUSED: .*4 patient\(s\)/);
  });

  it('FAILED (unexpected error) is visible on stderr and sanitized: no patient data, hash or connection string', async () => {
    const c = capture();
    const seed = vi.fn(async () => { throw leakyPrismaError('P2002'); });
    expect(await runDemoSeed(on, c.out, { ifEnabled: true, seed })).toEqual({ outcome: 'failed', exitCode: 1 });
    expect(c.error.join('\n')).toMatch(/\[demo-seed\] FAILED \(unexpected error: PrismaClientKnownRequestError P2002 \(a unique value is already taken\)\)/);
    expect(c.log.join('\n')).not.toMatch(/SUCCESS/);
    expectNoSecrets(c.all());
  });

  it('refuses production without DEMO_SEED=true when run by hand', async () => {
    const c = capture();
    expect(await runDemoSeed({ NODE_ENV: 'production' }, c.out, { seed: vi.fn() })).toEqual({ outcome: 'refused', exitCode: 2 });
  });
});

describe('safeErrorSummary', () => {
  it('keeps the class and a well-formed Prisma code only', () => {
    expect(safeErrorSummary(leakyPrismaError('P2021'))).toBe('PrismaClientKnownRequestError P2021 (a table is missing; have the migrations run?)');
    expect(safeErrorSummary(new TypeError('secret value'))).toBe('TypeError');
    expect(safeErrorSummary(Object.assign(new Error('x'), { code: 'not a code: secret' }))).toBe('Error');
    expect(safeErrorSummary('secret string')).toBe('a non-error value was thrown');
  });
});
