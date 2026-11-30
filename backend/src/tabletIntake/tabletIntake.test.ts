import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import supertest from 'supertest';
import type request from 'supertest';
import { createApp } from '../app.js';
import { prisma } from '../prisma.js';
import { loginAgent } from '../test-utils/authAgent.js';

/**
 * Integration tests for the tablet intake flow: staff creates a session,
 * the tablet (unauthenticated, token-only) reads it, patient submits,
 * session becomes one-shot, dedup finds an existing patient, expiry works.
 */

const app = createApp();

let secretaryAgent: ReturnType<typeof request.agent>;
let doctorAgent: ReturnType<typeof request.agent>;
let secretaryCleanup: () => Promise<void>;
let doctorCleanup: () => Promise<void>;

let clinicId = '';
const createdPatientIds: string[] = [];
const createdSessionIds: string[] = [];

function fullPayload(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    firstName: 'Juan',
    lastName: 'Dela Cruz',
    dateOfBirth: '1980-05-14',
    sex: 'MALE' as const,
    mobileNumber: '+63-917-555-0100',
    email: 'juan@example.com',
    address: '123 Mabini St, Manila',
    medicalHistory: 'None',
    allergies: 'None',
    medications: 'None',
    consents: {
      treatment: true as const,
      dataPrivacy: true as const,
      photoConsent: true,
    },
    ...overrides,
  };
}

/**
 * The patient a submission landed on. The tablet is not told the id any more,
 * so tests read it from the submission row the way staff would read it from
 * the review queue.
 */
async function patientIdForSession(sessionId: string): Promise<string> {
  const row = await prisma.tabletIntakeSubmission.findFirst({
    where: { sessionId },
    select: { patientId: true },
  });
  if (!row) throw new Error(`No submission for session ${sessionId}`);
  return row.patientId;
}

beforeAll(async () => {
  // The clinic comes first: the staff routes sit behind requireClinicAccess,
  // so each agent has to be assigned to it and have it selected.
  const clinic = await prisma.clinic.create({
    data: { name: 'Tablet Intake Test Clinic', timezone: 'Asia/Manila' },
  });
  clinicId = clinic.id;

  const secretary = await loginAgent(app, 'SECRETARY', clinicId);
  secretaryAgent = secretary.agent;
  secretaryCleanup = secretary.cleanup;

  const doctor = await loginAgent(app, 'DOCTOR', clinicId);
  doctorAgent = doctor.agent;
  doctorCleanup = doctor.cleanup;
});

afterAll(async () => {
  await prisma.allergy.deleteMany({ where: { intakeSessionId: { in: createdSessionIds } } });
  // Consent rows point at both the patient and the session with onDelete:
  // Restrict, so they have to go before either of those.
  if (createdPatientIds.length) {
    await prisma.patientConsent
      .deleteMany({ where: { patientId: { in: createdPatientIds } } })
      .catch(() => undefined);
  }
  // Cascade from submission to session.
  for (const id of createdSessionIds) {
    await prisma.tabletIntakeSession.delete({ where: { id } }).catch(() => undefined);
  }
  for (const id of createdPatientIds) {
    await prisma.patient.delete({ where: { id } }).catch(() => undefined);
  }
  if (clinicId) await prisma.clinic.delete({ where: { id: clinicId } }).catch(() => undefined);
  await secretaryCleanup();
  await doctorCleanup();
  await prisma.$disconnect();
});

