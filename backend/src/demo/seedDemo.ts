import { randomBytes } from 'node:crypto';
import argon2 from 'argon2';
import type { Prisma } from '@prisma/client';
import {
  EXAM_LOOKUP_VERSION,
  LAB_LOOKUP_VERSION,
  evaluateRange,
  toLogMAR,
} from '@clinic/schemas';
import { prisma } from '../prisma.js';
import { encrypt } from '../lib/fieldCrypto.js';
import { toDbData } from '../patients/patient.mapper.js';
import { signatureHash, toNoteDbData, type NoteContent } from '../encounters/encounter.mapper.js';
import { checkMedicationSafety } from '../medications/medicationSafety.js';
import { getDrugReference } from '../medications/drugReference.js';
import { putObjectEncrypted } from '../clinicalImages/s3Client.js';
import { recordAudit, SYSTEM_ACTOR } from '../audit/record.js';
import { AuditActions } from '../audit/actions.js';
import { DEMO_PATIENTS, type ClinicKey, type DemoPatient } from './demoData.js';
import { samplePng } from './sampleImages.js';
import { CLINICS } from './demoClinics.js';
import { isDevSeedIdentity } from '../auth/devSeedIdentities.js';
import { safeErrorSummary } from './safeLog.js';

/**
 * Demo seed (DEMO_SEED=true). Loads three clinics and a set of sample patients
 * with visits, signed notes, lab results, images, medications and follow-ups,
 * so every screen has something to show on a fresh database.
 *
 * It creates NO account that can sign in and prints NO password. The data is
 * attached to the doctor and secretary provisioned by provisionAccounts.ts,
 * which must exist first; until then the seed does nothing (see findDemoStaff).
 *
 * It writes through the same encryption, hashing and locking rules as the API
 * (encrypted fields, signature hashes, database triggers), and it refuses to
 * run against a database that already holds real patients.
 *
 * Signed notes and lab results cannot be changed or deleted, by design. So
 * this seed is run once on a fresh database; to start over, reset the
 * database (scripts/rebuild-demo-db.sh) instead of trying to re-run it.
 */


const DEMO_PREFIX = 'demo-';
const DOCTOR_NAME = 'Dr. Angeline Pacio';

// ---- dates (clinic time is Asia/Manila, UTC+8, no daylight saving) ----------

const manilaToday = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
const [Y, M, D] = manilaToday.split('-').map(Number) as [number, number, number];
/** A calendar date (for @db.Date columns), `offset` days from today in Manila. */
const dateOnly = (offset: number) => new Date(Date.UTC(Y, M - 1, D + offset));
/** An instant: `hour:minute` Manila time, `offset` days from today. */
const atManila = (offset: number, hour: number, minute = 0) =>
  new Date(Date.UTC(Y, M - 1, D + offset, hour - 8, minute));
const minutes = (d: Date, m: number) => new Date(d.getTime() + m * 60_000);
const earlier = (a: Date, b: Date) => (a < b ? a : b);

// ---- accounts ---------------------------------------------------------------
//
// The demo seed creates NO account that can sign in, and prints no password.
// The doctor and secretary are provisioned first (src/demo/provisionAccounts.ts)
// with temporary passwords the operator chose, a forced password change and
// MFA enrollment at first sign-in. The data is attached to those accounts.

/** A PENDING applicant for the S18 approval queue. It cannot sign in. */
const APPLICANT = {
  username: 'demo.applicant',
  email: 'demo.applicant@pacio.clinic.local',
  fullName: 'Demo Applicant',
  role: 'SECRETARY' as const,
  requestedRole: 'DOCTOR' as const,
};

/** Thrown when there is no provisioned doctor and secretary to attach the data to. */
export class DemoStaffMissingError extends Error {}

/** Thrown when loading the demo data would mix it into a real clinic's records. Its message holds a count only. */
export class DemoSeedRefusedError extends Error {}

/**
 * The doctor and secretary the demo data belongs to: the ones named by
 * DEMO_DOCTOR_USERNAME / DEMO_SECRETARY_USERNAME when set, otherwise the
 * oldest active account of each role. Development seed identities never count.
 */
