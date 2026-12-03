-- Guests may order without e-mail: an automatic promotion must not fail their order. Non-destructive.
ALTER TABLE "coupon_redemptions" ALTER COLUMN "customerEmail" DROP NOT NULL;
