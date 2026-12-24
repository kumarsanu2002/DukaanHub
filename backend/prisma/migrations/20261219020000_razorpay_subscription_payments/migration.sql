-- Razorpay (UPI) plan payments. Shop order payments stay manual UPI.
CREATE TYPE "SubscriptionPaymentMethod" AS ENUM ('MANUAL', 'RAZORPAY');

ALTER TYPE "SubscriptionPaymentStatus" ADD VALUE 'CANCELLED';

ALTER TABLE "SubscriptionPayment"
  ADD COLUMN "method" "SubscriptionPaymentMethod" NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN "gatewayOrderId" TEXT,
  ADD COLUMN "gatewayPaymentId" TEXT;

CREATE UNIQUE INDEX "SubscriptionPayment_gatewayOrderId_key" ON "SubscriptionPayment"("gatewayOrderId");
CREATE UNIQUE INDEX "SubscriptionPayment_gatewayPaymentId_key" ON "SubscriptionPayment"("gatewayPaymentId");
