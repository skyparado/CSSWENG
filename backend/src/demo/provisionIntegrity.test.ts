import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { prisma } from '../prisma.js';
import { verifyChain, writeAudit } from '../audit/audit.service.js';
import { clearAuditLog } from '../test-utils/clearAuditLog.js';

/**
 * Against the real database:
 *  - a failure inside the provisioning transaction leaves nothing behind (no
 *    user, no clinic assignment, no audit entry), is reported as FAILED, and a
 *    later run succeeds;
 *  - DEMO_ACCOUNT_PROVISIONED entries are written by the SYSTEM actor (no user
 *    id, no email), carry no credential, and keep the audit hash chain valid,
 *    including for the entries written after them.
 *
 * The failure is injected by wrapping recordAudit: the secretary's audit entry
 * is the last write in the transaction, so failing it exercises the rollback
 * of everything written before it.
 */
const failSecretaryAudit = vi.hoisted(() => ({ on: false, secret: 'Gm5@rBk7Yp$2nHs4' }));
vi.mock('../audit/record.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../audit/record.js')>();
  return {
    ...actual,
    recordAudit: (...args: Parameters<typeof actual.recordAudit>) => {
      const [, event] = args;
      if (failSecretaryAudit.on && event.action === 'DEMO_ACCOUNT_PROVISIONED' && event.metadata?.role === 'SECRETARY') {
        return Promise.reject(new Error(`simulated failure, password ${failSecretaryAudit.secret}`));
      }
      return actual.recordAudit(...args);
    },
  };
});

const { runProvisioning } = await import('./provisionCli.js');

const PASSWORDS = { doctor: 'Tq8!vZw3Lr#9xKe5', secretary: 'Gm5@rBk7Yp$2nHs4' };
const suffix = randomUUID().slice(0, 8);
let clinicId = '';
const usernames: string[] = [];

function envFor(tag: string): NodeJS.ProcessEnv {
  const doctor = `int-md-${tag}-${suffix}`;
  const secretary = `int-sec-${tag}-${suffix}`;
  usernames.push(doctor, secretary);
  return {
    DEMO_DOCTOR_USERNAME: doctor,
    DEMO_DOCTOR_EMAIL: `${doctor}@example.org`,
    DEMO_DOCTOR_PASSWORD: PASSWORDS.doctor,
    DEMO_SECRETARY_USERNAME: secretary,
    DEMO_SECRETARY_EMAIL: `${secretary}@example.org`,
    DEMO_SECRETARY_PASSWORD: PASSWORDS.secretary,
    DEMO_CLINIC_IDS: clinicId,
  };
}

function capture() {
  const lines: string[] = [];
  return { lines, out: { log: (m: string) => void lines.push(m), error: (m: string) => void lines.push(m) } };
}

beforeAll(async () => {
  clinicId = (await prisma.clinic.create({ data: { name: `Integrity clinic ${suffix}` } })).id;
});

afterAll(async () => {
  failSecretaryAudit.on = false;
  const ids = (await prisma.user.findMany({ where: { username: { in: usernames } }, select: { id: true } })).map((u) => u.id);
  await prisma.userClinic.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.updateMany({ where: { id: { in: ids } }, data: { approvedById: null } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.clinic.delete({ where: { id: clinicId } }).catch(() => undefined);
  await prisma.$disconnect();
});

describe('a failure inside the provisioning transaction', () => {
  it('rolls back both accounts, the clinic assignment and the audit entries, and reports FAILED', async () => {
    const env = envFor('rollback');
    const c = capture();
    failSecretaryAudit.on = true;
    try {
      expect(await runProvisioning(env, c.out)).toEqual({ outcome: 'failed', exitCode: 1 });
    } finally {
      failSecretaryAudit.on = false;
    }

    const names = [env.DEMO_DOCTOR_USERNAME!, env.DEMO_SECRETARY_USERNAME!];
    expect(await prisma.user.count({ where: { username: { in: names } } })).toBe(0);
    expect(await prisma.userClinic.count({ where: { clinicId } })).toBe(0);
    expect(await prisma.auditLog.count({
      where: { action: 'DEMO_ACCOUNT_PROVISIONED', OR: names.map((n) => ({ metadata: { path: ['username'], equals: n } })) },
    })).toBe(0);

    const printed = c.lines.join('\n');
    expect(printed).toMatch(/\[demo-provisioning\] FAILED \(unexpected error: Error\)\. No account was created or changed/);
    expect(printed).not.toMatch(/SUCCESS|simulated/);
    for (const pw of Object.values(PASSWORDS)) expect(printed).not.toContain(pw);

    // Nothing half-made blocks the next attempt.
    const retry = capture();
    expect(await runProvisioning(env, retry.out)).toEqual({ outcome: 'created', exitCode: 0 });
    expect(await prisma.user.count({ where: { username: { in: names } } })).toBe(2);
    expect(await prisma.userClinic.count({ where: { clinicId } })).toBe(1);
  });
});

describe('DEMO_ACCOUNT_PROVISIONED audit entries', () => {
  it('are written by the SYSTEM actor with enough to identify the event, and no credential', async () => {
    await clearAuditLog();
    const env = envFor('audit');
    expect((await runProvisioning(env, capture().out)).outcome).toBe('created');

    const users = await prisma.user.findMany({
      where: { username: { in: [env.DEMO_DOCTOR_USERNAME!, env.DEMO_SECRETARY_USERNAME!] } },
      select: { id: true, username: true, role: true, passwordHash: true },
    });
    const entries = await prisma.auditLog.findMany({
      where: { action: 'DEMO_ACCOUNT_PROVISIONED', resourceId: { in: users.map((u) => u.id) } },
      orderBy: { createdAt: 'asc' },
    });
    expect(entries).toHaveLength(2);
    for (const entry of entries) {
      const user = users.find((u) => u.id === entry.resourceId)!;
      // A system action: not attributed to the doctor, the secretary or any other person.
      expect(entry).toMatchObject({ userId: null, userEmail: null, userRole: 'SYSTEM', resourceType: 'User', method: null, path: null, ipAddress: null });
      expect(entry.metadata).toMatchObject({ source: 'demo-provisioning', role: user.role, username: user.username, mustResetPassword: true, mfaEnrolled: false });
      const stored = JSON.stringify(entry);
      for (const secret of [...Object.values(PASSWORDS), user.passwordHash]) expect(stored).not.toContain(secret);
    }
    expect((entries[1]!.metadata as { clinicIds: string[] }).clinicIds).toEqual([clinicId]);
  });

  it('keep the hash chain valid, for themselves and for every entry written after them', async () => {
    const before = await verifyChain();
    expect(before.breakages).toEqual([]);
    expect(before.ok).toBe(true);

    const last = await prisma.auditLog.findFirst({ where: { action: 'DEMO_ACCOUNT_PROVISIONED' }, orderBy: { createdAt: 'desc' } });
    const next = await writeAudit({
      userId: null, userEmail: null, userRole: 'SYSTEM', action: 'INTEGRITY_FOLLOW_UP', resourceType: null, resourceId: null,
      method: null, path: null, statusCode: null, ipAddress: null, userAgent: null, metadata: { after: last!.id },
    });
    expect(next.createdAt.getTime()).toBeGreaterThan(last!.createdAt.getTime());

    const after = await verifyChain();
    expect(after.breakages).toEqual([]);
    expect(after.ok).toBe(true);
    expect(after.total).toBeGreaterThanOrEqual(3);
  });
});
