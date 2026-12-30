use inventory;

#====================== MIGRATIONS =====================
#=======================================================

# Move the isurgent from customer_hats to orders (1-to-many)
CALL add_column_if_not_exists('orders', 'isurgent', 'BOOL default false');
CALL run_if_column_exists('customer_hats', 'isurgent',
  'update orders o join customer_hats ch on o.customer_hat_id=ch.id set o.isurgent=ch.isurgent;');
CALL drop_column_if_exists('customer_hats', 'isurgent');

# Move the white_hair from customer_hats to orders (1-to-many)
CALL add_column_if_not_exists('orders', 'white_hair', 'BOOL default false');
CALL run_if_column_exists('customer_hats', 'white_hair',
  'update orders o join customer_hats ch on o.customer_hat_id=ch.id set o.white_hair=ch.white_hair;');
CALL drop_column_if_exists('customer_hats', 'white_hair');

# Move the white_hair_notes from customer_hats to orders (1-to-many)
CALL add_column_if_not_exists('orders', 'white_hair_notes', 'Varchar(256) null');
CALL run_if_column_exists('customer_hats', 'white_hair_notes',
  'update orders o join customer_hats ch on o.customer_hat_id=ch.id set o.white_hair_notes=ch.white_hair_notes;');
CALL drop_column_if_exists('customer_hats', 'white_hair_notes');

# Move the white_hair_notes from customer_hats to orders (1-to-many)
CALL add_column_if_not_exists('orders', 'order_notes', 'Varchar(256) null');
CALL run_if_column_exists('customer_hats', 'order_notes',
  'update orders o join customer_hats ch on o.customer_hat_id=ch.id set o.order_notes=ch.order_notes;');
CALL drop_column_if_exists('customer_hats', 'order_notes');

# Split the L1 baby
CALL add_column_if_not_exists('wings', 'split_l1', 'int not null default 1');
# The crown width (to calculate wings per diameter) is the length of the crown region of the wing's knife (knife editor): it is not stored in the wing anymore.
# (the old column is dropped: back up the database first)
CALL drop_column_if_exists('wings', 'crown_width');

# Add hat diameter to the order
CALL add_column_if_not_exists('orders', 'diameter_inches', 'float not null default 12.5');

# Change the precision of the raw_materials -> purchase_quantity column (decimal of up to 15 digits + 2 precision decimal places)
call convert_column_type('raw_materials', 'purchase_quantity', 'DECIMAL(15,2) not null');
call convert_column_type('raw_materials', 'remaining_quantity', 'DECIMAL(15,2) not null');

CALL add_column_if_not_exists('customer_banks', 'quantity_in_kg', 'DECIMAL(15,2) not null default 0');
CALL add_column_if_not_exists('customer_banks', 'quantity_units', 'ENUM(\'kg\', \'units\') DEFAULT \'units\'');
call convert_column_type('customer_banks', 'quantity', 'DECIMAL(15,2) not null');
call convert_column_type('customer_banks', 'remaining_quantity', 'DECIMAL(15,2) not null');
call convert_column_type('customer_banks_allocations', 'quantity', 'DECIMAL(15,2) not null');
call convert_column_type('customer_banks_allocations', 'remaining_quantity', 'DECIMAL(15,2) not null');
call convert_column_type('currencies', 'symbol', 'VARCHAR(3) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci  NULL');

# The tilt of the crown replaced the angled crown, which was never used
CALL drop_column_if_exists('wings', 'angled_crown');

CALL add_column_if_not_exists('users', 'is_demo_customer', 'boolean not null default false');
CALL add_column_if_not_exists('users', 'last_seen_at', 'DATETIME null');
CALL add_column_if_not_exists('customers', 'is_demo_customer', 'boolean not null default false');
CALL add_column_if_not_exists('account_requests', 'is_demo_customer', 'boolean not null default false');
CALL add_column_if_not_exists('account_invites', 'is_demo_customer', 'boolean not null default false');
CALL add_column_if_not_exists('account_invites', 'create_new_customer', 'boolean not null default false');
# Ask the invited user for the details of the customer created for them
CALL add_column_if_not_exists('account_invites', 'request_customer_info', 'boolean not null default false');
CALL add_column_if_not_exists('customers', 'expecting_customer_info_from_user', 'boolean not null default false');

CALL add_column_if_not_exists('account_requests', 'address', 'varchar(255) NULL');
CALL add_column_if_not_exists('account_requests', 'business_name', 'varchar(255) NULL');

-- Tentative orders: which parts (wall, crown) took their babies since, when their allocations were picked
CALL add_column_if_not_exists('customer_hats', 'reserved_segments', 'JSON NULL');

-- Address of customers, users and account requests (address = street address, country = countries.code)
CALL add_column_if_not_exists('customers', 'address', 'varchar(255) NULL');
CALL add_column_if_not_exists('customers', 'city', 'varchar(100) NULL');
CALL add_column_if_not_exists('customers', 'state', 'varchar(100) NULL');
CALL add_column_if_not_exists('customers', 'postal_code', 'varchar(20) NULL');
CALL add_column_if_not_exists('customers', 'country', 'varchar(2) NULL');
CALL add_column_if_not_exists('users', 'address', 'varchar(255) NULL');
CALL add_column_if_not_exists('users', 'city', 'varchar(100) NULL');
CALL add_column_if_not_exists('users', 'state', 'varchar(100) NULL');
CALL add_column_if_not_exists('users', 'postal_code', 'varchar(20) NULL');
CALL add_column_if_not_exists('users', 'country', 'varchar(2) NULL');
CALL add_column_if_not_exists('account_requests', 'city', 'varchar(100) NULL');
CALL add_column_if_not_exists('account_requests', 'state', 'varchar(100) NULL');
CALL add_column_if_not_exists('account_requests', 'postal_code', 'varchar(20) NULL');
CALL add_column_if_not_exists('account_requests', 'country', 'varchar(2) NULL');

