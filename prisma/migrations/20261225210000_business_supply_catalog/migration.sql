-- Upgrade runs without a seed. The full plan gains the suite but existing
-- custom plans, non-system roles and any disabled or renamed menus are kept.
INSERT INTO "TenantPlanModule" ("planId", "moduleCode")
SELECT id, 'business.supply' FROM "TenantPlan" WHERE code = 'system.full'
ON CONFLICT DO NOTHING;

WITH catalog(code, title) AS (
  VALUES
    ('business:procurement:read', 'Read procurement'),
    ('business:procurement:create', 'Submit procurement'),
    ('business:procurement:manage', 'Place orders and maintain suppliers in procurement'),
    ('business:procurement:assign', 'Review requests in procurement'),
    ('business:procurement:export', 'Export procurement'),
    ('business:fulfillment:read', 'Read sales fulfillment'),
    ('business:fulfillment:create', 'Schedule sales fulfillment'),
    ('business:fulfillment:manage', 'Close sales fulfillment'),
    ('business:fulfillment:export', 'Export sales fulfillment'),
    ('business:inventory:read', 'Read inventory'),
    ('business:inventory:create', 'Receive and return purchases in inventory'),
    ('business:inventory:update', 'Ship and return sales in inventory'),
    ('business:inventory:manage', 'Count, transfer and configure inventory'),
    ('business:inventory:export', 'Export inventory'),
    ('business:payables:read', 'Read payables'),
    ('business:payables:assign', 'Review large purchases for payables'),
    ('business:payables:update', 'Record payments and refunds for payables'),
    ('business:payables:export', 'Export payables')
), inserted AS (
  INSERT INTO "Permission" (id, code, title, "updatedAt")
  SELECT 'permission_' || replace(code, ':', '_'), code, title, now() FROM catalog
  ON CONFLICT (code) DO NOTHING RETURNING id
), grants AS (
  SELECT id FROM inserted
  UNION ALL
  SELECT p.id FROM "Permission" p JOIN catalog c ON p.code = c.code
)
INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r.id, g.id FROM "Role" r
JOIN "Tenant" t ON t.id = r."tenantId"
JOIN "TenantPlan" tp ON tp.id = t."planId" AND tp.code = 'system.full'
CROSS JOIN grants g
WHERE r.system AND (r.code = 'tenant-owner' OR (r.code = 'admin' AND r."tenantId" = 'tenant_root'))
ON CONFLICT DO NOTHING;

INSERT INTO "Menu" (id, key, "parentKey", title, path, component, "permissionId", "order", "updatedAt")
SELECT 'menu_business_' || entry.area, 'business.' || entry.area, root.key, entry.title,
       '/business/' || entry.area, 'Business/Supply/' || initcap(entry.area), p.id, entry.position, now()
FROM (VALUES
    ('procurement', 'Procurement', 1020),
    ('fulfillment', 'Sales fulfillment', 1030),
    ('inventory', 'Inventory', 1040),
    ('payables', 'Payables', 1050)
) AS entry(area, title, position)
JOIN "Permission" p ON p.code = 'business:' || entry.area || ':read'
JOIN "Menu" root ON root.key = 'business'
ON CONFLICT (key) DO NOTHING;
