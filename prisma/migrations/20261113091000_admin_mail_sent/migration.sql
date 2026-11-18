-- The admin mailbox keeps a copy of what the panel sends («ارسال‌شده»).
ALTER TABLE "AdminMailboxMessage" ADD COLUMN IF NOT EXISTS "direction" TEXT NOT NULL DEFAULT 'in';
CREATE INDEX IF NOT EXISTS "AdminMailboxMessage_direction_receivedAt_idx"
  ON "AdminMailboxMessage"("direction", "receivedAt");
