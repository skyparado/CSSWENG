import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const db = vi.hoisted(() => ({
  document: { findUnique: vi.fn() },
  documentRequest: { create: vi.fn() },
}));
const audit = vi.hoisted(() => ({ writeAudit: vi.fn() }));
const service = vi.hoisted(() => ({
  createDocument: vi.fn(),
  signDocument: vi.fn(),
  sendDocument: vi.fn(),
  htmlFor: vi.fn(),
  listQueue: vi.fn(),
  loadSignature: vi.fn(),
  saveSignature: vi.fn(),
  withClinicLetterhead: vi.fn(),
}));
vi.mock('../prisma.js', () => ({ prisma: db }));
vi.mock('../audit/audit.service.js', () => audit);
vi.mock('./documents.service.js', () => service);
vi.mock('./pdf.service.js', () => ({ renderHtmlToPdf: vi.fn() }));

import { documentsRouter } from './documents.routes.js';
import { appWith, doctor, secretary } from '../testing/appWith.js';

const asDoctor = appWith('/api/documents', documentsRouter, doctor);
const asSecretary = appWith('/api/documents', documentsRouter, secretary);

const doc = { id: 'd1', type: 'PRESCRIPTION', clinicId: 'c1', patientId: 'p1', version: 1 };
const payload = {
  patientName: 'Maria Santos',
  clinicName: 'UERM',
  prescriberName: 'Angeline Pacio, MD',
  issuedOn: '2026-11-06T00:00:00.000Z',
  items: [{ drug: 'Timolol', dosage: '1 drop', frequency: 'BID', duration: '30 days' }],
};

const entry = (action: string) =>
  audit.writeAudit.mock.calls.map(([e]) => e).find((e) => e.action === action);

beforeEach(() => {
  vi.resetAllMocks();
  audit.writeAudit.mockResolvedValue({});
  db.document.findUnique.mockResolvedValue(doc);
});

describe('document audit events (SDD 5.2, US-03)', () => {
  it('records a logged request as DOCUMENT_REQUESTED, without the notes', async () => {
    db.documentRequest.create.mockImplementation(async ({ data }) => ({ id: 'r1', ...data }));
    const res = await request(asSecretary)
      .post('/api/documents/requests/intake')
      .send({ clinicId: 'c1', patientId: 'p1', type: 'MEDICAL_CERTIFICATE', requestedVia: 'PHONE', notes: 'for work leave after eye surgery' });

    expect(res.status).toBe(201);
    const e = entry('DOCUMENT_REQUESTED');
    expect(e).toMatchObject({
      userId: 'u-sec',
      resourceType: 'DocumentRequest',
      resourceId: 'r1',
      metadata: { clinicId: 'c1', patientId: 'p1', type: 'MEDICAL_CERTIFICATE', requestedVia: 'PHONE' },
    });
    expect(JSON.stringify(e)).not.toContain('eye surgery');
  });

  it('records a new document as DOCUMENT_PREPARED and a new version as DOCUMENT_REVISED', async () => {
    service.createDocument.mockResolvedValueOnce({ request: { id: 'r1' }, document: { id: 'd1', version: 1 } });
    await request(asDoctor)
      .post('/api/documents/requests')
      .send({ clinicId: 'c1', patientId: 'p1', type: 'PRESCRIPTION', payload })
      .expect(201);
    expect(entry('DOCUMENT_PREPARED')).toMatchObject({
      resourceType: 'Document',
      resourceId: 'd1',
      metadata: { patientId: 'p1', type: 'PRESCRIPTION', version: 1, requestId: 'r1' },
    });

    service.createDocument.mockResolvedValueOnce({ request: { id: 'r2' }, document: { id: 'd2', version: 2 } });
    await request(asDoctor)
      .post('/api/documents/requests')
      .send({ clinicId: 'c1', patientId: 'p1', type: 'PRESCRIPTION', payload, previousVersionId: 'd1' })
      .expect(201);
    expect(entry('DOCUMENT_REVISED')).toMatchObject({
      resourceId: 'd2',
      metadata: { version: 2, previousVersionId: 'd1' },
    });
  });

  it('records signing as DOCUMENT_SIGNED', async () => {
    service.signDocument.mockResolvedValue({ ...doc, signedAt: new Date() });
    await request(asDoctor).post('/api/documents/d1/sign').send({ password: 'correct horse' }).expect(200);
    expect(entry('DOCUMENT_SIGNED')).toMatchObject({
      userId: 'u-doc',
      resourceType: 'Document',
      resourceId: 'd1',
      metadata: { patientId: 'p1', type: 'PRESCRIPTION', version: 1 },
    });
  });

  it('records delivery as DOCUMENT_DELIVERED with the channel, and keeps the address out', async () => {
    service.sendDocument.mockResolvedValue({ document: doc, passcode: '123456' });
    await request(asSecretary)
      .post('/api/documents/d1/send')
      .send({ via: 'EMAIL', email: 'maria@example.com' })
      .expect(200);
    const e = entry('DOCUMENT_DELIVERED');
    expect(e).toMatchObject({ userId: 'u-sec', resourceId: 'd1', metadata: { patientId: 'p1', via: 'EMAIL' } });
    expect(JSON.stringify(e)).not.toContain('maria@example.com');
    expect(JSON.stringify(e)).not.toContain('123456');
  });

  it('writes nothing when the action fails', async () => {
    service.signDocument.mockRejectedValue(Object.assign(new Error('Password is incorrect'), { status: 403 }));
    await request(asDoctor).post('/api/documents/d1/sign').send({ password: 'wrong' });
    expect(entry('DOCUMENT_SIGNED')).toBeUndefined();
  });
});
