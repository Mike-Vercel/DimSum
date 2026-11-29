-- Categories served only at some hours (e.g. dinner only). Non-destructive: two optional columns.
ALTER TABLE "categories" ADD COLUMN "availableFrom" TEXT;
ALTER TABLE "categories" ADD COLUMN "availableUntil" TEXT;