CREATE TABLE  IF NOT EXISTS wings_customers (
	`wing_id`				INT NOT NULL,
	`customer_id`			INT NOT NULL,
	CONSTRAINT fk_wings_customers_wing
	  FOREIGN KEY (`wing_id`) REFERENCES wings(`id`) ON DELETE cascade,
	CONSTRAINT fk_wings_customers_customer
	  FOREIGN KEY (`customer_id`) REFERENCES customers(`id`) ON DELETE cascade
);

-- Tails material (r/l)
CALL rename_column('customer_hats', 'tails_material_id', 'tails_material_id_r');
CALL add_column_if_not_exists('customer_hats', 'tails_material_id_l', 'int NULL');
update customer_hats set tails_material_id_l = tails_material_id_r 
	where tails_material_id_l is null;

call drop_fk('customer_hats', 'fk_customer_hats_tails_material_id');
call drop_fk('customer_hats', 'fk_customer_hats_tails_material_id_l');
call drop_fk('customer_hats', 'fk_customer_hats_tails_material_id_r');
/*
call drop_column_if_exists('customer_hats', 'tails_material_id');
call drop_column_if_exists('customer_hats', 'tails_material_id_r');
call drop_column_if_exists('customer_hats', 'tails_material_id_l');
*/
/*
call convert_column_type('customer_hats', 'tails_material_id_r', 'int NULL');
call add_column_if_not_exists('customer_hats', 'tails_material_id_r', 'int NULL');
call add_column_if_not_exists('customer_hats', 'tails_material_id_l', 'int NULL');
*/
-- call add_fk('customer_hats', 'fk_customer_hats_tails_material_id_r', 'tails_material_id_r', 'raw_materials', 'id', true);
-- call add_fk('customer_hats', 'fk_customer_hats_tails_material_id_l', 'tails_material_id_l', 'raw_materials', 'id', true);

-- Tails allocation (r/l)
call drop_fk('customer_hats', 'fk_customer_hats_tails_alloc_id');
call drop_fk('customer_hats', 'fk_customer_hats_tails_alloc_id_l');
call drop_fk('customer_hats', 'fk_customer_hats_tails_alloc_id_r');

CALL rename_column('customer_hats', 'tails_allocation_id', 'tails_allocation_id_r');
CALL add_column_if_not_exists('customer_hats', 'tails_allocation_id_l', 'INT NOT NULL default 0');
update customer_hats set tails_allocation_id_l = tails_allocation_id_r 
	where tails_allocation_id_l = 0;
/*
call drop_column_if_exists('customer_hats', 'tails_allocation_id');
call drop_column_if_exists('customer_hats', 'tails_allocation_id_l');
call drop_column_if_exists('customer_hats', 'tails_allocation_id_r');

CALL add_column_if_not_exists('customer_hats', 'tails_allocation_id_l', 'int default 0');
CALL add_column_if_not_exists('customer_hats', 'tails_allocation_id_r', 'int default 0');
*/
call convert_column_type('customer_hats', 'tails_allocation_id_l', 'INT NOT NULL default 0');
call convert_column_type('customer_hats', 'tails_allocation_id_r', 'INT NOT NULL default 0');

/*
call add_fk('customer_hats', 'fk_customer_hats_tails_alloc_id_l', 'tails_allocation_id_l', 'customer_banks_allocations', 'id', true);
call add_fk('customer_hats', 'fk_customer_hats_tails_alloc_id_r', 'tails_allocation_id_r', 'customer_banks_allocations', 'id', true);
*/

-- The tails overdraft is kept on the orders only (a hat serves many orders), not on customer_hats
CALL drop_column_if_exists('customer_hats', 'tails_overdraft');
CALL drop_column_if_exists('customer_hats', 'tails_overdraft_r');
CALL drop_column_if_exists('customer_hats', 'tails_overdraft_l');


-- Tails (hr/hl)
CALL rename_column('customer_hats', 'hr_hl_width', 'hr_width');
call convert_column_type('customer_hats', 'hr_width', 'FLOAT NULL default 0.17');
CALL add_column_if_not_exists('customer_hats', 'hl_width', 'FLOAT NULL default 0.17');
update customer_hats set hr_width = 0.17 
	where hr_width is null or hr_width = 0;

-- Tails allocation now counting half-tails...
call convert_column_type('customer_banks_allocations', 'tails_in_orders', 'float not null default 0');

