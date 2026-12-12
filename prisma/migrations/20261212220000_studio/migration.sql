-- CreateTable
CREATE TABLE "StudioModule" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "version" INTEGER NOT NULL DEFAULT 0,
    "draft" JSONB,
    "published" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudioModule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudioVersion" (
    "tenantId" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "definition" JSONB NOT NULL,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedBy" TEXT NOT NULL,

    CONSTRAINT "StudioVersion_pkey" PRIMARY KEY ("tenantId","moduleId","version")
);

-- CreateTable
CREATE TABLE "StudioRecord" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "values" JSONB NOT NULL,
    "searchText" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "steps" JSONB NOT NULL DEFAULT '[]',
    "stepIndex" INTEGER NOT NULL DEFAULT 0,
    "approverId" TEXT,
    "history" JSONB NOT NULL DEFAULT '[]',
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudioRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StudioModule_tenantId_code_key" ON "StudioModule"("tenantId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "StudioModule_tenantId_id_key" ON "StudioModule"("tenantId", "id");

-- CreateIndex
CREATE INDEX "StudioRecord_tenantId_moduleId_status_createdAt_idx" ON "StudioRecord"("tenantId", "moduleId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "StudioRecord_tenantId_moduleId_createdBy_idx" ON "StudioRecord"("tenantId", "moduleId", "createdBy");

-- CreateIndex
CREATE INDEX "StudioRecord_tenantId_moduleId_approverId_idx" ON "StudioRecord"("tenantId", "moduleId", "approverId");

-- CreateIndex
CREATE UNIQUE INDEX "StudioRecord_tenantId_moduleId_id_key" ON "StudioRecord"("tenantId", "moduleId", "id");

-- AddForeignKey
ALTER TABLE "StudioModule" ADD CONSTRAINT "StudioModule_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioVersion" ADD CONSTRAINT "StudioVersion_tenantId_moduleId_fkey" FOREIGN KEY ("tenantId", "moduleId") REFERENCES "StudioModule"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioRecord" ADD CONSTRAINT "StudioRecord_tenantId_moduleId_fkey" FOREIGN KEY ("tenantId", "moduleId") REFERENCES "StudioModule"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioRecord" ADD CONSTRAINT "StudioRecord_tenantId_moduleId_version_fkey" FOREIGN KEY ("tenantId", "moduleId", "version") REFERENCES "StudioVersion"("tenantId", "moduleId", "version") ON DELETE CASCADE ON UPDATE CASCADE;

-- Upgrades run migrations without a seed. Only the built-in full plan and its
-- system administrators opt in automatically. Preserve custom plan choices.
ALTER TABLE "StudioModule"
  ADD CONSTRAINT "StudioModule_status" CHECK ("status" IN ('draft','enabled','disabled','uninstalled')),
  ADD CONSTRAINT "StudioModule_release" CHECK (("version" = 0 AND "status" = 'draft' AND "published" IS NULL) OR ("version" > 0 AND "published" IS NOT NULL AND "status" <> 'draft'));
ALTER TABLE "StudioRecord"
  ADD CONSTRAINT "StudioRecord_status" CHECK ("status" IN ('draft','pending','approved','rejected','returned')),
  ADD CONSTRAINT "StudioRecord_assignment" CHECK (("status" = 'pending') = ("approverId" IS NOT NULL));

INSERT INTO "Permission" (id,code,title,"updatedAt")
SELECT 'permission_studio_' || verb, 'tool:studio:' || verb, title || ' Business Studio', now()
FROM (VALUES ('read','Read'),('create','Create'),('update','Update'),('delete','Delete'),
             ('export','Export'),('import','Import'),('manage','Configure'),('assign','Approve')) AS actions(verb,title)
ON CONFLICT (code) DO NOTHING;

INSERT INTO "TenantPlanModule" ("planId","moduleCode")
SELECT id, 'tool.studio' FROM "TenantPlan" WHERE code = 'system.full'
ON CONFLICT DO NOTHING;

INSERT INTO "RolePermission" ("roleId","permissionId")
SELECT r.id, p.id FROM "Role" r
JOIN "Tenant" t ON t.id = r."tenantId"
JOIN "TenantPlan" tp ON tp.id = t."planId" AND tp.code = 'system.full'
CROSS JOIN "Permission" p
WHERE r.system AND ((r.code = 'admin' AND r."tenantId" = 'tenant_root') OR r.code = 'tenant-owner')
AND p.code IN ('tool:studio:read','tool:studio:create','tool:studio:update','tool:studio:delete',
               'tool:studio:export','tool:studio:import','tool:studio:manage','tool:studio:assign')
ON CONFLICT DO NOTHING;

INSERT INTO "Menu" (id, key, "parentKey", title, path, component, "permissionId", "order","updatedAt")
SELECT 'menu_tools_studio', 'tools.studio', m.key, 'Business Studio', '/tools/studio', 'Tools/Studio', p.id, 525, now()
FROM "Menu" m CROSS JOIN "Permission" p
WHERE m.key='tools' AND p.code='tool:studio:read'
ON CONFLICT (key) DO NOTHING;
