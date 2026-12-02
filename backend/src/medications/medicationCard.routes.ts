import { Router } from 'express';
import { z } from 'zod';
import { idSchema } from '@clinic/schemas';
import { prisma } from '../prisma.js';
import { asyncHandler, notFound, validate } from '../http.js';
import { currentUser, requireAuth, requireRole } from '../auth/guards.js';
import { AuditActions } from '../audit/actions.js';
import { recordEvent } from '../audit/record.js';
import { decrypt } from '../lib/fieldCrypto.js';
import { formatPatientNumber } from '../patients/patient.normalize.js';
import { renderHtmlToPdf } from '../documents/pdf.service.js';
import { fmtDate } from '../documents/templateShared.js';
import { renderMedicationCardHtml, type CardMedicine } from '../documents/medicationCardTemplate.js';

/**
 * GET /api/medications/card?patientId= returns the patient medication card as a
 * PDF (FR-5.6.13). Doctor only, like the rest of the medication data. The card
 * is not stored and not signed in the system; it is printed and signed by hand.
 */
export const medicationCardRouter = Router();

medicationCardRouter.use(requireAuth, requireRole('DOCTOR'));

medicationCardRouter.get(
  '/',
  validate(z.object({ patientId: idSchema }), 'query'),
  asyncHandler(async (req, res) => {
    const { patientId } = req.query as unknown as { patientId: string };
    const user = currentUser(req);

    const patient = await prisma.patient.findUnique({ where: { id: patientId } });
    if (!patient || patient.voidedAt) throw notFound('Patient not found');

    const [medicines, allergies, clinic] = await Promise.all([
      prisma.medication.findMany({
        where: { patientId, isCurrent: true, status: { in: ['ACTIVE', 'ON_HOLD'] } },
        orderBy: [{ status: 'asc' }, { medicationName: 'asc' }],
      }),
      prisma.allergy.findMany({ where: { patientId, voidedAt: null }, orderBy: { recordedAt: 'asc' } }),
      prisma.clinic.findUnique({ where: { id: user.activeClinicId ?? patient.registeredClinicId } }),
    ]);

    const middle = patient.middleName ? ` ${decrypt(patient.middleName)}` : '';
    const dob = decrypt(patient.dateOfBirth);
    const html = renderMedicationCardHtml({
      patientName: `${decrypt(patient.firstName)}${middle} ${decrypt(patient.lastName)}`,
      patientNumber: formatPatientNumber(patient.patientSeq),
      dateOfBirth: dob ? fmtDate(new Date(`${dob}T00:00:00Z`)) : undefined,
      clinicName: clinic?.name ?? '',
      clinicAddress: clinic?.address ?? undefined,
      clinicPhone: clinic?.phone ?? undefined,
      printedOn: new Date(),
      medicines: medicines.map((m) => ({
        medicationName: m.medicationName,
        strength: m.strength,
        dose: m.dose,
        frequency: m.frequency,
        route: m.route,
        instructions: m.instructions,
        startDate: m.startDate,
        status: m.status as CardMedicine['status'],
      })),
      allergies: allergies.map((a) => ({ allergenName: a.allergenName, reaction: a.reaction, severity: a.severity })),
    });
    const pdf = await renderHtmlToPdf(html);

    recordEvent(req, res, {
      action: AuditActions.MEDICATION_CARD_PRINTED,
      resourceType: 'Patient',
      resourceId: patientId,
      metadata: { medicines: medicines.length, allergies: allergies.length },
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="medication-card-${formatPatientNumber(patient.patientSeq)}.pdf"`);
    res.send(pdf);
  }),
);
