-- Pinned conversations («سنجاق‌شده») sit above the rest of the inbox.
ALTER TABLE "Conversation" ADD COLUMN "pinnedAt" TIMESTAMP(3);

CREATE INDEX "Conversation_workspaceId_pinnedAt_idx" ON "Conversation"("workspaceId", "pinnedAt");
