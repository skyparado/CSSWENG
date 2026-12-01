import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../app.js';
import { prisma } from '../prisma.js';
import { hashPassword } from '../auth/auth.service.js';
import { authenticatorCode } from '../auth/totp.js';
import { decrypt } from '../lib/fieldCrypto.js';
import { loginAgent, signInStaff } from '../test-utils/authAgent.js';

/**
 * Doctor-initiated authenticator reset (S18). Clears the enrolled key so a new
 * person or phone can enroll, sets a temporary password, ends the old holder's
 * sessions, and is audited. A Secretary may not do it, and neither may a
 * Doctor on her own account.
 */
describe('POST /api/users/:id/reset-authenticator', () => {
  const app = createApp();
  let doctor: Awaited<ReturnType<typeof loginAgent>>;
  let secretary: Awaited<ReturnType<typeof loginAgent>>;

  beforeAll(async () => {
    doctor = await loginAgent(app, 'DOCTOR');
    secretary = await loginAgent(app, 'SECRETARY');
  });
  afterAll(async () => {
    await doctor.cleanup();
    await secretary.cleanup();
  });

  /** An enrolled, signed-in staff account to reset. */
  async function enrolledTarget() {
    const username = 'mfa-reset-' + randomUUID();
    const password = randomUUID() + 'Xy1!';
    const user = await prisma.user.create({
      data: { username, email: username + '@test.local', fullName: 'Reset fixture', role: 'SECRETARY',
        status: 'ACTIVE', passwordHash: await hashPassword(password) },
    });
    const agent = request.agent(app);
    await signInStaff(agent, username, password);
    const enrolled = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    return { user, username, password, agent, oldKey: decrypt(enrolled.mfaSecretEnc!), oldStep: enrolled.mfaLastStep! };
  }

  const newPassword = () => 'Temp-' + randomUUID().slice(0, 8) + 'Aa1';

  it('refuses a Secretary', async () => {
    const t = await enrolledTarget();
    try {
      await secretary.agent.post(`/api/users/${t.user.id}/reset-authenticator`)
        .send({ doctorPassword: secretary.password, password: newPassword() }).expect(403);
      expect((await prisma.user.findUniqueOrThrow({ where: { id: t.user.id } })).mfaSecretEnc).not.toBeNull();
    } finally { await prisma.user.delete({ where: { id: t.user.id } }); }
  });

  it('refuses a wrong doctor password and changes nothing', async () => {
    const t = await enrolledTarget();
    try {
      await doctor.agent.post(`/api/users/${t.user.id}/reset-authenticator`)
        .send({ doctorPassword: 'not-my-password', password: newPassword() }).expect(403);
      const row = await prisma.user.findUniqueOrThrow({ where: { id: t.user.id } });
      expect(row.mfaSecretEnc).not.toBeNull();
      expect(row.mustResetPassword).toBe(false);
      await t.agent.get('/api/auth/me').expect(200);
    } finally { await prisma.user.delete({ where: { id: t.user.id } }); }
  });

  it("refuses the doctor's own account", async () => {
    await doctor.agent.post(`/api/users/${doctor.userId}/reset-authenticator`)
      .send({ doctorPassword: doctor.password, password: newPassword() }).expect(400);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: doctor.userId } })).mfaSecretEnc).not.toBeNull();
  });

  it('clears the key, ends sessions, audits, and lets a new authenticator enroll', async () => {
    const t = await enrolledTarget();
    const temp = newPassword();
    try {
      await doctor.agent.post(`/api/users/${t.user.id}/reset-authenticator`)
        .send({ doctorPassword: doctor.password, password: temp }).expect(200);

      const row = await prisma.user.findUniqueOrThrow({ where: { id: t.user.id } });
      expect(row).toMatchObject({ mfaSecretEnc: null, mfaLastStep: null, mustResetPassword: true, status: 'ACTIVE' });

      // The old holder's session is gone.
      await t.agent.get('/api/auth/me').expect(401);

      // The old password no longer works.
      await request.agent(app).post('/api/auth/login').send({ username: t.username, password: t.password }).expect(401);

      // Audited: who, whom. Never a password or key.
      const audit = await prisma.auditLog.findFirst({
        where: { action: 'MFA_RESET', resourceId: t.user.id }, orderBy: { createdAt: 'desc' },
      });
      expect(audit?.userId).toBe(doctor.userId);
      expect(JSON.stringify(audit?.metadata)).not.toContain(temp);

      // A new person signs in with the temporary password and gets a fresh key.
      const next = request.agent(app);
      const challenge = await next.post('/api/auth/login').send({ username: t.username, password: temp }).expect(202);
      expect(challenge.body.setupKey).toMatch(/^[A-Z2-7]{32}$/);
      expect(challenge.body.setupKey).not.toBe(t.oldKey);

      // A code from the old authenticator is refused.
      await next.post('/api/auth/mfa').send({ code: authenticatorCode(t.oldKey, t.oldStep + 1) }).expect(401);

      // The new authenticator enrolls.
      const fresh = request.agent(app);
      await signInStaff(fresh, t.username, temp);
      const enrolled = await prisma.user.findUniqueOrThrow({ where: { id: t.user.id } });
      expect(decrypt(enrolled.mfaSecretEnc!)).not.toBe(t.oldKey);
    } finally { await prisma.user.delete({ where: { id: t.user.id } }); }
  });
});
