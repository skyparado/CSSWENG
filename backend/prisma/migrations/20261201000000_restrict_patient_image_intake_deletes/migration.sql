-- Clinical images and intake answers are medical records: block deleting a patient who has them.
-- DropForeignKey
ALTER TABLE "ClinicalImage" DROP CONSTRAINT "ClinicalImage_patientId_fkey";

-- DropForeignKey
ALTER TABLE "TabletIntakeSubmission" DROP CONSTRAINT "TabletIntakeSubmission_patientId_fkey";

-- AddForeignKey
ALTER TABLE "ClinicalImage" ADD CONSTRAINT "ClinicalImage_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TabletIntakeSubmission" ADD CONSTRAINT "TabletIntakeSubmission_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

