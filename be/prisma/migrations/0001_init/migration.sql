-- CreateEnum
CREATE TYPE "LocationType" AS ENUM ('VAULT', 'HUB', 'VIRTUAL_TRANSIT');

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('SUPER_ADMIN', 'ROLE_RCV', 'ROLE_CST', 'ROLE_SPV', 'ROLE_ADM', 'ROLE_AUD');

-- CreateEnum
CREATE TYPE "OwnershipType" AS ENUM ('COMPANY', 'CUSTOMER');

-- CreateEnum
CREATE TYPE "BoxStatus" AS ENUM ('OPEN', 'SEALED', 'IN_VAULT', 'HOLD', 'QUARANTINE', 'EMPTY');

-- CreateEnum
CREATE TYPE "SealStatus" AS ENUM ('UNUSED', 'ACTIVE', 'HOLD_ACTIVE', 'VOID', 'RELEASED');

-- CreateEnum
CREATE TYPE "RfidTagStatus" AS ENUM ('AVAILABLE', 'ASSIGNED', 'RELEASED', 'VOID');

-- CreateEnum
CREATE TYPE "ItemStatus" AS ENUM ('PENDING_RCV', 'HOLD_QUARANTINE', 'QC_DEFECT', 'IN_BOX', 'IN_STAGING', 'IN_VAULT', 'RESERVED', 'IN_TRANSIT', 'IN_HUB', 'RELEASED', 'RETURNED');

-- CreateEnum
CREATE TYPE "WoType" AS ENUM ('WO_RCV', 'WO_HLD', 'WO_RSM', 'WO_TQC', 'WO_QRT', 'WO_STG', 'WO_PTW', 'WO_TOP', 'WO_MOV', 'WO_TRF', 'WO_SLS', 'WO_WDR', 'WO_OUT', 'WO_OPN');

