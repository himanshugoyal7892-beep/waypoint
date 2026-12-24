-- Websites where tours start. Existing projects keep showing tours everywhere they did.
ALTER TABLE "Project" ADD COLUMN "tourOrigins" TEXT[] DEFAULT ARRAY[]::TEXT[];
UPDATE "Project" SET "tourOrigins" = "allowedOrigins";

-- Builder sessions that stay on in one browser for up to 30 days.
ALTER TABLE "BuilderSession" ADD COLUMN "keepOn" BOOLEAN NOT NULL DEFAULT false;
