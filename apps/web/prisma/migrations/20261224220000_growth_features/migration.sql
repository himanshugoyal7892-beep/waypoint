-- CreateEnum
CREATE TYPE "TourKind" AS ENUM ('TOUR', 'BANNER', 'HOTSPOT');

-- CreateEnum
CREATE TYPE "MemberRole" AS ENUM ('EDITOR', 'VIEWER');

-- AlterEnum
ALTER TYPE "EventName" ADD VALUE 'feedback_given';

-- AlterTable
ALTER TABLE "AnalyticsEvent" ADD COLUMN     "value" INTEGER,
ADD COLUMN     "variant" VARCHAR(1);

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "alertWebhookUrl" VARCHAR(500),
ADD COLUMN     "checklistItems" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "checklistTitle" VARCHAR(60),
ADD COLUMN     "ga4Forward" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "goalEvents" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "helpButton" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "requireApproval" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "tourOriginsUntil" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "Tour" ADD COLUMN     "abTest" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "approvedById" TEXT,
ADD COLUMN     "askFeedback" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "kind" "TourKind" NOT NULL DEFAULT 'TOUR',
ADD COLUMN     "reviewRequestedAt" TIMESTAMP(3),
ADD COLUMN     "reviewRequestedById" TEXT;

-- AlterTable
ALTER TABLE "TourStep" ADD COLUMN     "descriptionAr" VARCHAR(1000) NOT NULL DEFAULT '',
ADD COLUMN     "descriptionB" VARCHAR(1000) NOT NULL DEFAULT '',
ADD COLUMN     "device" "DeviceTarget" NOT NULL DEFAULT 'ANY',
ADD COLUMN     "linkUrl" VARCHAR(2048) NOT NULL DEFAULT '',
ADD COLUMN     "titleAr" VARCHAR(120) NOT NULL DEFAULT '',
ADD COLUMN     "titleB" VARCHAR(120) NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "TourAlert" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "tourId" TEXT NOT NULL,
    "stepOrder" INTEGER NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "firstAt" TIMESTAMP(3) NOT NULL,
    "lastAt" TIMESTAMP(3) NOT NULL,
    "notifiedAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "TourAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoalEvent" (
    "id" TEXT NOT NULL,
    "clientEventId" VARCHAR(64) NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" VARCHAR(64) NOT NULL,
    "anonymousVisitorId" VARCHAR(64) NOT NULL,
    "visitorKey" CHAR(64),
    "sessionId" VARCHAR(64) NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GoalEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TourVersion" (
    "id" TEXT NOT NULL,
    "tourId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TourVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectMember" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "role" "MemberRole" NOT NULL DEFAULT 'EDITOR',
    "userId" TEXT,
    "invitedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectMember_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TourAlert_projectId_resolvedAt_idx" ON "TourAlert"("projectId", "resolvedAt");

-- CreateIndex
CREATE INDEX "TourAlert_tourId_stepOrder_resolvedAt_idx" ON "TourAlert"("tourId", "stepOrder", "resolvedAt");

-- CreateIndex
CREATE INDEX "GoalEvent_projectId_name_occurredAt_idx" ON "GoalEvent"("projectId", "name", "occurredAt");

-- CreateIndex
CREATE INDEX "GoalEvent_projectId_visitorKey_idx" ON "GoalEvent"("projectId", "visitorKey");

-- CreateIndex
CREATE UNIQUE INDEX "GoalEvent_projectId_clientEventId_key" ON "GoalEvent"("projectId", "clientEventId");

-- CreateIndex
CREATE UNIQUE INDEX "TourVersion_tourId_version_key" ON "TourVersion"("tourId", "version");

-- CreateIndex
CREATE INDEX "ProjectMember_userId_idx" ON "ProjectMember"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectMember_projectId_email_key" ON "ProjectMember"("projectId", "email");

-- AddForeignKey
ALTER TABLE "TourAlert" ADD CONSTRAINT "TourAlert_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TourAlert" ADD CONSTRAINT "TourAlert_tourId_fkey" FOREIGN KEY ("tourId") REFERENCES "Tour"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoalEvent" ADD CONSTRAINT "GoalEvent_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TourVersion" ADD CONSTRAINT "TourVersion_tourId_fkey" FOREIGN KEY ("tourId") REFERENCES "Tour"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectMember" ADD CONSTRAINT "ProjectMember_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

