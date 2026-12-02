import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const db = vi.hoisted(() => ({
  patient: { findUnique: vi.fn() },
  medication: { findMany: vi.fn() },
  allergy: { findMany: vi.fn() },
  clinic: { findUnique: vi.fn() },
}));
const audit = vi.hoisted(() => ({ writeAudit: vi.fn() }));
const pdf = vi.hoisted(() => ({ renderHtmlToPdf: vi.fn() }));
vi.mock('../prisma.js', () => ({ prisma: db }));
vi.mock('../audit/audit.service.js', () => audit);
vi.mock('../documents/pdf.service.js', () => pdf);
vi.mock('../lib/fieldCrypto.js', () => ({ decrypt: (s: string) => s.replace(/^enc:/, '') }));

import { medicationCardRouter } from './medicationCard.routes.js';
import { renderMedicationCardHtml } from '../documents/medicationCardTemplate.js';
import { appWith, doctor, secretary } from '../testing/appWith.js';

const app = appWith('/api/medications/card', medicationCardRouter, doctor);

const patient = {
  id: 'p1',
  patientSeq: 231,
  registeredClinicId: 'c1',
  firstName: 'enc:Juan',
  middleName: null,
  lastName: 'enc:Dela Cruz',
  dateOfBirth: 'enc:1958-03-14',
  voidedAt: null,
};
const timolol = {
  medicationName: 'Timolol',
  strength: '0.5%',
  dose: '1 drop',
  frequency: 'Twice a day',
  route: 'Both eyes',
  instructions: 'Morning and night',
  startDate: new Date('2026-10-01T00:00:00Z'),
  status: 'ACTIVE',
};

beforeEach(() => {
  vi.resetAllMocks();
  db.patient.findUnique.mockResolvedValue(patient);
  db.medication.findMany.mockResolvedValue([timolol]);
  db.allergy.findMany.mockResolvedValue([{ allergenName: 'Penicillin', reaction: 'Rash', severity: 'SEVERE' }]);
  db.clinic.findUnique.mockResolvedValue({ id: 'c1', name: 'UERM', address: 'Aurora Blvd', phone: '0917' });
  pdf.renderHtmlToPdf.mockResolvedValue(Buffer.from('%PDF-card'));
  audit.writeAudit.mockResolvedValue({});
});

describe('GET /api/medications/card', () => {
  it('is Doctor only', async () => {
    const res = await request(appWith('/api/medications/card', medicationCardRouter, secretary)).get(
      '/api/medications/card?patientId=p1',
    );
    expect(res.status).toBe(403);
    expect(pdf.renderHtmlToPdf).not.toHaveBeenCalled();
  });

  it('requires a session', async () => {
    const res = await request(appWith('/api/medications/card', medicationCardRouter)).get(
      '/api/medications/card?patientId=p1',
    );
    expect(res.status).toBe(401);
  });

  it('404s for an unknown or voided patient', async () => {
    db.patient.findUnique.mockResolvedValueOnce(null);
    expect((await request(app).get('/api/medications/card?patientId=p1')).status).toBe(404);
    db.patient.findUnique.mockResolvedValueOnce({ ...patient, voidedAt: new Date() });
    expect((await request(app).get('/api/medications/card?patientId=p1')).status).toBe(404);
  });

  it('returns the card as a PDF built from current medicines and allergies only', async () => {
    const res = await request(app).get('/api/medications/card?patientId=p1');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect(res.headers['content-disposition']).toContain('medication-card-P-00231.pdf');

    expect(db.medication.findMany.mock.calls[0][0].where).toEqual({
      patientId: 'p1',
      isCurrent: true,
      status: { in: ['ACTIVE', 'ON_HOLD'] },
    });
    expect(db.allergy.findMany.mock.calls[0][0].where).toEqual({ patientId: 'p1', voidedAt: null });

    const html = pdf.renderHtmlToPdf.mock.calls[0][0] as string;
    expect(html).toContain('Juan Dela Cruz');
    expect(html).toContain('P-00231');
    expect(html).toContain('Timolol');
    expect(html).toContain('Penicillin');
    expect(html).toContain('UERM');
  });

  it('uses the active clinic for the letterhead', async () => {
    await request(app).get('/api/medications/card?patientId=p1');
    expect(db.clinic.findUnique).toHaveBeenCalledWith({ where: { id: 'c1' } });
  });

  it('records the print in the audit log with counts only, no clinical text', async () => {
    await request(app).get('/api/medications/card?patientId=p1');
    const entry = audit.writeAudit.mock.calls.map(([e]) => e).find((e) => e.action === 'MEDICATION_CARD_PRINTED');
    expect(entry).toMatchObject({
      userId: 'u-doc',
      resourceType: 'Patient',
      resourceId: 'p1',
      metadata: { clinicId: 'c1', medicines: 1, allergies: 1 },
    });
    expect(JSON.stringify(entry)).not.toContain('Timolol');
    expect(JSON.stringify(entry)).not.toContain('Penicillin');
  });
});

describe('renderMedicationCardHtml', () => {
  const base = {
    patientName: 'Juan Dela Cruz',
    patientNumber: 'P-00231',
    clinicName: 'UERM',
    printedOn: new Date('2026-12-02T03:00:00Z'),
    medicines: [],
    allergies: [],
  };

  it('says so when nothing is on record', () => {
    const html = renderMedicationCardHtml(base);
    expect(html).toContain('No known allergies recorded.');
    expect(html).toContain('No current medicines recorded.');
  });

  it('has a blank line to sign by hand and no draft stamp', () => {
    const html = renderMedicationCardHtml(base);
    expect(html).toContain('Signature over printed name');
    expect(html).not.toContain('DRAFT');
  });

  it('marks a medicine on hold and shows its instructions', () => {
    const html = renderMedicationCardHtml({
      ...base,
      medicines: [{ ...timolol, status: 'ON_HOLD' as const }],
    });
    expect(html).toContain('(on hold)');
    expect(html).toContain('Morning and night');
  });

  it('escapes what was typed into the record', () => {
    const html = renderMedicationCardHtml({
      ...base,
      allergies: [{ allergenName: '<script>x</script>', reaction: null, severity: null }],
    });
    expect(html).not.toContain('<script>x</script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('Not recorded');
  });
});
