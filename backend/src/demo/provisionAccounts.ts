import { Prisma } from '@prisma/client';
import { passwordSchema, usernameSchema } from '@clinic/schemas';
import { z } from 'zod';
import { prisma } from '../prisma.js';
import { hashPassword } from '../auth/auth.service.js';
import { assertPasswordAcceptable } from '../auth/passwordPolicy.js';
import { isDevSeedIdentity } from '../auth/devSeedIdentities.js';
import { HttpError } from '../http.js';
import { recordAudit, SYSTEM_ACTOR } from '../audit/record.js';
import { AuditActions } from '../audit/actions.js';
import { DEMO_CLINIC_IDS } from './demoClinics.js';

/**
 * The ONE way the demo doctor and secretary accounts are created.
 *
 * The temporary passwords come from secret environment variables that the
 * operator sets, never from this code, and they are never printed. Each new
 * account must replace its password and enroll an authenticator (MFA is
 * required for every staff account) at its first sign-in. Every later staff
 * account is created by the doctor in S18 User Accounts.
 *
 * Runs two ways, same code:
 *  - On Render at container start (node dist/demo/provisionCli.js --if-configured),
 *    only while the DEMO_DOCTOR_* and DEMO_SECRETARY_* secrets are set. Render's
 *    free plan has no shell, so this is how the accounts reach its database.
 *  - By hand: npm run db:provision-demo --workspace backend.
 *
 * It is safe to leave in the start command: once both accounts exist it
 * changes nothing (no password overwrite, no MFA reset), and if only one of
 * them exists, or a username or email is taken by someone else, it stops
 * without writing anything and says exactly which variable is the problem.
 * It never deletes, renames or resets an existing account to make room.
 */

export interface ProvisionAccountInput {
  username: string;
  email: string;
  password: string;
  /** Shown in the app and on signed notes. Optional: DEMO_DOCTOR_FULL_NAME / DEMO_SECRETARY_FULL_NAME. */
  fullName?: string;
}

export interface ProvisionInput {
  doctor: ProvisionAccountInput;
  secretary: ProvisionAccountInput;
  /** Clinics the secretary may work in. Empty: the demo clinics that already exist. */
  clinicIds: string[];
}

export type ProvisionResult =
  | { status: 'created'; doctorId: string; secretaryId: string; clinicIds: string[] }
  | { status: 'already-provisioned'; doctorId: string; secretaryId: string };

/**
 * Why provisioning refused to write anything. Both are the operator's to fix;
 * neither leaves a half-made account behind.
 *  - invalid-config: a variable is missing or breaks a rule, or a clinic is unknown.
 *  - conflict:       the database already holds something in the way (one of the
 *                    two accounts, or another account with the same username or email).
 */
export type ProvisionErrorKind = 'invalid-config' | 'conflict';

/**
 * An error whose message is safe to print: it names variables and rules, never
 * a password, and never another account's email address.
 */
export class ProvisionError extends Error {
  constructor(
    message: string,
    readonly kind: ProvisionErrorKind = 'invalid-config',
  ) {
    super(message);
  }
}

const ROLES = [
  { key: 'doctor', role: 'DOCTOR', prefix: 'DEMO_DOCTOR_', fullName: 'Demo Doctor' },
  { key: 'secretary', role: 'SECRETARY', prefix: 'DEMO_SECRETARY_', fullName: 'Demo Secretary' },
] as const;

const SECRET_NAMES = ROLES.flatMap((r) => ['USERNAME', 'EMAIL', 'PASSWORD'].map((f) => r.prefix + f));

/**
 * True when the start command should act: a temporary password is set. The
 * usernames alone are not secret and may stay set (the demo data uses them).
 */
export function provisioningConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return !!env.DEMO_DOCTOR_PASSWORD || !!env.DEMO_SECRETARY_PASSWORD;
}

/** True while a temporary password is still sitting in the environment. */
export function temporaryPasswordsPresent(env: NodeJS.ProcessEnv = process.env): boolean {
  return !!env.DEMO_DOCTOR_PASSWORD || !!env.DEMO_SECRETARY_PASSWORD;
}

/**
 * Read and validate the six secrets (plus optional DEMO_CLINIC_IDS). Error
 * messages name the variable and the rule, never the value.
 */
