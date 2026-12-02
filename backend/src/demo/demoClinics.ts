import type { ClinicKey } from './demoData.js';

/** Dr. Pacio's three clinics as the demo data creates them (same ids as the dev seed). */
export const CLINICS: Record<ClinicKey, { id: string; name: string; address: string; phone: string; appointmentOnly?: boolean; hours: Array<{ dayOfWeek: number; openTime: string; closeTime: string }> }> = {
  uerm: {
    id: 'seed-clinic-uerm',
    name: 'UERM',
    address: 'Rm 302, Aurora Blvd, Quezon City',
    phone: '(02) 8555-0100',
    hours: [
      { dayOfWeek: 1, openTime: '13:00', closeTime: '16:00' },
      { dayOfWeek: 4, openTime: '10:00', closeTime: '12:00' },
    ],
  },
  tamesis: {
    id: 'seed-clinic-tamesis',
    name: 'Clinica Tamesis',
    address: 'UDMC, Sampaloc',
    phone: '(02) 8555-0200',
    hours: [{ dayOfWeek: 3, openTime: '13:00', closeTime: '16:00' }],
  },
  happy: {
    id: 'seed-clinic-happy-eyes',
    name: 'Happy Eyes',
    address: 'Doña Soledad Ave, Parañaque',
    phone: '(02) 8555-0300',
    appointmentOnly: true,
    hours: [
      { dayOfWeek: 5, openTime: '13:00', closeTime: '16:00' },
      { dayOfWeek: 6, openTime: '13:00', closeTime: '16:00' },
    ],
  },
};

export const DEMO_CLINIC_IDS = Object.values(CLINICS).map((c) => c.id);
