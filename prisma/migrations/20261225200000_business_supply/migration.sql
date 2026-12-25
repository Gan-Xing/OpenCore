-- AlterTable
ALTER TABLE "CollaborationApprovalLite" ADD COLUMN     "supplyOrderId" TEXT,
ADD COLUMN     "supplyRequesterId" TEXT,
ADD COLUMN     "supplyReviewerId" TEXT,
ADD COLUMN     "supplyStage" TEXT;

-- CreateTable
CREATE TABLE "BusinessSupplier" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contact" TEXT,
    "phone" TEXT,
    "expires" DATE,
    "sourceRecordId" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessSupplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessWarehouse" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "location" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessWarehouse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessOrder" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "warehouseId" TEXT NOT NULL,
    "supplierId" TEXT,
    "contractId" TEXT,
    "demandId" TEXT,
    "sourceRecordId" TEXT,
    "sourceNumber" TEXT,
    "partner" TEXT NOT NULL,
    "creatorId" TEXT NOT NULL,
    "creator" TEXT NOT NULL,
    "reviewerId" TEXT,
    "financeId" TEXT,
    "currency" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "receivedValue" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "paid" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "dueDate" DATE NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessOrderLine" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "quantity" DECIMAL(18,2) NOT NULL,
    "fulfilled" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "unitPrice" DECIMAL(18,2),

    CONSTRAINT "BusinessOrderLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessOrderEvent" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "orderId" TEXT,
    "number" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "note" TEXT,
    "amount" DECIMAL(18,2),
    "reference" TEXT,
    "commandKey" TEXT,
    "fingerprint" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BusinessOrderEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessStock" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "onHand" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "minimum" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessStock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessMovement" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "stockId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "lineId" TEXT,
    "before" DECIMAL(18,2) NOT NULL,
    "change" DECIMAL(18,2) NOT NULL,
    "after" DECIMAL(18,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BusinessMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BusinessSupplier_tenantId_enabled_name_idx" ON "BusinessSupplier"("tenantId", "enabled", "name");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessSupplier_tenantId_id_key" ON "BusinessSupplier"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessSupplier_tenantId_code_key" ON "BusinessSupplier"("tenantId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessSupplier_tenantId_name_key" ON "BusinessSupplier"("tenantId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessSupplier_tenantId_sourceRecordId_key" ON "BusinessSupplier"("tenantId", "sourceRecordId");

-- CreateIndex
CREATE INDEX "BusinessWarehouse_tenantId_enabled_name_idx" ON "BusinessWarehouse"("tenantId", "enabled", "name");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessWarehouse_tenantId_id_key" ON "BusinessWarehouse"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessWarehouse_tenantId_code_key" ON "BusinessWarehouse"("tenantId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessWarehouse_tenantId_name_key" ON "BusinessWarehouse"("tenantId", "name");

-- CreateIndex
CREATE INDEX "BusinessOrder_tenantId_kind_status_createdAt_idx" ON "BusinessOrder"("tenantId", "kind", "status", "createdAt");

-- CreateIndex
CREATE INDEX "BusinessOrder_tenantId_creatorId_createdAt_idx" ON "BusinessOrder"("tenantId", "creatorId", "createdAt");

-- CreateIndex
CREATE INDEX "BusinessOrder_tenantId_warehouseId_status_idx" ON "BusinessOrder"("tenantId", "warehouseId", "status");

-- CreateIndex
CREATE INDEX "BusinessOrder_tenantId_supplierId_status_idx" ON "BusinessOrder"("tenantId", "supplierId", "status");

-- CreateIndex
CREATE INDEX "BusinessOrder_tenantId_demandId_idx" ON "BusinessOrder"("tenantId", "demandId");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessOrder_tenantId_id_key" ON "BusinessOrder"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessOrder_tenantId_number_key" ON "BusinessOrder"("tenantId", "number");

-- CreateIndex
CREATE INDEX "BusinessOrderLine_tenantId_productId_idx" ON "BusinessOrderLine"("tenantId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessOrderLine_tenantId_id_key" ON "BusinessOrderLine"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessOrderLine_tenantId_orderId_productId_key" ON "BusinessOrderLine"("tenantId", "orderId", "productId");

-- CreateIndex
CREATE INDEX "BusinessOrderEvent_tenantId_orderId_createdAt_idx" ON "BusinessOrderEvent"("tenantId", "orderId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessOrderEvent_tenantId_id_key" ON "BusinessOrderEvent"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessOrderEvent_tenantId_number_key" ON "BusinessOrderEvent"("tenantId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessOrderEvent_tenantId_commandKey_key" ON "BusinessOrderEvent"("tenantId", "commandKey");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessOrderEvent_tenantId_reference_key" ON "BusinessOrderEvent"("tenantId", "reference");

-- CreateIndex
CREATE INDEX "BusinessStock_tenantId_productId_idx" ON "BusinessStock"("tenantId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessStock_tenantId_id_key" ON "BusinessStock"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessStock_tenantId_warehouseId_productId_key" ON "BusinessStock"("tenantId", "warehouseId", "productId");

-- CreateIndex
CREATE INDEX "BusinessMovement_tenantId_stockId_createdAt_idx" ON "BusinessMovement"("tenantId", "stockId", "createdAt");

-- CreateIndex
CREATE INDEX "BusinessMovement_tenantId_createdAt_idx" ON "BusinessMovement"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "BusinessMovement_tenantId_lineId_idx" ON "BusinessMovement"("tenantId", "lineId");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessMovement_tenantId_eventId_stockId_key" ON "BusinessMovement"("tenantId", "eventId", "stockId");

-- CreateIndex
CREATE UNIQUE INDEX "CollaborationApprovalLite_tenantId_supplyOrderId_supplyStag_key" ON "CollaborationApprovalLite"("tenantId", "supplyOrderId", "supplyStage");

-- AddForeignKey
ALTER TABLE "CollaborationApprovalLite" ADD CONSTRAINT "CollaborationApprovalLite_tenantId_supplyOrderId_fkey" FOREIGN KEY ("tenantId", "supplyOrderId") REFERENCES "BusinessOrder"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessSupplier" ADD CONSTRAINT "BusinessSupplier_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessWarehouse" ADD CONSTRAINT "BusinessWarehouse_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessOrder" ADD CONSTRAINT "BusinessOrder_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessOrder" ADD CONSTRAINT "BusinessOrder_tenantId_warehouseId_fkey" FOREIGN KEY ("tenantId", "warehouseId") REFERENCES "BusinessWarehouse"("tenantId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessOrder" ADD CONSTRAINT "BusinessOrder_tenantId_supplierId_fkey" FOREIGN KEY ("tenantId", "supplierId") REFERENCES "BusinessSupplier"("tenantId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessOrder" ADD CONSTRAINT "BusinessOrder_tenantId_contractId_fkey" FOREIGN KEY ("tenantId", "contractId") REFERENCES "BusinessContract"("tenantId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessOrder" ADD CONSTRAINT "BusinessOrder_tenantId_demandId_fkey" FOREIGN KEY ("tenantId", "demandId") REFERENCES "BusinessOrder"("tenantId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessOrderLine" ADD CONSTRAINT "BusinessOrderLine_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessOrderLine" ADD CONSTRAINT "BusinessOrderLine_tenantId_orderId_fkey" FOREIGN KEY ("tenantId", "orderId") REFERENCES "BusinessOrder"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessOrderLine" ADD CONSTRAINT "BusinessOrderLine_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "BusinessProduct"("tenantId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessOrderEvent" ADD CONSTRAINT "BusinessOrderEvent_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessOrderEvent" ADD CONSTRAINT "BusinessOrderEvent_tenantId_orderId_fkey" FOREIGN KEY ("tenantId", "orderId") REFERENCES "BusinessOrder"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessStock" ADD CONSTRAINT "BusinessStock_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessStock" ADD CONSTRAINT "BusinessStock_tenantId_warehouseId_fkey" FOREIGN KEY ("tenantId", "warehouseId") REFERENCES "BusinessWarehouse"("tenantId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessStock" ADD CONSTRAINT "BusinessStock_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "BusinessProduct"("tenantId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessMovement" ADD CONSTRAINT "BusinessMovement_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessMovement" ADD CONSTRAINT "BusinessMovement_tenantId_stockId_fkey" FOREIGN KEY ("tenantId", "stockId") REFERENCES "BusinessStock"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessMovement" ADD CONSTRAINT "BusinessMovement_tenantId_eventId_fkey" FOREIGN KEY ("tenantId", "eventId") REFERENCES "BusinessOrderEvent"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessMovement" ADD CONSTRAINT "BusinessMovement_tenantId_lineId_fkey" FOREIGN KEY ("tenantId", "lineId") REFERENCES "BusinessOrderLine"("tenantId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- The same source may be submitted again only after a rejection or cancellation.
CREATE UNIQUE INDEX "BusinessOrder_active_contract" ON "BusinessOrder" ("tenantId","contractId")
  WHERE "contractId" IS NOT NULL AND "status" NOT IN ('cancelled','rejected');
CREATE UNIQUE INDEX "BusinessOrder_active_request" ON "BusinessOrder" ("tenantId","sourceRecordId")
  WHERE "sourceRecordId" IS NOT NULL AND "status" NOT IN ('cancelled','rejected');

ALTER TABLE "BusinessOrder" ADD CONSTRAINT "BusinessOrder_consistent" CHECK (
  "paid" >= 0 AND "amount" >= 0 AND "receivedValue" BETWEEN 0 AND "amount"
  AND "paid" <= "amount" AND "revision" > 0 AND
  (("kind" = 'purchase' AND "supplierId" IS NOT NULL AND "contractId" IS NULL
    AND "currency" = 'CNY' AND "amount" > 0 AND "reviewerId" IS NOT NULL AND "reviewerId" <> "creatorId"
    AND (("amount" < 10000 AND "financeId" IS NULL) OR ("amount" >= 10000 AND "financeId" IS NOT NULL
      AND "financeId" <> "reviewerId" AND "financeId" <> "creatorId"))
    AND "status" IN ('pending','review','approved','rejected','ordered','partial','received','closed','cancelled'))
  OR ("kind" = 'sale' AND "contractId" IS NOT NULL AND "supplierId" IS NULL AND "reviewerId" IS NULL
    AND "sourceRecordId" IS NULL AND "demandId" IS NULL AND "paid" = 0 AND "receivedValue" = 0
    AND "status" IN ('ordered','partial','shipped','closed','cancelled')))
);
ALTER TABLE "BusinessOrderLine" ADD CONSTRAINT "BusinessOrderLine_quantities"
  CHECK ("quantity" > 0 AND "fulfilled" BETWEEN 0 AND "quantity" AND ("unitPrice" IS NULL OR "unitPrice" > 0));
ALTER TABLE "BusinessStock" ADD CONSTRAINT "BusinessStock_nonnegative"
  CHECK ("onHand" >= 0 AND "minimum" >= 0 AND "revision" >= 0);
ALTER TABLE "BusinessMovement" ADD CONSTRAINT "BusinessMovement_balanced"
  CHECK ("before" >= 0 AND "after" >= 0 AND "change" <> 0 AND "before" + "change" = "after");
ALTER TABLE "CollaborationApprovalLite" ADD CONSTRAINT "CollaborationApprovalLite_supply_binding"
  CHECK (("supplyOrderId" IS NULL AND "supplyStage" IS NULL AND "supplyReviewerId" IS NULL AND "supplyRequesterId" IS NULL)
    OR ("supplyOrderId" IS NOT NULL AND "supplyStage" IS NOT NULL AND "supplyStage" IN ('pending','review')
      AND "supplyReviewerId" IS NOT NULL AND "supplyRequesterId" IS NOT NULL AND "supplyReviewerId" <> "supplyRequesterId"
      AND "businessId" IS NOT DISTINCT FROM "supplyOrderId" AND "businessType" IS NOT DISTINCT FROM 'business.purchase'));
