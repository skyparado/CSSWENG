/**
 * Logging helpers for the two start-up steps that run before the server on
 * Render: demo account provisioning and the demo data seed.
 *
 * The application logs with console.* (there is no separate logger), and
 * Render shows both stdout and stderr in the service's Logs tab. Every line
 * starts with a fixed tag and an outcome word, so an operator can search the
 * logs for "[demo-provisioning] FAILED" or "[demo-seed] SUCCESS" and find it.
 */

export interface StepOutput {
  log: (message: string) => void;
  error: (message: string) => void;
}

export const consoleOutput: StepOutput = {
  // eslint-disable-next-line no-console
  log: (m) => console.log(m),
  // eslint-disable-next-line no-console
  error: (m) => console.error(m),
};

/**
 * Exit codes for the two start-up steps. The Render start command tolerates a
 * non-zero code so the site still starts, but the code itself is honest:
 * only success and an intentional no-op exit 0.
 */
export const ExitCode = {
  OK: 0,
  UNEXPECTED: 1,
  INVALID_CONFIG: 2,
  CONFLICT: 3,
} as const;
export type ExitCode = (typeof ExitCode)[keyof typeof ExitCode];

/**
 * A description of an unexpected error that is safe to print. Never the
 * message: Prisma's messages can echo the values of a query (a password hash,
 * an email address, patient fields), and a connection error can include the
 * database URL. Only the error's class and Prisma's error code are kept.
 */
export function safeErrorSummary(e: unknown): string {
  if (!(e instanceof Error)) return 'a non-error value was thrown';
  const name = /^[A-Za-z][A-Za-z0-9]{0,63}$/.test(e.constructor?.name ?? '') ? e.constructor.name : 'Error';
  const raw = (e as { code?: unknown; errorCode?: unknown }).code ?? (e as { errorCode?: unknown }).errorCode;
  const code = typeof raw === 'string' && /^[A-Z]{1,3}\d{3,4}$/.test(raw) ? raw : null;
  const hint = code ? PRISMA_HINTS[code] : undefined;
  return [name, code, hint ? `(${hint})` : null].filter(Boolean).join(' ');
}

/** Plain-language hints for the Prisma codes an operator is most likely to meet at start-up. */
const PRISMA_HINTS: Record<string, string> = {
  P1000: 'the database rejected the credentials in DATABASE_URL',
  P1001: 'the database server could not be reached',
  P1002: 'the database server timed out',
  P1003: 'the database named in DATABASE_URL does not exist',
  P1017: 'the database server closed the connection',
  P2002: 'a unique value is already taken',
  P2003: 'a referenced row does not exist',
  P2021: 'a table is missing; have the migrations run?',
  P2024: 'timed out waiting for a database connection',
};