-- Tails allocations: the tails are usable in orders as soon as they are added to the allocation, so the remaining_quantity is the tails that
-- can be used (quantity = remaining_quantity + tails_in_orders). The middle step (tails_quantity) is gone: its tails are added to the remaining_quantity
-- (never above what the allocation has beyond the tails in orders), once, and the column is dropped. It runs only while the column still exists.
DROP PROCEDURE IF EXISTS consolidate_tails_quantity_and_drop;
DELIMITER $$
CREATE PROCEDURE consolidate_tails_quantity_and_drop()
BEGIN
    DECLARE column_exists INT DEFAULT 0;
    SELECT COUNT(*) INTO column_exists FROM information_schema.columns
        WHERE table_schema = DATABASE() AND table_name = 'customer_banks_allocations' AND column_name = 'tails_quantity';
    IF column_exists > 0 THEN
        UPDATE customer_banks_allocations
            SET remaining_quantity = GREATEST(0, LEAST(remaining_quantity + tails_quantity, quantity - tails_in_orders))
            WHERE allocation_type = 'tails';
        ALTER TABLE customer_banks_allocations DROP COLUMN tails_quantity;
    END IF;
END$$
DELIMITER ;
CALL consolidate_tails_quantity_and_drop();
DROP PROCEDURE consolidate_tails_quantity_and_drop;

-- Single order overdrafts (r/l)
CALL rename_column('orders', 'tails_overdraft', 'tails_overdraft_r');
CALL add_column_if_not_exists('orders', 'tails_overdraft_r', 'float null');
call convert_column_type('orders', 'tails_overdraft_r', 'float null');
CALL add_column_if_not_exists('orders', 'tails_overdraft_l', 'float null');

update orders set tails_overdraft_r = (tails_overdraft_r/2)
	where tails_overdraft_l is null;

update orders set tails_overdraft_l = tails_overdraft_r
	where tails_overdraft_l is null;

-- material can be used for H material
CALL add_column_if_not_exists('raw_materials', 'is_usable_for_h_material', 'bool default true');
# the wing diagram of an order of this material is printed with a thick outline by default
CALL add_column_if_not_exists('raw_materials', 'thick_outline_in_print', 'boolean not null default false');

-- make tentative orders
# CALL add_column_if_not_exists('orders', 'is_tentative', 'bool default false');
call drop_column_if_exists('orders', 'is_tentative');
call convert_column_type('orders_status', 'order_status', 'ENUM(
			''new'',
            ''tentative'',
            ''inline'',
            ''shipped'',
            ''onhold'',
            ''ready'',
            ''completed'',
            ''cancelled''
		) NOT NULL'
);

call drop_fk('customer_hats', 'fk_customer_hats_wall_alloc_id');
call drop_fk('customer_hats', 'fk_customer_hats_crown_alloc_id');

call convert_column_type('customer_hats', 'wall_allocation_id', 'INT NOT null default 0');
call convert_column_type('customer_hats', 'crown_allocation_id', 'INT NOT null default 0');

CALL add_column_if_not_exists('orders_status', 'notes','varchar(255) NULL');
CALL add_column_if_not_exists('orders_status', 'updated_by', 'int not null default 1');

call drop_fk('customer_hats', 'fk_customer_hats_tails_material_id_r');
call drop_fk('customer_hats', 'fk_customer_hats_tails_material_id_l');

-- +++++++++++++++++++++++++++++++++++++++++++++
-- Clear duplicate records on the wings_customers table
-- 1. Create a safe copy containing exactly ONE of each record
CREATE TABLE wings_customers_clean AS 
SELECT DISTINCT wing_id, customer_id
FROM wings_customers;
-- 2. Drop the original table that contains duplicates
DROP TABLE wings_customers;
-- 3. Rename the clean table to take its place
RENAME TABLE wings_customers_clean TO wings_customers;
-- +++++++++++++++++++++++++++++++++++++++++++++