export function readProvisionInput(env: NodeJS.ProcessEnv = process.env): ProvisionInput {
  const missing = SECRET_NAMES.filter((name) => !env[name]);
  if (missing.length) {
    // The usual cause after a successful run: one temporary password was removed and the other was not.
    const onlyPasswords = missing.every((name) => name.endsWith('_PASSWORD'));
    throw new ProvisionError(
      `Missing ${missing.join(', ')}.` +
        (onlyPasswords
          ? ' If the demo accounts already exist, remove the remaining DEMO_*_PASSWORD variable as well; to provision, set both.'
          : ''),
    );
  }

  const read = (prefix: string, defaultName: string): ProvisionAccountInput => {
    const username = usernameSchema.safeParse(env[prefix + 'USERNAME']);
    if (!username.success) throw new ProvisionError(`${prefix}USERNAME: ${issues(username.error)}`);
    const email = z.string().trim().toLowerCase().email().max(254).safeParse(env[prefix + 'EMAIL']);
    if (!email.success) throw new ProvisionError(`${prefix}EMAIL is not a valid email address.`);
    const password = passwordSchema.safeParse(env[prefix + 'PASSWORD']);
    if (!password.success) throw new ProvisionError(`${prefix}PASSWORD: ${issues(password.error)}`);
    const fullName = z.string().trim().min(1).max(120).safeParse(env[prefix + 'FULL_NAME'] ?? defaultName);
    if (!fullName.success) throw new ProvisionError(`${prefix}FULL_NAME must be 1 to 120 characters.`);
    return { username: username.data, email: email.data, password: password.data, fullName: fullName.data };
  };

  // DEMO_CLINIC_ID is the older single-clinic name; both are accepted.
  const clinicIds = [env.DEMO_CLINIC_IDS, env.DEMO_CLINIC_ID]
    .filter(Boolean)
    .flatMap((v) => (v as string).split(','))
    .map((v) => v.trim())
    .filter(Boolean);

  return { doctor: read('DEMO_DOCTOR_', ROLES[0].fullName), secretary: read('DEMO_SECRETARY_', ROLES[1].fullName), clinicIds: [...new Set(clinicIds)] };
}

function issues(error: z.ZodError): string {
  // Zod's messages for these schemas are fixed rule texts, not the input.
  return error.issues.map((i) => i.message).join('; ');
}

async function validate(input: ProvisionInput): Promise<void> {
  const accounts = ROLES.map((r) => ({ ...r, account: input[r.key] }));
  for (const { prefix, fullName: defaultName, account } of accounts) {
    const fullName = account.fullName ?? defaultName;
    if (isDevSeedIdentity(account)) {
      throw new ProvisionError(`${prefix}USERNAME or ${prefix}EMAIL is a development seed identity. Choose another.`);
    }
    if (account.email.endsWith('@pacio.clinic.local')) {
      throw new ProvisionError(`${prefix}EMAIL uses the development domain. Choose a dedicated demo address.`);
    }
    try {
      await assertPasswordAcceptable(account.password, { username: account.username, email: account.email, fullName });
    } catch (e) {
      // These messages describe the rule ("must not contain your username"), never the password.
      if (e instanceof HttpError) throw new ProvisionError(`${prefix}PASSWORD: ${e.message}`);
      throw e;
    }
  }
  if (input.doctor.password === input.secretary.password) {
    throw new ProvisionError('Use a different temporary password for each account.');
  }
  if (input.doctor.username === input.secretary.username || input.doctor.email === input.secretary.email) {
    throw new ProvisionError('The doctor and secretary need different usernames and emails.');
  }
}

type Existing = { id: string; username: string; email: string; role: string };

/**
 * Accounts that share the requested username or email. Matched without regard
 * to case, so an older row stored as "Demo.Doctor@Example.org" still counts as
 * the same address instead of letting a near-duplicate account be created.
 */
