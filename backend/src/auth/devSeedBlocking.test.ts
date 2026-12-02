import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import { loginSchema, userCreateSchema, usernameSchema } from '@clinic/schemas';

/**
 * The development seed identities are refused on every authenticated request
 * in production (sessionRefresh.ts). This pins down three things without a
 * database:
 *
 *  1. Cost: the check adds no query. The middleware already loads the user once
 *     per request to confirm status and role; the identity check reads the
 *     username and email from that same row. Any other Prisma access fails here.
 *  2. Matching: exact identities only, after trimming and lowercasing. Case or
 *     whitespace cannot get a seed account past it, and similar but different
 *     legitimate usernames are never blocked.
 *  3. Nothing else changes: the forced password change, MFA and role checks
 *     behave as before.
 *
 * The timing budget is generous on purpose; the real numbers come from
 * `npm run bench --workspace backend` (sessionRefresh.bench.ts).
 */
const findUnique = vi.fn();
const otherAccess = vi.fn();
vi.mock('../prisma.js', () => ({
  prisma: new Proxy(
    { user: new Proxy({}, { get: (_t, key) => (key === 'findUnique' ? findUnique : otherAccess(`user.${String(key)}`)) }) },
    { get: (target, key) => (key === 'user' ? target.user : otherAccess(String(key))) },
  ),
}));

const { refreshSessionUser } = await import('./sessionRefresh.js');
const { bindAuthenticator, bindPassword } = await import('./totp.js');
const { isDevSeedIdentity } = await import('./devSeedIdentities.js');
const { isDevelopmentAccount } = await import('./auth.service.js');

type Row = {
  id: string; email: string; username: string; status: string; role: string; mustResetPassword: boolean;
  /** Encrypted authenticator key. The middleware ties the session to it. */
  mfaSecretEnc: string | null;
  /** The session is also tied to the password hash it signed in with. */
  passwordHash: string;
};
const row = (over: Partial<Row> = {}): Row => ({
  id: 'u1', email: 'ana@clinic.ph', username: 'ana', status: 'ACTIVE', role: 'DOCTOR', mustResetPassword: false,
  mfaSecretEnc: 'enc-ana', passwordHash: 'hash-ana', ...over,
});

async function request(user: Row | null, path = '/api/patients', session: Record<string, unknown> = {}) {
  findUnique.mockResolvedValueOnce(user);
  const destroy = vi.fn((cb: () => void) => cb());
  const req = {
    originalUrl: path,
    session: {
      user: {
        userId: 'u1', role: 'DOCTOR', mfaVerified: true,
        // A real session carries the binding of the authenticator enrolled now.
        // Without it the middleware refuses the request before it ever reaches
        // the identity check this file is about.
        mfaBinding: user?.mfaSecretEnc ? bindAuthenticator(user.mfaSecretEnc) : undefined,
        ...session,
      },
      destroy,
    },
  } as unknown as Request;
  let error: unknown = 'next not called';
  await refreshSessionUser(req, {} as Response, ((e?: unknown) => { error = e; }) as NextFunction);
  return { error: error as { status?: number; details?: unknown } | undefined, destroyed: destroy.mock.calls.length > 0 };
}

const saved = { NODE_ENV: process.env.NODE_ENV, RENDER: process.env.RENDER };
beforeEach(() => {
  findUnique.mockReset();
  otherAccess.mockReset();
  process.env.RENDER = 'true';
});
afterEach(() => {
  process.env.NODE_ENV = saved.NODE_ENV;
  if (saved.RENDER === undefined) delete process.env.RENDER;
  else process.env.RENDER = saved.RENDER;
});

