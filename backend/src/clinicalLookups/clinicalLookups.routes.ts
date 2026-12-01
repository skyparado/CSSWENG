import { Router } from 'express';
import { ExamFieldListSchema } from '@clinic/schemas';
import { prisma } from '../prisma.js';
import { asyncHandler } from '../http.js';
import { requireAuth, requireRole, currentUser } from '../auth/guards.js';
import { AuditActions } from '../audit/actions.js';
import { actorFromRequest, recordAudit } from '../audit/record.js';
import { activeExamFields, examFieldHistory, publishExamFields } from './lookup.service.js';

/**
 * Maintenance of the clinical lookup lists (SRS 4.2). Reading the active list
 * is open to any signed-in user, because the examination form needs it to draw
 * its rows. Publishing is Doctor only: the Secretary records measurements but
 * does not decide what is measured.
 */
export const clinicalLookupsRouter = Router();
clinicalLookupsRouter.use(requireAuth);

/** GET /api/clinical-lookups/exam-fields — the list in force. */
clinicalLookupsRouter.get(
  '/exam-fields',
  asyncHandler(async (_req, res) => {
    const active = await activeExamFields(prisma);
    res.json({ version: active.version, published: active.published, rows: active.rows });
  }),
);

/** GET /api/clinical-lookups/exam-fields/history — who changed it and when. */
clinicalLookupsRouter.get(
  '/exam-fields/history',
  requireRole('DOCTOR'),
  asyncHandler(async (_req, res) => {
    res.json({ items: await examFieldHistory(prisma) });
  }),
);

/**
 * POST /api/clinical-lookups/exam-fields — publish an edited list.
 *
 * Nothing is overwritten: this adds the next version, and findings already
 * recorded keep pointing at the version they were taken under. Removing a row
 * stops it being offered on new visits and leaves old findings readable.
 */
clinicalLookupsRouter.post(
  '/exam-fields',
  requireRole('DOCTOR'),
  asyncHandler(async (req, res) => {
    const rows = ExamFieldListSchema.parse(req.body?.rows);
    const user = currentUser(req);

    const published = await prisma.$transaction((tx) => publishExamFields(tx, rows, user.userId));

    await recordAudit(actorFromRequest(req), {
      action: AuditActions.EXAM_LOOKUP_PUBLISHED,
      resourceType: 'ClinicalLookup',
      resourceId: `EXAM_FIELD:${published.version}`,
      metadata: { version: published.version, fieldCount: published.rows.length },
    });

    res.status(201).json({ version: published.version, published: true, rows: published.rows });
  }),
);
