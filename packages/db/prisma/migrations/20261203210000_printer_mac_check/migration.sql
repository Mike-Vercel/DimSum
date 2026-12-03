-- Printers found again by their network card when their address changes; "Controllo stampanti…"
-- check asked from the back office. Non-destructive: new nullable columns only.
ALTER TABLE "printers" ADD COLUMN "macAddress" TEXT;
ALTER TABLE "print_agents" ADD COLUMN "checkRequestedAt" TIMESTAMP(3);
ALTER TABLE "print_agents" ADD COLUMN "checkedAt" TIMESTAMP(3);
