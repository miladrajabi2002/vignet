-- Message campaigns were removed (docs/adr/0014). The panel UI went first; this
-- drops the two tables and their enums. Past campaign rows are not recoverable
-- from the database afterwards, only from a backup.
DROP TABLE IF EXISTS "CampaignRecipient";
DROP TABLE IF EXISTS "Campaign";
DROP TYPE IF EXISTS "CampaignRecipientStatus";
DROP TYPE IF EXISTS "CampaignStatus";
