import rateLimit from 'express-rate-limit';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './env.js';
import { errorHandler } from './http.js';
import { buildSessionMiddleware } from './auth/session.js';
import { healthRouter } from './health/health.routes.js';
import { clinicsRouter } from './clinics/clinics.routes.js';
import { appointmentsRouter } from './appointments/appointments.routes.js';
import { documentsRouter } from './documents/documents.routes.js';
import { authRouter } from './auth/auth.routes.js';
import { refreshSessionUser } from './auth/sessionRefresh.js';
import { usersRouter } from './users/users.routes.js';
import { consentsRouter } from './consents/consents.routes.js';
import { rightsRouter } from './rights/rights.routes.js';
import { maintenanceRouter } from './maintenance/maintenance.routes.js';
import { clinicalLookupsRouter } from './clinicalLookups/clinicalLookups.routes.js';
import { medicationReviewsRouter } from './medications/medicationReviews.routes.js';
import { followUpsRouter } from './followups/followups.routes.js';
import { outreachRouter } from './followups/outreach.routes.js';
import { medicationsRouter } from './medications/medications.routes.js';
import { medicationCardRouter } from './medications/medicationCard.routes.js';
import { allergiesRouter } from './medications/allergies.routes.js';
import { requireClinicAccess } from './auth/clinicScope.js';
import { denyUnauthenticatedByDefault, requireAuth } from './auth/middleware.js';
import { createPatientRouter } from './patients/patient.routes.js';
import { chartSummaryRouter } from './patients/chartSummary.routes.js';
import { createEncounterRouter } from './encounters/encounter.routes.js';
import { createComparisonRouter, createFindingRouter, createLabResultRouter } from './results/results.routes.js';
import { prisma } from './prisma.js';
import { auditRouter } from './audit/audit.routes.js';
import { auditMiddleware } from './audit/audit.middleware.js';
import { rejectCrossSiteRequests } from './auth/csrf.js';
import { clinicalImagesRouter } from './clinicalImages/clinicalImages.routes.js';
import { tabletIntakeRouter } from './tabletIntake/tabletIntake.routes.js';
import { reportsRouter } from './reports/reports.routes.js';
import { smsWebhooksRouter } from './reminders/webhooks.routes.js';

// The built SPA (frontend/dist). Served by this app in production so the site
// and API share one origin and the session cookie needs no CORS.
const webDir = fileURLToPath(new URL('../../frontend/dist', import.meta.url));

/**
 * Build the Express app (no network listen). Kept separate from index.ts so
 * tests can import it with supertest.
 */
