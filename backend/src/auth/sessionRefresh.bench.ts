import { bench, describe, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';

/**
 * Cost of refusing the development seed identities on every authenticated
 * request. Run it with:
 *
 *   npm run bench --workspace backend
 *
 * The database is replaced by an already-resolved stub, so the numbers are the
 * CPU cost of the middleware itself. The check adds no query: it reads the
 * username and email from the user row the middleware already loads to
 * confirm status and role (devSeedBlocking.test.ts asserts that). A real
 * request pays one database round trip (about a millisecond) on top of these.
 *
 * Compare:
 *  - "production" (RENDER=true): the full check runs on every request.
 *  - "local": isProductionRuntime() is false, so the identity match is skipped
 *    (it still reads process.env, which is most of the check's cost).
 *  - "no check (baseline)": a property read, the floor for any check at all.
 *
 * Measured 2026-11-30, Node 26.13, Ryzen 5 5500U: the check alone about
 * 0.74 µs (production) / 0.68 µs (local); the whole middleware about 1.16 µs /
 * 1.08 µs per request, before its single database round trip.
 */
const user = { id: 'u1', email: 'ana.santos@clinic.ph', username: 'ana.santos', status: 'ACTIVE', role: 'DOCTOR', mustResetPassword: false };
vi.mock('../prisma.js', () => ({ prisma: { user: { findUnique: async () => user } } }));

const { refreshSessionUser } = await import('./sessionRefresh.js');
const { isDevelopmentAccount } = await import('./auth.service.js');

const req = {
  originalUrl: '/api/patients',
  session: { user: { userId: 'u1', role: 'DOCTOR', mfaVerified: true }, destroy: () => undefined },
} as unknown as Request;
const res = {} as Response;
const next = (() => undefined) as NextFunction;

const production = { setup: () => { process.env.RENDER = 'true'; }, teardown: () => { delete process.env.RENDER; } };
const local = { setup: () => { delete process.env.RENDER; process.env.NODE_ENV = 'test'; } };

describe('identity check alone', () => {
  bench('isDevelopmentAccount, production', () => { isDevelopmentAccount(user); }, production);
  bench('isDevelopmentAccount, local', () => { isDevelopmentAccount(user); }, local);
  bench('no check (baseline)', () => { void user.username; }, local);
});

describe('refreshSessionUser per request', () => {
  bench('production (identity check runs)', async () => { await refreshSessionUser(req, res, next); }, production);
  bench('local (identity check skipped)', async () => { await refreshSessionUser(req, res, next); }, local);
});
