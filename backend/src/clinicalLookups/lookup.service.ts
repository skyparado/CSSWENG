import {
  BASELINE_EXAM_ROWS,
  EXAM_LOOKUP_VERSION,
  ExamFieldListSchema,
  examFieldsFromRows,
  type ExamFieldList,
  type ExamFieldListInput,
} from '@clinic/schemas';
import { HttpError } from '../http.js';

/**
 * The examination field list the Doctor maintains (SRS 4.2, SDD review M11).
 *
 * Versions are immutable. Publishing an edit writes the next version instead of
 * changing a row, which is what lets a finding keep its `lookupVersion` and
 * still resolve the units it was recorded under. Version 1 is the list bundled
 * in @clinic/schemas, so a database with no published version behaves exactly
 * as the old hardcoded list did and nothing has to be seeded.
 */

/**
 * Only the delegate this module touches. The process client is $extends-ed, so
 * it is not a plain PrismaClient, and the callers pass narrow slices of it; a
 * Pick accepts the real client, a transaction client and a test double alike.
 */
type Db = Pick<typeof import('../prisma.js').prisma, 'clinicalLookup'>;
/** Publishing also takes the advisory lock, so it needs raw SQL as well. */
type PublishDb = Db & Pick<typeof import('../prisma.js').prisma, '$executeRaw'>;

/** Guards the read-max-then-insert in publishExamFields against a double publish. */
const PUBLISH_LOCK_KEY = 918_273_641;

export interface ActiveExamFields {
  version: number;
  /** Keyed, for validation and for labelling a finding. */
  fields: ExamFieldList;
  /** Ordered, for the examination form and the maintenance screen. */
  rows: ExamFieldListInput;
  /** False while the clinic is still on the bundled starter list. */
  published: boolean;
}

const BASELINE: ActiveExamFields = {
  version: EXAM_LOOKUP_VERSION,
  fields: examFieldsFromRows(BASELINE_EXAM_ROWS),
  rows: BASELINE_EXAM_ROWS,
  published: false,
};

/**
 * The list in force now. A stored row is re-validated on read: it is JSON, and
 * a version published before a rule was added here would otherwise reach the
 * form unchecked. A row that no longer parses falls back to the baseline rather
 * than leaving the examination screen with no fields at all.
 */
export async function activeExamFields(db: Db): Promise<ActiveExamFields> {
  const latest = await db.clinicalLookup.findFirst({
    where: { kind: 'EXAM_FIELD' },
    orderBy: { version: 'desc' },
    select: { version: true, data: true },
  });
  if (!latest) return BASELINE;

  const parsed = ExamFieldListSchema.safeParse(latest.data);
  if (!parsed.success) return BASELINE;

  return {
    version: latest.version,
    fields: examFieldsFromRows(parsed.data),
    rows: parsed.data,
    published: true,
  };
}

/**
 * Publish an edited list as the next version. Rows are validated by the caller
 * so the error reaches the form as a field error; this re-parses anyway because
 * the stored shape is the one thing a later read depends on.
 */
export async function publishExamFields(
  db: PublishDb,
  rows: ExamFieldListInput,
  approvedById: string,
): Promise<{ version: number; rows: ExamFieldListInput }> {
  const parsed = ExamFieldListSchema.safeParse(rows);
  if (!parsed.success) throw new HttpError(400, 'The examination list is not valid');

  await db.$executeRaw`SELECT pg_advisory_xact_lock(${PUBLISH_LOCK_KEY})`;

  const latest = await db.clinicalLookup.findFirst({
    where: { kind: 'EXAM_FIELD' },
    orderBy: { version: 'desc' },
    select: { version: true },
  });
  // The baseline occupies version 1 whether or not it was ever written, so the
  // first published version is 2 and never collides with a finding stamped 1.
  const version = Math.max(latest?.version ?? EXAM_LOOKUP_VERSION, EXAM_LOOKUP_VERSION) + 1;

  await db.clinicalLookup.create({
    data: { kind: 'EXAM_FIELD', version, data: parsed.data, approvedById },
  });

  return { version, rows: parsed.data };
}

/** Every published version, newest first, for the history panel. */
export async function examFieldHistory(db: Db) {
  return db.clinicalLookup.findMany({
    where: { kind: 'EXAM_FIELD' },
    orderBy: { version: 'desc' },
    take: 20,
    select: {
      version: true,
      approvedAt: true,
      approvedBy: { select: { id: true, fullName: true } },
    },
  });
}

/**
 * Fields as of a given version, for reading an old finding back. An exact
 * version is used when it is stored; otherwise the baseline, because version 1
 * is the bundled list and anything missing predates this table.
 */
export async function examFieldsAtVersion(db: Db, version: number): Promise<ExamFieldList> {
  if (version <= EXAM_LOOKUP_VERSION) return BASELINE.fields;
  const row = await db.clinicalLookup.findUnique({
    where: { kind_version: { kind: 'EXAM_FIELD', version } },
    select: { data: true },
  });
  if (!row) return BASELINE.fields;
  const parsed = ExamFieldListSchema.safeParse(row.data);
  return parsed.success ? examFieldsFromRows(parsed.data) : BASELINE.fields;
}
