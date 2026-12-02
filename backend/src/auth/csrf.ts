import type { NextFunction, Request, Response } from 'express';
import { HttpError } from '../http.js';
import { env } from '../env.js';
import { writeAudit } from '../audit/audit.service.js';
import { AuditActions } from '../audit/actions.js';
import { markAudited } from '../audit/record.js';

/**
 * Cross-site request forgery guard for the API.
 *
 * The session cookie is SameSite=Lax, which already stops a browser sending it
 * on a cross-site POST. This is the second layer: a state-changing request
 * that a browser marks as coming from another site is refused before any
 * route runs, whatever the cookie settings.
 *
 * Decided from the headers browsers add on their own and pages cannot forge:
 *   - Sec-Fetch-Site "same-origin" (the app's own pages) or "none" (typed by
 *     the user) is allowed.
 *   - Otherwise an Origin header must be the site itself or CORS_ORIGIN (the
 *     dev frontend on another port sends "same-site" with that Origin).
 *   - A request with neither header is not from a browser page (curl, tests,
 *     server-to-server), so a forged cross-site form cannot be one. Allowed.
 *
 * GET/HEAD/OPTIONS change nothing and pass. Provider webhooks authenticate by
 * signature and come from servers, so they are exempt.
 */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const normalise = (origin: string) => origin.trim().replace(/\/+$/, '').toLowerCase();

export function isAllowedOrigin(origin: string, req: Pick<Request, 'protocol' | 'get'>): boolean {
  const value = normalise(origin);
  if (value === 'null' || value === '') return false;
  if (value === normalise(env.CORS_ORIGIN)) return true;
  const host = req.get('host');
  return !!host && value === normalise(`${req.protocol}://${host}`);
}

export function rejectCrossSiteRequests(req: Request, res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) return next();
  const path = req.originalUrl.split('?')[0] ?? req.originalUrl;
  if (path.startsWith('/api/webhooks/')) return next();

  const site = req.get('sec-fetch-site')?.toLowerCase();
  const origin = req.get('origin');
  if (site === 'same-origin' || site === 'none') return next();
  if (origin !== undefined ? isAllowedOrigin(origin, req) : site === undefined) return next();

  // One named entry instead of the generic one the audit middleware would add.
  markAudited(res);
  const sessionUser = req.session?.user;
  writeAudit({
    userId: sessionUser?.userId ?? null,
    userEmail: null,
    userRole: sessionUser?.role ?? null,
    action: AuditActions.ACCESS_REFUSED,
    resourceType: null,
    resourceId: null,
    method: req.method,
    path: path.replace(/(\/tablet-intake\/tablet\/)\w[\w-]*/g, '$1[token]'),
    statusCode: 403,
    ipAddress: req.ip ?? null,
    userAgent: req.get('user-agent') ?? null,
    metadata: { reason: 'cross_site', origin: origin ?? null, secFetchSite: site ?? null },
  }).catch((err) => {
    // eslint-disable-next-line no-console
    console.error('cross-site refusal audit write failed:', err);
  });
  next(new HttpError(403, 'Cross-site request refused'));
}
