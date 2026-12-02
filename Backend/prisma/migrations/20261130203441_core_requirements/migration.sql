-- AlterTable
ALTER TABLE "Grievance" ADD COLUMN     "acknowledgedAt" TIMESTAMP(3),
ADD COLUMN     "acknowledgementDeadline" TIMESTAMP(3);

-- AddForeignKey
ALTER TABLE "Grievance" ADD CONSTRAINT "Grievance_possibleDuplicateId_fkey" FOREIGN KEY ("possibleDuplicateId") REFERENCES "Grievance"("id") ON DELETE SET NULL ON UPDATE CASCADE;
