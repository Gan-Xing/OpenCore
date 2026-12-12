-- Preserve existing references and custom menus while retiring the former design pages.
UPDATE "Menu"
SET "status" = 'disabled', "hidden" = TRUE, "updatedAt" = CURRENT_TIMESTAMP
WHERE ("key", "path") IN (
  ('optional.export-jobs', '/optional/export-jobs'),
  ('integrations.wechat', '/integrations/wechat'),
  ('integrations.billing-design', '/integrations/billing-design')
);
