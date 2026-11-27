BEGIN;

ALTER TABLE "AgentChannel" ADD COLUMN "accountKey" TEXT NOT NULL DEFAULT 'primary';
CREATE UNIQUE INDEX "AgentChannel_agentId_type_accountKey_key" ON "AgentChannel"("agentId", "type", "accountKey");
DROP INDEX IF EXISTS "AgentChannel_agentId_type_key";

ALTER TABLE "InstagramAutomationSettings" ADD COLUMN "accountKey" TEXT NOT NULL DEFAULT 'primary';
CREATE UNIQUE INDEX "InstagramAutomationSettings_agentId_accountKey_key" ON "InstagramAutomationSettings"("agentId", "accountKey");
DROP INDEX IF EXISTS "InstagramAutomationSettings_agentId_key";

ALTER TABLE "AgentChannel" ADD CONSTRAINT "AgentChannel_extra_accounts_instagram_only"
  CHECK ("type" = 'INSTAGRAM' OR "accountKey" = 'primary');

COMMIT;
