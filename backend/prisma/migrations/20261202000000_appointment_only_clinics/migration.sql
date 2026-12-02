-- SDD 5.1: a clinic can be appointment-only. Walk-ins there are refused unless
-- the Doctor overrides with a reason, which is kept in the appointment history.
ALTER TABLE "Clinic" ADD COLUMN "appointmentOnly" BOOLEAN NOT NULL DEFAULT false;

ALTER TYPE "AppointmentAction" ADD VALUE 'WALK_IN_OVERRIDE';

-- Happy Eyes sees patients by appointment only (clinic schedule card).
UPDATE "Clinic" SET "appointmentOnly" = true WHERE "name" = 'Happy Eyes';
