import type { Prisma, UserStatus } from '@prisma/client';
import { prisma } from '../prisma.js';
import { badRequest, notFound, HttpError } from '../http.js';
import { assertPasswordAcceptable, nextPasswordHistory } from '../auth/passwordPolicy.js';
import { hashPassword, verifyPassword } from '../auth/auth.service.js';
import { isDevSeedIdentity, isProductionRuntime } from '../auth/devSeedIdentities.js';
import type {
  AdminUser,
  UserCreate,
  UserListQuery,
  UserUpdate,
} from '@clinic/schemas';

/**
 * Service layer for user administration. All functions assume the caller has
 * already been authorized as a Doctor by the route-level middleware.
 */

/** Columns the API ever returns. Excludes passwordHash and lockout internals. */
const PUBLIC_SELECT = {
  id: true,
  username: true,
  email: true,
  fullName: true,
  role: true,
  status: true,
  requestedRole: true,
  approvedById: true,
  approvedAt: true,
  lockedUntil: true,
  mustResetPassword: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  // Which clinics this account may work in (US-04, US-06, SDD gap H2).
  clinics: { select: { clinicId: true } },
} as const;

/**
 * Exactly what PUBLIC_SELECT returns. Spelled out rather than derived from
 * the model, because the select now pulls in a relation as well as columns.
 */
type PublicUser = Prisma.UserGetPayload<{ select: typeof PUBLIC_SELECT }>;

