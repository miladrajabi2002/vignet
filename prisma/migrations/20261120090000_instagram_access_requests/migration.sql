-- Instagram tester access: the page username an owner sends and whether the
-- platform owner has added it to the Meta app (see InstagramAccessRequest).
CREATE TYPE "InstagramAccessStatus" AS ENUM ('PENDING', 'APPROVED');

CREATE TABLE "InstagramAccessRequest" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "status" "InstagramAccessStatus" NOT NULL DEFAULT 'PENDING',
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InstagramAccessRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "InstagramAccessRequest_workspaceId_key" ON "InstagramAccessRequest"("workspaceId");
CREATE INDEX "InstagramAccessRequest_status_requestedAt_idx" ON "InstagramAccessRequest"("status", "requestedAt");

ALTER TABLE "InstagramAccessRequest" ADD CONSTRAINT "InstagramAccessRequest_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Pages already sent from setup (businessProfile.setup) become pending
-- requests, so they show in the admin list instead of being locked out.
-- Workspaces that already have an Instagram channel pass the gate anyway.
INSERT INTO "InstagramAccessRequest" ("id", "workspaceId", "username", "status", "requestedAt", "updatedAt")
SELECT
    'igr_' || md5(w."id"),
    w."id",
    lower(w."businessProfile"->'setup'->>'instagramHandle'),
    CASE WHEN EXISTS (
        SELECT 1 FROM "AgentChannel" c JOIN "Agent" a ON a."id" = c."agentId"
        WHERE a."workspaceId" = w."id" AND c."type" = 'INSTAGRAM'
    ) THEN 'APPROVED'::"InstagramAccessStatus" ELSE 'PENDING'::"InstagramAccessStatus" END,
    w."updatedAt",
    CURRENT_TIMESTAMP
FROM "Workspace" w
WHERE w."businessProfile"->'setup'->>'instagram' = 'requested'
  AND coalesce(w."businessProfile"->'setup'->>'instagramHandle', '') <> '';