-- ========= NEW SEPARATE RAW MATERIAL PURCHASES ==================
DROP PROCEDURE IF EXISTS migrate_raw_material_banks_if_needed;
DELIMITER $$
CREATE PROCEDURE migrate_raw_material_banks_if_needed()
BEGIN
    DECLARE legacy_banks INT DEFAULT 0;

    -- Migrate only while raw_materials still carries the legacy purchase columns
    -- (01_create_db.sql may already have created an empty raw_material_purchases table)
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = DATABASE()
          AND table_name = 'raw_materials'
          AND column_name = 'purchase_quantity'
    ) THEN
        -- customer_banks still points at raw_materials (legacy), decided once up front
        SELECT COUNT(*) INTO legacy_banks
        FROM information_schema.columns
        WHERE table_schema = DATABASE()
          AND table_name = 'customer_banks'
          AND column_name = 'raw_material_id';

        START TRANSACTION;

        -- 1. Create table
        CREATE TABLE IF NOT EXISTS `raw_material_purchases` (
          `id`                  INT NOT NULL AUTO_INCREMENT,
          `raw_material_id`     INT NOT NULL,
          `purchased_at`        DATE NOT NULL DEFAULT (CURRENT_DATE),
          `purchase_quantity`   DECIMAL(15,2) NOT NULL,
          `remaining_quantity`  DECIMAL(15,2) NOT NULL,
          `quantity_units`      ENUM('kg', 'units') DEFAULT 'units',
          `units_per_kg`        FLOAT NULL,
          `vendor_name`         VARCHAR(255) NULL,
          `origin_country`      VARCHAR(2) NULL,
          `price`               FLOAT NULL,
          `currency`            VARCHAR(3) NULL,
          `notes`               VARCHAR(255) NULL,
          PRIMARY KEY (`id`),
          CONSTRAINT `fk_raw_material_purchases_material`
            FOREIGN KEY (`raw_material_id`) REFERENCES `raw_materials`(`id`) ON DELETE CASCADE
        );

        -- 2. Migrate data
        INSERT INTO `raw_material_purchases` (
          `raw_material_id`, `purchased_at`, `purchase_quantity`, `remaining_quantity`,
          `quantity_units`, `units_per_kg`, `vendor_name`, `origin_country`, `price`, `currency`, `notes`
        )
        SELECT 
          `id`, `purchased_at`, `purchase_quantity`, `remaining_quantity`,
          `quantity_units`, `units_per_kg`, `vendor_name`, `origin_country`, `price`, `currency`, `notes`
        FROM `raw_materials` rm
        WHERE NOT EXISTS (
          SELECT 1 FROM `raw_material_purchases` p WHERE p.`raw_material_id` = rm.`id`
        );

        -- 3-5. Re-point customer_banks from raw_materials to raw_material_purchases
        IF legacy_banks > 0 THEN
            CALL drop_fk('customer_banks', 'fk_customer_raw_material');

            ALTER TABLE `customer_banks`
              CHANGE COLUMN `raw_material_id` `raw_material_purchase_id` INT NOT NULL;

            -- Update FK values (one purchase was created per raw material)
            UPDATE `customer_banks` cb
            JOIN `raw_material_purchases` rmp
              ON cb.`raw_material_purchase_id` = rmp.`raw_material_id`
            SET cb.`raw_material_purchase_id` = rmp.`id`;

            ALTER TABLE `customer_banks`
              ADD CONSTRAINT `fk_customer_bank_raw_material_purchase`
                FOREIGN KEY (`raw_material_purchase_id`) REFERENCES `raw_material_purchases`(`id`) ON DELETE CASCADE;
        END IF;

        -- 6. Clean up raw_materials: drop the FKs first (if present), then the columns (if present)
        CALL drop_fk('raw_materials', 'fk_raw_material_country');
        CALL drop_fk('raw_materials', 'fk_raw_material_currency');
        CALL drop_column_if_exists('raw_materials', 'purchased_at');
        CALL drop_column_if_exists('raw_materials', 'purchase_quantity');
        CALL drop_column_if_exists('raw_materials', 'remaining_quantity');
        CALL drop_column_if_exists('raw_materials', 'quantity_units');
        CALL drop_column_if_exists('raw_materials', 'units_per_kg');
        CALL drop_column_if_exists('raw_materials', 'vendor_name');
        CALL drop_column_if_exists('raw_materials', 'origin_country');
        CALL drop_column_if_exists('raw_materials', 'price');
        CALL drop_column_if_exists('raw_materials', 'currency');
        CALL drop_column_if_exists('raw_materials', 'notes');

        COMMIT;
    END IF;
END $$
DELIMITER ;
-- Run the procedure
CALL migrate_raw_material_banks_if_needed();
-- Clean up
DROP PROCEDURE IF EXISTS migrate_raw_material_banks_if_needed;

call add_fk('raw_material_purchases', 'fk_raw_material_country', 'origin_country', 'countries', 'code', true);
call add_fk('raw_material_purchases', 'fk_raw_material_currency', 'currency', 'currencies', 'code', true);
-- =========/ NEW SEPARATE RAW MATERIAL PURCHASES ==================  

-- Set raw materials user
update raw_materials rm set rm.created_by=1, rm.updated_by=1 where rm.created_by=0; 
CALL add_column_if_not_exists('raw_material_purchases', 'updated_by','int null');
update raw_material_purchases set updated_by=1 where updated_by is null;

CALL add_column_if_not_exists('customers', 'default_mayler_width', 'FLOAT null');
CALL add_column_if_not_exists('customers', 'default_num_of_wings_per_hat', 'INT null');
CALL add_column_if_not_exists('customers', 'is_disabled', 'BOOL not null default false');