export async function findDemoStaff(env: NodeJS.ProcessEnv = process.env): Promise<{ doctorId: string; secretaryId: string }> {
  const pick = async (role: 'DOCTOR' | 'SECRETARY', username: string | undefined) => {
    const rows = await prisma.user.findMany({
      where: { role, status: 'ACTIVE', ...(username ? { username: username.trim().toLowerCase() } : {}) },
      select: { id: true, username: true, email: true },
      orderBy: { createdAt: 'asc' },
    });
    return rows.find((u) => !isDevSeedIdentity(u))?.id;
  };
  const doctorId = await pick('DOCTOR', env.DEMO_DOCTOR_USERNAME);
  const secretaryId = await pick('SECRETARY', env.DEMO_SECRETARY_USERNAME);
  if (!doctorId || !secretaryId) {
    throw new DemoStaffMissingError(
      'No active demo doctor and secretary yet, so the demo data was not loaded. ' +
        'Provision them first (see DEV4-DEMO.md, "Demo accounts"); the data loads on the next start.',
    );
  }
  return { doctorId, secretaryId };
}

// ---- the seed ---------------------------------------------------------------

export interface SeedSummary {
  /** Username of the PENDING applicant created by this run, if any. Never a password. */
  pendingApplicant: string | null;
  patients: number;
  encounters: number;
  signedNotes: number;
  draftNotes: number;
  labResults: number;
  images: number;
  imagesSkipped: boolean;
  medications: number;
  alertCases: string[];
  followUps: { overdue: number; dueSoon: number; later: number; closed: number };
  appointments: number;
}

export async function seedDemo(log: (msg: string) => void = console.log): Promise<SeedSummary | 'already-seeded'> {
  // ---- guards --------------------------------------------------------------
  if (await prisma.patient.findFirst({ where: { id: { startsWith: DEMO_PREFIX } }, select: { id: true } })) {
    return 'already-seeded';
  }
  // Before writing anything: the data needs provisioned staff to belong to.
  const staff = await findDemoStaff();
  const realPatients = await prisma.patient.count({
    where: { NOT: [{ id: { startsWith: DEMO_PREFIX } }, { id: { startsWith: 'seed-' } }] },
  });
  if (realPatients > 0) {
    throw new DemoSeedRefusedError(
      `Refusing to load demo data: this database already holds ${realPatients} patient(s) that are not demo data.`,
    );
  }

  const summary: SeedSummary = {
    pendingApplicant: null,
    patients: 0,
    encounters: 0,
    signedNotes: 0,
    draftNotes: 0,
    labResults: 0,
    images: 0,
    imagesSkipped: false,
    medications: 0,
    alertCases: [],
    followUps: { overdue: 0, dueSoon: 0, later: 0, closed: 0 },
    appointments: 0,
  };

  // ---- clinics -------------------------------------------------------------
  for (const c of Object.values(CLINICS)) {
    const existing = await prisma.clinic.findUnique({ where: { id: c.id } });
    if (!existing) {
      await prisma.clinic.create({
        data: { id: c.id, name: c.name, address: c.address, phone: c.phone, timezone: 'Asia/Manila', appointmentOnly: c.appointmentOnly ?? false },
      });
      await prisma.clinicSchedule.createMany({ data: c.hours.map((h) => ({ ...h, clinicId: c.id })) });
    } else if (!existing.phone) {
      await prisma.clinic.update({ where: { id: c.id }, data: { phone: c.phone } });
    }
  }

  // ---- accounts: the provisioned staff, plus a PENDING applicant ------------
  const { doctorId, secretaryId } = staff;
  const doctor = { id: doctorId };
  const secretary = { id: secretaryId };
  if (!(await prisma.user.findFirst({ where: { OR: [{ username: APPLICANT.username }, { email: APPLICANT.email }] }, select: { id: true } }))) {
    await prisma.user.create({
      data: {
        ...APPLICANT,
        status: 'PENDING',
        // Random and never shown: the applicant cannot sign in. If approved, the
        // doctor sets a temporary password for her in S18.
        passwordHash: await argon2.hash(randomBytes(32).toString('base64url'), { type: argon2.argon2id }),
      },
    });
    summary.pendingApplicant = APPLICANT.username;
  }
  const now = new Date();
  await prisma.user.updateMany({
    where: { id: secretary.id, approvedById: null },
    data: { approvedById: doctor.id, approvedAt: now },
  });
  // The demo patients live in all three clinics, so both staff need all three.
  await prisma.userClinic.createMany({
    data: Object.values(CLINICS).flatMap((c) => [
      { userId: secretary.id, clinicId: c.id },
      { userId: doctor.id, clinicId: c.id },
    ]),
    skipDuplicates: true,
  });

  const referenceVersion = getDrugReference().version;

  // ---- patients ------------------------------------------------------------
  for (const p of DEMO_PATIENTS) {
    await seedPatient(p, { doctorId: doctor.id, secretaryId: secretary.id, referenceVersion }, summary);
    summary.patients++;
  }

  // A start-up job, not the doctor: no user id, so the entry is not attributed to a person.
  await recordAudit(
    SYSTEM_ACTOR,
    {
      action: AuditActions.DEMO_DATA_SEEDED,
      resourceType: 'DemoData',
      resourceId: 'demo',
      metadata: {
        source: 'demo-seed',
        attachedToDoctorId: doctor.id,
        patients: summary.patients,
        encounters: summary.encounters,
        labResults: summary.labResults,
      },
    },
  );
  log(`Loaded ${summary.patients} demo patients.`);
  return summary;
}

