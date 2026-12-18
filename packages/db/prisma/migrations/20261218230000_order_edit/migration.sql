-- Modifica ordine: customer notification and "ORDINE MODIFICATO" ticket.
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'ORDER_UPDATED';
ALTER TYPE "PrintJobKind" ADD VALUE IF NOT EXISTS 'ORDER_MODIFIED';
