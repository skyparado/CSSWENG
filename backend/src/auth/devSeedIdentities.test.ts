import { describe, expect, it } from 'vitest';
import { devSeedRefusal, isDevSeedIdentity, isProductionRuntime } from './devSeedIdentities.js';
import { isDevelopmentAccount } from './auth.service.js';

/**
 * The dev seed (prisma/seed.ts) publishes its passwords. These tests pin the
 * two guards around it: the seed refuses any database that is not local, and
 * the server refuses those accounts in production. No database needed.
 */
describe('development seed identities', () => {
  it('matches by username or email, ignoring case and spaces', () => {
    expect(isDevSeedIdentity({ username: 'apacio', email: 'someone@clinic.ph' })).toBe(true);
    expect(isDevSeedIdentity({ username: ' FrontDesk ', email: null })).toBe(true);
    expect(isDevSeedIdentity({ username: 'renamed', email: 'Secretary@Pacio.Clinic.Local' })).toBe(true);
    expect(isDevSeedIdentity({ username: 'demo.doctor', email: 'demo.doctor@clinic.ph' })).toBe(false);
    expect(isDevSeedIdentity({})).toBe(false);
  });

  it('treats NODE_ENV=production or Render as production', () => {
    expect(isProductionRuntime({ NODE_ENV: 'production' })).toBe(true);
    expect(isProductionRuntime({ RENDER: 'true' })).toBe(true);
    expect(isProductionRuntime({ NODE_ENV: 'test' })).toBe(false);
  });

  it('blocks a dev identity only on a production runtime', () => {
    const saved = { NODE_ENV: process.env.NODE_ENV, RENDER: process.env.RENDER };
    try {
      process.env.NODE_ENV = 'test';
      delete process.env.RENDER;
      expect(isDevelopmentAccount({ username: 'apacio', email: 'doctor@pacio.clinic.local' })).toBe(false);
      process.env.RENDER = 'true';
      expect(isDevelopmentAccount({ username: 'apacio', email: 'changed@clinic.ph' })).toBe(true);
      expect(isDevelopmentAccount({ username: 'renamed', email: 'doctor@pacio.clinic.local' })).toBe(true);
      expect(isDevelopmentAccount({ username: 'demo.doctor', email: 'demo.doctor@clinic.ph' })).toBe(false);
    } finally {
      process.env.NODE_ENV = saved.NODE_ENV;
      if (saved.RENDER === undefined) delete process.env.RENDER;
      else process.env.RENDER = saved.RENDER;
    }
  });
});

describe('dev seed database guard', () => {
  const local = (url: string) => devSeedRefusal({ NODE_ENV: 'development', DATABASE_URL: url });

  it('allows this computer, docker compose services and CI', () => {
    expect(local('postgresql://clinic:clinic@localhost:5432/clinic?schema=public')).toBeNull();
    expect(local('postgresql://clinic:clinic@127.0.0.1:5432/clinic')).toBeNull();
    expect(local('postgresql://clinic:clinic@[::1]:5432/clinic')).toBeNull();
    expect(local('postgresql://clinic:clinic@postgres:5432/clinic')).toBeNull();
  });

  it('refuses Render, other remote hosts, production and a missing URL', () => {
    expect(local('postgresql://clinic:pw@dpg-abc123-a.oregon-postgres.render.com/clinic')).toMatch(/Render/);
    expect(local('postgresql://clinic:pw@dpg-abc123-a/clinic')).toMatch(/Render/);
    expect(local('postgresql://u:pw@ep-cool-1.us-east-2.aws.neon.tech/db')).toMatch(/remote host/);
    expect(devSeedRefusal({ NODE_ENV: 'production', DATABASE_URL: 'postgresql://u:p@localhost/db' })).toMatch(/production/);
    expect(devSeedRefusal({ RENDER: 'true', DATABASE_URL: 'postgresql://u:p@localhost/db' })).toMatch(/production/);
    expect(devSeedRefusal({ NODE_ENV: 'development' })).toMatch(/missing/);
  });

  it('never repeats the database password in its message', () => {
    const message = local('postgresql://clinic:SuperSecretDbPw@dpg-abc123-a.oregon-postgres.render.com/clinic');
    expect(message).not.toContain('SuperSecretDbPw');
  });
});