interface Ctx {
  doctorId: string;
  secretaryId: string;
  referenceVersion: number;
}

async function seedPatient(p: DemoPatient, ctx: Ctx, summary: SeedSummary) {
  const now = new Date();
  const clinicId = CLINICS[p.clinic].id;
  const patientId = `${DEMO_PREFIX}pt-${p.key}`;
  const firstVisit = p.visits.reduce((a, v) => Math.max(a, v.daysAgo), 0);
  const registeredAt = atManila(-(firstVisit + 1), 9);

  await prisma.patient.create({
    data: {
      id: patientId,
      ...(toDbData({
        firstName: p.firstName,
        middleName: p.middleName,
        lastName: p.lastName,
        dateOfBirth: p.dateOfBirth,
        sex: p.sex,
        civilStatus: p.civilStatus,
        occupation: p.occupation,
        mobileNumber: p.mobile,
        alternatePhone: p.alternatePhone,
        email: p.email,
        address: p.address,
        emergencyContactName: p.emergencyName,
        emergencyContactPhone: p.emergencyPhone,
        hmoProvider: p.hmo?.provider,
        hmoMemberNumber: p.hmo?.member,
        hmoValidUntil: p.hmo?.validUntil,
        philhealthNumber: p.philhealth,
        referralSource: p.referral,
        medicalHistory: p.medicalHistory,
        ophthalmicHistory: p.ophthalmicHistory,
      } as never) as Prisma.PatientUncheckedCreateInput),
      registeredClinicId: clinicId,
      createdById: ctx.doctorId,
      createdAt: registeredAt,
    },
  });

  // ---- consents ------------------------------------------------------------
  const consent = (consentType: 'DATA_PROCESSING' | 'TREATMENT' | 'CLINICAL_PHOTOGRAPHY' | 'REMINDER', channel?: 'SMS' | 'EMAIL', withdrawn = false) => ({
    patientId,
    consentType,
    channel: channel ?? null,
    isGranted: true,
    captureMethod: 'IN_PERSON' as const,
    consentedAt: registeredAt,
    recordedById: ctx.secretaryId,
    consentVersion: '2026-01',
    ...(withdrawn ? { withdrawnAt: atManila(-5, 11), withdrawnById: ctx.secretaryId } : {}),
  });
  await prisma.patientConsent.createMany({
    data: [
      consent('DATA_PROCESSING'),
      consent('TREATMENT'),
      ...(p.images?.length ? [consent('CLINICAL_PHOTOGRAPHY')] : []),
      ...p.reminders.map((ch) => consent('REMINDER', ch, p.withdrawnReminder)),
    ],
  });

  // ---- allergies (before medications, so the safety check can see them) -----
  const allergyRefs: Array<{ id: string; allergenName: string; severity: 'MILD' | 'MODERATE' | 'SEVERE' }> = [];
  for (const a of p.allergies ?? []) {
    const row = await prisma.allergy.create({
      data: {
        patientId,
        clinicId,
        allergenName: a.allergen,
        reaction: a.reaction,
        severity: a.severity,
        lookupVersion: ctx.referenceVersion,
        recordedById: ctx.doctorId,
        recordedAt: registeredAt,
      },
    });
    allergyRefs.push({ id: row.id, allergenName: a.allergen, severity: a.severity });
  }

  // ---- visits, in date order ------------------------------------------------
  const encounterIds: string[] = [];
  const appointmentIds: Array<string | null> = [];
  const order = p.visits.map((v, i) => ({ v, i })).sort((a, b) => b.v.daysAgo - a.v.daysAgo);

  for (const { v, i } of order) {
    const startedAt = v.daysAgo === 0 ? minutes(now, -45) : atManila(-v.daysAgo, 13 + (i % 3), (i * 10) % 60);
    const encounterId = `${DEMO_PREFIX}enc-${p.key}-${i}`;
    encounterIds[i] = encounterId;

    let appointmentId: string | null = null;
    if (v.booked) {
      appointmentId = `${DEMO_PREFIX}appt-${p.key}-v${i}`;
      await prisma.appointment.create({
        data: {
          id: appointmentId,
          clinicId,
          patientId,
          startsAt: startedAt,
          endsAt: minutes(startedAt, 30),
          reason: v.chiefComplaint.slice(0, 120),
          visitType: v.type === 'PROCEDURE' ? 'Procedure' : v.type === 'NEW_PATIENT' ? 'New patient' : 'Follow-up',
          status: v.signed ? 'COMPLETED' : 'CONFIRMED',
          createdAt: minutes(startedAt, -60 * 24 * 5),
        },
      });
      summary.appointments++;
    }
    appointmentIds[i] = appointmentId;

    await prisma.encounter.create({
      data: {
        id: encounterId,
        patientId,
        clinicId,
        appointmentId,
        attendingDoctorId: ctx.doctorId,
        type: v.type,
        visitDate: dateOnly(-v.daysAgo),
        visitStartedAt: startedAt,
        createdById: ctx.doctorId,
        createdAt: startedAt,
      },
    });
    summary.encounters++;

    const content: NoteContent = {
      chiefComplaint: v.chiefComplaint || null,
      subjective: v.subjective || null,
      objective: v.objective || null,
      assessment: v.assessment || null,
      plan: v.plan || null,
      diagnosisItems: v.diagnoses,
    };
    const noteId = `${DEMO_PREFIX}note-${p.key}-${i}`;
    await prisma.clinicalNote.create({
      data: { id: noteId, encounterId, noteType: 'PRIMARY', authorId: ctx.doctorId, createdAt: startedAt, ...toNoteDbData(content) },
    });

    // Findings go in while the visit is open: signing locks them.
    for (const [eye, field, value, unit] of v.findings) {
      await prisma.examFinding.create({
        data: {
          patientId,
          encounterId,
          clinicId,
          eye,
          fieldName: field,
          valueText: encrypt(value),
          unit: unit ?? null,
          measuredAt: startedAt,
          logmarValue: field === 'VA' ? toLogMAR(value, unit) : null,
          lookupVersion: EXAM_LOOKUP_VERSION,
          recordedById: ctx.doctorId,
          recordedAt: startedAt,
        },
      });
    }

    if (!v.signed) {
      summary.draftNotes++;
      continue;
    }

    const signedAt = minutes(startedAt, 40);
    const note = { encounterId, noteType: 'PRIMARY' as const, parentNoteId: null, addendumReason: null };
    await prisma.clinicalNote.update({
      where: { id: noteId },
      data: {
        status: 'SIGNED',
        signedAt,
        signedById: ctx.doctorId,
        contentHash: signatureHash(note, content, ctx.doctorId, signedAt),
        version: 2,
      },
    });
    summary.signedNotes++;

    if (v.addendum) {
      const header = { encounterId, noteType: 'ADDENDUM' as const, parentNoteId: noteId, addendumReason: v.addendum.reason };
      const addendumContent: NoteContent = {
        chiefComplaint: null,
        subjective: v.addendum.text,
        objective: null,
        assessment: null,
        plan: null,
        diagnosisItems: [],
      };
      const addendumAt = earlier(minutes(startedAt, 60 * 24 * 3), minutes(now, -60));
      await prisma.clinicalNote.create({
        data: {
          id: `${noteId}-addendum`,
          ...header,
          ...toNoteDbData(addendumContent),
          status: 'SIGNED',
          authorId: ctx.doctorId,
          signedById: ctx.doctorId,
          signedAt: addendumAt,
          contentHash: signatureHash(header, addendumContent, ctx.doctorId, addendumAt),
          createdAt: addendumAt,
        },
      });
    }
  }

  // ---- lab results ----------------------------------------------------------
  for (const l of p.labs ?? []) {
    await prisma.labResult.create({
      data: {
        patientId,
        encounterId: l.visit !== undefined ? encounterIds[l.visit] : null,
        clinicId,
        testName: l.test,
        resultValue: encrypt(l.value),
        resultUnit: l.unit,
        referenceRange: l.range ?? null,
        outOfRange: Boolean(evaluateRange(l.value, l.range)),
        collectionDate: dateOnly(-l.daysAgo),
        laboratoryName: l.lab,
        lookupVersion: LAB_LOOKUP_VERSION,
        recordedById: ctx.doctorId,
        recordedAt: atManila(-l.daysAgo, 17),
      },
    });
    summary.labResults++;
  }

  // ---- medications, with the real safety check -------------------------------
  const created: Array<{ id: string; medicationName: string; status: 'ACTIVE' | 'ON_HOLD' | 'DISCONTINUED' }> = [];
  const replaced = new Set((p.medications ?? []).flatMap((m) => (m.replaces !== undefined ? [m.replaces] : [])));
  for (const [i, m] of (p.medications ?? []).entries()) {
    const status = m.status ?? 'ACTIVE';
    const alerts = checkMedicationSafety({
      medicationName: m.name,
      allergies: allergyRefs,
      currentMedications: created.filter((c) => c.status !== 'DISCONTINUED'),
    });
    const recordedAt = atManila(-m.startDaysAgo, 15);
    const ack = alerts.length
      ? {
          acknowledgedAt: recordedAt.toISOString(),
          acknowledgedById: ctx.doctorId,
          referenceVersion: ctx.referenceVersion,
          ...(m.ackReason ? { reason: m.ackReason } : {}),
          alerts,
        }
      : null;
    const row = await prisma.medication.create({
      data: {
        patientId,
        clinicId,
        medicationName: m.name,
        strength: m.strength ?? null,
        dose: m.dose,
        frequency: m.frequency,
        route: m.route,
        instructions: m.instructions ?? null,
        indication: m.indication ?? null,
        startDate: dateOnly(-m.startDaysAgo),
        endDate: m.endDaysAgo !== undefined ? dateOnly(-m.endDaysAgo) : null,
        status,
        prescribingDoctor: DOCTOR_NAME,
        source: m.source ?? 'PRESCRIBED_HERE',
        lookupVersion: ctx.referenceVersion,
        safetyAcknowledgements: ack ? (ack as unknown as Prisma.InputJsonValue) : undefined,
        isCurrent: !replaced.has(i),
        supersedesMedicationId: m.replaces !== undefined ? created[m.replaces]?.id : undefined,
        recordedById: ctx.doctorId,
        recordedAt,
      },
    });
    created.push({ id: row.id, medicationName: m.name, status });
    summary.medications++;
    if (ack) {
      summary.alertCases.push(`${p.firstName} ${p.lastName}: ${m.name} (${alerts.map((a) => `${a.severity} ${a.type}`).join(', ')})`);
      await recordAudit(
        { ...SYSTEM_ACTOR, userId: ctx.doctorId, userRole: 'DOCTOR' },
        {
          action: AuditActions.MEDICATION_SAFETY_ALERTS_ACKNOWLEDGED,
          resourceType: 'Medication',
          resourceId: row.id,
          metadata: {
            doctorId: ctx.doctorId,
            acknowledgedAt: ack.acknowledgedAt,
            patientId,
            clinicId,
            medicationName: m.name,
            change: 'CREATED',
            referenceVersion: ctx.referenceVersion,
            reasonGiven: Boolean(m.ackReason),
            alerts: alerts as unknown as Prisma.InputJsonValue,
          },
        },
      );
    }
  }

  // ---- other appointments (upcoming, cancelled, no-show) --------------------
  for (const [i, a] of (p.appointments ?? []).entries()) {
    const startsAt = atManila(a.daysFromNow, a.hour);
    await prisma.appointment.create({
      data: {
        id: `${DEMO_PREFIX}appt-${p.key}-x${i}`,
        clinicId,
        patientId,
        startsAt,
        endsAt: minutes(startsAt, 30),
        reason: a.reason,
        visitType: a.visitType,
        status: a.status,
        cancelReason: a.cancelReason ?? null,
        createdAt: earlier(minutes(startsAt, -60 * 24 * 7), now),
      },
    });
    summary.appointments++;
  }

  // ---- follow-ups -------------------------------------------------------------
  for (const f of p.followUps ?? []) {
    const status = f.status ?? 'OPEN';
    await prisma.followUp.create({
      data: {
        patientId,
        clinicId,
        encounterId: f.visit !== undefined ? encounterIds[f.visit] : null,
        taskType: f.taskType,
        reason: f.reason,
        dueDate: dateOnly(f.dueInDays),
        priority: f.priority,
        status,
        closureNote: f.closureNote ?? null,
        createdById: ctx.doctorId,
        ...(status === 'COMPLETED' ? { completedById: ctx.secretaryId, completedAt: minutes(now, -60 * 24 * 20) } : {}),
      },
    });
    if (status !== 'OPEN') summary.followUps.closed++;
    else if (f.dueInDays < 0) summary.followUps.overdue++;
    else if (f.dueInDays <= 7) summary.followUps.dueSoon++;
    else summary.followUps.later++;
  }

  // ---- clinical images --------------------------------------------------------
  for (const [i, img] of (p.images ?? []).entries()) {
    if (summary.imagesSkipped) break;
    const imageId = `${DEMO_PREFIX}img-${p.key}-${i}`;
    const fileName = `${img.kind}-${i + 1}.png`;
    const storageKey = `patients/${patientId}/${imageId}-${fileName}`;
    const bytes = samplePng(img.kind);
    try {
      await putObjectEncrypted(storageKey, bytes, 'image/png');
    } catch (err) {
      summary.imagesSkipped = true;
      console.warn(
        // The storage error text can include the endpoint and request details, so only its kind is printed.
        `[demo-seed] WARNING: could not upload sample images (${safeErrorSummary(err)}). Check the S3_* settings. Continuing without images.`,
      );
      break;
    }
    const takenAt = img.visit !== undefined ? atManila(-(p.visits[img.visit]?.daysAgo ?? 0), 14) : now;
    await prisma.clinicalImage.create({
      data: {
        id: imageId,
        patientId,
        appointmentId: img.visit !== undefined ? (appointmentIds[img.visit] ?? null) : null,
        uploadedById: ctx.doctorId,
        storageKey,
        fileName,
        mimeType: 'image/png',
        sizeBytes: bytes.byteLength,
        caption: img.caption,
        status: 'ACTIVE',
        createdAt: earlier(takenAt, now),
      },
    });
    summary.images++;
  }
}

export function printSummary(s: SeedSummary, log: (msg: string) => void = console.log) {
  log('');
  log('Demo data loaded.');
  log(`  patients ${s.patients}, visits ${s.encounters} (${s.signedNotes} signed, ${s.draftNotes} draft), lab results ${s.labResults},`);
  log(`  medications ${s.medications}, appointments ${s.appointments}, images ${s.images}${s.imagesSkipped ? ' (skipped: storage unreachable)' : ''}`);
  log(`  follow-ups: ${s.followUps.overdue} overdue, ${s.followUps.dueSoon} due within a week, ${s.followUps.later} later, ${s.followUps.closed} closed`);
  log('  allergy / safety alert cases:');
  for (const c of s.alertCases) log(`    - ${c}`);
  log('');
  // No credentials here: the demo seed never creates an account that can sign in.
  if (s.pendingApplicant) log(`  ${s.pendingApplicant} is waiting in the S18 approval queue (cannot sign in).`);
}
