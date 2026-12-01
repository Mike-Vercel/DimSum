-- Restaurant printers: print service computers, printers and print jobs. Non-destructive: new types and tables only.
-- CreateEnum
CREATE TYPE "PrinterRole" AS ENUM ('KITCHEN', 'CASHIER', 'BAR', 'OTHER');

-- CreateEnum
CREATE TYPE "PrinterStatus" AS ENUM ('UNKNOWN', 'ONLINE', 'PAPER_LOW', 'PAPER_OUT', 'COVER_OPEN', 'OFFLINE', 'ERROR', 'UNREACHABLE');

-- CreateEnum
CREATE TYPE "PrintJobKind" AS ENUM ('ORDER_AUTO', 'ORDER_REPRINT', 'ORDER_CANCELLED', 'TEST');

-- CreateEnum
CREATE TYPE "PrintJobStatus" AS ENUM ('PENDING', 'PRINTING', 'PRINTED', 'FAILED', 'CANCELLED');

-- CreateTable
CREATE TABLE "print_agents" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tokenHint" TEXT NOT NULL,
    "lastSeenAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "version" TEXT,
    "hostname" TEXT,
    "platform" TEXT,
    "wakeUntil" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "print_agents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "printers" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "role" "PrinterRole" NOT NULL DEFAULT 'KITCHEN',
    "model" TEXT NOT NULL,
    "agentId" UUID,
    "transport" TEXT NOT NULL DEFAULT 'tcp',
    "host" TEXT,
    "port" INTEGER NOT NULL DEFAULT 9100,
    "target" TEXT,
    "paperWidthMm" INTEGER NOT NULL DEFAULT 80,
    "columns" INTEGER,
    "codePage" TEXT,
    "copies" INTEGER NOT NULL DEFAULT 1,
    "showPrices" BOOLEAN NOT NULL DEFAULT false,
    "autoPrint" BOOLEAN NOT NULL DEFAULT true,
    "printCancellations" BOOLEAN NOT NULL DEFAULT true,
    "categoryIds" UUID[],
    "fulfillmentTypes" "FulfillmentType"[],
    "statusCheck" BOOLEAN NOT NULL DEFAULT true,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "status" "PrinterStatus" NOT NULL DEFAULT 'UNKNOWN',
    "statusDetail" TEXT,
    "statusAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "printers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "print_jobs" (
    "id" UUID NOT NULL,
    "printerId" UUID NOT NULL,
    "orderId" UUID,
    "kind" "PrintJobKind" NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "status" "PrintJobStatus" NOT NULL DEFAULT 'PENDING',
    "copies" INTEGER NOT NULL DEFAULT 1,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "notBefore" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseUntil" TIMESTAMP(3),
    "printedAt" TIMESTAMP(3),
    "confirmed" BOOLEAN NOT NULL DEFAULT false,
    "warning" TEXT,
    "requestedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "print_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "print_agents_tokenHash_key" ON "print_agents"("tokenHash");

-- CreateIndex
CREATE INDEX "printers_agentId_idx" ON "printers"("agentId");

-- CreateIndex
CREATE UNIQUE INDEX "print_jobs_dedupeKey_key" ON "print_jobs"("dedupeKey");

-- CreateIndex
CREATE INDEX "print_jobs_status_notBefore_idx" ON "print_jobs"("status", "notBefore");

-- CreateIndex
CREATE INDEX "print_jobs_printerId_createdAt_idx" ON "print_jobs"("printerId", "createdAt");

-- CreateIndex
CREATE INDEX "print_jobs_orderId_idx" ON "print_jobs"("orderId");

-- AddForeignKey
ALTER TABLE "printers" ADD CONSTRAINT "printers_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "print_agents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "print_jobs" ADD CONSTRAINT "print_jobs_printerId_fkey" FOREIGN KEY ("printerId") REFERENCES "printers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "print_jobs" ADD CONSTRAINT "print_jobs_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

