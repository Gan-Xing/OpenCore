-- Upgrades do not rerun seed. On empty installations the delivery seed creates
-- the logo alongside the first tenant. Preserve any existing custom setting.
INSERT INTO "SystemConfig" (
  "id", "tenantId", "category", "name", "key", "value", "valueType",
  "description", "public", "system", "updatedAt"
)
SELECT
  'config_admin_logo', "id", 'system', 'Admin logo', 'opencore.admin.logo',
  '/logo.svg', 'string', 'Public logo for the login screen and admin navigation.',
  true, true, CURRENT_TIMESTAMP
FROM "Tenant"
WHERE "id" = 'tenant_root'
ON CONFLICT ("tenantId", "key") DO NOTHING;
