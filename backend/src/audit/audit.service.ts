import type { AuditLog } from '@prisma/client';
import { prisma } from '../prisma.js';
import { computeEntryHash, type HashableEntry } from './hashChain.js';
import { AuditActions } from './actions.js';

/**
 * Everything a caller supplies when writing an audit entry. createdAt,
 * previousHash and entryHash are computed inside writeAudit.
 */
export type AuditInput = Omit<HashableEntry, 'createdAt'>;

/**
 * Advisory lock key used to serialise writes against the chain. Any constant
 * will do; it is a per-session Postgres advisory lock, not a row lock.
 */
const WRITE_LOCK_KEY = 723842137;

export function lockAuditChain(tx: AuditTx) {
  return tx.$executeRaw`SELECT pg_advisory_xact_lock(${WRITE_LOCK_KEY})`;
}

/** A transaction client, so an audit row can commit or roll back with the change it records. */
export type AuditTx = Omit<
  typeof prisma,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>;

/**
 * Append a row to the audit log, computing previousHash and entryHash under a
 * transactional advisory lock so concurrent writers chain in a serial order.
 *
 * Pass `tx` to write inside the caller's transaction: the audit row then
 * commits or rolls back together with the business change it describes.
 */
export async function writeAudit(input: AuditInput, tx?: AuditTx) {
  const run = async (db: AuditTx) => {
    await lockAuditChain(db);

    const latest = await db.auditLog.findFirst({
      orderBy: { createdAt: 'desc' },
      select: { entryHash: true, createdAt: true },
    });
    const previousHash = latest?.entryHash ?? '';
    const createdAt = new Date(Math.max(Date.now(), latest ? latest.createdAt.getTime() + 1 : 0));

    const entryHash = computeEntryHash({ ...input, createdAt }, previousHash);

    return db.auditLog.create({
      data: {
        ...input,
        metadata: (input.metadata ?? null) as any,
        createdAt,
        previousHash,
        entryHash,
      },
    });
  };

  if (tx) return run(tx);
  return prisma.$transaction(run, { timeout: 15000 });
}

/**
 * Walk the chain from oldest to newest and confirm every entry's previousHash
 * matches the prior row's entryHash and every entry's entryHash matches the
 * recomputed hash. Returns details of any breakages found.
 */
export type ChainBreakage = {
  id: string;
  createdAt: Date;
  reason: 'wrong_previous_hash' | 'wrong_entry_hash';
};

export async function verifyChain(): Promise<{
  ok: boolean;
  total: number;
  breakages: ChainBreakage[];
}> {
  const entries = await prisma.auditLog.findMany({
    orderBy: { createdAt: 'asc' },
  });

  return verifyEntries(entries);
}

export function verifyEntries(entries: AuditLog[]) {
  // After a retention purge (maintenance/purge.ts) the oldest surviving entry
  // points at a deleted one. The purge records the last deleted entry's hash in
  // its own audit entry, so the chain is accepted from that anchor, and only
  // if the anchor really is on record: an arbitrary previousHash is still a break.
  let previousHash = '';
  const first = entries[0];
  if (first && first.previousHash !== '') {
    const anchors = new Set(
      entries
        .filter((e) => e.action === 'RETENTION_PURGE')
        .map((e) => e.metadata as { target?: string; lastPurgedEntryHash?: string } | null)
        .filter((m) => m?.target === 'audit' && typeof m.lastPurgedEntryHash === 'string')
        .map((m) => m?.lastPurgedEntryHash as string),
    );
    if (anchors.has(first.previousHash)) previousHash = first.previousHash;
  }
  const breakages: ChainBreakage[] = [];

  for (const entry of entries) {
    if (entry.previousHash !== previousHash) {
      breakages.push({
        id: entry.id,
        createdAt: entry.createdAt,
        reason: 'wrong_previous_hash',
      });
    }
    const expected = computeEntryHash(
      {
        userId: entry.userId,
        userEmail: entry.userEmail,
        userRole: entry.userRole,
        action: entry.action,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId,
        method: entry.method,
        path: entry.path,
        statusCode: entry.statusCode,
        ipAddress: entry.ipAddress,
        userAgent: entry.userAgent,
        metadata: entry.metadata,
        createdAt: entry.createdAt,
      },
      previousHash,
    );
    if (entry.entryHash !== expected) {
      breakages.push({
        id: entry.id,
        createdAt: entry.createdAt,
        reason: 'wrong_entry_hash',
      });
    }
    // The chain continues from the row's stored entryHash, not the recomputed
    // one — so later rows aren't double-counted as broken just because an
    // earlier row was tampered with.
    previousHash = entry.entryHash;
  }

  return { ok: breakages.length === 0, total: entries.length, breakages };
}

