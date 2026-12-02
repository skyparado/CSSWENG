import type { Request, Response, NextFunction } from 'express';
import { prisma } from '../prisma.js';
import { isDevelopmentAccount } from './auth.service.js';
import { HttpError } from '../http.js';
import { bindAuthenticator, bindPassword } from './totp.js';

/**
 * What an account with a pending forced password reset may still reach: set
 * the new password, see who it is signed in as, and sign out. Everything else
 * is refused until the password is changed, so a temporary password read out
 * at the front desk cannot be used to work with patient data.
 */
const ALLOWED_WHILE_RESET_PENDING = new Set([
  '/api/auth/change-password',
  '/api/auth/logout',
  '/api/auth/me',
]);

/**
 * Re-fetches the session user from the database on every request that
 * carries a session, and confirms:
 *   - the account still exists
 *   - status is still ACTIVE
 *   - role still matches what the session was minted with
 *   - the authenticator it verified with is still the one enrolled
 *
 * If any of those fail, the session is destroyed and the request is
 * rejected with 401. This means a doctor's revoke or role change takes
 * effect on the next request the revoked user makes, not whenever they
 * happen to log in again (QA 2.1, SDD 7.2).
 *
 * Also gates an account with a forced password reset pending: it may sign in
 * and set a new password, and nothing else (QA 1).
 *
 * Anonymous requests (no session.user) pass straight through, so routes
 * like /login and /health are unaffected.
 */
export async function refreshSessionUser(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const sessionUser = req.session.user;
  if (!sessionUser) {
    return next();
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: sessionUser.userId },
      select: { id: true, email: true, username: true, status: true, role: true, mustResetPassword: true, mfaSecretEnc: true, passwordHash: true },
    });

    // The session must belong to the authenticator enrolled now. A doctor's
    // authenticator reset clears it, which ends every session the old holder had.
    const authenticatorChanged = !user?.mfaSecretEnc || sessionUser.mfaBinding !== bindAuthenticator(user.mfaSecretEnc);

    // A password change (own or by the doctor) ends every session signed in
    // with the old password. The session that made the change is re-bound by
    // the route. Sessions from before this check carry no binding and still
    // expire on the idle timeout.
    const passwordChanged = !!user && !!sessionUser.passwordBinding && sessionUser.passwordBinding !== bindPassword(user.passwordHash);

    if (!sessionUser.mfaVerified || authenticatorChanged || passwordChanged || !user || isDevelopmentAccount(user) || user.status !== 'ACTIVE' || user.role !== sessionUser.role) {
      // Account is gone, no longer active, or the role was changed. Kill
      // the session before responding so the stale cookie is useless.
      req.session.destroy(() => undefined);
      return next(new HttpError(401, 'Session no longer valid'));
    }

    if (user.mustResetPassword) {
      const path = req.originalUrl.split('?')[0] ?? req.originalUrl;
      if (!ALLOWED_WHILE_RESET_PENDING.has(path)) {
        // The session stays alive on purpose: the person needs it to reach
        // the change-password route.
        return next(
          new HttpError(403, 'Set a new password before continuing', {
            mustResetPassword: true,
          }),
        );
      }
    }

    next();
  } catch (err) {
    next(err);
  }
}

/**
 * After the signed-in account's own password changes, tie this session to the
 * new password so it carries on, while every other session signed in with
 * the old one ends on its next request.
 */
export async function rebindSessionPassword(req: Request): Promise<void> {
  const sessionUser = req.session.user;
  if (!sessionUser) return;
  const user = await prisma.user.findUnique({ where: { id: sessionUser.userId }, select: { passwordHash: true } });
  if (!user) return;
  req.session.user = { ...sessionUser, passwordBinding: bindPassword(user.passwordHash) };
  await new Promise<void>((ok, fail) => req.session.save(e => e ? fail(e) : ok()));
}
