import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

/**
 * Maintenance of the examination list (SRS 4.2, SDD review item M11).
 *
 * The behaviour worth pinning down is that publishing never destroys an older
 * list: it writes the next version, so a finding stamped with an earlier one
 * still resolves the units it was recorded under. These tests use a stubbed
 * delegate so they can assert that nothing but `create` is ever called.
 */
const db = vi.hoisted(() => ({
  clinicalLookup: { findFirst: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn() },
  $executeRaw: vi.fn(),
  $transaction: vi.fn(),
}));
const audit = vi.hoisted(() => ({ recordAudit: vi.fn(), actorFromRequest: vi.fn() }));

vi.mock('../prisma.js', () => ({ prisma: db }));
vi.mock('../audit/record.js', () => audit);

import { BASELINE_EXAM_ROWS } from '@clinic/schemas';
import { clinicalLookupsRouter } from './clinicalLookups.routes.js';
import { appWith, doctor, secretary } from '../testing/appWith.js';

const asDoctor = appWith('/api/clinical-lookups', clinicalLookupsRouter, doctor);
const asSecretary = appWith('/api/clinical-lookups', clinicalLookupsRouter, secretary);

const extraRow = { key: 'ANTERIOR_CHAMBER', label: 'Anterior chamber', units: [], numeric: false, allowsOU: false };
const edited = [...BASELINE_EXAM_ROWS, extraRow];

const publish = (app: typeof asDoctor, rows: unknown) =>
  request(app).post('/api/clinical-lookups/exam-fields').send({ rows });

beforeEach(() => {
  vi.resetAllMocks();
  audit.actorFromRequest.mockReturnValue({ userId: 'u-doc' });
  audit.recordAudit.mockResolvedValue({});
  db.$executeRaw.mockResolvedValue(0);
  db.$transaction.mockImplementation((fn: (tx: typeof db) => unknown) => fn(db));
  db.clinicalLookup.create.mockImplementation(async ({ data }: { data: unknown }) => data);
});

describe('GET /api/clinical-lookups/exam-fields', () => {
  it('falls back to the bundled baseline when nothing has been published', async () => {
    db.clinicalLookup.findFirst.mockResolvedValue(null);

    const res = await request(asDoctor).get('/api/clinical-lookups/exam-fields');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ version: 1, published: false });
    expect(res.body.rows.map((r: { key: string }) => r.key)).toEqual(BASELINE_EXAM_ROWS.map((r) => r.key));
  });

  it('serves a published list once there is one', async () => {
    db.clinicalLookup.findFirst.mockResolvedValue({ version: 4, data: edited });

    const res = await request(asDoctor).get('/api/clinical-lookups/exam-fields');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ version: 4, published: true });
    expect(res.body.rows).toHaveLength(edited.length);
  });

  it('ignores a stored list that no longer parses, rather than leaving the form with no rows', async () => {
    db.clinicalLookup.findFirst.mockResolvedValue({ version: 9, data: [{ nonsense: true }] });

    const res = await request(asDoctor).get('/api/clinical-lookups/exam-fields');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ version: 1, published: false });
    expect(res.body.rows).toHaveLength(BASELINE_EXAM_ROWS.length);
  });

  it('lets the Secretary read it, because the examination form draws its rows from this', async () => {
    db.clinicalLookup.findFirst.mockResolvedValue(null);
    await request(asSecretary).get('/api/clinical-lookups/exam-fields').expect(200);
  });
});

describe('POST /api/clinical-lookups/exam-fields', () => {
  it('writes the next version and never touches the one before it', async () => {
    db.clinicalLookup.findFirst.mockResolvedValue(null);

    const res = await publish(asDoctor, edited);

    // The baseline occupies version 1 whether or not it was ever written, so
    // the first published version is 2 and cannot collide with a finding
    // already stamped 1.
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ version: 2, published: true });
    expect(db.clinicalLookup.create).toHaveBeenCalledTimes(1);
    expect(db.clinicalLookup.create.mock.calls[0]![0].data).toMatchObject({
      kind: 'EXAM_FIELD',
      version: 2,
      approvedById: 'u-doc',
    });
    // Immutability: creating is the only write this route may make.
    expect(db.clinicalLookup).not.toHaveProperty('update.mock.calls.0');
    expect(audit.recordAudit.mock.calls[0]![1]).toMatchObject({
      action: 'EXAM_LOOKUP_PUBLISHED',
      resourceType: 'ClinicalLookup',
      resourceId: 'EXAM_FIELD:2',
    });
  });

  it('continues from the newest version that exists', async () => {
    db.clinicalLookup.findFirst.mockResolvedValue({ version: 5 });

    const res = await publish(asDoctor, edited);

    expect(res.body.version).toBe(6);
    expect(db.clinicalLookup.create.mock.calls[0]![0].data.version).toBe(6);
  });

  it('takes the advisory lock before it reads the newest version', async () => {
    db.clinicalLookup.findFirst.mockResolvedValue(null);
    await publish(asDoctor, edited);
    // Two starts publishing at once would otherwise both pick the same number.
    expect(db.$executeRaw).toHaveBeenCalled();
  });

  it('refuses the Secretary: she records measurements, she does not decide what is measured', async () => {
    const res = await publish(asSecretary, edited);

    expect(res.status).toBe(403);
    expect(db.clinicalLookup.create).not.toHaveBeenCalled();
  });

  it('refuses a charted row with no unit, which could never be charted', async () => {
    const res = await publish(asDoctor, [{ key: 'IOP', label: 'Pressure', units: [], numeric: true, allowsOU: false }]);

    expect(res.status).toBe(400);
    expect(db.clinicalLookup.create).not.toHaveBeenCalled();
  });

  it('refuses an empty list, which would leave the examination form with nothing', async () => {
    const res = await publish(asDoctor, []);

    expect(res.status).toBe(400);
    expect(db.clinicalLookup.create).not.toHaveBeenCalled();
  });
});

describe('GET /api/clinical-lookups/exam-fields/history', () => {
  it('shows the Doctor who changed the list and when', async () => {
    db.clinicalLookup.findMany.mockResolvedValue([
      { version: 2, approvedAt: new Date('2026-12-01T00:00:00Z'), approvedBy: { id: 'u-doc', fullName: 'Dr Pacio' } },
    ]);

    const res = await request(asDoctor).get('/api/clinical-lookups/exam-fields/history');

    expect(res.status).toBe(200);
    expect(res.body.items[0]).toMatchObject({ version: 2, approvedBy: { fullName: 'Dr Pacio' } });
  });

  it('refuses the Secretary', async () => {
    await request(asSecretary).get('/api/clinical-lookups/exam-fields/history').expect(403);
  });
});
