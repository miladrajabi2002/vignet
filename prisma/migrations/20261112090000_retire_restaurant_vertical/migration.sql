-- The restaurant vertical and the digital menu are retired.
-- Data only: the two FOOD workspaces (idle trials with no conversations or
-- products) become custom businesses and their agents move to the general
-- recommendation. The FOOD enum value and Workspace.menuSettings stay in the
-- database for now, so the release running during this deploy keeps working;
-- a later migration drops them.
UPDATE "Agent"
SET "roleTemplate" = 'general_recommended'
WHERE "roleTemplate" IN ('food_recommended', 'food_order_guide', 'food_booking_host', 'food_order_support');

UPDATE "Workspace"
SET "businessType" = 'CUSTOM'
WHERE "businessType" = 'FOOD';