-- Role permissions: widen the area ENUM first (existing DBs), then add missing permissions
-- Remove rows of an area that is not in the ENUM (it was added by mistake), or the ENUM cannot be converted
delete from `role_permissions` where `area` not in ('dashboard', 'raw_materials', 'bank_baby_management', 'customers', 'customers_advanced_features', 'orders', 'knives', 'wings', 'wings_through_orders', 'system_settings', 'backup', 'system_logs', 'user_management', 'customer_resources_by_customer_id', 'orders_resources_by_customer_id', 'customer_details', 'customer_code', 'customer_calculate_order');
CALL convert_column_type('role_permissions', 'area', "ENUM('dashboard', 'raw_materials', 'bank_baby_management', 'customers', 'customers_advanced_features', 'orders', 'knives', 'wings', 'wings_through_orders', 'system_settings', 'backup', 'system_logs', 'user_management', 'customer_resources_by_customer_id', 'orders_resources_by_customer_id', 'customer_details', 'customer_code', 'customer_calculate_order') NOT NULL");
-- Adds only the permissions a role does not have yet, so permissions changed by an admin are kept.
-- Roles are matched by name to their first row (lowest id), as `roles` may hold repeated names.
Insert into `role_permissions` (`role_id`, `area`, `permissions`)
select r.`role_id`, p.`area`, p.`permissions`
from (values
	ROW('administrator', 'dashboard', 'CRUD'),
	ROW('administrator', 'raw_materials', 'CRUD'),
	ROW('administrator', 'bank_baby_management', 'CRUD'),
	ROW('administrator', 'customers', 'CRUD'),
	ROW('administrator', 'customers_advanced_features', 'RU'),
	ROW('administrator', 'orders', 'CRUD'),
	ROW('administrator', 'knives', 'CRUD'),
	ROW('administrator', 'wings', 'CRUD'),
	ROW('administrator', 'wings_through_orders', ''),
	ROW('administrator', 'system_settings', 'CRUD'),
	ROW('administrator', 'backup', 'CRUD'),
	ROW('administrator', 'system_logs', 'CRUD'),
	ROW('administrator', 'user_management', 'CRUD'),
	ROW('administrator', 'customer_resources_by_customer_id', ''),
	ROW('administrator', 'orders_resources_by_customer_id', ''),
	ROW('administrator', 'customer_details', 'CRUD'),
	ROW('administrator', 'customer_code', 'CRUD'),
	ROW('administrator', 'customer_calculate_order', 'CR'),

	ROW('customer', 'dashboard', 'R'),		# Readonly
	ROW('customer', 'raw_materials', ''), 	# No access
	ROW('customer', 'bank_baby_management', ''),
	ROW('customer', 'customers', ''),	 	# Limited by customer id
	ROW('customer', 'customers_advanced_features', ''),
	ROW('customer', 'orders', ''),		 	# Limited by customer id
	ROW('customer', 'knives', 'R'),
	ROW('customer', 'wings', ''),		 	# No access
	ROW('customer', 'wings_through_orders', 'CRUD'),
	ROW('customer', 'system_settings', ''),	# No access 
	ROW('customer', 'backup', ''),			# No access
	ROW('customer', 'system_logs', ''),		# No access
	ROW('customer', 'user_management', ''),
	ROW('customer', 'customer_resources_by_customer_id', 'RU'), # Limited by customer id
	ROW('customer', 'orders_resources_by_customer_id', 'CRUD'), # Limited by customer id
	ROW('customer', 'customer_details', 'R'),	# Can see their details, not change them
	ROW('customer', 'customer_code', 'R'),		# Can see their code, not change it
	ROW('customer', 'customer_calculate_order', 'CR'),	# Can calculate hats and order them

	ROW('employee', 'dashboard', 'R'),		# Readonly
	ROW('employee', 'raw_materials', 'R'),	# Readonly
	ROW('employee', 'bank_baby_management', 'CRUD'),
	ROW('employee', 'customers', 'R'),		# Readonly
	ROW('employee', 'customers_advanced_features', ''),
	ROW('employee', 'orders', 'RUD'),		# Accessible
	ROW('employee', 'knives', 'R'),
	ROW('employee', 'wings', 'R'),			# Readonly
	ROW('employee', 'wings_through_orders', ''),
	ROW('employee', 'system_settings', ''),	# No access
	ROW('employee', 'backup', ''),			# No access
	ROW('employee', 'user_management', ''),
	ROW('employee', 'system_logs', ''),		# No access
	ROW('employee', 'customer_resources_by_customer_id', ''), # No access
	ROW('employee', 'orders_resources_by_customer_id', ''), # Limited by customer id
	ROW('employee', 'customer_details', ''),	# No access: they do not see the details of customers
	ROW('employee', 'customer_code', 'R'),		# Can see the code, not change it
	ROW('employee', 'customer_calculate_order', ''),	# No access

	ROW('guest', 'dashboard', 'R'),			# Readonly
	ROW('guest', 'raw_materials', ''),		# No access
	ROW('guest', 'bank_baby_management', ''),
	ROW('guest', 'customers', ''),			# No access
	ROW('guest', 'customers_advanced_features', ''),
	ROW('guest', 'orders', ''),				# No access
	ROW('guest', 'knives', ''),
	ROW('guest', 'wings', ''),				# No access
	ROW('guest', 'wings_through_orders', ''),
	ROW('guest', 'system_settings', ''),		# No access
	ROW('guest', 'user_management', ''),
	ROW('guest', 'backup', ''),				# No access
	ROW('guest', 'system_logs', ''),			# No access
	ROW('guest', 'customer_resources_by_customer_id', ''),
	ROW('guest', 'orders_resources_by_customer_id', ''), # No access
	ROW('guest', 'customer_details', ''),		# No access
	ROW('guest', 'customer_code', ''),			# No access
	ROW('guest', 'customer_calculate_order', '')	# No access
) as p (`role_name`, `area`, `permissions`)
join (select `name`, min(`id`) as `role_id` from `roles` group by `name`) r on r.`name` = p.`role_name`
where not exists (
	select 1 from `role_permissions` rp where rp.`role_id` = r.`role_id` and rp.`area` = p.`area`
);

-- base role updates
UPDATE role_permissions rp join roles r on r.id=rp.role_id SET rp.permissions = 
CASE 
    WHEN r.name = 'employee' and rp.area = 'knives' and rp.permissions = 'CRU' THEN 'R'
    WHEN r.name = 'employee' and rp.area = 'raw_materials' and rp.permissions = 'R' THEN '' 
    WHEN r.name = 'employee' and rp.area = 'knives' and rp.permissions = 'R' THEN ''
    WHEN r.name = 'employee' and rp.area = 'wings' and rp.permissions = 'R' THEN ''
    ELSE rp.permissions
END;

