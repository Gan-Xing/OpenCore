-- Previous manual modules and published versions keep NULL provenance.
ALTER TABLE "StudioModule" ADD COLUMN "template" JSONB;
ALTER TABLE "StudioVersion" ADD COLUMN "template" JSONB;

CREATE TABLE "StudioTemplateVersion" (
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "definition" JSONB NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StudioTemplateVersion_pkey" PRIMARY KEY ("tenantId", "code", "version"),
    CONSTRAINT "StudioTemplateVersion_positive_version" CHECK ("version" > 0),
    CONSTRAINT "StudioTemplateVersion_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
