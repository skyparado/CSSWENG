import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * S19 shows who did each thing. Many events store only the account id
 * (refusals, clinic changes, sign-out), which the screen used to print as
 * "not signed in". The list now looks the account up for display, a search
 * for a person finds those entries too, and exports carry the account in a
 * column of its own so the recorded (hashed) values are never altered.
 */
const db = vi.hoisted(() => ({
  auditLog: { findMany: vi.fn(), count: vi.fn() },
  user: { findMany: vi.fn() },
}));
vi.mock('../prisma.js', () => ({ prisma: db }));

const { listAudit, listAuditForExport } = await import('./audit.service.js');
const { toCsv, toPdfHtml } = await import('./audit.export.js');

const entry = (over: Record<string, unknown>) => ({
  id: 'e', userId: null, userEmail: null, userRole: null, action: 'ACCESS_REFUSED', resourceType: null,
  resourceId: null, method: 'GET', path: '/api/users', statusCode: 403, ipAddress: '203.0.113.7', userAgent: 'ua',
  metadata: null, createdAt: new Date('2026-12-02T08:28:00Z'), previousHash: 'p', entryHash: 'h', ...over,
});

const rows = [
  entry({ id: 'refused', userId: 'sec1', userRole: 'SECRETARY' }),
  entry({ id: 'signed-in', userId: 'sec1', userEmail: 'recorded@clinic.test', action: 'LOGIN_SUCCESS' }),
  entry({ id: 'anonymous', statusCode: 401 }),
];

beforeEach(() => {
  vi.resetAllMocks();
  db.auditLog.findMany.mockResolvedValue(rows);
  db.auditLog.count.mockResolvedValue(rows.length);
  db.user.findMany.mockImplementation(async (args: { where: { id?: unknown } }) =>
    args.where.id ? [{ id: 'sec1', username: 'frontdesk.demo', email: 'frontdesk@clinic.test' }] : [{ id: 'sec1' }]);
});

describe('audit list shows the account behind an id-only entry', () => {
  it('adds the account where no email was recorded, and nowhere else', async () => {
    const { items } = await listAudit({ page: 1, pageSize: 50 });
    expect(items.find((i) => i.id === 'refused')?.account).toEqual({ username: 'frontdesk.demo', email: 'frontdesk@clinic.test' });
    // Recorded email stays the one shown; truly anonymous entries stay anonymous.
    expect(items.find((i) => i.id === 'signed-in')?.userEmail).toBe('recorded@clinic.test');
    expect(items.find((i) => i.id === 'anonymous')?.account).toBeNull();
    // One lookup, only for the ids that need it.
    expect(db.user.findMany).toHaveBeenCalledTimes(1);
    expect(db.user.findMany.mock.calls[0]![0]).toMatchObject({ where: { id: { in: ['sec1'] } } });
  });

  it('a search for a person also matches entries that stored only their id', async () => {
    await listAudit({ page: 1, pageSize: 50, q: 'frontdesk' });
    const where = db.auditLog.findMany.mock.calls[0]![0].where;
    expect(where.OR).toContainEqual({ userId: { in: ['sec1'] } });
    expect(where.OR).toContainEqual({ userEmail: { contains: 'frontdesk', mode: 'insensitive' } });
  });
});

describe('exports keep the recorded values and add the account beside them', () => {
  it('CSV has an Account column; the recorded User column is untouched', async () => {
    const { rows: exported } = await listAuditForExport({ page: 1, pageSize: 50 });
    const csv = toCsv(exported);
    const [header, refused] = csv.replace(/^﻿/, '').split('\r\n');
    expect(header).toContain('"User","Account (looked up)","Role"');
    expect(refused).toContain('"","frontdesk@clinic.test","SECRETARY"');
  });

  it('PDF shows the account in the User column when nothing was recorded', async () => {
    const { rows: exported } = await listAuditForExport({ page: 1, pageSize: 50 });
    const html = toPdfHtml(exported, { generatedAt: new Date(), generatedBy: 'doc', total: 3, truncated: false, filterSummary: 'all' });
    expect(html).toContain('frontdesk@clinic.test');
    expect(html).toContain('recorded@clinic.test');
  });
});
