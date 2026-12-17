-- Merges a duplicated raw material (same name and color) into the one to keep.
-- NOT run automatically. Run it yourself, by hand, and read the results first.
--
-- It moves everything which refers to the duplicate to the material to keep, and then deletes the duplicate.
-- (Deleting a material CASCADES to its purchases, banks and hats: so everything is moved BEFORE the delete.)
--
-- 1. Set @keep_id and @drop_id below (the ids of the duplicated rows, from the first select).
-- 2. Run it as it is: it ends with ROLLBACK (a dry run, it only shows what would happen).
-- 3. When the result looks right, change the final ROLLBACK to COMMIT and run it again.
-- 4. Restart the DB container: the migration then adds the unique index on name+color (it is skipped while duplicates exist).

-- The duplicates (same name once trimmed, same color):
SELECT TRIM(name) AS name, color, GROUP_CONCAT(id ORDER BY id) AS ids, COUNT(*) AS copies
FROM raw_materials GROUP BY TRIM(name), color HAVING COUNT(*) > 1;

SET @keep_id = 3;
SET @drop_id = 16;

START TRANSACTION;

-- the two must really be the same material
SELECT IF(
  (SELECT COUNT(*) FROM raw_materials k JOIN raw_materials d
     ON TRIM(k.name) = TRIM(d.name) AND k.color <=> d.color
   WHERE k.id = @keep_id AND d.id = @drop_id) = 1,
  'OK: same name and color', 'STOP: these are not duplicates of each other, ROLLBACK and check the ids') AS check_result;

-- before
SELECT 'purchases of keep' AS what, COUNT(*) AS n FROM raw_material_purchases WHERE raw_material_id = @keep_id
UNION ALL SELECT 'purchases of drop', COUNT(*) FROM raw_material_purchases WHERE raw_material_id = @drop_id
UNION ALL SELECT 'hats using drop', COUNT(*) FROM customer_hats
  WHERE @drop_id IN (hat_material_id, crown_material_id, tails_material_id_r, tails_material_id_l);

-- move what refers to the duplicate
UPDATE raw_material_purchases SET raw_material_id = @keep_id WHERE raw_material_id = @drop_id;
UPDATE customer_hats SET hat_material_id = @keep_id WHERE hat_material_id = @drop_id;
UPDATE customer_hats SET crown_material_id = @keep_id WHERE crown_material_id = @drop_id;
UPDATE customer_hats SET tails_material_id_r = @keep_id WHERE tails_material_id_r = @drop_id;
UPDATE customer_hats SET tails_material_id_l = @keep_id WHERE tails_material_id_l = @drop_id;
UPDATE transaction_history SET raw_material_id = @keep_id WHERE raw_material_id = @drop_id;

-- nothing may be left before the delete (the delete cascades)
SELECT 'purchases left on drop' AS what, COUNT(*) AS n FROM raw_material_purchases WHERE raw_material_id = @drop_id
UNION ALL SELECT 'hats left on drop', COUNT(*) FROM customer_hats
  WHERE @drop_id IN (hat_material_id, crown_material_id, tails_material_id_r, tails_material_id_l);

DELETE FROM raw_materials WHERE id = @drop_id;

-- after
SELECT 'purchases of keep' AS what, COUNT(*) AS n FROM raw_material_purchases WHERE raw_material_id = @keep_id;

COMMIT;   -- change to COMMIT to apply
