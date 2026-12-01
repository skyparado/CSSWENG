import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

/**
 * Runs the real Render start command (package.json "start:render", the
 * Dockerfile's CMD) through sh, with `prisma` and `node` replaced by stubs
 * that report what ran. Shows that a failed demo step is logged with its exit
 * code and the server still starts, while a failed migration (a core
 * dependency) still stops it.
 *
 * Needs a POSIX sh: always present in CI and the Docker image; on Windows it
 * comes with Git for Windows. Skipped only when there is none.
 */
const script: string = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).scripts['start:render'];
const hasSh = !spawnSync('sh', ['-c', 'exit 0']).error;
let dir = '';

beforeAll(() => {
  if (!hasSh) return;
  dir = mkdtempSync(join(tmpdir(), 'start-render-'));
  const stub = (name: string, body: string) => {
    writeFileSync(join(dir, name), `#!/bin/sh\n${body}\n`);
    chmodSync(join(dir, name), 0o755);
  };
  stub('prisma', 'echo "STUB prisma $*"; exit "${MIGRATE_EXIT:-0}"');
  stub('node', [
    'case "$1" in',
    '  dist/demo/provisionCli.js) echo "STUB provision $2"; exit "${PROVISION_EXIT:-0}" ;;',
    '  dist/demo/cli.js) echo "STUB seed $2"; exit "${SEED_EXIT:-0}" ;;',
    '  dist/index.js) echo "SERVER STARTED"; exit 0 ;;',
    'esac',
    'exit 99',
  ].join('\n'));
});

afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

function start(exits: { MIGRATE_EXIT?: string; PROVISION_EXIT?: string; SEED_EXIT?: string }) {
  const res = spawnSync('sh', ['-c', script], {
    env: { ...process.env, ...exits, PATH: `${dir}${delimiter}${process.env.PATH}` },
    encoding: 'utf8',
  });
  return { code: res.status, out: `${res.stdout}${res.stderr}` };
}

describe.skipIf(!hasSh)('Render start command', () => {
  it('runs migrate, provisioning (if configured), the demo seed (if enabled), then the server', () => {
    const { code, out } = start({});
    expect(code).toBe(0);
    expect(out).toMatch(/STUB prisma migrate deploy[\s\S]*STUB provision --if-configured[\s\S]*STUB seed --if-enabled[\s\S]*SERVER STARTED/);
    expect(out).not.toMatch(/exited with code/);
  });

  it.each([
    ['invalid configuration', '2'],
    ['conflict', '3'],
    ['unexpected error', '1'],
  ])('starts the server when provisioning fails (%s), and logs the exit code', (_label, exitCode) => {
    const { code, out } = start({ PROVISION_EXIT: exitCode });
    expect(code).toBe(0);
    expect(out).toContain(`[demo-provisioning] exited with code ${exitCode}; starting the site anyway.`);
    expect(out).toContain('STUB seed --if-enabled');
    expect(out).toContain('SERVER STARTED');
  });

  it('starts the server when the demo seed fails, and logs the exit code', () => {
    const { code, out } = start({ SEED_EXIT: '1' });
    expect(code).toBe(0);
    expect(out).toContain('[demo-seed] exited with code 1; starting the site anyway.');
    expect(out).toContain('SERVER STARTED');
  });

  it('does not start the server when migrations fail', () => {
    const { code, out } = start({ MIGRATE_EXIT: '1' });
    expect(code).not.toBe(0);
    expect(out).not.toContain('SERVER STARTED');
    expect(out).not.toContain('STUB provision');
  });
});
