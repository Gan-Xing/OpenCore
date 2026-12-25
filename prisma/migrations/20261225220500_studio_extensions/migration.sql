-- AlterTable
ALTER TABLE "StudioModule" ADD COLUMN "eventSequence" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN "extension" JSONB,
ADD COLUMN "features" JSONB;

-- AlterTable
ALTER TABLE "StudioVersion" ADD COLUMN "extension" JSONB,
ADD COLUMN "features" JSONB;

-- AlterTable
ALTER TABLE "StudioRecord" ADD COLUMN "coApprovers" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "StudioSignal" (
    "tenantId" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "sequence" BIGINT NOT NULL,
    "kind" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "release" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudioSignal_pkey" PRIMARY KEY ("tenantId","moduleId","sequence")
);

-- CreateIndex
CREATE UNIQUE INDEX "StudioSignal_tenantId_moduleId_recordId_revision_key" ON "StudioSignal"("tenantId", "moduleId", "recordId", "revision");

-- CreateIndex
CREATE INDEX "StudioRecord_coApprovers_idx" ON "StudioRecord" USING GIN ("coApprovers");

-- AddForeignKey
ALTER TABLE "StudioSignal" ADD CONSTRAINT "StudioSignal_tenantId_moduleId_recordId_fkey" FOREIGN KEY ("tenantId", "moduleId", "recordId") REFERENCES "StudioRecord"("tenantId", "moduleId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StudioRecord" ADD CONSTRAINT "StudioRecord_parallel_assignees"
    CHECK (cardinality("coApprovers") = 0 OR ("status" = 'pending' AND NOT "approverId" = ANY("coApprovers")));
ALTER TABLE "StudioModule" ADD CONSTRAINT "StudioModule_one_source"
    CHECK ("extension" IS NULL OR "template" IS NULL);
ALTER TABLE "StudioSignal" ADD CONSTRAINT "StudioSignal_positive"
    CHECK ("sequence" > 0 AND "revision" > 0);

-- Apply the catalogue on upgrade as well as on a new installation. Existing
-- custom roles and custom plans opt in separately through role management.
INSERT INTO "Permission" (id, code, title, "updatedAt")
VALUES ('permission_studio_install', 'tool:studio:install', 'Install extensions in Business Studio', now()),
       ('permission_studio_subscribe', 'tool:studio:subscribe', 'Read extension events in Business Studio', now())
ON CONFLICT (code) DO NOTHING;

INSERT INTO "RolePermission" ("roleId","permissionId")
SELECT r.id, p.id FROM "Role" r
JOIN "Tenant" t ON t.id = r."tenantId"
JOIN "TenantPlan" tp ON tp.id = t."planId" AND tp.code = 'system.full'
CROSS JOIN "Permission" p
WHERE r.system AND ((r.code = 'admin' AND r."tenantId" = 'tenant_root') OR r.code = 'tenant-owner')
AND p.code IN ('tool:studio:install','tool:studio:subscribe')
ON CONFLICT DO NOTHING;

INSERT INTO "Menu" (id, key, "parentKey", title, path, component, "permissionId", "order","updatedAt")
SELECT 'menu_tools_extensions', 'tools.extensions', m.key, 'Extension Center', '/tools/extensions', 'Tools/Extensions', p.id, 526, now()
FROM "Menu" m CROSS JOIN "Permission" p
WHERE m.key='tools' AND p.code='tool:studio:install'
ON CONFLICT (key) DO NOTHING;
