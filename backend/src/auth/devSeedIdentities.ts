/**
 * The accounts created by the local development seed (prisma/seed.ts). Their
 * passwords are written in that file, so they are public. They must never be
 * able to sign in to a deployed site, even if a development database was
 * copied into production or someone ran the dev seed against it by mistake.
 *
 * Both the username and the email are matched, so renaming one of them on an
 * imported row does not make it usable.
 */
export const DEV_SEED_USERNAMES = ['apacio', 'frontdesk', 'mreyes'] as const;
export const DEV_SEED_EMAILS = [
  'doctor@pacio.clinic.local',
  'secretary@pacio.clinic.local',
  'applicant@pacio.clinic.local',
] as const;

/** True on Render or any other production runtime. */
export function isProductionRuntime(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === 'production' || env.RENDER === 'true';
}

export function isDevSeedIdentity(account: { username?: string | null; email?: string | null }): boolean {
  const username = account.username?.trim().toLowerCase();
  const email = account.email?.trim().toLowerCase();
  return (
    (!!username && (DEV_SEED_USERNAMES as readonly string[]).includes(username)) ||
    (!!email && (DEV_SEED_EMAILS as readonly string[]).includes(email))
  );
}

/**
 * Hosts the dev seed may write to: this computer, a docker compose service
 * name (one label, such as "postgres"), or CI's service container. Render's
 * internal database hosts are one label too ("dpg-..."), so they are refused by
 * name. Anything with a dot (an external Render, Neon or RDS address) is refused.
 */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', 'host.docker.internal']);

export function databaseHost(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase() || null;
  } catch {
    return null;
  }
}

/**
 * Why the dev seed must not run here, or null when it may. Never returns the
 * connection string itself, which holds the database password.
 */
export function devSeedRefusal(env: NodeJS.ProcessEnv = process.env): string | null {
  if (isProductionRuntime(env)) {
    return 'NODE_ENV is production (or this is Render). The dev seed creates accounts with published passwords.';
  }
  const host = databaseHost(env.DATABASE_URL);
  if (!host) return 'DATABASE_URL is missing or not a valid connection string.';
  if (LOCAL_HOSTS.has(host)) return null;
  if (host.startsWith('dpg-') || host.includes('render.com')) {
    return `DATABASE_URL points at a Render database (${host}). The dev seed is for local databases only.`;
  }
  if (!host.includes('.')) return null; // docker compose service name
  return `DATABASE_URL points at a remote host (${host}). The dev seed is for local databases only.`;
}
