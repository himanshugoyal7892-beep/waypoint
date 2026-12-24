-- Link analytics events to the visitor (salted key only) for the per-visitor journey view.
ALTER TABLE "AnalyticsEvent" ADD COLUMN "visitorKey" CHAR(64);

CREATE INDEX "AnalyticsEvent_projectId_visitorKey_occurredAt_idx" ON "AnalyticsEvent"("projectId", "visitorKey", "occurredAt");
CREATE INDEX "AnalyticsEvent_projectId_anonymousVisitorId_occurredAt_idx" ON "AnalyticsEvent"("projectId", "anonymousVisitorId", "occurredAt");
