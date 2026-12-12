CREATE TABLE "OpenCoreInstallation" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "installationId" UUID NOT NULL,
    "profile" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OpenCoreInstallation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "OpenCoreInstallation_singleton" CHECK ("id" = 1),
    CONSTRAINT "OpenCoreInstallation_profile" CHECK ("profile" IN ('customer', 'demo'))
);
