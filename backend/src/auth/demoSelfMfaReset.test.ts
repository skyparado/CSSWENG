import { describe, it, expect, afterEach } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../app.js';
import { prisma } from '../prisma.js';
import { env } from '../env.js';
import { hashPassword } from './auth.service.js';
import { authenticatorCode } from './totp.js';
import { decrypt } from '../lib/fieldCrypto.js';
import { signInStaff } from '../test-utils/authAgent.js';
import { drainAuditWrites, waitForAudit } from '../test-utils/waitForAudit.js';

/**
 * DEMO ONLY: "Set up a new authenticator" on the sign-in page
 * (DEMO_SELF_AUTHENTICATOR_RESET). Off by default; when on, a correct password
 * can enroll a new authenticator in place of the old one.
 */
describe('demo self-service authenticator reset', () => {
  const app = createApp();
  const original = env.DEMO_SELF_AUTHENTICATOR_RESET;
  afterEach(() => { env.DEMO_SELF_AUTHENTICATOR_RESET = original; });

  async function enrolled() {
    const username = 'self-reset-' + randomUUID();
    const password = randomUUID() + 'Xy1!';
    const user = await prisma.user.create({
      data: { username, email: username + '@test.local', fullName: 'Self reset fixture', role: 'SECRETARY',
        status: 'ACTIVE', passwordHash: await hashPassword(password) },
    });
    const oldAgent = request.agent(app);
    await signInStaff(oldAgent, username, password);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    return { user, username, password, oldAgent, oldKey: decrypt(row.mfaSecretEnc!), oldStep: row.mfaLastStep! };
  }

  it('is off by default: no offer at sign-in and the route is not found', async () => {
    env.DEMO_SELF_AUTHENTICATOR_RESET = false;
    const t = await enrolled();
    try {
      const agent = request.agent(app);
      const challenge = await agent.post('/api/auth/login').send({ username: t.username, password: t.password }).expect(202);
      expect(challenge.body.canResetAuthenticator).toBeUndefined();
      await agent.post('/api/auth/mfa/reset').expect(404);
    } finally { await prisma.user.delete({ where: { id: t.user.id } }); }
  });

  it('needs a correct password first', async () => {
    env.DEMO_SELF_AUTHENTICATOR_RESET = true;
    await request.agent(app).post('/api/auth/mfa/reset').expect(401);
  });

  it('when on, replaces the authenticator only after a code from the new one', async () => {
    env.DEMO_SELF_AUTHENTICATOR_RESET = true;
    const t = await enrolled();
    try {
      const agent = request.agent(app);
      const challenge = await agent.post('/api/auth/login').send({ username: t.username, password: t.password }).expect(202);
      expect(challenge.body.canResetAuthenticator).toBe(true);

      const reset = await agent.post('/api/auth/mfa/reset').expect(200);
      const newKey: string = reset.body.setupKey;
      expect(newKey).toMatch(/^[A-Z2-7]{32}$/);
      expect(newKey).not.toBe(t.oldKey);

      // Nothing changed yet: the old authenticator and session still work.
      expect(decrypt((await prisma.user.findUniqueOrThrow({ where: { id: t.user.id } })).mfaSecretEnc!)).toBe(t.oldKey);
      await t.oldAgent.get('/api/auth/me').expect(200);

      // A code from the old authenticator does not complete the new enrollment.
      await agent.post('/api/auth/mfa').send({ code: authenticatorCode(t.oldKey, t.oldStep + 1) }).expect(401);

      // Starting over after that failure: sign in again and ask again.
      await agent.post('/api/auth/login').send({ username: t.username, password: t.password }).expect(202);
      const again = await agent.post('/api/auth/mfa/reset').expect(200);
      const key: string = again.body.setupKey;
      await agent.post('/api/auth/mfa').send({ code: authenticatorCode(key, Math.floor(Date.now() / 30000)) }).expect(200);

      const row = await prisma.user.findUniqueOrThrow({ where: { id: t.user.id } });
      expect(decrypt(row.mfaSecretEnc!)).toBe(key);

      // The old holder is signed out.
      await t.oldAgent.get('/api/auth/me').expect(401);

      // Audit writes are fire-and-forget, so poll rather than read once: the
      // row is not guaranteed to exist the instant the HTTP call returns.
      const audit = await waitForAudit({ action: 'MFA_RESET', resourceId: t.user.id });
      expect(audit.metadata).toMatchObject({ selfService: true, demoOnly: true });
    } finally {
      // Let any queued write drain before the row it refers to disappears.
      await drainAuditWrites();
      await prisma.user.delete({ where: { id: t.user.id } });
    }
  });
});
