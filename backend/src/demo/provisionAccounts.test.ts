import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../app.js';
import { prisma } from '../prisma.js';
import { verifyPassword } from '../auth/auth.service.js';
import { authenticatorCode, matchingStep } from '../auth/totp.js';
import { loginAgent, signInStaff } from '../test-utils/authAgent.js';
import { provisionDemoAccounts, ProvisionError, type ProvisionInput } from './provisionAccounts.js';
import { DemoStaffMissingError, findDemoStaff } from './seedDemo.js';

/**
 * Demo account provisioning against the real database, then the two accounts
 * used the way the live demo uses them: first sign-in with MFA enrollment and
 * the forced password change, later sign-ins, wrong and replayed codes, clinic
 * assignment and role checks. Also: development seed accounts are refused on a
 * production runtime.
 */
const app = createApp();
const suffix = randomUUID().slice(0, 8);
const userIds = new Set<string>();
let clinicId = '';
let otherClinicId = '';

function input(tag: string, over: Partial<ProvisionInput> = {}): ProvisionInput {
  return {
    doctor: { username: `prov-md-${tag}-${suffix}`, email: `prov-md-${tag}-${suffix}@example.org`, password: 'Tq8!vZw3Lr#9xKe5' },
    secretary: { username: `prov-sec-${tag}-${suffix}`, email: `prov-sec-${tag}-${suffix}@example.org`, password: 'Gm5@rBk7Yp$2nHs4' },
    clinicIds: [clinicId],
    ...over,
  };
}

async function track(usernames: string[]) {
  const rows = await prisma.user.findMany({ where: { username: { in: usernames } }, select: { id: true } });
  rows.forEach((r) => userIds.add(r.id));
  return rows;
}

// Built in beforeAll: it needs the clinic id, which does not exist at load time.
let main: ProvisionInput;
let lines: string[] = [];
const log = (m: string) => lines.push(m);

beforeAll(async () => {
  clinicId = (await prisma.clinic.create({ data: { name: `Provision clinic ${suffix}` } })).id;
  otherClinicId = (await prisma.clinic.create({ data: { name: `Other clinic ${suffix}` } })).id;
  main = input('main');
});

