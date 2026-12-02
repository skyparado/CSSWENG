import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const writeAudit = vi.fn(async (_entry: unknown) => undefined);
vi.mock('../audit/audit.service.js', () => ({ writeAudit: (entry: unknown) => writeAudit(entry) }));

const { rejectCrossSiteRequests } = await import('./csrf.js');
const { errorHandler } = await import('../http.js');
const { env } = await import('../env.js');

/** Just the guard in front of a route that records whether it ran. */
function app() {
  const ran = vi.fn();
  const server = express();
  server.use('/api', rejectCrossSiteRequests);
  server.all('/api/*', (_req, res) => { ran(); res.status(204).end(); });
  server.use(errorHandler);
  return { server, ran };
}

describe('CSRF guard (cross-site request refusal)', () => {
  beforeEach(() => writeAudit.mockClear());

  it('refuses a cross-site form POST and never reaches the route', async () => {
    const { server, ran } = app();
    await request(server).post('/api/users/u1/revoke')
      .set('Origin', 'https://evil.example').set('Sec-Fetch-Site', 'cross-site').expect(403);
    expect(ran).not.toHaveBeenCalled();
    expect(writeAudit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'ACCESS_REFUSED', statusCode: 403, metadata: expect.objectContaining({ reason: 'cross_site' }) }));
  });

  it('refuses a foreign Origin from a browser without Sec-Fetch-Site (older Safari)', async () => {
    const { server, ran } = app();
    await request(server).post('/api/auth/logout').set('Origin', 'https://evil.example').expect(403);
    await request(server).delete('/api/patients/p1').set('Origin', 'null').expect(403);
    expect(ran).not.toHaveBeenCalled();
  });

  it('refuses a cross-site request with no Origin header', async () => {
    const { server } = app();
    await request(server).patch('/api/users/u1').set('Sec-Fetch-Site', 'cross-site').expect(403);
  });

  it('allows the app\'s own pages', async () => {
    const { server, ran } = app();
    await request(server).post('/api/auth/login').set('Sec-Fetch-Site', 'same-origin').expect(204);
    // Same-origin without Sec-Fetch-Site: Origin equals the site's own address.
    await request(server).post('/api/auth/login').set('Host', 'clinic.example').set('Origin', 'http://clinic.example').expect(204);
    // The configured frontend origin (Vite dev server on another port).
    await request(server).post('/api/auth/login').set('Origin', env.CORS_ORIGIN).set('Sec-Fetch-Site', 'same-site').expect(204);
    expect(ran).toHaveBeenCalledTimes(3);
    expect(writeAudit).not.toHaveBeenCalled();
  });

  it('allows non-browser clients, reads, and provider webhooks', async () => {
    const { server, ran } = app();
    await request(server).post('/api/auth/login').expect(204); // curl / server-to-server
    await request(server).get('/api/patients').set('Origin', 'https://evil.example').set('Sec-Fetch-Site', 'cross-site').expect(204);
    await request(server).post('/api/webhooks/sms/twilio').set('Origin', 'https://evil.example').set('Sec-Fetch-Site', 'cross-site').expect(204);
    expect(ran).toHaveBeenCalledTimes(3);
  });
});
