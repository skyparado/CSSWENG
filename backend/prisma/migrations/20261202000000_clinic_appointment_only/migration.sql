-- SDD 5.1: a clinic can be appointment only; walk-ins there need the Doctor and a reason.
ALTER TABLE "Clinic" ADD COLUMN "appointmentOnly" BOOLEAN NOT NULL DEFAULT false;

-- Happy Eyes works by appointment only (Fri and Sat).
UPDATE "Clinic" SET "appointmentOnly" = true WHERE "id" = 'seed-clinic-happy-eyes';
