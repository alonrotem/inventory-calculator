-- ONE-TIME CLEANUP (proposed, not run by anything: it is in a sub-folder, so the docker image does not run it at startup)
--
-- Deletes all the orders and the material that was given to customers:
--   orders_status, orders, customer_hats, allocation_babies, customer_banks_allocations, customer_banks,
--   raw_material_purchases and transaction_history.
-- Keeps: raw_materials, knives, wings (and their babies), customers, and the relations between those
--   (customer_knives, wings_customers, user_customers, ...).
--
-- Make a backup first (the backup page, or "Save on server").
--
-- It runs in one transaction and ends with ROLLBACK, so the first run is a dry run: look at the counts it prints.
-- To really delete, change the last line from ROLLBACK to COMMIT and run it again.

use inventory;

START TRANSACTION;

-- counts before
SELECT 'before' AS stage,
  (SELECT COUNT(*) FROM orders_status)                AS orders_status,
  (SELECT COUNT(*) FROM orders)                       AS orders,
  (SELECT COUNT(*) FROM customer_hats)                AS customer_hats,
  (SELECT COUNT(*) FROM allocation_babies)            AS allocation_babies,
  (SELECT COUNT(*) FROM customer_banks_allocations)   AS customer_banks_allocations,
  (SELECT COUNT(*) FROM customer_banks)               AS customer_banks,
  (SELECT COUNT(*) FROM raw_material_purchases)       AS raw_material_purchases,
  (SELECT COUNT(*) FROM transaction_history)          AS transaction_history,
  (SELECT COUNT(*) FROM raw_materials)                AS raw_materials_kept,
  (SELECT COUNT(*) FROM knives)                       AS knives_kept,
  (SELECT COUNT(*) FROM wings)                        AS wings_kept,
  (SELECT COUNT(*) FROM customers)                    AS customers_kept;

-- children first (the order of the foreign keys)
DELETE FROM orders_status;
DELETE FROM orders;
DELETE FROM customer_hats;
DELETE FROM allocation_babies;
DELETE FROM customer_banks_allocations;
DELETE FROM customer_banks;
DELETE FROM raw_material_purchases;
DELETE FROM transaction_history;

-- no orders are left: the order numbers of every customer start again from 1
UPDATE customers SET order_seq_number = 1;

-- counts after (the first eight must be 0, the "kept" ones must be as before)
SELECT 'after' AS stage,
  (SELECT COUNT(*) FROM orders_status)                AS orders_status,
  (SELECT COUNT(*) FROM orders)                       AS orders,
  (SELECT COUNT(*) FROM customer_hats)                AS customer_hats,
  (SELECT COUNT(*) FROM allocation_babies)            AS allocation_babies,
  (SELECT COUNT(*) FROM customer_banks_allocations)   AS customer_banks_allocations,
  (SELECT COUNT(*) FROM customer_banks)               AS customer_banks,
  (SELECT COUNT(*) FROM raw_material_purchases)       AS raw_material_purchases,
  (SELECT COUNT(*) FROM transaction_history)          AS transaction_history,
  (SELECT COUNT(*) FROM raw_materials)                AS raw_materials_kept,
  (SELECT COUNT(*) FROM knives)                       AS knives_kept,
  (SELECT COUNT(*) FROM wings)                        AS wings_kept,
  (SELECT COUNT(*) FROM customers)                    AS customers_kept;

-- DRY RUN: change to COMMIT to really delete
ROLLBACK;

-- Optional, after a COMMIT (run separately; these end the transaction by themselves): the ids start again from 1
-- ALTER TABLE orders_status AUTO_INCREMENT = 1;
-- ALTER TABLE orders AUTO_INCREMENT = 1;
-- ALTER TABLE customer_hats AUTO_INCREMENT = 1;
-- ALTER TABLE allocation_babies AUTO_INCREMENT = 1;
-- ALTER TABLE customer_banks_allocations AUTO_INCREMENT = 1;
-- ALTER TABLE customer_banks AUTO_INCREMENT = 1;
-- ALTER TABLE raw_material_purchases AUTO_INCREMENT = 1;
-- ALTER TABLE transaction_history AUTO_INCREMENT = 1;
