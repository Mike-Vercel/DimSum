-- Link an order placed from another browser of the same phone to its Instagram / TikTok visit.
ALTER TABLE "site_visits" ADD COLUMN "platform" TEXT;
ALTER TABLE "site_visits" ADD COLUMN "ipHash" TEXT;
CREATE INDEX "site_visits_ipHash_createdAt_idx" ON "site_visits"("ipHash", "createdAt");