describe('POST /api/tablet-intake/sessions (start)', () => {
  it('rejects unauthenticated start with 401', async () => {
    const res = await supertest(app)
      .post('/api/tablet-intake/sessions')
      .send({ clinicId });
    expect(res.status).toBe(401);
  });

  it('Secretary starts a session: returns token + ACTIVE', async () => {
    const res = await secretaryAgent
      .post('/api/tablet-intake/sessions')
      .send({ clinicId });
    expect(res.status).toBe(201);
    expect(res.body.token).toMatch(/^[A-Za-z0-9_-]{20,}$/);
    expect(res.body.status).toBe('ACTIVE');
    expect(res.body.clinicId).toBe(clinicId);
    createdSessionIds.push(res.body.id);
  });

  it('Doctor can also start a session', async () => {
    const res = await doctorAgent
      .post('/api/tablet-intake/sessions')
      .send({ clinicId });
    expect(res.status).toBe(201);
    createdSessionIds.push(res.body.id);
  });

  it('refuses a secretary naming any clinic other than her active one', async () => {
    // 403 rather than 404 on purpose. The clinic guard runs before the
    // lookup, so the response is the same whether or not the clinic exists
    // and cannot be used to probe for clinic ids.
    const res = await secretaryAgent
      .post('/api/tablet-intake/sessions')
      .send({ clinicId: 'does_not_exist' });
    expect(res.status).toBe(403);
  });

  it('still reports an unknown clinic as 404 for the doctor', async () => {
    // A Doctor may name a clinic explicitly, so for her an unknown id really
    // is not found and saying so leaks nothing she could not already see.
    const res = await doctorAgent
      .post('/api/tablet-intake/sessions')
      .send({ clinicId: 'does_not_exist' });
    expect(res.status).toBe(404);
  });
});

it('serializes concurrent submissions for the same new patient and holds the second for review', async () => {
  const body = fullPayload({ lastName: 'Concurrent-' + clinicId });
  const sessions = await Promise.all([1, 2].map(async () => {
    const response = await secretaryAgent.post('/api/tablet-intake/sessions').send({ clinicId }).expect(201);
    createdSessionIds.push(response.body.id);
    return response.body;
  }));
  await Promise.all(sessions.map(s => supertest(app).post('/api/tablet-intake/tablet/' + s.token + '/submit').send(body).expect(201)));
  const patients = await Promise.all(sessions.map(s => patientIdForSession(s.id)));
  createdPatientIds.push(...new Set(patients));
  expect(new Set(patients).size).toBe(1);
  expect(await prisma.tabletIntakeSession.count({ where: { id: { in: sessions.map(s => s.id) }, matchDecision: 'PENDING' } })).toBe(1);
  expect(await prisma.patientConsent.count({ where: { patientId: patients[0] } })).toBe(3);
});

it('holds a probable duplicate for staff and keeps clinical changes off the candidate chart', async () => {
  const body = fullPayload({ mobileNumber: '+639175559998' });
  async function startSession() {
    const res = await secretaryAgent.post('/api/tablet-intake/sessions').send({ clinicId }).expect(201);
    createdSessionIds.push(res.body.id);
    return res.body;
  }
  const first = await startSession();
  await supertest(app).post(`/api/tablet-intake/tablet/${first.token}/submit`).send(body).expect(201);
  const original = await patientIdForSession(first.id);
  createdPatientIds.push(original);
  const next = await startSession();
  const base = '/api/tablet-intake/tablet/' + next.token;
  const match = await supertest(app).post(base + '/identify').send(body).expect(200);
  expect(match.body).toEqual({ needsStaff: true });
  const report = { ...body, reportedAllergens: ['Penicillin', 'penicillin', 'None'] };
  await supertest(app).post(base + '/submit').send(report).expect(201);
  expect(await prisma.allergy.count({ where: { patientId: original } })).toBe(0);
  expect(await prisma.patientConsent.count({ where: { intakeSessionId: next.id } })).toBe(0);
  await secretaryAgent.post(`/api/tablet-intake/sessions/${next.id}/match`).send({ decision: 'SEPARATE' }).expect(204);
  const different = await patientIdForSession(next.id);
  createdPatientIds.push(different);
  expect(different).not.toBe(original);
  const drugs = await doctorAgent.get('/api/allergies').query({ patientId: different }).expect(200);
  expect(drugs.body.items).toHaveLength(1);
  expect(drugs.body.items[0]).toMatchObject({ allergenName: 'Penicillin', intakeSessionId: next.id });
  await secretaryAgent.get('/api/allergies').query({ patientId: different }).expect(403);
  const stored = await prisma.$queryRaw<{ allergenName: string }[]>`SELECT "allergenName" FROM "Allergy" WHERE "intakeSessionId" = ${next.id}`;
  expect(stored[0]?.allergenName).toMatch(/^v1\.aesgcm256\./);
  expect(await prisma.patientConsent.count({ where: { intakeSessionId: next.id, patientId: different } })).toBe(3);
});