# The wing's knife drawing (knives table); `knife` keeps its width
CALL add_column_if_not_exists('wings', 'knife_id', 'INT NULL');
call add_fk('wings', 'fk_wings_knife', 'knife_id', 'knives', 'id', false);

# The shape of the top baby: its tilt and how much it opens (degrees); 0 and 0 is a plain rectangle
CALL add_column_if_not_exists('wings', 'top_tilt', 'float not null default 0');
CALL add_column_if_not_exists('wings', 'top_opening', 'float not null default 0');
# The tilt of the crown: how many degrees its right edge is taken up (negative: down), up to 20; 0 (the default, so existing wings stay as they were) is straight
CALL add_column_if_not_exists('wings', 'crown_tilt', 'float not null default 0');
# The tilt of the babies on each side of the top (degrees, up to 20); 0 (the default) leaves existing wings as they were
CALL add_column_if_not_exists('wings', 'left_tilt', 'float not null default 0');
CALL add_column_if_not_exists('wings', 'right_tilt', 'float not null default 0');

CALL add_column_if_not_exists('customers', 'disabled_customer_message', 'VARCHAR(1000) NULL');

CALL add_column_if_not_exists('knives', 'allow_for_demo_customers', 'BOOLEAN NOT NULL DEFAULT FALSE');
# The number of wings per hat is calculated from the hat's diameter and the crown width of the knife: only for knives which have this (otherwise, the default / the user's entry)
CALL add_column_if_not_exists('knives', 'calculate_wings_by_crown', 'BOOLEAN NOT NULL DEFAULT FALSE');

-- ========= TRANSACTION HISTORY AS A MATERIAL LEDGER ==================
-- Every row is one movement of material: from (external/purchase/bank/allocation/hat_order) to the same set.
-- Old records are converted below, and are recognized by from_type IS NULL.
CALL convert_column_type('transaction_history', 'transaction_quantity', 'DECIMAL(15,2) NOT NULL');
CALL convert_column_type('transaction_history', 'transaction_type', "ENUM(
        'purchase_created', 'purchase_topped_up', 'purchase_reduced', 'purchase_deleted',
        'bank_created', 'bank_topped_up', 'bank_reduced', 'bank_deleted',
        'allocation_created', 'allocation_topped_up', 'allocation_reduced', 'allocation_deleted',
        'babies_to_order', 'babies_from_order', 'tails_to_order', 'tails_from_order',
        'raw_material_purchase', 'to_customer_bank', 'deleted_customer_bank',
        'customer_bank_allocate_to_Work', 'customer_bank_allocation_deleted', 'customer_bank_allocation_merged'
    ) NOT NULL");

CALL add_column_if_not_exists('transaction_history', 'quantity_units', "ENUM('kg', 'units', 'babies', 'tails') NULL");
CALL add_column_if_not_exists('transaction_history', 'from_type', "ENUM('external', 'purchase', 'bank', 'allocation', 'hat_order') NULL");
CALL add_column_if_not_exists('transaction_history', 'from_id', 'INT NULL');
CALL add_column_if_not_exists('transaction_history', 'to_type', "ENUM('external', 'purchase', 'bank', 'allocation', 'hat_order') NULL");
CALL add_column_if_not_exists('transaction_history', 'to_id', 'INT NULL');
CALL add_column_if_not_exists('transaction_history', 'purchase_id', 'INT NULL');
CALL add_column_if_not_exists('transaction_history', 'customer_hat_id', 'INT NULL');
CALL add_column_if_not_exists('transaction_history', 'balance_after', 'DECIMAL(15,2) NULL');
CALL add_column_if_not_exists('transaction_history', 'detail', 'JSON NULL');
CALL add_column_if_not_exists('transaction_history', 'reverses_id', 'INT NULL');
CALL add_column_if_not_exists('transaction_history', 'note', 'VARCHAR(255) NULL');
-- babies an edited order needs and its allocations do not have
CALL add_column_if_not_exists('customer_hats', 'missing_babies', 'JSON NULL');
-- hair extensions of the L babies: {"length": 1.5, "positions": ["L9", "L8"]}
CALL add_column_if_not_exists('customer_hats', 'hair_extensions', 'JSON NULL');

CALL add_index_if_not_exists('transaction_history', 'idx_th_purchase', '`purchase_id`');
CALL add_index_if_not_exists('transaction_history', 'idx_th_bank', '`customer_bank_id`');
CALL add_index_if_not_exists('transaction_history', 'idx_th_allocation', '`allocation_id`');
CALL add_index_if_not_exists('transaction_history', 'idx_th_hat', '`customer_hat_id`');
CALL add_index_if_not_exists('transaction_history', 'idx_th_raw_material', '`raw_material_id`');
CALL add_index_if_not_exists('transaction_history', 'idx_th_from', '`from_type`, `from_id`');
CALL add_index_if_not_exists('transaction_history', 'idx_th_to', '`to_type`, `to_id`');

-- Convert the old records (only the ones not converted yet: from_type IS NULL).
-- The purchase of an old record: the one of its bank, otherwise the first purchase of its material
-- (the old records were made when a material had a single purchase).
UPDATE transaction_history th
JOIN customer_banks cb ON cb.id = th.customer_bank_id
SET th.purchase_id = cb.raw_material_purchase_id
WHERE th.from_type IS NULL AND th.purchase_id IS NULL;

