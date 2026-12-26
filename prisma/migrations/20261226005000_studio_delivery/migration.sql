-- CreateTable
CREATE TABLE "StudioArchive" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "month" TEXT NOT NULL,
    "reportName" TEXT NOT NULL,
    "input" JSONB NOT NULL,
    "result" JSONB NOT NULL,
    "authorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudioArchive_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudioSubscription" (
    "tenantId" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "events" TEXT[] NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "cursor" BIGINT NOT NULL DEFAULT 0,
    "issued" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudioSubscription_pkey" PRIMARY KEY ("tenantId","moduleId","userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "StudioArchive_tenantId_moduleId_month_reportName_key" ON "StudioArchive"("tenantId", "moduleId", "month", "reportName");

-- CreateIndex
CREATE UNIQUE INDEX "StudioArchive_tenantId_moduleId_id_key" ON "StudioArchive"("tenantId", "moduleId", "id");

-- CreateIndex
CREATE INDEX "StudioSubscription_tenantId_userId_idx" ON "StudioSubscription"("tenantId", "userId");

-- AddForeignKey
ALTER TABLE "StudioArchive" ADD CONSTRAINT "StudioArchive_tenantId_moduleId_version_fkey" FOREIGN KEY ("tenantId", "moduleId", "version") REFERENCES "StudioVersion"("tenantId", "moduleId", "version") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioSubscription" ADD CONSTRAINT "StudioSubscription_tenantId_moduleId_fkey" FOREIGN KEY ("tenantId", "moduleId") REFERENCES "StudioModule"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StudioArchive" ADD CONSTRAINT "StudioArchive_valid"
  CHECK ("month" ~ '^[0-9]{4}-(0[1-9]|1[012])$' AND char_length("reportName") BETWEEN 1 AND 100
    AND jsonb_typeof("input") = 'object' AND jsonb_typeof("result") = 'object');
ALTER TABLE "StudioSubscription" ADD CONSTRAINT "StudioSubscription_progress"
  CHECK ("revision" > 0 AND "cursor" >= 0 AND "issued" >= "cursor"
    AND cardinality("events") BETWEEN 1 AND 9 AND char_length("name") BETWEEN 1 AND 80);

-- No broadening of customer-created roles. A full-plan owner can explicitly
-- delegate historical report access to trusted whole-module readers.
INSERT INTO "Permission" (id, code, title, "updatedAt")
VALUES ('permission_studio_archive', 'tool:studio:archive', 'Access month-end archives in Business Studio', now())
ON CONFLICT (code) DO NOTHING;

INSERT INTO "RolePermission" ("roleId","permissionId")
SELECT r.id, p.id FROM "Role" r
JOIN "Tenant" t ON t.id = r."tenantId"
JOIN "TenantPlan" tp ON tp.id = t."planId" AND tp.code = 'system.full'
CROSS JOIN "Permission" p
WHERE r.system AND ((r.code = 'admin' AND r."tenantId" = 'tenant_root') OR r.code = 'tenant-owner')
AND p.code = 'tool:studio:archive'
ON CONFLICT DO NOTHING;
