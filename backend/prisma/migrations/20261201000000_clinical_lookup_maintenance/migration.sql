-- Doctor-maintained clinical lookup lists (SRS 4.2, SDD review item M11).
-- Guarded so it is safe on a database that already ran an earlier attempt.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'LookupKind') THEN
    CREATE TYPE "LookupKind" AS ENUM ('EXAM_FIELD', 'LAB_TEST');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS "ClinicalLookup" (
    "kind" "LookupKind" NOT NULL,
    "version" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "approvedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedById" TEXT NOT NULL,

    CONSTRAINT "ClinicalLookup_pkey" PRIMARY KEY ("kind","version")
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ClinicalLookup_approvedById_fkey'
  ) THEN
    ALTER TABLE "ClinicalLookup"
      ADD CONSTRAINT "ClinicalLookup_approvedById_fkey"
      FOREIGN KEY ("approvedById") REFERENCES "User"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$$;