UPDATE transaction_history th
JOIN (SELECT raw_material_id, MIN(id) AS purchase_id FROM raw_material_purchases GROUP BY raw_material_id) p
  ON p.raw_material_id = th.raw_material_id
SET th.purchase_id = p.purchase_id
WHERE th.from_type IS NULL AND th.purchase_id IS NULL;

UPDATE transaction_history th
LEFT JOIN raw_material_purchases p ON p.id = th.purchase_id
SET th.quantity_units = COALESCE(p.quantity_units, 'units')
WHERE th.from_type IS NULL AND th.quantity_units IS NULL;

-- The columns are set in this order on purpose: the direction and type are decided by the sign of the
-- old quantity, which is made positive (ABS) last.

-- purchase: + bought/added (external -> purchase), - removed (purchase -> external)
UPDATE transaction_history th
LEFT JOIN (
  SELECT MIN(id) AS first_id FROM transaction_history
  WHERE from_type IS NULL AND transaction_type = 'raw_material_purchase' GROUP BY raw_material_id
) f ON f.first_id = th.id
SET th.from_type = IF(th.transaction_quantity >= 0, 'external', 'purchase'),
    th.from_id = IF(th.transaction_quantity >= 0, NULL, th.purchase_id),
    th.to_type = IF(th.transaction_quantity >= 0, 'purchase', 'external'),
    th.to_id = IF(th.transaction_quantity >= 0, th.purchase_id, NULL),
    th.transaction_type = IF(th.transaction_quantity < 0, 'purchase_reduced', IF(f.first_id IS NOT NULL, 'purchase_created', 'purchase_topped_up')),
    th.transaction_quantity = ABS(th.transaction_quantity)
WHERE th.from_type IS NULL AND th.transaction_type = 'raw_material_purchase';

-- to a customer bank: + purchase -> bank, - bank -> purchase
UPDATE transaction_history th
LEFT JOIN (
  SELECT MIN(id) AS first_id FROM transaction_history
  WHERE from_type IS NULL AND transaction_type = 'to_customer_bank' GROUP BY customer_bank_id
) f ON f.first_id = th.id
SET th.from_type = IF(th.transaction_quantity >= 0, 'purchase', 'bank'),
    th.from_id = IF(th.transaction_quantity >= 0, th.purchase_id, th.customer_bank_id),
    th.to_type = IF(th.transaction_quantity >= 0, 'bank', 'purchase'),
    th.to_id = IF(th.transaction_quantity >= 0, th.customer_bank_id, th.purchase_id),
    th.transaction_type = IF(th.transaction_quantity < 0, 'bank_reduced', IF(f.first_id IS NOT NULL, 'bank_created', 'bank_topped_up')),
    th.transaction_quantity = ABS(th.transaction_quantity)
WHERE th.from_type IS NULL AND th.transaction_type = 'to_customer_bank';

-- a deleted bank: its material went back to the purchase
UPDATE transaction_history th
SET th.from_type = 'bank', th.from_id = th.customer_bank_id,
    th.to_type = 'purchase', th.to_id = th.purchase_id,
    th.transaction_type = 'bank_deleted',
    th.transaction_quantity = ABS(th.transaction_quantity)
WHERE th.from_type IS NULL AND th.transaction_type = 'deleted_customer_bank';

-- to an allocation ("allocate to work", and merged): + bank -> allocation, - allocation -> bank
UPDATE transaction_history th
LEFT JOIN (
  SELECT MIN(id) AS first_id FROM transaction_history
  WHERE from_type IS NULL AND transaction_type IN ('customer_bank_allocate_to_Work', 'customer_bank_allocation_merged') GROUP BY allocation_id
) f ON f.first_id = th.id
SET th.from_type = IF(th.transaction_quantity >= 0, 'bank', 'allocation'),
    th.from_id = IF(th.transaction_quantity >= 0, th.customer_bank_id, th.allocation_id),
    th.to_type = IF(th.transaction_quantity >= 0, 'allocation', 'bank'),
    th.to_id = IF(th.transaction_quantity >= 0, th.allocation_id, th.customer_bank_id),
    th.transaction_type = IF(th.transaction_quantity < 0, 'allocation_reduced', IF(f.first_id IS NOT NULL, 'allocation_created', 'allocation_topped_up')),
    th.transaction_quantity = ABS(th.transaction_quantity)
WHERE th.from_type IS NULL AND th.transaction_type IN ('customer_bank_allocate_to_Work', 'customer_bank_allocation_merged');

-- a deleted allocation: its material went back to the bank
UPDATE transaction_history th
SET th.from_type = 'allocation', th.from_id = th.allocation_id,
    th.to_type = 'bank', th.to_id = th.customer_bank_id,
    th.transaction_type = 'allocation_deleted',
    th.transaction_quantity = ABS(th.transaction_quantity)
WHERE th.from_type IS NULL AND th.transaction_type = 'customer_bank_allocation_deleted';

-- the balance after the movement of the old records, where it was recorded
UPDATE transaction_history th
SET th.balance_after = CASE
      WHEN th.to_type = 'purchase' OR th.from_type = 'purchase' THEN th.cur_raw_material_quantity
      WHEN th.to_type = 'bank' OR th.from_type = 'bank' THEN th.cur_customer_bank_quantity
      ELSE th.cur_banks_babies_allocation_quantity END
