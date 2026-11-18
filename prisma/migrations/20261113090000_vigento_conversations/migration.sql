-- Vigento keeps several conversations per owner (user panel and admin).
-- Additive: the existing single thread becomes the owner's first conversation.

-- User panel: drop the one-thread-per-owner rule and give threads a title.
DROP INDEX IF EXISTS "WorkspaceVigentoThread_workspaceId_actorId_key";
ALTER TABLE "WorkspaceVigentoThread" ADD COLUMN IF NOT EXISTS "title" TEXT;
CREATE INDEX IF NOT EXISTS "WorkspaceVigentoThread_workspaceId_actorId_updatedAt_idx"
  ON "WorkspaceVigentoThread"("workspaceId", "actorId", "updatedAt");

-- Existing threads are titled from their first question.
UPDATE "WorkspaceVigentoThread" t
SET "title" = LEFT(m."content", 80)
FROM (
  SELECT DISTINCT ON ("threadId") "threadId", "content"
  FROM "WorkspaceVigentoMessage"
  WHERE "role" = 'USER'
  ORDER BY "threadId", "createdAt" ASC
) m
WHERE m."threadId" = t."id" AND t."title" IS NULL;

-- Admin console: conversations table and a link from each message.
CREATE TABLE IF NOT EXISTS "AdminVigentoConversation" (
  "id" TEXT NOT NULL,
  "adminPhone" TEXT NOT NULL,
  "title" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AdminVigentoConversation_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "AdminVigentoConversation_adminPhone_updatedAt_idx"
  ON "AdminVigentoConversation"("adminPhone", "updatedAt");

ALTER TABLE "AdminVigentoMessage" ADD COLUMN IF NOT EXISTS "conversationId" TEXT;
CREATE INDEX IF NOT EXISTS "AdminVigentoMessage_conversationId_createdAt_idx"
  ON "AdminVigentoMessage"("conversationId", "createdAt");

-- Each admin's existing history becomes one conversation.
INSERT INTO "AdminVigentoConversation" ("id", "adminPhone", "title", "createdAt", "updatedAt")
SELECT
  'avc_' || md5(h."adminPhone"),
  h."adminPhone",
  (
    SELECT LEFT(u."content", 80) FROM "AdminVigentoMessage" u
    WHERE u."adminPhone" = h."adminPhone" AND u."role" = 'user'
    ORDER BY u."createdAt" ASC LIMIT 1
  ),
  h.first_at,
  h.last_at
FROM (
  SELECT "adminPhone", MIN("createdAt") AS first_at, MAX("createdAt") AS last_at
  FROM "AdminVigentoMessage"
  WHERE "conversationId" IS NULL
  GROUP BY "adminPhone"
) h
ON CONFLICT ("id") DO NOTHING;

UPDATE "AdminVigentoMessage"
SET "conversationId" = 'avc_' || md5("adminPhone")
WHERE "conversationId" IS NULL;

ALTER TABLE "AdminVigentoMessage"
  ADD CONSTRAINT "AdminVigentoMessage_conversationId_fkey"
  FOREIGN KEY ("conversationId") REFERENCES "AdminVigentoConversation"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
