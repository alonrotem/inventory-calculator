-- ONE-TIME CLEANUP (proposed, not run by anything: it is in a sub-folder, so the docker image does not run it at startup)
--
-- Every order has a wing of its own, named after the wing it was made from + the time it was ordered (+ " #<order>-<time>" when the order was edited).
-- Such wings should not be in the lists of wings, which show the wings that no hat uses. A few were left behind (an edit of an order, deleted orders or
-- customers), and show up in the lists.
--
-- This deletes the wings which: no hat uses, AND their name ends with a time of 14 digits (yyyymmddhhmmss), maybe followed by " #<order>-<13 digits>".
-- Their babies and their customer assignments go with them. Wings with other names are not touched.
--
-- Make a backup first (the backup page, or "Save on server").
--
-- It runs in one transaction and ends with ROLLBACK, so the first run is a dry run: look at the list and the counts it prints.
-- To really delete, change the last line from ROLLBACK to COMMIT and run it again.

use inventory;

START TRANSACTION;

-- the wings which will be deleted: check that none of them is a wing that you want to keep
SELECT w.id, w.name,
  (SELECT GROUP_CONCAT(wc.customer_id) FROM wings_customers wc WHERE wc.wing_id = w.id) AS assigned_to_customers
FROM wings w
WHERE NOT EXISTS (SELECT 1 FROM customer_hats ch WHERE ch.wing_id = w.id)
  AND w.name REGEXP '[0-9]{14}( #[0-9]+-[0-9]{13})?$'
ORDER BY w.id;

SELECT 'before' AS stage, (SELECT COUNT(*) FROM wings) AS wings, (SELECT COUNT(*) FROM wings_babies) AS wings_babies,
  (SELECT COUNT(*) FROM wings_customers) AS wings_customers;

DELETE FROM wings
WHERE NOT EXISTS (SELECT 1 FROM customer_hats ch WHERE ch.wing_id = wings.id)
  AND name REGEXP '[0-9]{14}( #[0-9]+-[0-9]{13})?$';

SELECT 'after' AS stage, (SELECT COUNT(*) FROM wings) AS wings, (SELECT COUNT(*) FROM wings_babies) AS wings_babies,
  (SELECT COUNT(*) FROM wings_customers) AS wings_customers;

-- ROLLBACK = dry run. Change to COMMIT to really delete.
ROLLBACK;
