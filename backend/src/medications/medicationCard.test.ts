import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { encrypt } from '../lib/fieldCrypto.js';
import { renderMedicationCardHtml } from './medicationCard.js';

const db = vi.hoisted(() => ({
  patient: { findFirst: vi.fn() },
  clinic: { findUnique: vi.fn() },
  medication: { findMany: vi.fn() },
  allergy: { findMany: vi.fn() },
}));
const audit = vi.hoisted(() => ({ writeAudit: vi.fn() }));
const pdf = vi.hoisted(() => ({ renderHtmlToPdf: vi.fn() }));
vi.mock('../prisma.js', () => ({ prisma: db }));
vi.mock('../audit/audit.service.js', () => audit);
vi.mock('../documents/pdf.service.js', () => pdf);

import { medicationsRouter } from './medications.routes.js';
import { appWith, doctor, secretary } from '../testing/appWith.js';

const card = {
  clinic: { name: 'UERM', address: 'Rm 302, Aurora Blvd, Quezon City', phone: '(02) 8555-0100' },
  patient: { name: 'Juan Dela Cruz', number: 'P-00012' },
  printedAt: new Date('2026-12-01T01:00:00Z'),
  allergies: [{ allergenName: 'Penicillin', reaction: 'Hives', severity: 'SEVERE' }],
  medications: [
    { medicationName: 'Timolol', strength: '0.5%', dose: '1 drop', frequency: 'BID', route: 'ophthalmic', status: 'ACTIVE' },
    { medicationName: 'Latanoprost', strength: null, dose: '1 drop', frequency: 'HS', route: 'ophthalmic', status: 'ON_HOLD' },
  ],
};

describe('medication card template (D-10)', () => {
  it('carries the letterhead, the patient, the print date, allergies before medicines, and a blank signature line', () => {
    const html = renderMedicationCardHtml(card);
    expect(html).toContain('UERM');
    expect(html).toContain('Juan Dela Cruz');
    expect(html).toContain('P-00012');
    expect(html).toContain('December 1, 2026');
    expect(html.indexOf('Penicillin')).toBeLessThan(html.indexOf('Timolol'));
    expect(html).toContain('On hold');
    expect(html).toContain('Signature over printed name');
    expect(html).not.toContain('DRAFT');
  });

  it('escapes what was typed', () => {
    const html = renderMedicationCardHtml({ ...card, patient: { name: '<b>x</b>', number: 'P-1' } });
    expect(html).not.toContain('<b>x</b>');
  });
});

describe('GET /api/medications/card', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.patient.findFirst.mockResolvedValue({ id: 'p1', patientSeq: 12, firstName: encrypt('Juan'), lastName: encrypt('Dela Cruz') });
    db.clinic.findUnique.mockResolvedValue(card.clinic);
    db.medication.findMany.mockResolvedValue(card.medications);
    db.allergy.findMany.mockResolvedValue(card.allergies);
    pdf.renderHtmlToPdf.mockResolvedValue(Buffer.from('%PDF-card'));
  });

  it('returns the PDF, lists only current and on-hold medicines, and audits the print', async () => {
    const res = await request(appWith('/api/medications', medicationsRouter, doctor)).get('/api/medications/card?patientId=p1');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(db.medication.findMany.mock.calls[0][0].where).toMatchObject({
      patientId: 'p1',
      isCurrent: true,
      status: { in: ['ACTIVE', 'ON_HOLD'] },
    });
    expect(pdf.renderHtmlToPdf.mock.calls[0][0]).toContain('Juan Dela Cruz');
    expect(audit.writeAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'MEDICATION_CARD_PRINTED', resourceId: 'p1' }),
      undefined,
    );
  });

  it('is refused to the Secretary', async () => {
    const res = await request(appWith('/api/medications', medicationsRouter, secretary)).get('/api/medications/card?patientId=p1');
    expect(res.status).toBe(403);
    expect(pdf.renderHtmlToPdf).not.toHaveBeenCalled();
  });
});
