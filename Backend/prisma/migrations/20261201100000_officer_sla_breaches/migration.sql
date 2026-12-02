CREATE TABLE "OfficerSlaBreach" (
    "id" TEXT NOT NULL,
    "grievanceId" TEXT NOT NULL,
    "officerId" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "breachedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OfficerSlaBreach_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "OfficerSlaBreach_grievanceId_level_key" ON "OfficerSlaBreach"("grievanceId", "level");
CREATE INDEX "OfficerSlaBreach_officerId_level_idx" ON "OfficerSlaBreach"("officerId", "level");

ALTER TABLE "OfficerSlaBreach" ADD CONSTRAINT "OfficerSlaBreach_grievanceId_fkey"
    FOREIGN KEY ("grievanceId") REFERENCES "Grievance"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OfficerSlaBreach" ADD CONSTRAINT "OfficerSlaBreach_officerId_fkey"
    FOREIGN KEY ("officerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