/** Narrow a Prisma row down to the shape the API returns. */
function toPublic(user: PublicUser): AdminUser {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    status: user.status,
    requestedRole: user.requestedRole,
    approvedById: user.approvedById,
    approvedAt: user.approvedAt,
    clinicIds: user.clinics.map((c) => c.clinicId),
    lockedUntil: user.lockedUntil,
    mustResetPassword: user.mustResetPassword,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export async function listUsers(query: UserListQuery): Promise<{
  items: AdminUser[];
  total: number;
  page: number;
  pageSize: number;
}> {
  const { page, pageSize, status, role } = query;
  const where = {
    ...(status ? { status } : {}),
    ...(role ? { role } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: PUBLIC_SELECT,
      orderBy: [{ createdAt: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.user.count({ where }),
  ]);
  return { items: rows.map(toPublic), total, page, pageSize };
}

export async function getUser(id: string): Promise<AdminUser> {
  const user = await prisma.user.findUnique({ where: { id }, select: PUBLIC_SELECT });
  if (!user) throw notFound('User not found');
  return toPublic(user);
}

export async function createUser(
  input: UserCreate,
  actingDoctorId?: string,
): Promise<AdminUser> {
  // A development seed identity is refused at sign-in in production, so an
  // account made with one could never be used. Say so now instead.
  if (isProductionRuntime() && isDevSeedIdentity(input)) {
    throw badRequest('That username or email is reserved for local development. Choose another.');
  }

  // Case-insensitive, so a row saved before emails were lowercased still counts.
  const existingEmail = await prisma.user.findFirst({
    where: { email: { equals: input.email, mode: 'insensitive' } },
    select: { id: true },
  });
  if (existingEmail) throw badRequest('A user with that email already exists');

  const existingUsername = await prisma.user.findUnique({
    where: { username: input.username },
  });
  if (existingUsername) throw badRequest('That username is already taken');

  await assertPasswordAcceptable(input.password, {
    username: input.username,
    email: input.email,
    fullName: input.fullName,
  });

  const passwordHash = await hashPassword(input.password);
  const user = await prisma.user.create({
    data: {
      username: input.username,
      email: input.email,
      fullName: input.fullName,
      role: input.role,
      passwordHash,
      // Doctor-created accounts skip the approval queue, so the requested and
      // granted role are the same and the doctor who made it is the approver.
      requestedRole: input.role,
      status: 'ACTIVE',
      approvedById: actingDoctorId ?? null,
      approvedAt: new Date(),
      // The doctor reads this password out loud to the person, so it is
      // temporary by definition: they must set their own before working.
      mustResetPassword: true,
    },
    select: PUBLIC_SELECT,
  });
  return toPublic(user);
}

export async function updateUser(id: string, input: UserUpdate): Promise<AdminUser> {
  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) throw notFound('User not found');

  const user = await prisma.user.update({
    where: { id },
    data: {
      ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
      ...(input.role !== undefined ? { role: input.role } : {}),
    },
    select: PUBLIC_SELECT,
  });
  return toPublic(user);
}

/* ----------------------- Status-transition operations --------------------- */

async function transitionStatus(
  id: string,
  allowedFrom: UserStatus[],
  nextStatus: UserStatus,
  extra: Record<string, unknown> = {},
): Promise<AdminUser> {
  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) throw notFound('User not found');

  if (!allowedFrom.includes(existing.status)) {
    throw badRequest(
      `Cannot move a ${existing.status} account to ${nextStatus}. ` +
        `Allowed from: ${allowedFrom.join(', ')}.`,
    );
  }

  const user = await prisma.user.update({
    where: { id },
    data: { status: nextStatus, ...extra },
    select: PUBLIC_SELECT,
  });
  return toPublic(user);
}

/**
 * PENDING -> ACTIVE. `grantedRole` lets the doctor hand out a different role
 * than the one the account asked for; leaving it off keeps the existing role.
 * Either way the enforced role is `role`, never `requestedRole`.
 */
export async function approveUser(
  id: string,
  actingDoctorId?: string,
  grantedRole?: AdminUser['role'],
  clinicIds?: string[],
): Promise<AdminUser> {
  const approved = await transitionStatus(id, ['PENDING'], 'ACTIVE', {
    approvedById: actingDoctorId ?? null,
    approvedAt: new Date(),
    ...(grantedRole ? { role: grantedRole } : {}),
  });

  // The user-to-clinic authorization step US-04 and US-06 ask for. Left off,
  // the account is approved with no clinics and the Secretary is told to ask
  // the Doctor for one, rather than silently seeing every clinic.
  if (clinicIds) {
    return assignClinics(id, clinicIds);
  }
  return approved;
}

/**
 * Replace the set of clinics an account may work in.
 *
 * A replace rather than an add so the call is idempotent and the Doctor can
 * see exactly what the account will end up with. Unknown or inactive clinic
 * ids are rejected instead of ignored, otherwise a typo would quietly grant
 * nothing.
 */
export async function assignClinics(
  id: string,
  clinicIds: string[],
): Promise<AdminUser> {
  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) throw notFound('User not found');

  const unique = [...new Set(clinicIds)];
  if (unique.length > 0) {
    const found = await prisma.clinic.findMany({
      where: { id: { in: unique }, isActive: true },
      select: { id: true },
    });
    if (found.length !== unique.length) {
      const known = new Set(found.map((c) => c.id));
      const missing = unique.filter((cid) => !known.has(cid));
      throw badRequest(
        `Unknown or inactive clinic: ${missing.join(', ')}`,
      );
    }
  }

  // One transaction so a failure cannot leave the account with a partial set,
  // which would silently widen or narrow access.
  await prisma.$transaction([
    prisma.userClinic.deleteMany({ where: { userId: id } }),
    ...(unique.length > 0
      ? [
          prisma.userClinic.createMany({
            data: unique.map((clinicId) => ({ userId: id, clinicId })),
          }),
        ]
      : []),
  ]);

  const user = await prisma.user.findUniqueOrThrow({
    where: { id },
    select: PUBLIC_SELECT,
  });
  return toPublic(user);
}

export function rejectUser(id: string, actingDoctorId?: string): Promise<AdminUser> {
  return transitionStatus(id, ['PENDING'], 'REJECTED', {
    approvedById: actingDoctorId ?? null,
    approvedAt: new Date(),
  });
}

export function revokeUser(id: string): Promise<AdminUser> {
  return transitionStatus(id, ['ACTIVE', 'LOCKED'], 'REVOKED');
}

export function reinstateUser(id: string): Promise<AdminUser> {
  // Reinstating a REVOKED or REJECTED account clears any stale lockout state.
  return transitionStatus(id, ['REVOKED', 'REJECTED'], 'ACTIVE', {
    failedLoginAttempts: 0,
    firstFailedLoginAt: null,
    lockedUntil: null,
  });
}

export function unlockUser(id: string): Promise<AdminUser> {
  // Doctor manually unlocks an account that hit the failed-login threshold.
  return transitionStatus(id, ['LOCKED'], 'ACTIVE', {
    failedLoginAttempts: 0,
    firstFailedLoginAt: null,
    lockedUntil: null,
  });
}

