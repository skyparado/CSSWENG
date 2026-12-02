import session from 'express-session';
import { RedisStore } from 'connect-redis';
import { createClient, type RedisClientType } from 'redis';
import type { RequestHandler } from 'express';
import { env } from '../env.js';

/**
 * Dedicated node-redis client for the session store. connect-redis v8 targets
 * the node-redis API, not ioredis, so we keep a separate client here. The
 * ioredis client in redis.ts stays available for other modules (e.g. BullMQ).
 */
const sessionClient: RedisClientType = createClient({ url: env.REDIS_URL });

sessionClient.on('error', (err: Error) => {
  // eslint-disable-next-line no-console
  console.error('[session-redis]', err.message);
});

// Fire-and-forget connect at module load; express-session will queue the
// first request until this resolves.
void sessionClient.connect();

/**
 * Build the session middleware. Session state lives in Redis (connect-redis),
 * not in server memory, so sessions survive restarts and can later be shared
 * across multiple backend instances.
 *
 * The cookie is HTTP-only (JS cannot read it), SameSite=lax (safe default for
 * same-site POSTs), and Secure in production. Idle timeout defaults to 30 min
 * per SRS Section 4.2.
 */
export function buildSessionMiddleware(): RequestHandler {
  const store = new RedisStore({
    client: sessionClient,
    prefix: 'sess:',
  });

  const idleTimeoutMs = env.SESSION_IDLE_TIMEOUT_MINUTES * 60 * 1000;

  return session({
    name: env.SESSION_COOKIE_NAME,
    secret: env.SESSION_SECRET,
    store,
    resave: false,
    saveUninitialized: false,
    rolling: true, // sliding idle timeout: refresh the cookie expiry each request
    cookie: {
      ...sessionCookieOptions(),
      maxAge: idleTimeoutMs,
    },
  });
}

/**
 * Shape of our session payload. We only store the user's id and role here;
 * the rest of the user record is fetched from Prisma per request when needed.
 */
export interface AuthSession {
  userId: string;
  role: 'DOCTOR' | 'SECRETARY';
  activeClinicId?: string;
}

/**
 * Cookie options shared by the session middleware and the logout
 * clearCookie — they must match exactly or the browser will not clear the
 * cookie on logout (QA 2.3).
 */
export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: env.NODE_ENV === 'production',
    path: '/',
  };
}

// Augment express-session's SessionData so req.session.user is typed.
declare module 'express-session' {
  interface SessionData {
    user?: AuthSession & { mfaVerified?: boolean; mfaBinding?: string;
      /** Ties the session to the password it signed in with, so a password change ends other sessions. */
      passwordBinding?: string };
    pendingMfa?: {
      userId: string; role: AuthSession['role']; passwordBinding: string;
      expiresAt: number; enrollmentSecret?: string;
      /** Demo self-reset: binding of the authenticator this enrollment replaces. */
      replacesAuthenticator?: string;
    };
  }
}