-- CreateEnum
CREATE TYPE "WoStatus" AS ENUM ('DRAFT', 'RELEASED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ScannerTechType" AS ENUM ('QR_OFFLINE', 'RFID_HANDHELD', 'RFID_GATE', 'RFID_PRINTER_ENCODER', 'WEB_BROWSER');

-- CreateTable
CREATE TABLE "locations" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "warehouseCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "LocationType" NOT NULL,
    "address" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "userCode" TEXT,
    "username" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "locationId" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_locations" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scanner_devices" (
    "id" TEXT NOT NULL,
    "scannerCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "techType" "ScannerTechType" NOT NULL DEFAULT 'QR_OFFLINE',
    "locationId" TEXT,
    "allowedRoles" "Role"[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastSyncAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "scanner_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_masters" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "permissions" TEXT[],
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "role_masters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contact" TEXT,
    "productCodes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "idNumber" TEXT,
    "phone" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_sequences" (
    "id" TEXT NOT NULL,
    "docType" TEXT NOT NULL,
    "whCode" TEXT NOT NULL,
    "periodYm" TEXT NOT NULL,
    "lastSeq" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "document_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "brandName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "sku_masters" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "productCode" TEXT NOT NULL,
    "nominalWeight" DECIMAL(18,4) NOT NULL,
    "purity" TEXT NOT NULL DEFAULT '999.9',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sku_masters_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "gold_denominations" (
    "id" TEXT NOT NULL,
    "weightGrams" DECIMAL(18,4) NOT NULL,
    "label" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "gold_denominations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "zone_types" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "color" TEXT NOT NULL DEFAULT '#047857',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "zone_types_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "master_cabinets" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "levels" INTEGER NOT NULL DEFAULT 4,
    "binCols" TEXT[] DEFAULT ARRAY['A', 'B', 'C', 'D']::TEXT[],
    "binRows" INTEGER[] DEFAULT ARRAY[1, 2]::INTEGER[],
    "maxBoxPerLevel" INTEGER NOT NULL DEFAULT 8,
    "sizeCategory" TEXT NOT NULL DEFAULT 'SEDANG',
    "levelConfigs" JSONB NOT NULL DEFAULT '[]',
    "allowedRules" JSONB NOT NULL DEFAULT '[]',
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "master_cabinets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cabinets" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "locationCode10" TEXT NOT NULL,
    "warehouseCode" TEXT NOT NULL,
    "zoneType" TEXT NOT NULL,
    "subZone" TEXT NOT NULL DEFAULT '1',
    "productCode" TEXT NOT NULL DEFAULT '0',
    "cabinetNumber" TEXT NOT NULL,
    "levels" INTEGER NOT NULL DEFAULT 4,
    "binCols" TEXT[] DEFAULT ARRAY['A', 'B', 'C', 'D']::TEXT[],
    "binRows" INTEGER[] DEFAULT ARRAY[1, 2]::INTEGER[],
    "sizeCategory" TEXT NOT NULL DEFAULT 'SEDANG',
    "name" TEXT NOT NULL,
    "qrCode" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "masterCabinetId" TEXT,
    "allowedRules" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cabinets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "procurement_orders" (
    "id" TEXT NOT NULL,
    "docNumber" TEXT NOT NULL,
    "prNumber" TEXT,
    "supplierId" TEXT NOT NULL,
    "whCode" TEXT NOT NULL DEFAULT '10',
    "brandCode" TEXT NOT NULL,
    "weightGrams" DECIMAL(18,4) NOT NULL,
    "qtyOrdered" INTEGER NOT NULL,
    "qtyReceived" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "createdBy" TEXT NOT NULL,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "estimatedArrivalAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "procurement_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_orders" (
    "id" TEXT NOT NULL,
    "docNumber" TEXT NOT NULL,
    "orderType" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "whCode" TEXT NOT NULL DEFAULT '10',
    "brandCode" TEXT NOT NULL,
    "weightGrams" DECIMAL(18,4) NOT NULL,
    "qty" INTEGER NOT NULL,
    "serialNotes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'RELEASED',
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customer_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vault_sale_orders" (
    "id" TEXT NOT NULL,
    "docNumber" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "whCode" TEXT NOT NULL DEFAULT '10',
    "brandCode" TEXT NOT NULL,
    "weightGrams" DECIMAL(18,4) NOT NULL,
    "qty" INTEGER NOT NULL,
    "reservedSerials" TEXT[],
    "paymentStatus" TEXT NOT NULL DEFAULT 'UNPAID',
    "status" TEXT NOT NULL DEFAULT 'RESERVED',
    "createdBy" TEXT NOT NULL,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vault_sale_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_orders" (
    "id" TEXT NOT NULL,
    "woNumber" TEXT NOT NULL,
    "woType" "WoType" NOT NULL,
    "status" "WoStatus" NOT NULL DEFAULT 'RELEASED',
    "whCode" TEXT NOT NULL,
    "ownershipType" "OwnershipType" NOT NULL DEFAULT 'COMPANY',
    "customerId" TEXT,
    "parentWoId" TEXT,
    "rootDocRef" TEXT,
    "brandCode" TEXT,
    "weightGrams" DECIMAL(18,4),
    "qtyTarget" INTEGER NOT NULL DEFAULT 0,
    "targetCabinetCode" TEXT,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "createdBy" TEXT NOT NULL,
    "approvedBy" TEXT,
    "plannedAt" TIMESTAMP(3),
    "executedBy" TEXT,
    "executedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "work_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_notes" (
    "id" TEXT NOT NULL,
    "sjNumber" TEXT NOT NULL,
    "sjType" TEXT NOT NULL,
    "whCode" TEXT NOT NULL,
    "woNumber" TEXT NOT NULL,
    "rootDocRef" TEXT,
    "origin" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "shippingSeal" TEXT,
    "brandCode" TEXT NOT NULL,
    "weightGrams" DECIMAL(18,4) NOT NULL,
    "qty" INTEGER NOT NULL,
    "totalGrams" DECIMAL(18,4) NOT NULL,
    "serialList" TEXT[],
    "rfidList" TEXT[],
    "issuedBy" TEXT NOT NULL,
    "receiverName" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ISSUED',
    "completedBy" TEXT,
    "completedAt" TIMESTAMP(3),
    "estimatedArrivalAt" TIMESTAMP(3),
    "qrPayload" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vault_boxes" (
    "id" TEXT NOT NULL,
    "boxCode" TEXT NOT NULL,
    "brandCode" TEXT NOT NULL,
    "weightGrams" DECIMAL(18,4) NOT NULL,
    "ownershipType" "OwnershipType" NOT NULL DEFAULT 'COMPANY',
    "customerId" TEXT,
    "status" "BoxStatus" NOT NULL DEFAULT 'OPEN',
    "outletCode" TEXT NOT NULL DEFAULT 'OUTLET-VAULT',
    "cabinetId" TEXT,
    "homeCabinetId" TEXT,
    "sizeCategory" TEXT NOT NULL DEFAULT 'SEDANG',
    "level" INTEGER,
    "binCode" TEXT,
    "activeSealId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vault_boxes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "qr_seals" (
    "id" TEXT NOT NULL,
    "sealCode" TEXT NOT NULL,
    "boxId" TEXT,
    "status" "SealStatus" NOT NULL DEFAULT 'UNUSED',
    "woNumber" TEXT,
    "activatedBy" TEXT,
    "activatedAt" TIMESTAMP(3),
    "voidedBy" TEXT,
    "voidReason" TEXT,
    "voidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "qr_seals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rfid_tag_pool" (
    "id" TEXT NOT NULL,
    "epc" TEXT NOT NULL,
    "batchCode" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "status" "RfidTagStatus" NOT NULL DEFAULT 'AVAILABLE',
    "assignedItemId" TEXT,
    "assignedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rfid_tag_pool_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "items" (
    "id" TEXT NOT NULL,
    "productCode" TEXT NOT NULL,
    "skuCode" TEXT,
    "brand" TEXT NOT NULL,
    "weight" DECIMAL(18,4) NOT NULL,
    "purity" TEXT NOT NULL DEFAULT '999.9',
    "ownershipType" "OwnershipType" NOT NULL DEFAULT 'COMPANY',
    "customerId" TEXT,
    "currentStatus" "ItemStatus" NOT NULL DEFAULT 'IN_BOX',
    "outletCode" TEXT NOT NULL DEFAULT 'OUTLET-VAULT',
    "boxId" TEXT,
    "cabinetId" TEXT,
    "level" INTEGER,
    "binCode" TEXT,
    "rfidTag" TEXT,
    "defectPhoto" TEXT,
    "defectReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_histories" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "woNumber" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "actorRole" TEXT,
    "outletCode" TEXT NOT NULL,
    "scannerId" TEXT,
    "boxCode" TEXT,
    "sealCode" TEXT,
    "cabinetCode" TEXT,
    "rfidEpc" TEXT,
    "details" TEXT NOT NULL,

    CONSTRAINT "item_histories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_card_ledger" (
    "id" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "woNumber" TEXT NOT NULL,
    "sourceDocNumber" TEXT,
    "sealOrRfid" TEXT,
    "ownershipType" "OwnershipType" NOT NULL,
    "customerId" TEXT,
    "customerName" TEXT,
    "whCode" TEXT NOT NULL,
    "cabinetCode" TEXT,
    "brandCode" TEXT NOT NULL,
    "weightPerPcs" DECIMAL(18,4) NOT NULL,
    "mutationType" TEXT NOT NULL,
    "openingPcs" INTEGER NOT NULL,
    "openingGrams" DECIMAL(18,4) NOT NULL,
    "inPcs" INTEGER NOT NULL DEFAULT 0,
    "inGrams" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "outPcs" INTEGER NOT NULL DEFAULT 0,
    "outGrams" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "closingPcs" INTEGER NOT NULL,
    "closingGrams" DECIMAL(18,4) NOT NULL,
    "officerRcv" TEXT,
    "officerCst" TEXT,
    "notes" TEXT,

    CONSTRAINT "stock_card_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wms_opnames" (
    "id" TEXT NOT NULL,
    "woNumber" TEXT NOT NULL,
    "outletCode" TEXT NOT NULL,
    "cabinetCode" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "scannedBy" TEXT NOT NULL,
    "scannerId" TEXT,
    "scannedCodes" TEXT[],
    "matchedCodes" TEXT[],
    "missingCodes" TEXT[],
    "misplacedCodes" TEXT[],
    "status" TEXT NOT NULL,
    "approvedBy" TEXT,
    "approvalStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wms_opnames_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_trails" (
    "id" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "woNumber" TEXT,
    "action" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "actorRole" TEXT,
    "outletCode" TEXT NOT NULL,
    "scannerId" TEXT,
    "details" TEXT NOT NULL,
    "ipAddress" TEXT,

    CONSTRAINT "audit_trails_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "locations_code_key" ON "locations"("code");

-- CreateIndex
CREATE UNIQUE INDEX "locations_warehouseCode_key" ON "locations"("warehouseCode");

-- CreateIndex
CREATE UNIQUE INDEX "users_userCode_key" ON "users"("userCode");

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "user_locations_userId_locationId_key" ON "user_locations"("userId", "locationId");

-- CreateIndex
CREATE UNIQUE INDEX "scanner_devices_scannerCode_key" ON "scanner_devices"("scannerCode");

-- CreateIndex
CREATE UNIQUE INDEX "role_masters_code_key" ON "role_masters"("code");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_code_key" ON "suppliers"("code");

-- CreateIndex
CREATE UNIQUE INDEX "customers_code_key" ON "customers"("code");

-- CreateIndex
CREATE UNIQUE INDEX "document_sequences_docType_whCode_periodYm_key" ON "document_sequences"("docType", "whCode", "periodYm");

-- CreateIndex
CREATE UNIQUE INDEX "gold_denominations_weightGrams_key" ON "gold_denominations"("weightGrams");

-- CreateIndex
CREATE UNIQUE INDEX "master_cabinets_code_key" ON "master_cabinets"("code");

-- CreateIndex
CREATE UNIQUE INDEX "cabinets_code_key" ON "cabinets"("code");

-- CreateIndex
CREATE UNIQUE INDEX "cabinets_locationCode10_key" ON "cabinets"("locationCode10");

-- CreateIndex
CREATE UNIQUE INDEX "cabinets_qrCode_key" ON "cabinets"("qrCode");

-- CreateIndex
CREATE UNIQUE INDEX "procurement_orders_docNumber_key" ON "procurement_orders"("docNumber");

-- CreateIndex
CREATE UNIQUE INDEX "customer_orders_docNumber_key" ON "customer_orders"("docNumber");

-- CreateIndex
CREATE UNIQUE INDEX "vault_sale_orders_docNumber_key" ON "vault_sale_orders"("docNumber");

-- CreateIndex
CREATE UNIQUE INDEX "work_orders_woNumber_key" ON "work_orders"("woNumber");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_notes_sjNumber_key" ON "delivery_notes"("sjNumber");

-- CreateIndex
CREATE UNIQUE INDEX "vault_boxes_boxCode_key" ON "vault_boxes"("boxCode");

-- CreateIndex
CREATE UNIQUE INDEX "qr_seals_sealCode_key" ON "qr_seals"("sealCode");

-- CreateIndex
CREATE UNIQUE INDEX "rfid_tag_pool_epc_key" ON "rfid_tag_pool"("epc");

-- CreateIndex
CREATE UNIQUE INDEX "rfid_tag_pool_assignedItemId_key" ON "rfid_tag_pool"("assignedItemId");

-- CreateIndex
CREATE UNIQUE INDEX "items_rfidTag_key" ON "items"("rfidTag");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_locations" ADD CONSTRAINT "user_locations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_locations" ADD CONSTRAINT "user_locations_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "locations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scanner_devices" ADD CONSTRAINT "scanner_devices_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sku_masters" ADD CONSTRAINT "sku_masters_productCode_fkey" FOREIGN KEY ("productCode") REFERENCES "products"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cabinets" ADD CONSTRAINT "cabinets_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cabinets" ADD CONSTRAINT "cabinets_masterCabinetId_fkey" FOREIGN KEY ("masterCabinetId") REFERENCES "master_cabinets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "procurement_orders" ADD CONSTRAINT "procurement_orders_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_orders" ADD CONSTRAINT "customer_orders_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vault_sale_orders" ADD CONSTRAINT "vault_sale_orders_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vault_boxes" ADD CONSTRAINT "vault_boxes_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vault_boxes" ADD CONSTRAINT "vault_boxes_cabinetId_fkey" FOREIGN KEY ("cabinetId") REFERENCES "cabinets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qr_seals" ADD CONSTRAINT "qr_seals_boxId_fkey" FOREIGN KEY ("boxId") REFERENCES "vault_boxes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfid_tag_pool" ADD CONSTRAINT "rfid_tag_pool_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfid_tag_pool" ADD CONSTRAINT "rfid_tag_pool_assignedItemId_fkey" FOREIGN KEY ("assignedItemId") REFERENCES "items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items" ADD CONSTRAINT "items_productCode_fkey" FOREIGN KEY ("productCode") REFERENCES "products"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items" ADD CONSTRAINT "items_skuCode_fkey" FOREIGN KEY ("skuCode") REFERENCES "sku_masters"("code") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items" ADD CONSTRAINT "items_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items" ADD CONSTRAINT "items_boxId_fkey" FOREIGN KEY ("boxId") REFERENCES "vault_boxes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items" ADD CONSTRAINT "items_cabinetId_fkey" FOREIGN KEY ("cabinetId") REFERENCES "cabinets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_histories" ADD CONSTRAINT "item_histories_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