export async function resetPassword(id: string, newPassword: string): Promise<AdminUser> {
  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) throw notFound('User not found');

  await assertPasswordAcceptable(newPassword, {
    username: existing.username,
    email: existing.email,
    fullName: existing.fullName,
    passwordHash: existing.passwordHash,
    passwordHistory: existing.passwordHistory,
  });

  const passwordHash = await hashPassword(newPassword);
  const user = await prisma.user.update({
    where: { id },
    data: {
      passwordHash,
      passwordHistory: nextPasswordHistory(existing.passwordHash, existing.passwordHistory),
      // The doctor hands this one over in person, so it is temporary too.
      mustResetPassword: true,
      // A password reset also clears lockout counters.
      failedLoginAttempts: 0,
      firstFailedLoginAt: null,
      lockedUntil: null,
    },
    select: PUBLIC_SELECT,
  });
  return toPublic(user);
}

/**
 * An account changing its own password. Clears the forced-reset flag, which is
 * the only way to clear it, and records the replaced hash so it cannot come
 * back within the history window.
 */
export async function changeOwnPassword(
  id: string,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) throw notFound('User not found');

  const ok = await verifyPassword(existing.passwordHash, currentPassword);
  if (!ok) throw badRequest('Current password is incorrect');

  await assertPasswordAcceptable(newPassword, {
    username: existing.username,
    email: existing.email,
    fullName: existing.fullName,
    passwordHash: existing.passwordHash,
    passwordHistory: existing.passwordHistory,
  });

  await prisma.user.update({
    where: { id },
    data: {
      passwordHash: await hashPassword(newPassword),
      passwordHistory: nextPasswordHistory(existing.passwordHash, existing.passwordHistory),
      mustResetPassword: false,
    },
  });
}

/** Doctor forces an account to set a new password before it can work again. */
export async function forcePasswordReset(id: string): Promise<AdminUser> {
  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) throw notFound('User not found');

  const user = await prisma.user.update({
    where: { id },
    data: { mustResetPassword: true },
    select: PUBLIC_SELECT,
  });
  return toPublic(user);
}
/**
 * Doctor clears another account's authenticator so a new person, or the same
 * person on a new phone, can enroll one at the next sign-in.
 *
 * Done together in one update so there is never a moment where the old
 * holder could still sign in without an authenticator:
 *   - the enrolled key and its replay counter are cleared
 *   - a temporary password replaces the old one, and must be changed
 *   - lockout counters are cleared, since a lost phone often follows a lockout
 * Every existing session for the account ends on its next request, because
 * sessions are tied to the key that was enrolled (see sessionRefresh.ts).
 *
 * A doctor cannot reset her own authenticator here: it would let anyone at an
 * unlocked desk replace her second factor. docs/MFA-RECOVERY.md covers that case.
 */
export async function resetAuthenticator(
  id: string,
  actingDoctorId: string | undefined,
  doctorPassword: string,
  newPassword: string,
): Promise<{ user: AdminUser; hadAuthenticator: boolean }> {
  if (!actingDoctorId) throw new HttpError(401, 'Not authenticated');
  if (id === actingDoctorId) {
    throw badRequest('You cannot reset your own authenticator here. Follow the doctor recovery steps in the demo guide.');
  }

  const doctor = await prisma.user.findUnique({ where: { id: actingDoctorId } });
  if (!doctor || !(await verifyPassword(doctor.passwordHash, doctorPassword))) {
    throw new HttpError(403, 'Your password is incorrect');
  }

  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) throw notFound('User not found');
  if (existing.status !== 'ACTIVE' && existing.status !== 'LOCKED') {
    throw badRequest(`Cannot reset the authenticator of a ${existing.status} account.`);
  }

  await assertPasswordAcceptable(newPassword, {
    username: existing.username,
    email: existing.email,
    fullName: existing.fullName,
    passwordHash: existing.passwordHash,
    passwordHistory: existing.passwordHistory,
  });

  const user = await prisma.user.update({
    where: { id },
    data: {
      mfaSecretEnc: null,
      mfaLastStep: null,
      passwordHash: await hashPassword(newPassword),
      passwordHistory: nextPasswordHistory(existing.passwordHash, existing.passwordHistory),
      mustResetPassword: true,
      status: 'ACTIVE',
      failedLoginAttempts: 0,
      firstFailedLoginAt: null,
      lockedUntil: null,
    },
    select: PUBLIC_SELECT,
  });
  return { user: toPublic(user), hadAuthenticator: existing.mfaSecretEnc !== null };
}
