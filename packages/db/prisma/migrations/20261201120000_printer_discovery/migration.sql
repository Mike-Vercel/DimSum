-- Printers found on the restaurant network by the print service. Non-destructive: three optional columns.
ALTER TABLE "print_agents" ADD COLUMN "discovered" JSONB,
ADD COLUMN "discoveredAt" TIMESTAMP(3),
ADD COLUMN "scanRequestedAt" TIMESTAMP(3);
