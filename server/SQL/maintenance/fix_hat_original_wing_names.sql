-- ONE-TIME FIX (proposed, not run by anything: it is in a sub-folder, so the docker image does not run it at startup)
--
-- customer_hats.original_wing_name is the name of the wing that the order was made from (shown in the orders list, the order sheet and the PDF).
-- When the wing which was picked was itself an order wing which was left behind (see cleanup_unused_order_wings.sql), its name carried the time of
-- its order, and the hat saved that: for example "DM 159 1" + "20260414165510" + "20260414180700".
--
-- This removes those times (one or more groups of 14 digits yyyymmddhhmmss, which start with "20") and a trailing " #<order>-<13 digits>"
-- from the end of original_wing_name (the times come first, then the " #<order>-<time>"). Nothing else is changed: the wings table (the wing of each hat, with its babies) is not touched.
--
-- Make a backup first (the backup page, or "Save on server"). Needs MySQL 8 (REGEXP_REPLACE).
--
-- It runs in one transaction and ends with ROLLBACK, so the first run is a dry run: look at the list it prints.
-- Check the column "is_a_wing_name": 1 when the cleaned name is the name of a wing that exists, 0 when there is no such wing (the wing may have
-- been renamed or deleted, or a real name may end with a time-like number: look at those rows before committing).
-- To really update, change the last line from ROLLBACK to COMMIT and run it again.

use inventory;

START TRANSACTION;

SELECT ch.id AS hat_id, ch.original_wing_name AS current_name,
  REGEXP_REPLACE(ch.original_wing_name, '(20[0-9]{12})+( #[0-9]+-[0-9]{13})?$', '') AS cleaned_name,
  EXISTS (SELECT 1 FROM wings w WHERE w.name = REGEXP_REPLACE(ch.original_wing_name, '(20[0-9]{12})+( #[0-9]+-[0-9]{13})?$', '')) AS is_a_wing_name,
  w_hat.name AS name_of_the_hats_wing
FROM customer_hats ch
LEFT JOIN wings w_hat ON w_hat.id = ch.wing_id
WHERE ch.original_wing_name REGEXP '(20[0-9]{12})+( #[0-9]+-[0-9]{13})?$'
ORDER BY ch.id;

UPDATE customer_hats
SET original_wing_name = REGEXP_REPLACE(original_wing_name, '(20[0-9]{12})+( #[0-9]+-[0-9]{13})?$', '')
WHERE original_wing_name REGEXP '(20[0-9]{12})+( #[0-9]+-[0-9]{13})?$'
  AND REGEXP_REPLACE(original_wing_name, '(20[0-9]{12})+( #[0-9]+-[0-9]{13})?$', '') <> '';

SELECT id AS hat_id, original_wing_name AS name_after FROM customer_hats ORDER BY id;

-- ROLLBACK = dry run. Change to COMMIT to really update.
ROLLBACK;
