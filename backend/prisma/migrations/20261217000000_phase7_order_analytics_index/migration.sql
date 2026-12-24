-- Phase 7: indexes for owner analytics and customer insights.

-- CreateIndex
CREATE INDEX "Order_shopId_paymentStatus_placedAt_idx" ON "Order"("shopId", "paymentStatus", "placedAt");

-- CreateIndex
CREATE INDEX "Order_shopId_placedAt_idx" ON "Order"("shopId", "placedAt");