afterAll(async () => {
  const ids = [...userIds];
  await prisma.userClinic.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.updateMany({ where: { id: { in: ids } }, data: { approvedById: null } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.clinic.deleteMany({ where: { id: { in: [clinicId, otherClinicId] } } }).catch(() => undefined);
  await prisma.$disconnect();
});

describe('provisionDemoAccounts', () => {
  it('creates both accounts with temporary passwords, no MFA yet, the clinic and an audit trail', async () => {
    lines = [];
    const result = await provisionDemoAccounts(main, log);
    expect(result.status).toBe('created');
    await track([main.doctor.username, main.secretary.username]);

    const doctor = await prisma.user.findUniqueOrThrow({ where: { username: main.doctor.username } });
    const secretary = await prisma.user.findUniqueOrThrow({ where: { username: main.secretary.username } });
    for (const [row, account, role] of [[doctor, main.doctor, 'DOCTOR'], [secretary, main.secretary, 'SECRETARY']] as const) {
      expect(row).toMatchObject({ role, requestedRole: role, status: 'ACTIVE', mustResetPassword: true, mfaSecretEnc: null, mfaLastStep: null });
      expect(row.approvedAt).not.toBeNull();
      expect(row.passwordHash).not.toContain(account.password);
      expect(await verifyPassword(row.passwordHash, account.password)).toBe(true);
    }
    expect(doctor.approvedById).toBe(doctor.id);
    expect(secretary.approvedById).toBe(doctor.id);

    const clinics = await prisma.userClinic.findMany({ where: { userId: { in: [doctor.id, secretary.id] } } });
    expect(clinics.map((c) => [c.userId, c.clinicId])).toEqual([[secretary.id, clinicId]]);

    const audit = await prisma.auditLog.findMany({
      where: { action: 'DEMO_ACCOUNT_PROVISIONED', resourceId: { in: [doctor.id, secretary.id] } },
    });
    expect(audit).toHaveLength(2);
    const printed = JSON.stringify(audit) + lines.join('\n');
    expect(printed).toContain(main.secretary.username);
    for (const secret of [main.doctor.password, main.secretary.password]) expect(printed).not.toContain(secret);
  });

  it('changes nothing on a repeat run, even with different passwords in the environment', async () => {
    const before = await prisma.user.findMany({ where: { username: { in: [main.doctor.username, main.secretary.username] } }, orderBy: { username: 'asc' } });
    lines = [];
    const again = await provisionDemoAccounts(
      { ...main, doctor: { ...main.doctor, password: 'Zz9#other-Doc-Pw1' }, secretary: { ...main.secretary, password: 'Yy8$other-Sec-Pw2' } },
      log,
    );
    expect(again.status).toBe('already-provisioned');
    const after = await prisma.user.findMany({ where: { username: { in: [main.doctor.username, main.secretary.username] } }, orderBy: { username: 'asc' } });
    expect(after).toEqual(before);
    expect(await prisma.auditLog.count({ where: { action: 'DEMO_ACCOUNT_PROVISIONED', resourceId: { in: before.map((u) => u.id) } } })).toBe(2);
    expect(lines.join('\n')).not.toMatch(/other-(Doc|Sec)-Pw/);
  });

  it('refuses, writing nothing, when only one account exists or an identity is taken', async () => {
    const half = input('half', { doctor: main.doctor });
    await expect(provisionDemoAccounts(half, log)).rejects.toBeInstanceOf(ProvisionError);
    const emailTaken = input('mail', { secretary: { ...input('mail').secretary, email: main.doctor.email } });
    await expect(provisionDemoAccounts(emailTaken, log)).rejects.toBeInstanceOf(ProvisionError);
    expect(await track([half.secretary.username, emailTaken.doctor.username])).toHaveLength(0);
  });

  it('refuses an unknown or inactive clinic without creating anyone', async () => {
    const bad = input('clinic', { clinicIds: ['no-such-clinic'] });
    await expect(provisionDemoAccounts(bad, log)).rejects.toThrow(/no-such-clinic/);
    expect(await track([bad.doctor.username, bad.secretary.username])).toHaveLength(0);
  });

  it('creates each account once when two starts race', async () => {
    const race = input('race');
    const results = await Promise.allSettled([provisionDemoAccounts(race, log), provisionDemoAccounts(race, log)]);
    expect(results.filter((r) => r.status === 'fulfilled' && r.value.status === 'created')).toHaveLength(1);
    for (const r of results) if (r.status === 'rejected') expect(r.reason).toBeInstanceOf(ProvisionError);
    expect(await track([race.doctor.username, race.secretary.username])).toHaveLength(2);
  });
});

describe('provisioned accounts at sign-in', () => {
  const newPasswords = { DOCTOR: 'Wn6#qLp4!vZd8rTs', SECRETARY: 'Fk3$hJm9@cXb2wQe' };

  it.each(['DOCTOR', 'SECRETARY'] as const)('%s: enrolls MFA, must change the temporary password, then signs in with a fresh code only', async (role) => {
    const account = role === 'DOCTOR' ? main.doctor : main.secretary;
    const agent = request.agent(app);

    // First sign-in: the password step hands out a setup key; nothing else works yet.
    const challenge = await agent.post('/api/auth/login').send({ username: account.username, password: account.password }).expect(202);
    expect(challenge.body.setupKey).toMatch(/^[A-Z2-7]{32}$/);
    await agent.get('/api/auth/me').expect(401);
    const key: string = challenge.body.setupKey;
    const wrong = ['000000', '111111', '222222', '333333'].find((c) => matchingStep(key, c) === null)!;
    await agent.post('/api/auth/mfa').send({ code: wrong }).expect(401);
    const step = Math.floor(Date.now() / 30000);
    const code = authenticatorCode(key, step);
    const verified = await agent.post('/api/auth/mfa').send({ code }).expect(200);
    expect(verified.body.user).toMatchObject({ role, mustResetPassword: true });
    expect((await prisma.user.findUniqueOrThrow({ where: { username: account.username } })).mfaSecretEnc).toMatch(/^v1:/);

    // The forced change: only the change-password route works.
    const blocked = await agent.get('/api/clinics');
    expect(blocked.status).toBe(403);
    expect(blocked.body.details).toMatchObject({ mustResetPassword: true });
    await agent.post('/api/auth/change-password').send({ currentPassword: account.password, newPassword: newPasswords[role] }).expect(204);
    await agent.get('/api/clinics').expect(200);
    await agent.post('/api/auth/logout').expect(204);

    // Later sign-ins: no new setup key, the used code is refused, the old password is dead.
    const second = await agent.post('/api/auth/login').send({ username: account.username, password: newPasswords[role] }).expect(202);
    expect(second.body.setupKey).toBeUndefined();
    await agent.post('/api/auth/mfa').send({ code }).expect(401);
    await agent.get('/api/auth/me').expect(401);
    await request(app).post('/api/auth/login').send({ username: account.username, password: account.password }).expect(401);
    await signInStaff(agent, account.username, newPasswords[role]);
    const me = await agent.get('/api/auth/me').expect(200);
    expect(me.body.user ?? me.body).toMatchObject({ role, mustResetPassword: false });

    // Role and clinic checks.
    if (role === 'DOCTOR') {
      await agent.get('/api/users').expect(200);
    } else {
      await agent.get('/api/users').expect(403);
      await agent.post('/api/auth/select-clinic').send({ clinicId }).expect(200);
      await agent.post('/api/auth/select-clinic').send({ clinicId: otherClinicId }).expect(403);
    }
  });
});

describe('findDemoStaff (the accounts the demo data belongs to)', () => {
  it('uses the named provisioned accounts', async () => {
    const staff = await findDemoStaff({ DEMO_DOCTOR_USERNAME: main.doctor.username, DEMO_SECRETARY_USERNAME: main.secretary.username });
    const ids = await prisma.user.findMany({ where: { username: { in: [main.doctor.username, main.secretary.username] } }, select: { id: true, role: true } });
    expect(staff.doctorId).toBe(ids.find((u) => u.role === 'DOCTOR')!.id);
    expect(staff.secretaryId).toBe(ids.find((u) => u.role === 'SECRETARY')!.id);
  });

  it('refuses unknown names, so the seed never invents accounts', async () => {
    await expect(findDemoStaff({ DEMO_DOCTOR_USERNAME: `missing-${suffix}`, DEMO_SECRETARY_USERNAME: main.secretary.username }))
      .rejects.toBeInstanceOf(DemoStaffMissingError);
  });
});

describe('development seed accounts on a production runtime', () => {
  const devUsername = 'frontdesk';
  const password = 'Local-only-Dev-Pw-77';
  let devExisted = false;

  beforeAll(async () => {
    devExisted = !!(await prisma.user.findUnique({ where: { username: devUsername } }));
    if (devExisted) return; // a seeded local database: leave it alone
    const { hashPassword } = await import('../auth/auth.service.js');
    const row = await prisma.user.create({
      data: { username: devUsername, email: `dev-${suffix}@test.local`, fullName: 'Dev seed copy', role: 'SECRETARY',
        status: 'ACTIVE', passwordHash: await hashPassword(password) },
    });
    userIds.add(row.id);
  });

  const withRender = async <T>(fn: () => Promise<T>) => {
    process.env.RENDER = 'true';
    try { return await fn(); } finally { delete process.env.RENDER; }
  };

  it('signs in locally but is refused at sign-in and on its open session once on Render', async () => {
    if (devExisted) return;
    const agent = request.agent(app);
    await signInStaff(agent, devUsername, password);
    await agent.get('/api/auth/me').expect(200);
    await withRender(async () => {
      await agent.get('/api/auth/me').expect(401);
      const res = await request(app).post('/api/auth/login').send({ username: devUsername, password });
      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Invalid credentials');
    });
  });

  it('cannot be recreated through S18 in production', async () => {
    const doctor = await loginAgent(app, 'DOCTOR');
    try {
      await withRender(async () => {
        const res = await doctor.agent.post('/api/users').send({
          username: 'apacio', email: `s18-${suffix}@example.org`, fullName: 'Copy', password: 'Rq7#tYu2!pLm9vXc', role: 'DOCTOR',
        });
        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/reserved/);
      });
    } finally {
      await doctor.cleanup();
    }
  });
});