/* ----------------------------- Query helpers ------------------------------ */

export type AuditListQuery = {
  page: number;
  pageSize: number;
  userId?: string;
  action?: string;
  resourceType?: string;
  resourceId?: string;
  clinicId?: string;
  q?: string;
  hideHttpNoise?: boolean;
  from?: Date;
  to?: Date;
};

/**
 * Build the Prisma where clause shared by the list and the export endpoints,
 * so a CSV or PDF always covers exactly the rows the screen was showing.
 */
async function buildAuditWhere(query: AuditListQuery) {
  const {
    userId,
    action,
    resourceType,
    resourceId,
    clinicId,
    q,
    hideHttpNoise,
    from,
    to,
  } = query;

  // An exact action filter wins over the noise toggle, since both target the
  // same column and asking for one specific action is the narrower request.
  const actionFilter = action
    ? { action }
    : hideHttpNoise
      ? // HTTP_REQUEST is written for every request by the middleware. Useful
        // for forensics, useless when scanning for who approved an account.
        { action: { not: AuditActions.HTTP_REQUEST } }
      : {};

  // Many entries store only the user id (refusals, clinic changes, sign-out),
  // so a search for a person also matches the ids of accounts whose email or
  // username contains the text.
  const matchingAccounts = q
    ? await prisma.user.findMany({
        where: { OR: [{ email: { contains: q, mode: 'insensitive' } }, { username: { contains: q, mode: 'insensitive' } }] },
        select: { id: true },
        take: 200,
      })
    : [];

  return {
    ...(userId ? { userId } : {}),
    ...actionFilter,
    ...(resourceType ? { resourceType } : {}),
    ...(resourceId ? { resourceId } : {}),
    // Clinic lives in the metadata payload, which is covered by the hash
    // chain, so filtering on it does not need a column of its own.
    ...(clinicId
      ? { metadata: { path: ['clinicId'], equals: clinicId } }
      : {}),
    ...(q
      ? {
          OR: [
            { userEmail: { contains: q, mode: 'insensitive' as const } },
            { action: { contains: q, mode: 'insensitive' as const } },
            { path: { contains: q, mode: 'insensitive' as const } },
            { resourceId: { contains: q, mode: 'insensitive' as const } },
            ...(matchingAccounts.length ? [{ userId: { in: matchingAccounts.map((a) => a.id) } }] : []),
          ],
        }
      : {}),
    ...(from || to
      ? {
          createdAt: {
            ...(from ? { gte: from } : {}),
            ...(to ? { lte: to } : {}),
          },
        }
      : {}),
  };
}

/**
 * The account behind each entry that recorded a user id but no email, looked
 * up for display only. The stored entry, and so its hash, is never changed.
 */
async function accountsFor(rows: Array<{ userId: string | null; userEmail: string | null }>) {
  const ids = [...new Set(rows.filter((r) => r.userId && !r.userEmail).map((r) => r.userId!))];
  if (!ids.length) return new Map<string, { username: string; email: string }>();
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, username: true, email: true } });
  return new Map(users.map((u) => [u.id, { username: u.username, email: u.email }]));
}

export async function listAudit(query: AuditListQuery) {
  const { page, pageSize } = query;
  const where = await buildAuditWhere(query);
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.auditLog.count({ where }),
  ]);
  const accounts = await accountsFor(items);
  return {
    items: items.map((item) => ({ ...item, account: item.userId ? accounts.get(item.userId) ?? null : null })),
    total, page, pageSize,
  };
}

/**
 * Every matching entry, oldest first, for export. Capped so one careless
 * unfiltered export cannot pull an unbounded table into memory; the response
 * says when the cap was hit so the doctor knows to narrow the date range.
 */
export const EXPORT_ROW_CAP = 10000;

export async function listAuditForExport(query: AuditListQuery): Promise<{
  rows: Array<Awaited<ReturnType<typeof prisma.auditLog.findMany>>[number] & { account: string | null }>;
  total: number;
  truncated: boolean;
}> {
  const where = await buildAuditWhere(query);
  const [found, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'asc' },
      take: EXPORT_ROW_CAP,
    }),
    prisma.auditLog.count({ where }),
  ]);
  const accounts = await accountsFor(found);
  const rows = found.map((row) => ({ ...row, account: row.userId ? accounts.get(row.userId)?.email ?? null : null }));
  return { rows, total, truncated: total > rows.length };
}
