-- CreateEnum
CREATE TYPE "PositionType" AS ENUM ('standard', 'senate');

-- CreateEnum
CREATE TYPE "NominationStatus" AS ENUM ('reviewing', 'accepted', 'rejected');

-- CreateEnum
CREATE TYPE "ConstituencyType" AS ENUM ('academic', 'community');

-- AlterTable
ALTER TABLE "Position" ADD COLUMN "type" "PositionType" NOT NULL DEFAULT 'standard',
ADD COLUMN "requiredNominations" INTEGER,
ADD COLUMN "nominationsStatus" "PositionStatus" NOT NULL DEFAULT 'draft',
ADD COLUMN "nominationsOpensAt" TIMESTAMP(3),
ADD COLUMN "nominationsClosesAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Nomination" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "college" TEXT NOT NULL,
    "major" TEXT NOT NULL,
    "constituencyType" "ConstituencyType" NOT NULL,
    "constituency" TEXT,
    "status" "NominationStatus" NOT NULL DEFAULT 'reviewing',
    "userId" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Nomination_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Nomination_applicationId_email_key" ON "Nomination"("applicationId", "email");

-- CreateIndex
CREATE INDEX "Nomination_applicationId_status_idx" ON "Nomination"("applicationId", "status");

-- AddForeignKey
ALTER TABLE "Nomination" ADD CONSTRAINT "Nomination_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Nomination" ADD CONSTRAINT "Nomination_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Nomination" ADD CONSTRAINT "Nomination_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
