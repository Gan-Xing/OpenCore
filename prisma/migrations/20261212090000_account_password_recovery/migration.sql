ALTER TABLE "User"
  ADD COLUMN "passwordResetDigest" TEXT,
  ADD COLUMN "passwordResetExpiresAt" TIMESTAMP(3);
