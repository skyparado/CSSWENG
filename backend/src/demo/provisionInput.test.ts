import { describe, expect, it } from 'vitest';
import { ProvisionError, provisioningConfigured, readProvisionInput, temporaryPasswordsPresent } from './provisionAccounts.js';
import { runProvisioning } from './provisionCli.js';
import { printSummary, type SeedSummary } from './seedDemo.js';

/**
 * Input checks for demo account provisioning, and the rule that nothing it or
 * the demo seed prints contains a password. These fail before any database
 * call, so they run without one.
 */
const DOCTOR_PW = 'Kx7#mVq2!tRw9zLp';
const SECRETARY_PW = 'Hb4$nYe8@uQc3sJd';

const env = (over: Record<string, string | undefined> = {}): NodeJS.ProcessEnv => ({
  DEMO_DOCTOR_USERNAME: 'demo.md',
  DEMO_DOCTOR_EMAIL: 'demo.md@example.org',
  DEMO_DOCTOR_PASSWORD: DOCTOR_PW,
  DEMO_SECRETARY_USERNAME: 'demo.desk',
  DEMO_SECRETARY_EMAIL: 'demo.desk@example.org',
  DEMO_SECRETARY_PASSWORD: SECRETARY_PW,
  ...over,
});

function capture() {
  const lines: string[] = [];
  return { lines, out: { log: (m: string) => void lines.push(m), error: (m: string) => void lines.push(m) } };
}

describe('readProvisionInput', () => {
  it('reads and normalises the six secrets and the clinic list', () => {
    const input = readProvisionInput(env({ DEMO_DOCTOR_USERNAME: ' Demo.MD ', DEMO_CLINIC_IDS: 'a, b,a', DEMO_CLINIC_ID: 'c' }));
    expect(input.doctor).toEqual({ username: 'demo.md', email: 'demo.md@example.org', password: DOCTOR_PW, fullName: 'Demo Doctor' });
    expect(input.clinicIds).toEqual(['a', 'b', 'c']);
    expect(readProvisionInput(env({ DEMO_DOCTOR_FULL_NAME: ' Dr. Angeline Pacio ' })).doctor.fullName).toBe('Dr. Angeline Pacio');
  });

  it('names missing variables without printing any value', () => {
    expect(() => readProvisionInput(env({ DEMO_SECRETARY_PASSWORD: undefined }))).toThrow(/Missing DEMO_SECRETARY_PASSWORD/);
  });

  it('describes a weak password by rule, never by value', () => {
    const weak = 'short1!';
    try {
      readProvisionInput(env({ DEMO_DOCTOR_PASSWORD: weak }));
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ProvisionError);
      expect((e as Error).message).toMatch(/DEMO_DOCTOR_PASSWORD: Password must be at least 12/);
      expect((e as Error).message).not.toContain(weak);
    }
  });

  it('knows when provisioning is configured and when temporary passwords linger', () => {
    expect(provisioningConfigured({})).toBe(false);
    expect(provisioningConfigured({ DEMO_DOCTOR_USERNAME: 'x', DEMO_SECRETARY_USERNAME: 'y' })).toBe(false);
    expect(provisioningConfigured({ DEMO_DOCTOR_PASSWORD: 'x' })).toBe(true);
    expect(temporaryPasswordsPresent({ DEMO_DOCTOR_USERNAME: 'x' })).toBe(false);
    expect(temporaryPasswordsPresent({ DEMO_SECRETARY_PASSWORD: 'x' })).toBe(true);
  });
});

describe('runProvisioning refuses unsafe input before touching the database', () => {
  it.each([
    ['the same password for both', env({ DEMO_SECRETARY_PASSWORD: DOCTOR_PW }), /different temporary password/],
    ['a dev seed username', env({ DEMO_SECRETARY_USERNAME: 'frontdesk' }), /development seed identity/],
    ['a dev seed email', env({ DEMO_DOCTOR_EMAIL: 'doctor@pacio.clinic.local' }), /development seed identity/],
    ['the development domain', env({ DEMO_DOCTOR_EMAIL: 'anyone@pacio.clinic.local' }), /development domain/],
    ['a password built from the username', env({ DEMO_DOCTOR_USERNAME: 'kestrel', DEMO_DOCTOR_PASSWORD: 'Kestrel#2026xyz' }), /name or email/],
    ['a breached password', env({ DEMO_DOCTOR_PASSWORD: 'Password1234!' }), /breaches/],
    ['one username for both', env({ DEMO_SECRETARY_USERNAME: 'demo.md' }), /different usernames/],
  ])('%s', async (_label, input, expected) => {
    const { lines, out } = capture();
    expect(await runProvisioning(input, out)).toEqual({ outcome: 'invalid-config', exitCode: 2 });
    const printed = lines.join('\n');
    expect(printed).toMatch(expected);
    for (const secret of [input.DEMO_DOCTOR_PASSWORD, input.DEMO_SECRETARY_PASSWORD]) {
      expect(printed).not.toContain(secret);
    }
  });
});

describe('demo seed summary', () => {
  it('prints counts and the pending applicant, and no credentials', () => {
    const summary: SeedSummary = {
      pendingApplicant: 'demo.applicant',
      patients: 13, encounters: 30, signedNotes: 25, draftNotes: 5, labResults: 12, images: 4, imagesSkipped: false,
      medications: 9, alertCases: ['allergy'], followUps: { overdue: 1, dueSoon: 1, later: 1, closed: 1 }, appointments: 6,
    };
    const lines: string[] = [];
    printSummary(summary, (m) => lines.push(m));
    const printed = lines.join('\n');
    expect(printed).toContain('demo.applicant');
    expect(printed).not.toMatch(/password/i);
    expect(summary).not.toHaveProperty('credentials');
  });
});
