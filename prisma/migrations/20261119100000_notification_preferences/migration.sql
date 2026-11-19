ALTER TABLE "Workspace"
  ADD COLUMN "handoffNotifications" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "orderNotifications" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "paymentNotifications" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "bookingNotifications" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "lowStockNotifications" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "billingNotifications" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "connectionNotifications" BOOLEAN NOT NULL DEFAULT true;