describe('refreshSessionUser: development seed accounts in production', () => {
  it('uses exactly one query per request, the one it already made, whether or not the user is blocked', async () => {
    await request(row());
    await request(row({ username: 'apacio' }));
    await request(row({ email: 'secretary@pacio.clinic.local' }));
    expect(findUnique).toHaveBeenCalledTimes(3);
    expect(otherAccess).not.toHaveBeenCalled();
    expect(findUnique.mock.calls[0]?.[0]).toEqual({
      where: { id: 'u1' },
      select: {
        id: true, email: true, username: true, status: true, role: true, mustResetPassword: true,
        mfaSecretEnc: true, passwordHash: true,
      },
    });
  });

  it.each([
    ['username', { username: 'apacio' }],
    ['username', { username: 'frontdesk', role: 'SECRETARY' }],
    ['username', { username: 'mreyes' }],
    ['email', { email: 'doctor@pacio.clinic.local' }],
    ['email, renamed username', { username: 'renamed', email: 'applicant@pacio.clinic.local' }],
    ['email stored in capitals', { email: 'Doctor@Pacio.Clinic.Local' }],
    ['username stored with spaces', { username: '  APACIO ' }],
  ])('ends the session of a seed account matched by %s', async (_label, over) => {
    const { error, destroyed } = await request(row(over as Partial<Row>), '/api/patients', { role: (over as Partial<Row>).role ?? 'DOCTOR' });
    expect(error?.status).toBe(401);
    expect(destroyed).toBe(true);
  });

  it('lets the same identities through on a local development runtime', async () => {
    delete process.env.RENDER;
    process.env.NODE_ENV = 'development';
    const { error, destroyed } = await request(row({ username: 'apacio', email: 'doctor@pacio.clinic.local' }));
    expect(error).toBeUndefined();
    expect(destroyed).toBe(false);
  });

  it.each(['apacio2', 'dr.apacio', 'apacio.demo', 'xapacio', 'frontdesk.demo', 'frontdesk-2', 'mreyes.md', 'm.reyes', 'reyes'])(
    'does not block the legitimate username %s',
    async (username) => {
      const { error, destroyed } = await request(row({ username, email: `${username}@clinic.ph` }));
      expect(error).toBeUndefined();
      expect(destroyed).toBe(false);
    },
  );

  it('keeps the existing checks: MFA, status, role and the forced password change', async () => {
    expect((await request(row(), '/api/patients', { mfaVerified: false })).error?.status).toBe(401);
    expect((await request(row({ status: 'REVOKED' }))).error?.status).toBe(401);
    expect((await request(row({ role: 'SECRETARY' }))).error?.status).toBe(401);
    expect((await request(null)).error?.status).toBe(401);
    const reset = await request(row({ mustResetPassword: true }));
    expect(reset.error).toMatchObject({ status: 403, details: { mustResetPassword: true } });
    expect(reset.destroyed).toBe(false);
    expect((await request(row({ mustResetPassword: true }), '/api/auth/change-password')).error).toBeUndefined();
  });

  it('ends the session when the enrolled authenticator is not the one it signed in with', async () => {
    // A doctor's authenticator reset clears the key and a self-service reset
    // replaces it. Either way every session the old holder had must end on its
    // next request, because the session is tied to the key it verified with.
    const stale = await request(row(), '/api/patients', { mfaBinding: 'not-the-enrolled-key' });
    expect(stale.error?.status).toBe(401);
    expect(stale.destroyed).toBe(true);

    const cleared = await request(row({ mfaSecretEnc: null }));
    expect(cleared.error?.status).toBe(401);
    expect(cleared.destroyed).toBe(true);

    const rotated = await request(row({ mfaSecretEnc: 'enc-rotated' }), '/api/patients', {
      mfaBinding: bindAuthenticator('enc-ana'),
    });
    expect(rotated.error?.status).toBe(401);
    expect(rotated.destroyed).toBe(true);
  });

  it('ends the session when the password changed since it signed in (own change or doctor reset)', async () => {
    const current = await request(row(), '/api/patients', { passwordBinding: bindPassword('hash-ana') });
    expect(current.error).toBeUndefined();
    expect(current.destroyed).toBe(false);

    const changed = await request(row({ passwordHash: 'hash-new' }), '/api/patients', { passwordBinding: bindPassword('hash-ana') });
    expect(changed.error?.status).toBe(401);
    expect(changed.destroyed).toBe(true);

    // Sessions from before the binding existed carry none; they still end on the idle timeout.
    const legacy = await request(row({ passwordHash: 'hash-new' }));
    expect(legacy.error).toBeUndefined();
  });

  it('stays cheap: 50,000 checks well under a second (a regression guard, not the measurement)', () => {
    const users = [row(), row({ username: 'apacio' }), row({ username: 'frontdesk.demo', email: 'Front.Desk@Clinic.ph ' })];
    const start = performance.now();
    for (let i = 0; i < 50_000; i++) isDevelopmentAccount(users[i % 3]!);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe('normalization from sign-up to sign-in to the block', () => {
  it('usernames are trimmed and lowercased everywhere they enter', () => {
    expect(usernameSchema.parse('  ApAcIo ')).toBe('apacio');
    expect(loginSchema.parse({ username: '\tFRONTDESK\n', password: 'x' }).username).toBe('frontdesk');
    expect(isDevSeedIdentity({ username: '\tFRONTDESK\n' })).toBe(true);
  });

  it('S18 account emails are trimmed and lowercased, so case cannot create a second account', () => {
    const parsed = userCreateSchema.parse({
      username: ' Ana.Santos ', email: '  Ana.Santos@Clinic.PH ', fullName: 'Ana Santos', password: 'Rq7#tYu2!pLm9vXc', role: 'SECRETARY',
    });
    expect(parsed).toMatchObject({ username: 'ana.santos', email: 'ana.santos@clinic.ph' });
  });

  it('a seed identity cannot be typed past the S18 or sign-in normalization', () => {
    for (const username of ['APACIO', ' apacio', 'apacio ', 'Mreyes']) {
      expect(isDevSeedIdentity({ username: usernameSchema.parse(username) })).toBe(true);
    }
    const email = userCreateSchema.shape.email.parse(' SECRETARY@pacio.clinic.local ');
    expect(isDevSeedIdentity({ email })).toBe(true);
  });

  it('matches whole identities only, never by prefix, suffix or substring', () => {
    for (const username of ['apacio2', 'apacio.md', 'not-apacio', 'frontdesks', 'mreyes1']) {
      expect(isDevSeedIdentity({ username })).toBe(false);
    }
    for (const email of ['doctor@pacio.clinic.local.ph', 'doctor@pacio.clinic', 'xdoctor@pacio.clinic.local', 'doctor+1@pacio.clinic.local']) {
      expect(isDevSeedIdentity({ email })).toBe(false);
    }
  });

  it('usernames that only look like a seed identity cannot be created at all', () => {
    // Full-width letters and a zero-width space: refused by the username rules
    // before any lookup, so they can neither impersonate nor be blocked by mistake.
    expect(usernameSchema.safeParse('ａｐａｃｉｏ').success).toBe(false);
    expect(usernameSchema.safeParse('apa​cio').success).toBe(false);
  });
});