async function findExisting(input: ProvisionInput) {
  const lookup = (a: ProvisionAccountInput) =>
    prisma.user.findMany({
      where: {
        OR: [
          { username: { equals: a.username, mode: 'insensitive' } },
          { email: { equals: a.email, mode: 'insensitive' } },
        ],
      },
      select: { id: true, username: true, email: true, role: true },
    });
  return { doctor: await lookup(input.doctor), secretary: await lookup(input.secretary) };
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Exactly the requested account: same username, same email, same role. */
function isExact(rows: Existing[], a: ProvisionAccountInput, role: string): Existing | null {
  const [row] = rows;
  return rows.length === 1 && row && same(row.username, a.username) && same(row.email, a.email) && row.role === role ? row : null;
}

/**
 * One sentence per problem, naming the variable to change. Another account's
 * email is never printed; its role and username are, because they tell the
 * operator which account is in the way.
 */
export function describeConflicts(
  input: ProvisionInput,
  existing: Record<'doctor' | 'secretary', Existing[]>,
  exact: Record<'doctor' | 'secretary', Existing | null>,
): string[] {
  const problems: string[] = [];
  for (const r of ROLES) {
    if (exact[r.key]) continue;
    const a = input[r.key];
    for (const row of existing[r.key]) {
      const owner = `an existing ${row.role.toLowerCase()} account`;
      const userMatch = same(row.username, a.username);
      const mailMatch = same(row.email, a.email);
      if (userMatch && mailMatch) {
        problems.push(`${r.prefix}USERNAME and ${r.prefix}EMAIL match ${owner}, but the demo ${r.key} must be a ${r.role.toLowerCase()} account.`);
      } else if (userMatch) {
        problems.push(`${r.prefix}USERNAME "${a.username}" is already used by ${owner} with a different email.`);
      } else if (mailMatch) {
        problems.push(`${r.prefix}EMAIL is already used by ${owner} (username "${row.username}").`);
      }
    }
  }
  if (!!exact.doctor !== !!exact.secretary) {
    const [present, absent] = exact.doctor ? ['doctor', 'secretary'] : ['secretary', 'doctor'];
    problems.unshift(
      `Partial state: the demo ${present} account exists, but the demo ${absent} account does not. ` +
        `Provisioning only ever creates both together, so it will not add the ${absent} on its own.`,
    );
  }
  return problems;
}

async function resolveClinics(requested: string[]): Promise<string[]> {
  if (requested.length) {
    const found = await prisma.clinic.findMany({ where: { id: { in: requested }, isActive: true }, select: { id: true } });
    const missing = requested.filter((id) => !found.some((c) => c.id === id));
    if (missing.length) {
      throw new ProvisionError(
        `DEMO_CLINIC_IDS (or DEMO_CLINIC_ID) lists clinics that do not exist or are inactive: ${missing.join(', ')}. ` +
          'Correct the ids, or remove the variable to use the demo clinics.',
      );
    }
    return requested;
  }
  // Default: the demo clinics, if the demo data has created them. On a fresh
  // database the demo seed assigns them instead, right after this runs.
  const found = await prisma.clinic.findMany({
    where: { id: { in: [...DEMO_CLINIC_IDS] }, isActive: true },
    select: { id: true },
  });
  return found.map((c) => c.id);
}

export async function provisionDemoAccounts(
  input: ProvisionInput,
  log: (msg: string) => void = console.log,
): Promise<ProvisionResult> {
  await validate(input);

  const existing = await findExisting(input);
  const doctor = isExact(existing.doctor, input.doctor, 'DOCTOR');
  const secretary = isExact(existing.secretary, input.secretary, 'SECRETARY');
  if (doctor && secretary) {
    log(
      `Demo accounts ${doctor.username} (doctor) and ${secretary.username} (secretary) already exist. ` +
        'Nothing changed: no password, authenticator or clinic was touched.',
    );
    return { status: 'already-provisioned', doctorId: doctor.id, secretaryId: secretary.id };
  }
  if (existing.doctor.length || existing.secretary.length) {
    const problems = describeConflicts(input, existing, { doctor, secretary });
    throw new ProvisionError(`${problems.join(' ')} Nothing was changed.`, 'conflict');
  }

  const clinicIds = await resolveClinics(input.clinicIds);
  const now = new Date();
  const [doctorHash, secretaryHash] = await Promise.all([
    hashPassword(input.doctor.password),
    hashPassword(input.secretary.password),
  ]);

  try {
    const created = await prisma.$transaction(async (tx) => {
      const common = { status: 'ACTIVE' as const, mustResetPassword: true, approvedAt: now };
      const doc = await tx.user.create({
        data: {
          ...common,
          username: input.doctor.username,
          email: input.doctor.email,
          fullName: input.doctor.fullName ?? ROLES[0].fullName,
          role: 'DOCTOR',
          requestedRole: 'DOCTOR',
          passwordHash: doctorHash,
        },
        select: { id: true },
      });
      // The first doctor approves herself, as in the dev seed: nobody is above her.
      await tx.user.update({ where: { id: doc.id }, data: { approvedById: doc.id } });
      const sec = await tx.user.create({
        data: {
          ...common,
          username: input.secretary.username,
          email: input.secretary.email,
          fullName: input.secretary.fullName ?? ROLES[1].fullName,
          role: 'SECRETARY',
          requestedRole: 'SECRETARY',
          passwordHash: secretaryHash,
          approvedById: doc.id,
        },
        select: { id: true },
      });
      if (clinicIds.length) {
        await tx.userClinic.createMany({ data: clinicIds.map((clinicId) => ({ userId: sec.id, clinicId })) });
      }
      for (const [user, role] of [[doc, 'DOCTOR'], [sec, 'SECRETARY']] as const) {
        await recordAudit(
          SYSTEM_ACTOR,
          {
            action: AuditActions.DEMO_ACCOUNT_PROVISIONED,
            resourceType: 'User',
            resourceId: user.id,
            // What happened, never a credential. The actor is SYSTEM with no user
            // id: nobody signed in did this, and the account did not create itself.
            metadata: {
              source: 'demo-provisioning',
              role,
              username: role === 'DOCTOR' ? input.doctor.username : input.secretary.username,
              clinicIds: role === 'SECRETARY' ? clinicIds : [],
              mustResetPassword: true,
              mfaEnrolled: false,
            },
          },
          tx,
        );
      }
      return { doctorId: doc.id, secretaryId: sec.id };
    });
    log(
      `Created demo accounts ${input.doctor.username} (doctor) and ${input.secretary.username} (secretary). ` +
        'Each must enroll an authenticator and replace its temporary password at first sign-in.',
    );
    if (!clinicIds.length) log('The secretary has no clinic yet; the demo data assigns the demo clinics when it loads.');
    return { status: 'created', ...created, clinicIds };
  } catch (e) {
    // Two starts racing: the other one created them first.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw new ProvisionError(
        'A demo username or email was taken by another process while this run was provisioning (two starts at once?). ' +
          'Nothing was changed by this run; the next start reports the current state.',
        'conflict',
      );
    }
    throw e;
  }
}
