CREATE UNIQUE INDEX "CollaborationNotice_tenantId_id_key"
    ON "CollaborationNotice"("tenantId", "id");

CREATE TABLE "CollaborationNoticeReadReceipt" (
    "tenantId" TEXT NOT NULL,
    "noticeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CollaborationNoticeReadReceipt_pkey" PRIMARY KEY ("tenantId", "noticeId", "userId"),
    CONSTRAINT "CollaborationNoticeReadReceipt_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CollaborationNoticeReadReceipt_tenantId_noticeId_fkey" FOREIGN KEY ("tenantId", "noticeId") REFERENCES "CollaborationNotice"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CollaborationNoticeReadReceipt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "CollaborationNoticeReadReceipt_tenantId_userId_readAt_idx"
    ON "CollaborationNoticeReadReceipt"("tenantId", "userId", "readAt");