describe('GET /api/tablet-intake/tablet/:token (tablet read)', () => {
  it('is public: no auth required', async () => {
    const start = await secretaryAgent
      .post('/api/tablet-intake/sessions')
      .send({ clinicId });
    createdSessionIds.push(start.body.id);

    const res = await supertest(app).get(`/api/tablet-intake/tablet/${start.body.token}`);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ACTIVE');
    expect(res.body.clinic.id).toBe(clinicId);
    // Must not leak the token or secretary id back to the tablet response.
    expect(res.body.token).toBeUndefined();
    expect(res.body.startedBySecretaryId).toBeUndefined();
  });

  it('returns 404 for an unknown token', async () => {
    const res = await supertest(app).get('/api/tablet-intake/tablet/not-a-real-token');
    expect(res.status).toBe(404);
  });
});

describe('POST /api/tablet-intake/tablet/:token/submit', () => {
  it('submits a new patient: creates Patient, marks session SUBMITTED', async () => {
    const start = await secretaryAgent
      .post('/api/tablet-intake/sessions')
      .send({ clinicId });
    createdSessionIds.push(start.body.id);

    const submit = await supertest(app)
      .post(`/api/tablet-intake/tablet/${start.body.token}/submit`)
      .send(fullPayload({ mobileNumber: '+63-917-555-0101' }));
    expect(submit.status).toBe(201);
    // The tablet learns nothing about the record (QA 8).
    expect(submit.body.patientId).toBeUndefined();
    expect(submit.body.patientCreated).toBeUndefined();
    expect(submit.body.message).toBeUndefined();
    createdPatientIds.push(await patientIdForSession(start.body.id));

    // Session is now SUBMITTED; subsequent reads reflect that and don't leak form data.
    const read = await supertest(app).get(`/api/tablet-intake/tablet/${start.body.token}`);
    expect(read.status).toBe(200);
    expect(read.body.status).toBe('SUBMITTED');
    expect(read.body.rawPayload).toBeUndefined();
    expect(read.body.submittedAt).toBeTruthy();
  });

  it('rejects a second submit on the same session with 400 (one-shot)', async () => {
    const start = await secretaryAgent
      .post('/api/tablet-intake/sessions')
      .send({ clinicId });
    createdSessionIds.push(start.body.id);

    const first = await supertest(app)
      .post(`/api/tablet-intake/tablet/${start.body.token}/submit`)
      .send(fullPayload({ mobileNumber: '+63-917-555-0102' }));
    expect(first.status).toBe(201);
    createdPatientIds.push(await patientIdForSession(start.body.id));

    const second = await supertest(app)
      .post(`/api/tablet-intake/tablet/${start.body.token}/submit`)
      .send(fullPayload({ mobileNumber: '+63-917-555-0102' }));
    expect(second.status).toBe(400);
    expect(second.body.error).toMatch(/SUBMITTED/);
  });

  it('rejects a submit missing required consent with 400', async () => {
    const start = await secretaryAgent
      .post('/api/tablet-intake/sessions')
      .send({ clinicId });
    createdSessionIds.push(start.body.id);

    const res = await supertest(app)
      .post(`/api/tablet-intake/tablet/${start.body.token}/submit`)
      .send(
        fullPayload({
          mobileNumber: '+63-917-555-0103',
          consents: { treatment: false, dataPrivacy: true },
        }),
      );
    expect(res.status).toBe(400);
  });

  it('dedups on blind indexes: same name, birth date and mobile reuses the existing patient', async () => {
    // Patient columns are encrypted with a random IV, so dedup matches the
    // HMAC blind indexes (firstNameIdx/lastNameIdx/mobileIdx) instead.
    const mobile = '+63-917-555-0199';
    const start1 = await secretaryAgent
      .post('/api/tablet-intake/sessions')
      .send({ clinicId });
    createdSessionIds.push(start1.body.id);
    const first = await supertest(app)
      .post(`/api/tablet-intake/tablet/${start1.body.token}/submit`)
      .send(fullPayload({ firstName: 'Dedup', lastName: 'Target', mobileNumber: mobile }));
    const firstPatientId = await patientIdForSession(start1.body.id);
    createdPatientIds.push(firstPatientId);

    const start2 = await secretaryAgent
      .post('/api/tablet-intake/sessions')
      .send({ clinicId });
    createdSessionIds.push(start2.body.id);
    const second = await supertest(app)
      .post(`/api/tablet-intake/tablet/${start2.body.token}/submit`)
      .send(fullPayload({ firstName: 'dedup', lastName: 'TARGET', mobileNumber: '+63 917 555 0199' }));
    expect(second.status).toBe(201);
    // Matched an existing record, so the tablet is told only to see the
    // secretary: no id, and no hint that a record already existed beyond the
    // message the patient in front of it is meant to read.
    expect(second.body.message).toBe('Please see the secretary.');
    expect(second.body.patientId).toBeUndefined();
    expect(second.body.patientCreated).toBeUndefined();
    // Staff still see it resolved to the same patient.
    expect(await patientIdForSession(start2.body.id)).toBe(firstPatientId);
  });
});