export function createApp(): Express {
  const app = express();

  // Trust TRUST_PROXY_HOPS proxies (default 1) so Secure cookies, req.ip and
  // the per-IP rate limits see the visitor behind the platform's proxies.
  app.set('trust proxy', env.TRUST_PROXY_HOPS);

  // Secure HTTP headers. blob: lets S14/S15 show PDF previews and the
  // signature image fetched by the SPA.
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: { frameSrc: ["'self'", 'blob:'], imgSrc: ["'self'", 'data:', 'blob:'] },
      },
    }),
  );

  // Pages opened over plain HTTP move to HTTPS before anything is sent, so the
  // sign-in form is never served unencrypted. /health stays reachable for the
  // platform's internal health check, and /api refuses below instead (a
  // redirected POST would resend the password over HTTP first).
  app.use((req, res, next) => {
    if (env.NODE_ENV !== 'production' || req.secure || req.path.startsWith('/api') || req.path.startsWith('/health')) return next();
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(403).json({ error: 'HTTPS is required' });
    // Prefer the configured site address over the request's Host header.
    const origin = env.CORS_ORIGIN.startsWith('https://') ? env.CORS_ORIGIN.replace(/\/+$/, '') : `https://${req.hostname}`;
    res.redirect(301, origin + req.originalUrl);
  });
  app.use('/api', (req, res, next) => {
    if (env.NODE_ENV === 'production' && !req.secure) return res.status(403).json({ error: 'HTTPS is required' });
    next();
  });
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 240, standardHeaders: 'draft-7', legacyHeaders: false,
    skip: () => env.NODE_ENV === 'test' }));
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
  app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));

  /*
   * Annotation stroke data (QA 7.5). A detailed drawing over a fundus photo
   * serialises to well past the 1mb default, so the clinical image router
   * gets a larger parser.
   *
   * Order matters: body-parser marks the request once it has read the body,
   * so a second parser further down the chain is a no-op. The bigger limit
   * therefore has to come BEFORE the default, not on the route itself.
   *
   * Scoped to /api/clinical-images rather than raised app-wide, so the rest
   * of the API keeps the tighter limit. That router is doctor-only, which
   * keeps the larger ceiling behind authentication.
   */
  app.use('/api/clinical-images', express.json({ limit: '12mb' }));
  app.use(express.json({ limit: '1mb' }));

  // Session middleware comes AFTER cors/json and BEFORE routes so handlers
  // can read req.session.user.
  app.use(buildSessionMiddleware());

  // Audit middleware comes AFTER session so it can snapshot the actor, and
  // BEFORE routes so every route's response is observed. It skips /health
  // and /api/audit itself to avoid noise and recursion.
  app.use(auditMiddleware);

  // CSRF second layer (behind SameSite=Lax): refuse state-changing API
  // requests a browser marks as cross-site. After the audit middleware so the
  // refusal is logged with the actor; before any route can act on it.
  app.use('/api', rejectCrossSiteRequests);

  // On every request that has a session, re-check the user's status and
  // role against the DB so a doctor's revoke or role change takes effect
  // on the user's next request (QA 2.1, SDD 7.2).
  app.use(refreshSessionUser);

  // Deny by default (QA 3.1): every /api path needs a session unless it is on
  // the small public allowlist in auth/middleware.ts. The per-router guards
  // stay as they are; this makes a forgotten one a 401 instead of a hole.
  app.use(denyUnauthenticatedByDefault);

  app.use('/api/auth', authRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/audit', auditRouter);
  app.use('/api/clinical-images', clinicalImagesRouter);
  app.use('/api/tablet-intake', tabletIntakeRouter);
  app.use('/health', healthRouter);
  app.use('/api/clinics', clinicsRouter);
  app.use('/api/appointments', appointmentsRouter);
  // Documents and document requests (POST /api/documents/requests, etc.).
  app.use('/api/documents', documentsRouter);
  // Follow-ups, reminders and outreach; consents; medications and allergies.
  app.use('/api/consents', consentsRouter);
  app.use('/api/rights-requests', rightsRouter);
  app.use('/api/maintenance', maintenanceRouter);
  app.use('/api/clinical-lookups', clinicalLookupsRouter);
  app.use('/api/medication-reviews', medicationReviewsRouter);
  app.use('/api/follow-ups', requireClinicAccess, followUpsRouter);
  app.use('/api/outreach-logs', requireClinicAccess, outreachRouter);
  app.use('/api/medications/card', medicationCardRouter);
  app.use('/api/medications', medicationsRouter);
  app.use('/api/allergies', allergiesRouter);
  // Management reports (S17): five read-only reports and background exports.
  app.use('/api/reports', (req, res, next) => req.session.user?.role === 'SECRETARY' ? requireClinicAccess(req, res, next) : next(), reportsRouter);
  // Delivery reports from the SMS provider; authenticated by signature or shared secret, not by session.
  app.use('/api/webhooks/sms', smsWebhooksRouter);
  // Patient registration, search and demographics (Doctor and Secretary).
  app.use('/api/patients', requireAuth, createPatientRouter(prisma));
  // Visits, consultation notes, signing and addenda.
  app.use('/api/encounters', requireAuth, createEncounterRouter(prisma));
  // Examination findings, lab results and the comparison across visits.
  app.use('/api/encounters/:encounterId/findings', requireAuth, createFindingRouter(prisma));
  app.use('/api/lab-results', requireAuth, createLabResultRouter(prisma));
  app.use('/api/patients', requireAuth, createComparisonRouter(prisma));
  app.use('/api/patients', requireAuth, chartSummaryRouter);

  if (existsSync(webDir)) app.use(express.static(webDir));

  app.use(errorHandler);
  return app;
}
