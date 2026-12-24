-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "PositionType" AS ENUM ('standard', 'senate');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "NominationStatus" AS ENUM ('reviewing', 'accepted', 'rejected');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "ConstituencyType" AS ENUM ('academic', 'community');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- AlterTable
ALTER TABLE "Position"
ADD COLUMN IF NOT EXISTS "type" "PositionType" NOT NULL DEFAULT 'standard',
ADD COLUMN IF NOT EXISTS "requiredNominations" INTEGER,
ADD COLUMN IF NOT EXISTS "nominationsStatus" "PositionStatus" NOT NULL DEFAULT 'draft',
ADD COLUMN IF NOT EXISTS "nominationsOpensAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "nominationsClosesAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Nomination" (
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
CREATE UNIQUE INDEX IF NOT EXISTS "Nomination_applicationId_email_key" ON "Nomination"("applicationId", "email");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Nomination_applicationId_status_idx" ON "Nomination"("applicationId", "status");

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "Nomination" ADD CONSTRAINT "Nomination_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "Nomination" ADD CONSTRAINT "Nomination_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "Nomination" ADD CONSTRAINT "Nomination_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
