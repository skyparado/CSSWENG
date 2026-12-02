import { PrismaClient, type Prisma } from '@prisma/client';
import 'dotenv/config';
import { toDbData } from '../src/patients/patient.mapper.js';
import argon2 from 'argon2';
import { devSeedRefusal } from '../src/auth/devSeedIdentities.js';

const prisma = new PrismaClient();

/**
 * Seed local dev data: Dr. Pacio's three clinics with their real hours, one
 * patient, and two staff accounts (a doctor and a secretary).
 *
 * The staff passwords here are only for local dev. Running this in production
 * would create well-known accounts with known passwords, so the seed refuses
 * to run in production, on Render, or against any database that is not on
 * this computer, a docker compose service or CI (QA 9). Even if these accounts
 * reach a production database anyway, the server refuses them at sign-in
 * (src/auth/devSeedIdentities.ts).
 */
const CLINICS = [
  {
    id: 'seed-clinic-uerm',
    name: 'UERM',
    address: 'Rm 302, Aurora Blvd, Quezon City',
    hours: [
      { dayOfWeek: 1, openTime: '13:00', closeTime: '16:00' },
      { dayOfWeek: 4, openTime: '10:00', closeTime: '12:00' },
    ],
  },
  {
    id: 'seed-clinic-tamesis',
    name: 'Clinica Tamesis',
    address: 'UDMC, Sampaloc',
    hours: [{ dayOfWeek: 3, openTime: '13:00', closeTime: '16:00' }],
  },
  {
    id: 'seed-clinic-happy-eyes',
    name: 'Happy Eyes',
    address: 'Doña Soledad Ave, Parañaque',
    appointmentOnly: true,
    hours: [
      { dayOfWeek: 5, openTime: '13:00', closeTime: '16:00' },
      { dayOfWeek: 6, openTime: '13:00', closeTime: '16:00' },
    ],
  },
];

async function main() {
  // Safety rail: this seed creates accounts with publicly-known passwords
  // and intentionally resets dev state. It must never touch a production DB.
  const refusal = devSeedRefusal();
  if (refusal) {
    // eslint-disable-next-line no-console
    console.error(`Refusing to run the development seed: ${refusal}`);
    process.exit(1);
  }

  // Older dev databases still have a legacy placeholder clinic; hide it
  // rather than delete it so any dependent rows stay intact.
  await prisma.clinic.updateMany({
    where: { id: 'seed-clinic-legacy-placeholder' },
    data: { isActive: false },
  });

  for (const { hours, ...clinic } of CLINICS) {
    await prisma.clinic.upsert({
      where: { id: clinic.id },
      update: { name: clinic.name, address: clinic.address, appointmentOnly: clinic.appointmentOnly ?? false },
      create: { ...clinic, timezone: 'Asia/Manila' },
    });
    await prisma.clinicSchedule.deleteMany({ where: { clinicId: clinic.id } });
    await prisma.clinicSchedule.createMany({
      data: hours.map((h) => ({ ...h, clinicId: clinic.id })),
    });
  }

  const doctorUsername = 'apacio';
  const doctorEmail = 'doctor@pacio.clinic.local';
  const doctorPassword = 'DoctorPass123!';
  const doctorHash = await argon2.hash(doctorPassword, { type: argon2.argon2id });
  const doctor = await prisma.user.upsert({
    where: { email: doctorEmail },
    // Set the username on an existing row too: a database seeded before the
    // username column existed had one backfilled from the email, and an empty
    // update would leave that stale value in place.
    update: { username: doctorUsername },
    create: {
      username: doctorUsername,
      email: doctorEmail,
      fullName: 'Dr. Angeline Pacio',
      passwordHash: doctorHash,
      role: 'DOCTOR',
      status: 'ACTIVE',
    },
  });

  const secretaryUsername = 'frontdesk';
  const secretaryEmail = 'secretary@pacio.clinic.local';
  const secretaryPassword = 'SecretaryPass123!';
  const secretaryHash = await argon2.hash(secretaryPassword, { type: argon2.argon2id });
  const secretary = await prisma.user.upsert({
    where: { email: secretaryEmail },
    update: { username: secretaryUsername },
    create: {
      username: secretaryUsername,
      email: secretaryEmail,
      fullName: 'Clinic Secretary',
      passwordHash: secretaryHash,
      role: 'SECRETARY',
      status: 'ACTIVE',
    },
  });
  // The secretary works in every seeded clinic (S02 lists only assigned clinics).
  await prisma.userClinic.createMany({
    data: CLINICS.map((c) => ({ userId: secretary.id, clinicId: c.id })),
    skipDuplicates: true,
  });

  // The doctor is her own approver, since there is nobody above her.
  await prisma.user.update({
    where: { id: doctor.id },
    data: { requestedRole: 'DOCTOR', approvedById: doctor.id, approvedAt: new Date() },
  });
  await prisma.user.update({
    where: { id: secretary.id },
    data: { requestedRole: 'SECRETARY', approvedById: doctor.id, approvedAt: new Date() },
  });

  // An account waiting in the approval queue, so the User Accounts screen
  // (S18) has something to approve on a fresh database. It asks to be a
  // Doctor on purpose, which is the case worth seeing: the approver can hand
  // out Secretary instead and the granted role is the one enforced.
  const applicantUsername = 'mreyes';
  const applicantEmail = 'applicant@pacio.clinic.local';
  const applicantPassword = 'ApplicantPass123!';
  await prisma.user.upsert({
    where: { email: applicantEmail },
    update: { username: applicantUsername },
    create: {
      username: applicantUsername,
      email: applicantEmail,
      fullName: 'Maria Reyes',
      passwordHash: await argon2.hash(applicantPassword, { type: argon2.argon2id }),
      role: 'SECRETARY',
      requestedRole: 'DOCTOR',
      status: 'PENDING',
    },
  });

  // Patient fields are encrypted, so build the row the same way the API does.
  await prisma.patient.upsert({
    where: { id: 'seed-patient-juan' },
    update: {},
    create: {
      id: 'seed-patient-juan',
      ...(toDbData({
        firstName: 'Juan',
        lastName: 'Dela Cruz',
        dateOfBirth: '1980-05-14',
        sex: 'MALE',
        mobileNumber: '+639171234567',
        email: 'juan.delacruz@example.com',
        address: '123 Mabini St., Manila',
      }) as Prisma.PatientUncheckedCreateInput),
      registeredClinicId: 'seed-clinic-uerm',
      createdById: doctor.id,
    },
  });

  // eslint-disable-next-line no-console
  console.log('Seeded clinics, schedules, patient, and auth users.');
  // Usernames only: the local passwords are in this file, and logs get copied around.
  // eslint-disable-next-line no-console
  console.log(`  ${doctorUsername} (doctor), ${secretaryUsername} (secretary), ${applicantUsername} (PENDING). Passwords: backend/prisma/seed.ts`);
}

main()
  .catch((e) => {
    // eslint-disable-next-line no-console
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