describe('expiry', () => {
  it('auto-expires an ACTIVE session read after expiresAt has passed', async () => {
    const start = await secretaryAgent
      .post('/api/tablet-intake/sessions')
      .send({ clinicId });
    createdSessionIds.push(start.body.id);

    // Force expiry in the past.
    await prisma.tabletIntakeSession.update({
      where: { id: start.body.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    const read = await supertest(app).get(`/api/tablet-intake/tablet/${start.body.token}`);
    expect(read.status).toBe(200);
    expect(read.body.status).toBe('EXPIRED');

    const submit = await supertest(app)
      .post(`/api/tablet-intake/tablet/${start.body.token}/submit`)
      .send(fullPayload({ mobileNumber: '+63-917-555-0104' }));
    expect(submit.status).toBe(400);
    expect(submit.body.error).toMatch(/EXPIRED|expired/);
  });
});

describe('cancel', () => {
  it('Secretary cancels an ACTIVE session: status CANCELLED, submit rejected', async () => {
    const start = await secretaryAgent
      .post('/api/tablet-intake/sessions')
      .send({ clinicId });
    createdSessionIds.push(start.body.id);

    const cancel = await secretaryAgent.post(`/api/tablet-intake/sessions/${start.body.id}/cancel`);
    expect(cancel.status).toBe(200);
    expect(cancel.body.status).toBe('CANCELLED');

    const submit = await supertest(app)
      .post(`/api/tablet-intake/tablet/${start.body.token}/submit`)
      .send(fullPayload({ mobileNumber: '+63-917-555-0105' }));
    expect(submit.status).toBe(400);
    expect(submit.body.error).toMatch(/CANCELLED/);
  });

  it('refuses to cancel an already-SUBMITTED session with 400', async () => {
    const start = await secretaryAgent
      .post('/api/tablet-intake/sessions')
      .send({ clinicId });
    createdSessionIds.push(start.body.id);

    const submit = await supertest(app)
      .post(`/api/tablet-intake/tablet/${start.body.token}/submit`)
      .send(fullPayload({ mobileNumber: '+63-917-555-0106' }));
    expect(submit.status).toBe(201);
    createdPatientIds.push(await patientIdForSession(start.body.id));

    const cancel = await secretaryAgent.post(`/api/tablet-intake/sessions/${start.body.id}/cancel`);
    expect(cancel.status).toBe(400);
  });

  it('a tablet cancel sent twice (or twice at once) succeeds both times', async () => {
    const start = await secretaryAgent
      .post('/api/tablet-intake/sessions')
      .send({ clinicId });
    createdSessionIds.push(start.body.id);
    const url = `/api/tablet-intake/tablet/${start.body.token}/cancel`;

    const [a, b] = await Promise.all([supertest(app).post(url), supertest(app).post(url)]);
    expect(a.status).toBe(204);
    expect(b.status).toBe(204);
    const again = await supertest(app).post(url);
    expect(again.status).toBe(204);

    const read = await supertest(app).get(`/api/tablet-intake/tablet/${start.body.token}`);
    expect(read.body.status).toBe('CANCELLED');
  });

  it('a tablet cancel of a SUBMITTED session is still refused with 400', async () => {
    const start = await secretaryAgent
      .post('/api/tablet-intake/sessions')
      .send({ clinicId });
    createdSessionIds.push(start.body.id);

    const submit = await supertest(app)
      .post(`/api/tablet-intake/tablet/${start.body.token}/submit`)
      .send(fullPayload({ mobileNumber: '+63-917-555-0107' }));
    expect(submit.status).toBe(201);
    createdPatientIds.push(await patientIdForSession(start.body.id));

    const cancel = await supertest(app).post(`/api/tablet-intake/tablet/${start.body.token}/cancel`);
    expect(cancel.status).toBe(400);
  });
});

describe('GET /api/tablet-intake/sessions (list, staff)', () => {
  it('rejects unauthenticated list with 401', async () => {
    const res = await supertest(app).get(`/api/tablet-intake/sessions?clinicId=${clinicId}`);
    expect(res.status).toBe(401);
  });

  it('lists sessions for the clinic (Secretary) and omits the token', async () => {
    const res = await secretaryAgent.get(`/api/tablet-intake/sessions?clinicId=${clinicId}`);
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeGreaterThanOrEqual(1);
    expect(res.body.items[0].token).toBeUndefined();
    expect(res.body.items[0].clinicId).toBe(clinicId);
  });

  it('400 when clinicId query param is missing', async () => {
    const res = await secretaryAgent.get('/api/tablet-intake/sessions');
    expect(res.status).toBe(400);
  });
});


describe('consent capture (QA 8.4)', () => {
  it('records the tablet consent ticks against the patient and the session', async () => {
    const start = await secretaryAgent
      .post('/api/tablet-intake/sessions')
      .send({ clinicId });
    createdSessionIds.push(start.body.id);

    const submit = await supertest(app)
      .post(`/api/tablet-intake/tablet/${start.body.token}/submit`)
      .send(fullPayload({ mobileNumber: '+63-917-555-0140' }));
    expect(submit.status).toBe(201);
    createdPatientIds.push(await patientIdForSession(start.body.id));

    const consents = await prisma.patientConsent.findMany({
      where: { patientId: await patientIdForSession(start.body.id) },
      orderBy: { consentType: 'asc' },
    });

    // All three ticks are on record, not just the data privacy notice.
    expect(consents.map((c) => c.consentType).sort()).toEqual([
      'CLINICAL_PHOTOGRAPHY',
      'DATA_PROCESSING',
      'TREATMENT',
    ]);
    for (const c of consents) {
      expect(c.isGranted).toBe(true);
      // Tagged as tablet-captured and traceable back to the session it came from.
      expect(c.captureMethod).toBe('TABLET');
      expect(c.intakeSessionId).toBe(start.body.id);
      expect(c.recordedById).toBeTruthy();
      // Only REMINDER consent is per channel.
      expect(c.channel).toBeNull();
    }
  });

  it('records a declined photo consent as refused rather than dropping it', async () => {
    const start = await secretaryAgent
      .post('/api/tablet-intake/sessions')
      .send({ clinicId });
    createdSessionIds.push(start.body.id);

    const submit = await supertest(app)
      .post(`/api/tablet-intake/tablet/${start.body.token}/submit`)
      .send(
        fullPayload({
          mobileNumber: '+63-917-555-0141',
          consents: { treatment: true, dataPrivacy: true, photoConsent: false },
        }),
      );
    expect(submit.status).toBe(201);
    createdPatientIds.push(await patientIdForSession(start.body.id));

    const photo = await prisma.patientConsent.findFirst({
      where: { patientId: await patientIdForSession(start.body.id), consentType: 'CLINICAL_PHOTOGRAPHY' },
    });
    // A refusal the clinic has to honor is worth as much as a grant.
    expect(photo?.isGranted).toBe(false);

    const privacy = await prisma.patientConsent.findFirst({
      where: { patientId: await patientIdForSession(start.body.id), consentType: 'DATA_PROCESSING' },
    });
    expect(privacy?.isGranted).toBe(true);
  });

  it('refuses a submit when the session has no supervising staff member', async () => {
    const start = await secretaryAgent
      .post('/api/tablet-intake/sessions')
      .send({ clinicId });
    createdSessionIds.push(start.body.id);

    // Stands in for a session whose starter was since removed: consent would
    // have nobody to attribute it to, so the submit is refused outright.
    await prisma.tabletIntakeSession.update({
      where: { id: start.body.id },
      data: { startedBySecretaryId: null },
    });

    const submit = await supertest(app)
      .post(`/api/tablet-intake/tablet/${start.body.token}/submit`)
      .send(fullPayload({ mobileNumber: '+63-917-555-0142' }));
    expect(submit.status).toBe(400);

    // Nothing was half-written: no submission, and the session is still ACTIVE.
    const count = await prisma.tabletIntakeSubmission.count({
      where: { sessionId: start.body.id },
    });
    expect(count).toBe(0);
    const session = await prisma.tabletIntakeSession.findUnique({
      where: { id: start.body.id },
    });
    expect(session?.status).toBe('ACTIVE');
  });
});


describe('what the tablet is allowed to learn (QA 8)', () => {
  it('tells a returning patient to see the secretary and nothing else', async () => {
    const shared = {
      firstName: 'Returning',
      lastName: 'Visitor',
      dateOfBirth: '1975-02-02',
      mobileNumber: '+63-917-555-0150',
    };

    const first = await secretaryAgent.post('/api/tablet-intake/sessions').send({ clinicId });
    createdSessionIds.push(first.body.id);
    await supertest(app)
      .post(`/api/tablet-intake/tablet/${first.body.token}/submit`)
      .send(fullPayload(shared))
      .expect(201);
    createdPatientIds.push(await patientIdForSession(first.body.id));

    const second = await secretaryAgent.post('/api/tablet-intake/sessions').send({ clinicId });
    createdSessionIds.push(second.body.id);
    const res = await supertest(app)
      .post(`/api/tablet-intake/tablet/${second.body.token}/submit`)
      .send(fullPayload(shared));

    expect(res.status).toBe(201);
    expect(res.body.message).toBe('Please see the secretary.');
    // The whole body, not just the fields we remembered to check: nothing that
    // identifies the record may reach a tablet left in a waiting room.
    const body = JSON.stringify(res.body);
    expect(body).not.toContain('patientId');
    expect(body).not.toContain('patientCreated');
    expect(body).not.toContain('sessionId');
    expect(Object.keys(res.body).sort()).toEqual(['message', 'submittedAt']);
  });

  it('matches on birth date too, so a parent and child sharing a number stay separate', async () => {
    const family = {
      firstName: 'Shared',
      lastName: 'Number',
      mobileNumber: '+63-917-555-0151',
    };

    const parentSession = await secretaryAgent
      .post('/api/tablet-intake/sessions')
      .send({ clinicId });
    createdSessionIds.push(parentSession.body.id);
    await supertest(app)
      .post(`/api/tablet-intake/tablet/${parentSession.body.token}/submit`)
      .send(fullPayload({ ...family, dateOfBirth: '1968-04-04' }))
      .expect(201);
    const parentId = await patientIdForSession(parentSession.body.id);
    createdPatientIds.push(parentId);

    const childSession = await secretaryAgent
      .post('/api/tablet-intake/sessions')
      .send({ clinicId });
    createdSessionIds.push(childSession.body.id);
    const child = await supertest(app)
      .post(`/api/tablet-intake/tablet/${childSession.body.token}/submit`)
      .send(fullPayload({ ...family, dateOfBirth: '2014-09-09' }));
    expect(child.status).toBe(201);
    // A different birth date is a different person, so this is a new record
    // and the tablet gets no "see the secretary".
    expect(child.body.message).toBeUndefined();

    const childId = await patientIdForSession(childSession.body.id);
    createdPatientIds.push(childId);
    expect(childId).not.toBe(parentId);
  });
});
