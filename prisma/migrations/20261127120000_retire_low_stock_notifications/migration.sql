BEGIN;

-- Older workers can stay up while the web release is switched over.
ALTER TABLE "Workspace" ALTER COLUMN "lowStockNotifications" SET DEFAULT false;
UPDATE "Workspace" SET "lowStockNotifications" = false WHERE "lowStockNotifications" = true;

-- These notifications shared SYSTEM with other senders. Match the exact
-- routes and Persian message formats used by the retired stock sweep.
DELETE FROM "Notification"
WHERE "type" = 'SYSTEM'
  AND (
    (
      "link" = '/products?stock=low_stock'
      AND "title" ~ '^(موجودی [۰۱۲۳۴۵۶۷۸۹0-9]+ محصول کم شده|[۰۱۲۳۴۵۶۷۸۹0-9]+ محصول تمام شد)$'
      AND "body" LIKE '• %'
    )
    OR (
      "link" ~ '^/products/[^/?#]+$'
      AND (
        ("title" ~ '^«.*» تمام شد$' AND "body" LIKE '• %: ناموجود')
        OR ("title" ~ '^موجودی «.*» کم شده$' AND "body" ~ '^• .*: [۰۱۲۳۴۵۶۷۸۹0-9٬,]+ عدد مانده$')
      )
    )
  );

COMMIT;
