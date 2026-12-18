-- Where customers come from: attribution on the order and one row per visit (Statistiche).
ALTER TABLE "orders" ADD COLUMN "trafficSource" TEXT;
ALTER TABLE "orders" ADD COLUMN "trafficCampaign" TEXT;
ALTER TABLE "orders" ADD COLUMN "visitorId" TEXT;

CREATE TABLE "site_visits" (
    "id" UUID NOT NULL,
    "visitorId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "medium" TEXT,
    "campaign" TEXT,
    "referrerHost" TEXT,
    "inApp" TEXT,
    "landingPath" TEXT NOT NULL,
    "device" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "site_visits_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "site_visits_createdAt_idx" ON "site_visits"("createdAt");
CREATE INDEX "site_visits_source_createdAt_idx" ON "site_visits"("source", "createdAt");