WHERE th.balance_after IS NULL AND th.from_type IS NOT NULL
  AND (th.cur_raw_material_quantity IS NOT NULL OR th.cur_customer_bank_quantity IS NOT NULL);
-- =========/ TRANSACTION HISTORY AS A MATERIAL LEDGER ==================

-- A material is unique by its name and color. The index is added only when there are no duplicates yet
-- (otherwise it would fail): merge them first (see maintenance/fix_raw_material_duplicates.sql), the index is added on the next start.
DROP PROCEDURE IF EXISTS add_raw_materials_unique_index_if_possible;
DELIMITER $$
CREATE PROCEDURE add_raw_materials_unique_index_if_possible()
BEGIN
    DECLARE duplicates INT DEFAULT 0;
    SELECT COUNT(*) INTO duplicates FROM (
        SELECT 1 FROM raw_materials GROUP BY TRIM(name), color HAVING COUNT(*) > 1
    ) d;
    IF duplicates = 0 THEN
        -- names are stored without extra spaces
        UPDATE raw_materials SET name = TRIM(name) WHERE name <> TRIM(name);
        CALL add_index_if_not_exists('raw_materials', 'uq_raw_materials_name_color', '`name`, `color`');
    ELSE
        SELECT CONCAT('WARNING: ', duplicates, ' duplicated raw materials (same name and color): unique index not added') AS message;
    END IF;
END$$
DELIMITER ;
CALL add_raw_materials_unique_index_if_possible();
DROP PROCEDURE add_raw_materials_unique_index_if_possible;

-- Employees who cut babies (the names offered in the baby cutting report), and the baby cutting reports.
-- A report is a record of work on an allocation. The customer, the bank and the purchase are those of the allocation (allocation_id).
-- allocation_id is not a foreign key on purpose: the reports stay when an allocation is deleted (e.g. by a customer clean up).
CREATE TABLE IF NOT EXISTS `employees` (
	`id`		INT NOT NULL auto_increment,
	`name`	VARCHAR(255) NOT NULL,
	PRIMARY KEY (`id`),
	UNIQUE KEY `uq_employees_name` (`name`)
);

# The places the quota of an allocation is sent to for work.
CREATE TABLE IF NOT EXISTS `work_locations` (
	`id`		INT NOT NULL auto_increment,
	`name`	VARCHAR(255) NOT NULL,
	PRIMARY KEY (`id`),
	UNIQUE KEY `uq_work_locations_name` (`name`)
);

# A quota (tails) of an allocation that was sent for work. The baby cutting reports of the allocation can refer to it (allocation_report.work_quota_id).
CREATE TABLE IF NOT EXISTS `allocation_work_quota` (
	`id`				INT NOT NULL auto_increment,
	`allocation_id`	INT NOT NULL,
	`location_id`		INT NOT NULL,
	`tails_sent`		INT NOT NULL,
	`sent_date`		DATE NOT NULL,
	`sent_by`			INT NULL,
	`created_at`		TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (`id`),
	KEY `idx_allocation_work_quota_allocation` (`allocation_id`),
	CONSTRAINT `fk_allocation_work_quota_location` FOREIGN KEY (`location_id`) REFERENCES `work_locations`(`id`)
);

CREATE TABLE IF NOT EXISTS `allocation_report` (
	`id`					INT NOT NULL auto_increment,
	`employee_id`			INT NOT NULL,
	`start_date`			DATETIME NULL,
	`end_date`				DATETIME NULL,
	`allocation_id`		INT NULL,
	`babies_cut`			INT NOT NULL DEFAULT 0,
	`allocation_quantity`	DECIMAL(15,2) NOT NULL DEFAULT 0,
	`remaining_quantity`	DECIMAL(15,2) NOT NULL DEFAULT 0,
	`created_by`			INT NULL,
	`created_at`			TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (`id`),
	KEY `idx_allocation_report_employee` (`employee_id`),
	KEY `idx_allocation_report_allocation` (`allocation_id`),
	CONSTRAINT `fk_allocation_report_employee` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`)
);

# Existing databases: the link of a report to a quota sent for work, and the tails the worker has left.
CALL add_column_if_not_exists('allocation_report', 'work_quota_id', 'INT NULL');
CALL add_column_if_not_exists('allocation_report', 'worker_remaining_quantity', 'INT NULL');

# The log of the sign-ins and logouts of the users: a record is never changed (the sessions themselves are in `logins`, and are deleted at logout).
# initiated_by: the user who did it (the user themselves, or the one who signed them out); forced: the logout was not by a click on log out (signed out from the sessions list, or by a password reset).
CREATE TABLE IF NOT EXISTS `login_log` (
	`id`				INT NOT NULL auto_increment,
	`user_id`			INT NOT NULL,
	`action`			ENUM('login', 'logout') NOT NULL,
	`created_at`		DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`ip_address`		VARCHAR(255) NULL,
	`geolocation`		VARCHAR(255) NULL,
	`city`			VARCHAR(255) NULL,
	`country`			VARCHAR(255) NULL,
	`initiated_by`	INT NULL,
	`forced`			TINYINT(1) NOT NULL DEFAULT 0,
	PRIMARY KEY (`id`),
	KEY `idx_login_log_user` (`user_id`, `created_at`),
	CONSTRAINT `fk_login_log_user` FOREIGN KEY (`user_id`) REFERENCES users(`id`) ON DELETE CASCADE
);

select "Migrations done", CURRENT_TIMESTAMP;
