# Powershell:
# & cmd.exe /c """C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe"" -u root -p12345678 < .\SQL\create_db.sql"

use inventory;

# CREATE TABLES
# ---------------
/*
CREATE TABLE  IF NOT EXISTS `users` (
	`id` INT NOT NULL auto_increment,
	`username`  VARCHAR(64) NOT NULL,
    `email`  	VARCHAR(64) NOT NULL,
    `password`  VARCHAR(64) NOT NULL,
    PRIMARY KEY (`username`)
);

CREATE TABLE  IF NOT EXISTS `user_profiles` (
	
  CONSTRAINT fk_user_profile
  FOREIGN KEY (`currency`) REFERENCES currencies(`code`)
);*/

CREATE TABLE  IF NOT EXISTS `countries`
(
  `code`  VARCHAR(2) NOT NULL,
  `name`  VARCHAR(64) NOT NULL,
  `order` int default(999),
  PRIMARY KEY (`code`)
);

insert into countries (`code`, `name`, `order`)
values
('AF', 'Afghanistan', DEFAULT),
('AL', 'Albania', DEFAULT),
('DZ', 'Algeria', DEFAULT),
('AS', 'American Samoa', DEFAULT),
('AD', 'Andorra', DEFAULT),
('AO', 'Angola', DEFAULT),
('AI', 'Anguilla', DEFAULT),
('AQ', 'Antarctica', DEFAULT),
('AG', 'Antigua and Barbuda', DEFAULT),
('AR', 'Argentina', DEFAULT),
('AM', 'Armenia', DEFAULT),
('AW', 'Aruba', DEFAULT),
('AU', 'Australia', DEFAULT),
('AT', 'Austria', DEFAULT),
('AZ', 'Azerbaijan', DEFAULT),
('BS', 'Bahamas', DEFAULT),
('BH', 'Bahrain', DEFAULT),
('BD', 'Bangladesh', DEFAULT),
('BB', 'Barbados', DEFAULT),
('BY', 'Belarus', DEFAULT),
('BE', 'Belgium', DEFAULT),
('BZ', 'Belize', DEFAULT),
('BJ', 'Benin', DEFAULT),
('BM', 'Bermuda', DEFAULT),
('BT', 'Bhutan', DEFAULT),
('BO', 'Bolivia', DEFAULT),
('BQ', 'Bonaire', DEFAULT),
('BA', 'Bosnia and Herzegovina', DEFAULT),
('BW', 'Botswana', DEFAULT),
('BV', 'Bouvet Island', DEFAULT),
('BR', 'Brazil', DEFAULT),
('IO', 'British Indian Ocean Territory', DEFAULT),
('BN', 'Brunei Darussalam', DEFAULT),
('BG', 'Bulgaria', DEFAULT),
('BF', 'Burkina Faso', DEFAULT),
('BI', 'Burundi', DEFAULT),
('CV', 'Cabo Verde', DEFAULT),
('KH', 'Cambodia', DEFAULT),
('CM', 'Cameroon', DEFAULT),
('CA', 'Canada', DEFAULT),
('KY', 'Cayman Islands', DEFAULT),
('CF', 'Central African Republic', DEFAULT),
('TD', 'Chad', DEFAULT),
('CL', 'Chile', DEFAULT),
('CN', 'China', DEFAULT),
('CX', 'Christmas Island', DEFAULT),
('CC', 'Cocos Islands', DEFAULT),
('CO', 'Colombia', DEFAULT),
('KM', 'Comoros', DEFAULT),
('CD', 'Congo', DEFAULT),
('CG', 'Congo', DEFAULT),
('CK', 'Cook Islands', DEFAULT),
('CR', 'Costa Rica', DEFAULT),
('HR', 'Croatia', DEFAULT),
('CU', 'Cuba', DEFAULT),
('CW', 'Curaçao', DEFAULT),
('CY', 'Cyprus', DEFAULT),
('CZ', 'Czechia', DEFAULT),
('CI', 'Côte d''Ivoire', DEFAULT),
('DK', 'Denmark', DEFAULT),
('DJ', 'Djibouti', DEFAULT),
('DM', 'Dominica', DEFAULT),
('DO', 'Dominican Republic', DEFAULT),
('EC', 'Ecuador', DEFAULT),
('EG', 'Egypt', DEFAULT),
('SV', 'El Salvador', DEFAULT),
('GQ', 'Equatorial Guinea', DEFAULT),
('ER', 'Eritrea', DEFAULT),
('EE', 'Estonia', DEFAULT),
('SZ', 'Eswatini', DEFAULT),
('ET', 'Ethiopia', DEFAULT),
('FK', 'Falkland Islands', DEFAULT),
('FO', 'Faroe Islands', DEFAULT),
('FJ', 'Fiji', DEFAULT),
('FI', 'Finland', DEFAULT),
('FR', 'France', DEFAULT),
('GF', 'French Guiana', DEFAULT),
('PF', 'French Polynesia', DEFAULT),
('GA', 'Gabon', DEFAULT),
('GM', 'Gambia', DEFAULT),
('GE', 'Georgia', DEFAULT),
('DE', 'Germany', DEFAULT),
('GH', 'Ghana', DEFAULT),
('GI', 'Gibraltar', DEFAULT),
('GR', 'Greece', DEFAULT),
('GL', 'Greenland', DEFAULT),
('GD', 'Grenada', DEFAULT),
('GP', 'Guadeloupe', DEFAULT),
('GU', 'Guam', DEFAULT),
('GT', 'Guatemala', DEFAULT),
('GG', 'Guernsey', DEFAULT),
('GN', 'Guinea', DEFAULT),
('GW', 'Guinea-Bissau', DEFAULT),
('GY', 'Guyana', DEFAULT),
('HT', 'Haiti', DEFAULT),
('VA', 'Holy See', DEFAULT),
('HN', 'Honduras', DEFAULT),
('HK', 'Hong Kong', DEFAULT),
('HU', 'Hungary', DEFAULT),
('IS', 'Iceland', DEFAULT),
('IN', 'India', DEFAULT),
('ID', 'Indonesia', DEFAULT),
('IR', 'Iran', DEFAULT),
('IQ', 'Iraq', DEFAULT),
('IE', 'Ireland', DEFAULT),
('IM', 'Isle of Man', DEFAULT),
('IL', 'Israel', DEFAULT),
('IT', 'Italy', DEFAULT),
('JM', 'Jamaica', DEFAULT),
('JP', 'Japan', DEFAULT),
('JE', 'Jersey', DEFAULT),
('JO', 'Jordan', DEFAULT),
('KZ', 'Kazakhstan', DEFAULT),
('KE', 'Kenya', DEFAULT),
('KI', 'Kiribati', DEFAULT),
('KP', 'North Korea', DEFAULT),
('KR', 'South Korea', DEFAULT),
('KW', 'Kuwait', DEFAULT),
('KG', 'Kyrgyzstan', DEFAULT),
('LA', 'Laos', DEFAULT),
('LV', 'Latvia', DEFAULT),
('LB', 'Lebanon', DEFAULT),
('LS', 'Lesotho', DEFAULT),
('LR', 'Liberia', DEFAULT),
('LY', 'Libya', DEFAULT),
('LI', 'Liechtenstein', DEFAULT),
('LT', 'Lithuania', DEFAULT),
('LU', 'Luxembourg', DEFAULT),
('MO', 'Macao', DEFAULT),
('MG', 'Madagascar', DEFAULT),
('MW', 'Malawi', DEFAULT),
('MY', 'Malaysia', DEFAULT),
('MV', 'Maldives', DEFAULT),
('ML', 'Mali', DEFAULT),
('MT', 'Malta', DEFAULT),
('MH', 'Marshall Islands', DEFAULT),
('MQ', 'Martinique', DEFAULT),
('MR', 'Mauritania', DEFAULT),
('MU', 'Mauritius', DEFAULT),
('YT', 'Mayotte', DEFAULT),
('MX', 'Mexico', DEFAULT),
('FM', 'Micronesia', DEFAULT),
('MD', 'Moldova', DEFAULT),
('MC', 'Monaco', DEFAULT),
('MN', 'Mongolia', DEFAULT),
('ME', 'Montenegro', DEFAULT),
('MS', 'Montserrat', DEFAULT),
('MA', 'Morocco', DEFAULT),
('MZ', 'Mozambique', DEFAULT),
('MM', 'Myanmar', DEFAULT),
('NA', 'Namibia', DEFAULT),
('NR', 'Nauru', DEFAULT),
('NP', 'Nepal', DEFAULT),
('NL', 'Netherlands', DEFAULT),
('NC', 'New Caledonia', DEFAULT),
('NZ', 'New Zealand', DEFAULT),
('NI', 'Nicaragua', DEFAULT),
('NE', 'Niger', DEFAULT),
('NG', 'Nigeria', DEFAULT),
('NU', 'Niue', DEFAULT),
('NF', 'Norfolk Island', DEFAULT),
('MP', 'Northern Mariana Islands', DEFAULT),
('NO', 'Norway', DEFAULT),
('OM', 'Oman', DEFAULT),
('PK', 'Pakistan', DEFAULT),
('PW', 'Palau', DEFAULT),
('PS', 'Palestine, State of', DEFAULT),
('PA', 'Panama', DEFAULT),
('PG', 'Papua New Guinea', DEFAULT),
('PY', 'Paraguay', DEFAULT),
('PE', 'Peru', DEFAULT),
('PH', 'Philippines', DEFAULT),
('PN', 'Pitcairn', DEFAULT),
('PL', 'Poland', DEFAULT),
('PT', 'Portugal', DEFAULT),
('PR', 'Puerto Rico', DEFAULT),
('QA', 'Qatar', DEFAULT),
('MK', 'Macedonia', DEFAULT),
('RO', 'Romania', DEFAULT),
('RU', 'Russia', 2),
('RW', 'Rwanda', DEFAULT),
('RE', 'Reunion', DEFAULT),
('BL', 'St. Barthelemy', DEFAULT),
('SH', 'St. Helena', DEFAULT),
('KN', 'St. Kitts and Nevis', DEFAULT),
('LC', 'St. Lucia', DEFAULT),
('MF', 'St. Martin', DEFAULT),
('PM', 'St. Pierre and Miquelon', DEFAULT),
('VC', 'St. Vincent and the Grenadines', DEFAULT),
('WS', 'Samoa', DEFAULT),
('SM', 'San Marino', DEFAULT),
('ST', 'Sao Tome and Principe', DEFAULT),
('SA', 'Saudi Arabia', DEFAULT),
('SN', 'Senegal', DEFAULT),
('RS', 'Serbia', DEFAULT),
('SC', 'Seychelles', DEFAULT),
('SL', 'Sierra Leone', DEFAULT),
('SG', 'Singapore', DEFAULT),
('SX', 'Sint Maarten', DEFAULT),
('SK', 'Slovakia', DEFAULT),
('SI', 'Slovenia', DEFAULT),
('SB', 'Solomon Islands', DEFAULT),
('SO', 'Somalia', DEFAULT),
('ZA', 'South Africa', DEFAULT),
('SS', 'South Sudan', DEFAULT),
('ES', 'Spain', DEFAULT),
('LK', 'Sri Lanka', DEFAULT),
('SD', 'Sudan', DEFAULT),
('SR', 'Suriname', DEFAULT),
('SJ', 'Svalbard and Jan Mayen', DEFAULT),
('SE', 'Sweden', DEFAULT),
('CH', 'Switzerland', DEFAULT),
('SY', 'Syrian Arab Republic', DEFAULT),
('TW', 'Taiwan', DEFAULT),
('TJ', 'Tajikistan', DEFAULT),
('TZ', 'Tanzania, United Republic of', DEFAULT),
('TH', 'Thailand', DEFAULT),
('TL', 'Timor-Leste', DEFAULT),
('TG', 'Togo', DEFAULT),
('TK', 'Tokelau', DEFAULT),
('TO', 'Tonga', DEFAULT),
('TT', 'Trinidad and Tobago', DEFAULT),
('TN', 'Tunisia', DEFAULT),
('TR', 'Turkey', DEFAULT),
('TM', 'Turkmenistan', DEFAULT),
('TC', 'Turks and Caicos Islands', DEFAULT),
('TV', 'Tuvalu', DEFAULT),
('UG', 'Uganda', DEFAULT),
('UA', 'Ukraine', DEFAULT),
('AE', 'United Arab Emirates', DEFAULT),
('GB', 'United Kingdom', DEFAULT),
('US', 'United States', 1),
('UY', 'Uruguay', DEFAULT),
('UZ', 'Uzbekistan', DEFAULT),
('VU', 'Vanuatu', DEFAULT),
('VE', 'Venezuela', DEFAULT),
('VN', 'Vietnam', DEFAULT),
('VG', 'Virgin Islands (British)', DEFAULT),
('VI', 'Virgin Islands (US)', DEFAULT),
('WF', 'Wallis and Futuna', DEFAULT),
('EH', 'Western Sahara', DEFAULT),
('YE', 'Yemen', DEFAULT),
('ZM', 'Zambia', DEFAULT),
('ZW', 'Zimbabwe', DEFAULT) AS new_countries
ON DUPLICATE KEY UPDATE
name=new_countries.name, `order`=new_countries.order;

CREATE TABLE  IF NOT EXISTS `currencies`
(
  `code`  VARCHAR(3) NOT NULL,
  `name`  VARCHAR(64) NOT NULL,
  `symbol` VARCHAR(3) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci  NULL,
  `order` int default(999),
  PRIMARY KEY (`code`)
);

Insert into currencies (`code`, `name`, `symbol`, `order`)
values
  ('USD', 'US', '$', 10),
  ('EUR', 'EURO', _ucs2 0x20AC, 20),
  ('RUB', 'Ruble', _ucs2 0x20BD, 30) AS new_currencies
ON DUPLICATE KEY UPDATE
name=new_currencies.name, symbol= new_currencies.symbol, `order`=new_currencies.order;

/*
	raw_materials
		purchase quantity
        current remaining quantity
    
    customers
		customer bank
			current quantity
            assigned to work
            
		customer bank work allocation
			stock
            remaining quantity
    
		transaction history
			raw material id
            transaction type:
				added raw material
                move to customer bank
                allocate to customer work
			transaction quantity
*/
# raw_materials -> customer_banks -> customer_banks_allocations -> allocation_babies

CREATE TABLE  IF NOT EXISTS `material_colors` (
	`priority` int not null,
	`color` varchar(128) not null,
    PRIMARY KEY (`color`)
);

Insert into `material_colors` (`priority`, `color`)
VALUES
(10, 'Natural'), (20, 'Light brown'), (30, 'Brown'), (40, 'Dark brown'), (50, 'Black'), (60, 'Mixed color') as colors
on duplicate key update color=colors.color, priority=colors.priority;

CREATE TABLE  IF NOT EXISTS `raw_materials`
(
  `id`            	INT NOT NULL auto_increment,
  `name`          	VARCHAR(255) NOT NULL ,
  `color`			varchar(128) null,
  `is_usable_for_h_material` bool default true,
  `created_at`    	DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`    	DATETIME on UPDATE CURRENT_TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by`	 	int null,
  `updated_by`	 	int null,
  `allow_shortening_babies_in_pairs` boolean default false,
  `thick_outline_in_print` boolean not null default false,	# the wing diagram of an order of this material is printed with a thick outline by default
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_raw_materials_name_color` (`name`, `color`),
  CONSTRAINT fk_raw_material_color
  FOREIGN KEY (`color`) REFERENCES material_colors(`color`) ON DELETE CASCADE
);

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
  `updated_by`	 		int null,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_raw_material_purchases_material`
    FOREIGN KEY (`raw_material_id`) REFERENCES `raw_materials`(`id`) ON DELETE cascade
  -- fk_raw_material_country / fk_raw_material_currency are added by 03_migrations.sql (add_fk),
  -- because FK names are schema-unique and legacy DBs still have them on raw_materials until migrated
);

CREATE TABLE  IF NOT EXISTS `customers` (
	`id`            	INT NOT NULL auto_increment,
	`name`          	VARCHAR(255) NOT NULL ,
	`business_name`     VARCHAR(255) NULL ,
	`email`     		VARCHAR(255) NULL ,
	`phone`     		VARCHAR(255) NULL ,
	`tax_id`     		VARCHAR(255) NULL ,
    `customer_code`		VARCHAR(127) NULL,
    `notes`				varchar(255) NULL,
    `allow_calculation_advisor` BOOL default false,
    `is_demo_customer`			BOOL not null default false,
    `default_mayler_width`	FLOAT null,
    `default_num_of_wings_per_hat` INT null,
    `is_disabled`		BOOL not null default false,
    `disabled_customer_message` VARCHAR(1000) NULL,
    `expecting_customer_info_from_user` BOOL not null default false, #the customer's user is asked for its details at login
    `address`			varchar(255) NULL, #street address
	`city`				VARCHAR(100) NULL,
	`state`				VARCHAR(100) NULL,
	`postal_code`		VARCHAR(20) NULL,
	`country`			VARCHAR(2) NULL, #countries.code
	`created_at`    	DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ,
	`updated_at`    	DATETIME on UPDATE CURRENT_TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`created_by`	 	int null,
	`updated_by`	 	int null,
    `order_seq_number`	int not null default 1,
    PRIMARY KEY (`id`)
);

CREATE TABLE  IF NOT EXISTS `customer_knives` (
	`customer_id`   INT NOT NULL,
	`knife`			float,
  CONSTRAINT fk_customer_knives_customer
  FOREIGN KEY (`customer_id`) REFERENCES customers(`id`) ON DELETE cascade
);

CREATE TABLE  IF NOT EXISTS `knives` (
	`id`            	INT NOT NULL auto_increment,
	`name`          	VARCHAR(255) NOT NULL,
	`width_cm`      	FLOAT NOT NULL,		-- from L1 to the Crown
	`data`          	JSON NOT NULL,		-- knife editor drawing: outline (cm) and regions; name and width have their own columns
	`created_at`    	DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at`    	DATETIME on UPDATE CURRENT_TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`created_by`	 	int null,
	`updated_by`	 	int null,
	PRIMARY KEY (`id`),
	Unique(`name`)
);

CREATE TABLE  IF NOT EXISTS `customer_banks` (
	`id`            			INT NOT NULL auto_increment,
	`customer_id`            	INT NOT NULL,
    `raw_material_purchase_id`  INT NOT NULL,
	`quantity`   	    		DECIMAL(15,2) NOT NULL,
    `remaining_quantity`   	    DECIMAL(15,2) NOT NULL,
    `quantity_units`			ENUM('kg', 'units') DEFAULT 'units',
    `quantity_in_kg`			DECIMAL(15,2) not null default 0,
	PRIMARY KEY (`id`),
  CONSTRAINT fk_raw_material_customer
    FOREIGN KEY (`customer_id`) REFERENCES customers(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_customer_bank_raw_material_purchase`
    FOREIGN KEY (`raw_material_purchase_id`) REFERENCES `raw_material_purchases`(`id`) ON DELETE CASCADE
);

/*

  CONSTRAINT fk_customer_raw_material
  FOREIGN KEY (`raw_material_id`) REFERENCES raw_materials(`id`)  ON DELETE CASCADE
 
 customer_banks:
 - drop constraint fk_customer_raw_material
 - rename column customer_banks.raw_material_id -> raw_material_purchases_id
 - add foreign key fk_customer_raw_material_purchanse
  	FOREIGN KEY (`raw_material_purchases_id`) REFERENCES raw_material_purchases(`id`)  ON DELETE CASCADE
*/

# Withdrawn for work
CREATE TABLE  IF NOT EXISTS `customer_banks_allocations` (
	`id`            			INT NOT NULL auto_increment,
    `customer_bank_id`          INT NOT NULL,
	`quantity`   	    		DECIMAL(15,2) NOT NULL,
    `remaining_quantity`   	    DECIMAL(15,2) NOT NULL ,
    `allocation_type`			ENUM('babies', 'tails') DEFAULT 'babies',
    
    # For allocations of type "tails"
    `tails_in_orders` float not null default 0,
    
    PRIMARY KEY (`id`),
    CONSTRAINT fk_customer_babies_bank
	FOREIGN KEY (`customer_bank_id`) REFERENCES customer_banks(`id`)  ON DELETE CASCADE
); 

CREATE TABLE  IF NOT EXISTS `allocation_babies`
(
  `id`            INT NOT NULL auto_increment,
  `allocation_id` INT NOT NULL,
  `length`   	    float NOT NULL,
  `quantity`   	    INT NOT NULL,
  `quantity_in_pending_orders`  INT Default 0,
  PRIMARY KEY (`id`),
  CONSTRAINT fk_baby_raw_material_customer_parent
  FOREIGN KEY (`allocation_id`) REFERENCES customer_banks_allocations(`id`) ON DELETE CASCADE
);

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
	`work_quota_id`		INT NULL,			# the quota sent for work this report is about
	`worker_remaining_quantity`	INT NULL,	# the tails the worker still has (of that quota)
	`created_by`			INT NULL,
	`created_at`			TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (`id`),
	KEY `idx_allocation_report_employee` (`employee_id`),
	KEY `idx_allocation_report_allocation` (`allocation_id`),
	CONSTRAINT `fk_allocation_report_employee` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`)
);

# The material ledger: every row is ONE movement of material from a source to a destination.
# purchase <-> bank <-> allocation -> hat_order (babies/tails), and external <-> purchase (bought/removed).
# Written by the server (services/transaction_history.js) when the material changes. Rows are never deleted,
# and have no foreign keys: the ids stay after the purchase/bank/allocation they refer to is deleted.
CREATE TABLE  IF NOT EXISTS transaction_history (
	`id`            	INT NOT NULL auto_increment,
    `date`    			DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `added_by` INT,
    `transaction_quantity`     DECIMAL(15,2) NOT NULL,		# always positive; the direction is from -> to
    `transaction_type`	ENUM(
        'purchase_created', 'purchase_topped_up', 'purchase_reduced', 'purchase_deleted',
        'bank_created', 'bank_topped_up', 'bank_reduced', 'bank_deleted',
        'allocation_created', 'allocation_topped_up', 'allocation_reduced', 'allocation_deleted',
        'babies_to_order', 'babies_from_order', 'tails_to_order', 'tails_from_order',
        -- legacy values, kept for records which could not be converted
        'raw_material_purchase', 'to_customer_bank', 'deleted_customer_bank',
        'customer_bank_allocate_to_Work', 'customer_bank_allocation_deleted', 'customer_bank_allocation_merged'
    ) NOT NULL,
    `quantity_units`	ENUM('kg', 'units', 'babies', 'tails') NULL,

    # the movement: from -> to ('external' is outside the system: bought, or removed)
    `from_type`			ENUM('external', 'purchase', 'bank', 'allocation', 'hat_order') NULL,
    `from_id`			INT NULL,
    `to_type`			ENUM('external', 'purchase', 'bank', 'allocation', 'hat_order') NULL,
    `to_id`				INT NULL,

    # the whole chain the movement belongs to, so it can be queried from any starting point:
	`raw_material_id` 	INT,
    `purchase_id`		INT NULL,
    `customer_id` 		INT,
    `customer_bank_id` 	INT,
    `allocation_id` INT,
    `customer_hat_id`	INT NULL,		# the order, when babies/tails go to (or come back from) an order

    `balance_after`		DECIMAL(15,2) NULL,		# what is left in the destination (the source for removals) after the movement
    `detail`			JSON NULL,		# e.g. the babies lengths and counts of an order
    `reverses_id`		INT NULL,		# the movement this one undoes
    `note`				VARCHAR(255) NULL,

	# legacy (before the ledger): quantities at the time of the transaction
    `cur_raw_material_quantity` float,
    `cur_customer_bank_quantity` float,
    `cur_banks_babies_allocation_quantity` float,
        
    PRIMARY KEY (`id`),
    INDEX `idx_th_purchase` (`purchase_id`),
    INDEX `idx_th_bank` (`customer_bank_id`),
    INDEX `idx_th_allocation` (`allocation_id`),
    INDEX `idx_th_hat` (`customer_hat_id`),
    INDEX `idx_th_raw_material` (`raw_material_id`),
    INDEX `idx_th_from` (`from_type`, `from_id`),
    INDEX `idx_th_to` (`to_type`, `to_id`)
);
/*
ALTER TABLE
    `transaction_history`
MODIFY COLUMN
    `transaction_type` enum(
		'raw_material_purchase', 
        'to_customer_bank', 
        'deleted_customer_bank',
        'customer_bank_allocate_to_Work',
        'customer_bank_allocation_deleted',
        'customer_bank_allocation_merged'
    )
NOT NULL;
*/
/*
CREATE TABLE  IF NOT EXISTS wing_positions (
	`id` 	INT NOT NULL,
	`name`	VARCHAR(255) NOT NULL,
    PRIMARY KEY (`id`)
);

insert into wing_positions (id, name)
VALUES 
	(1, 'Left'),
    (2, 'Top'),
    (3, 'Right'),
    (4, 'Crown');
*/

CREATE TABLE  IF NOT EXISTS wings (
	`id`    INT NOT NULL auto_increment,
    `name`	VARCHAR(255) NOT NULL,
    `knife`	float,
    `split_l1` int not null default 1,
    `allow_shortening_babies_in_pairs` boolean default false,
    `knife_id`	INT NULL,		# the knife drawing (knives table); `knife` keeps its width
    `top_tilt`	float not null default 0,		# degrees the top baby leans to the right (negative: to the left); 0: straight
    `top_opening`	float not null default 0,		# cm: the width of the top baby at its far end (a trapezoid); 0: a rectangle
    `crown_tilt`	float not null default 0,		# degrees the right edge of the crown is taken up (negative: down), up to 20; 0: straight
    `left_tilt`	float not null default 0,		# degrees the left babies lean to the right (negative: to the left), L1 kept put, up to 20; 0: straight
    `right_tilt`	float not null default 0,		# the same for the right babies, the crown kept put; 0: straight
    PRIMARY KEY (`id`),
    CONSTRAINT fk_wings_knife
      FOREIGN KEY (`knife_id`) REFERENCES knives(`id`)
);

CREATE TABLE  IF NOT EXISTS wings_babies (
	`id`            INT NOT NULL auto_increment,
    `parent_wing_id` INT NOT NULL,
    `position`		VARCHAR(255) NOT NULL,
	`length`   	    float NOT NULL,
    PRIMARY KEY (`id`),
    CONSTRAINT fk_parent_wing_id
    FOREIGN KEY (`parent_wing_id`) REFERENCES wings(`id`) ON DELETE CASCADE
);

CREATE TABLE  IF NOT EXISTS wings_customers (
	`wing_id`				INT NOT NULL,
	`customer_id`			INT NOT NULL,
	CONSTRAINT fk_wings_customers_wing
	  FOREIGN KEY (`wing_id`) REFERENCES wings(`id`) ON DELETE cascade,
	CONSTRAINT fk_wings_customers_customer
	  FOREIGN KEY (`customer_id`) REFERENCES customers(`id`) ON DELETE cascade
);

/*
CREATE TABLE  IF NOT EXISTS `hats`
(
  `id`           INT NOT NULL auto_increment,
  `name` 		VARCHAR(255) NOT NULL,
  `hat_material` VARCHAR(255) NULL,
  `crown_material` VARCHAR(255) NULL,
   `photo` VARCHAR(255) null,
  PRIMARY KEY (`id`)
);

# -----------------------------------
# Add column if doesn't exist...
SET @col_exists = (
    SELECT COUNT(*) 
    FROM information_schema.COLUMNS 
    WHERE TABLE_NAME = 'hats' 
    AND COLUMN_NAME = 'photo' 
    AND TABLE_SCHEMA = DATABASE()
);
SET @query = IF(@col_exists = 0, 'ALTER TABLE hats ADD COLUMN photo VARCHAR(255) null;', 'SELECT 1');
PREPARE stmt FROM @query;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
# End: Add column if doesn't exist
# -----------------------------------

CREATE TABLE  IF NOT EXISTS `hats_wings`
(
  `id`           	INT NOT NULL auto_increment,
  `parent_hat_id`	INT NOT NULL,
  `wing_name`		VARCHAR(255) NULL,
  `wing_quantity`	INT NOT NULL,
  PRIMARY KEY (`id`),
  CONSTRAINT fk_hat_parent_wing_id
  FOREIGN KEY (`parent_hat_id`) REFERENCES hats(`id`) ON DELETE CASCADE
);
*/


/*
customerHat contains the details of the hat specs the customer ordered
it holds an array of single hats by those specs, 
each single hat can have a different kippa, designated customer name and number of wings
*/

CREATE TABLE  IF NOT EXISTS `customer_hats`
(
	`id`					INT NOT NULL auto_increment,
	`hat_material_id`		INT NOT NULL,
	`crown_material_id`		INT NOT NULL,
    `tails_material_id_r`	int NULL,
    `tails_material_id_l`	int NULL,
    `wing_id`				INT NOT NULL,
    --
    `original_wing_name` varchar(255) not null,
    `customer_id`		INT NOT NULL,
    `shorten_top_by`	float NULL,
    `shorten_crown_by`	float NULL,
    `wall_allocation_id` INT NOT null default 0,
    `crown_allocation_id` INT NOT NULL default 0,
    
    `tails_allocation_id_r`	INT NOT NULL default 0,
    `tails_allocation_id_l` INT NOT NULL default 0,
    
    `mayler_width`	FLOAT NULL,
    `hr_width`	FLOAT NULL default 0.17,
    `hl_width`	FLOAT NULL default 0.17,
    --
    `crown_visible` FLOAT not null default 0,
	`crown_length`	float not null default 0,
    
    `order_date`	DATE NULL,
    `hair_extensions`	JSON NULL,	# {length, positions}: the hair extension (cm) added to the right edge of these L babies, e.g. {"length": 1.5, "positions": ["L9", "L8"]}
    `missing_babies`	JSON NULL,	# babies an edited order needs and its allocations do not have: [{segment, length, count, positions}]
    `reserved_segments`	JSON NULL,	# of an order which started as tentative: which of 'wall', 'crown' took their babies since
 
	PRIMARY KEY (`id`),
	CONSTRAINT fk_customer_hats_wall_material_id
	  FOREIGN KEY (`hat_material_id`) REFERENCES raw_materials(`id`) ON DELETE CASCADE,
	CONSTRAINT fk_customer_hats_crown_material_id
	  FOREIGN KEY (`crown_material_id`) REFERENCES raw_materials(`id`) ON DELETE CASCADE,
	CONSTRAINT fk_customer_hats_wing_id
	  FOREIGN KEY (`wing_id`) REFERENCES wings(`id`) ON DELETE CASCADE,
	CONSTRAINT fk_customer_hats_customer_id
	  FOREIGN KEY (`customer_id`) REFERENCES customers(`id`) ON DELETE CASCADE
	/*	  
	CONSTRAINT fk_customer_hats_tails_material_id_r
	  FOREIGN KEY (`tails_material_id_r`) REFERENCES raw_materials(`id`) ON DELETE CASCADE,
	CONSTRAINT fk_customer_hats_tails_material_id_l
	  FOREIGN KEY (`tails_material_id_l`) REFERENCES raw_materials(`id`) ON DELETE CASCADE,

	
			CONSTRAINT fk_customer_hats_wall_alloc_id
		FOREIGN KEY (`wall_allocation_id`) REFERENCES customer_banks_allocations(`id`)  ON DELETE CASCADE,
	CONSTRAINT fk_customer_hats_crown_alloc_id
		FOREIGN KEY (`crown_allocation_id`) REFERENCES customer_banks_allocations(`id`)  ON DELETE CASCADE,
	CONSTRAINT fk_customer_hats_tails_alloc_id_l
		FOREIGN KEY (`tails_allocation_id_l`) REFERENCES customer_banks_allocations(`id`)  ON DELETE cascade,
	CONSTRAINT fk_customer_hats_tails_alloc_id_r
		FOREIGN KEY (`tails_allocation_id_r`) REFERENCES customer_banks_allocations(`id`)  ON DELETE CASCADE
	*/
);

CREATE TABLE IF NOT EXISTS `orders` (
	`id`					INT NOT NULL auto_increment,
	`customer_hat_id`		INT NOT NULL,
    `customer_order_seq_number` int not null,
    `wing_quantity`		INT NOT NULL,
    `num_of_hats`	INT NOT NULL default 1,
    `kippa_size`	FLOAT NULL,
    `diameter_inches`	float not null default 12.5,
    `ordering_customer_name`	VARCHAR(255) NULL,
    `tails_overdraft_r` float null,
    `tails_overdraft_l` float null,
    `isurgent`		BOOL default false,
    `white_hair`	BOOL default False,
    `white_hair_notes` Varchar(256) null,
    `order_notes` Varchar(256) null,
    PRIMARY KEY (`id`),
    CONSTRAINT fk_order_customer_hat_id
	  FOREIGN KEY (`customer_hat_id`) REFERENCES customer_hats(`id`) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS `orders_status` (
	`id`					INT NOT NULL auto_increment,
	`order_id`				INT NOT NULL,
	`date`    	DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`order_status`	ENUM(
			'new',
            'tentative',
            'inline',
            'shipped',
            'onhold',
            'ready',
            'completed',
            'cancelled'
		) NOT NULL,
	`notes`				varchar(255) NULL,
	`updated_by`		int not null default 1,
	PRIMARY KEY (`id`),
    CONSTRAINT fk_order_status_order
	  FOREIGN KEY (`order_id`) REFERENCES orders(`id`) ON DELETE CASCADE        
);

CREATE TABLE IF NOT EXISTS `users` (
	`id`					INT NOT NULL auto_increment,
	`firstname`				VARCHAR(255) NOT null,
	`lastname`				VARCHAR(255) NOT null,
	`username`				VARCHAR(255) NOT null,
	`email`					VARCHAR(255) NOT null,
	`password`				VARCHAR(255) NOT null,
	`is_verified`			BOOL not null default false,
	`is_disabled`			BOOL not null default false,
	`pending_verfication_code` VARCHAR(255) null,
	`verification_code_expiration` DATETIME null,
	`pending_new_email`			VARCHAR(255) null,
	`pending_new_email_code`	VARCHAR(255) null,
	`photo_url`					VARCHAR(255) null,
	`phone`						VARCHAR(255) null,
	`is_demo_customer`			BOOL not null default false,
	`address`			VARCHAR(255) NULL, #street address
	`city`				VARCHAR(100) NULL,
	`state`				VARCHAR(100) NULL,
	`postal_code`		VARCHAR(20) NULL,
	`country`			VARCHAR(2) NULL, #countries.code
	#`customer_ids`			int null, #If set, this user can access only the specific customer ids. Otherwise, access according to the role
	`created_at`			Datetime not null,
	`last_seen_at`			Datetime null, #UTC, updated by the web app's heartbeat; null once logged out
	PRIMARY KEY (`id`),
	Unique(`username`),
	Unique(`email`)
);

CREATE TABLE IF NOT EXISTS `account_requests` (
	`id`			INT NOT NULL auto_increment,
	`firstname`		VARCHAR(255) NOT null,
	`lastname`		VARCHAR(255) NOT null,
	`email`			VARCHAR(255) NOT null,
	`phone`			VARCHAR(255) not null,
	`details`		VARCHAR(1000) null,
	`city`				VARCHAR(100) NULL,
	`state`				VARCHAR(100) NULL,
	`postal_code`		VARCHAR(20) NULL,
	`country`			VARCHAR(2) NULL, #countries.code
	`request_date`	DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`last_update`	DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`approver_user_id`	int default 0,
	`approved_account_user_id` int null,
	`is_demo_customer`			BOOL not null default false,
	# `account_creation_code`		VARCHAR(255) null,
	`account_role_id`	int default 0,
	`request_status`	ENUM(
			'pending',	# user sent a request
            'approved',	# administrator approved the request
            'declined'	# administrator denied the request
		) NOT NULL,
	PRIMARY KEY (`id`),
	CONSTRAINT fk_account_request_user_account
	  FOREIGN KEY (`approved_account_user_id`) REFERENCES users(`id`) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS `account_invites` (
	`id`			INT NOT NULL auto_increment,
	`firstname`		VARCHAR(255) NOT null,
	`lastname`		VARCHAR(255) NOT null,
	`email`			VARCHAR(255) NOT null,
	`inviter_user_id`	int default 0,
	`created_account_user_id` int null,
	`account_creation_code`		VARCHAR(255) null,
	`account_role_id`	int default 0,
	`invite_status`	ENUM(
			'sent',		# request sent to the user
            'verified',	# user accepted and verified themselved
			'cancelled'
		) NOT NULL,
	`is_demo_customer`			BOOL not null default false,
	`create_new_customer`		BOOL not null default false,
	`request_customer_info`		BOOL not null default false, #ask the invited user for the new customer's details at login
	PRIMARY KEY (`id`),
	`sent_date` 	DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`last_update`	DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,	
	CONSTRAINT fk_account_invite_user_account
	  FOREIGN KEY (`created_account_user_id`) REFERENCES users(`id`) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS `account_invites_customers` (
	`account_invite_id`				INT NOT NULL,
	`customer_id`					INT NOT NULL,
	CONSTRAINT fk_customer_account_invite
	  FOREIGN KEY (`account_invite_id`) REFERENCES account_invites(`id`) ON DELETE cascade,
	CONSTRAINT fk_account_invite_customer
	  FOREIGN KEY (`customer_id`) REFERENCES customers(`id`) ON DELETE cascade,
	CONSTRAINT uc_user_roles UNIQUE (`account_invite_id`, `customer_id`) 
);

CREATE TABLE IF NOT EXISTS `logins` (
	`id`						INT NOT NULL auto_increment,
	`user_id`					INT NOT NULL,
	`origin_ip_address`			VARCHAR(255) NOT null,
	`logged_in_at`				DATETIME NOT NULL,
	`last_refresh_token_time` 	DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`refresh_token_expiration`	DATETIME NOT null,
	`refresh_token`				VARCHAR(255) NOT null,
	`origin_geolocation`		VARCHAR(255) null,
	`origin_city`				VARCHAR(255) null,
	`origin_country`			VARCHAR(255) null,
	`origin_os`					VARCHAR(255) null,
	`origin_browser`			VARCHAR(255) null,
	PRIMARY KEY (`id`),
	CONSTRAINT fk_logins_user
	  FOREIGN KEY (`user_id`) REFERENCES users(`id`) ON DELETE cascade,
	Unique(`refresh_token`)
);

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

CREATE TABLE IF NOT EXISTS `roles` (
	`id`		INT NOT NULL auto_increment,
	`name`		VARCHAR(255) NOT null,
	PRIMARY KEY (`id`)
);

-- Adds only the roles that don't exist yet, so the table doesn't grow on every run
insert into `roles` (`name`)
select r.`name`
from (values
	ROW('administrator'),	# Allowed everything
	ROW('customer'),		# Allowed access to specific customer ids data and orders
	ROW('employee'),		# Allowed access to orders and readonly customer info
	ROW('guest')			# Allowed view permissions to data
) as r (`name`)
where not exists (select 1 from `roles` existing where existing.`name` = r.`name`);

CREATE TABLE IF NOT EXISTS `user_roles` (
	`user_id`					INT NOT NULL,
	`role_id`					INT NOT NULL,
	CONSTRAINT fk_role_user
	  FOREIGN KEY (`user_id`) REFERENCES users(`id`) ON DELETE cascade,
	CONSTRAINT fk_role_role
	  FOREIGN KEY (`role_id`) REFERENCES roles(`id`) ON DELETE cascade,
	CONSTRAINT uc_user_roles UNIQUE (`user_id`, `role_id`) 
);

CREATE TABLE IF NOT EXISTS `user_customers` (
	`user_id`					INT NOT NULL,
	`customer_id`					INT NOT NULL,
	CONSTRAINT fk_customer_user
	  FOREIGN KEY (`user_id`) REFERENCES users(`id`) ON DELETE cascade,
	CONSTRAINT fk_customer_customer
	  FOREIGN KEY (`customer_id`) REFERENCES customers(`id`) ON DELETE cascade,
	CONSTRAINT uc_user_roles UNIQUE (`user_id`, `customer_id`) 
);

CREATE TABLE IF NOT EXISTS `role_permissions` (
	`id`		INT NOT NULL auto_increment,
	`role_id`	VARCHAR(255) NOT null,
	 `area` 	ENUM(
			  		'dashboard',
					'raw_materials', 
					'bank_baby_management', # allowed to manage the customer's bank and add/remove babies in allocation
					'customers', 
					'customers_advanced_features', # for switching adviror on/off per customer, and other features. Available to admins
					'orders',
					'knives',
					'wings',
					'wings_through_orders', # allowing access to wings through the customer(s) orders
					'system_settings', 
					'backup', 
					'system_logs',
					'user_management',
					'customer_resources_by_customer_id', # allowing access to customers assigned to the user
					'orders_resources_by_customer_id',	# allowing access to orders of customers assigned to the user
						'customer_details',	# the name, business name, tax id, email and phone of a customer
						'customer_code',	# the code of a customer
						'customer_calculate_order'	# the hat calculator of a customer: calculating and ordering hats
				) NOT NULL,
	`permissions` VARCHAR(255) null, # R, W, RW or nothing
	PRIMARY KEY (`id`)
);

-- role_permissions rows are inserted by 03_migrations.sql, after the area ENUM is migrated

/* Raw material totals */
-- Alert when raw material total kg quantity below ___ kg

CREATE TABLE  IF NOT EXISTS `settings`
(
  `key`		VARCHAR(255) NOT NULL,
  `value`	VARCHAR(255) NULL,
  `default_value`	VARCHAR(255) NULL,
  `value_type` ENUM(
		'string', 
		'number',
		'boolean'
	) NOT NULL,
	PRIMARY KEY (`key`)
);

Insert into `settings` (`key`, `value`, `default_value`, `value_type`)
VALUES
/* Raw material totals */
-- Alert when raw material total kg quantity below ___ kg
('alert_raw_material_total_kg', '1', '1', 'boolean'),
('alert_raw_material_total_kg_below', '10', '10', 'number'),
-- Alert when raw material total unit quantity below ___ unit
('alert_raw_material_total_units', '1', '1', 'boolean'),
('alert_raw_material_total_units_below', '20', '20', 'number'),

/* Raw material single item follow up */
-- alert if a raw material item quantity remains less than __% percents
('alert_raw_material_item_percents', '1', '1', 'boolean'),
('alert_raw_material_item_percents_below', '10', '10', 'number'),
-- alert if a raw material item quantity less than __ kg
('alert_raw_material_item_kg', '1', '1', 'boolean'),
('alert_raw_material_item_kg_below', '10', '10', 'number'),
-- alert if a raw material item quantity less than __ units
('alert_raw_material_item_units', '1', '1', 'boolean'),
('alert_raw_material_item_units_below', '10', '10', 'number'),
-- Mark the item in YELLOW, if raw material item quantity less than __%
('mark_yellow_raw_material_item_percents', '1', '1', 'boolean'),
('mark_yellow_raw_material_item_percents_below', '30', '30', 'number'),
-- Mark the item in RED, if raw material item quantity less than __%
('mark_red_raw_material_item_percents', '1', '1', 'boolean'),
('mark_red_raw_material_item_percents_below', '10', '10', 'number'),

/* Raw material in customer banks: */
-- alert if a customer bank quantity remains less than __% percents
('alert_customer_bank_percents', '1', '1', 'boolean'),
('alert_customer_bank_percents_below', '10', '10', 'number'),
-- alert if a customer bank quantity less than __ kg
('alert_customer_bank_kg', '1', '1', 'boolean'),
('alert_customer_bank_kg_below', '10', '10', 'number'),
-- alert if a customer bank quantity less than __ units
('alert_customer_bank_units', '1', '1', 'boolean'),
('alert_customer_bank_units_below', '10', '10', 'number'),

-- Mark the customer bankin YELLOW, if raw material item quantity less than __%
('mark_yellow_customer_bank_percents', '1', '1', 'boolean'),
('mark_yellow_customer_bank_percents_below', '30', '30', 'number'),
-- Mark the customer bank in RED, if raw material item quantity less than __%
('mark_red_customer_bank_percents', '1', '1', 'boolean'),
('mark_red_customer_bank_percents_below', '10', '10', 'number'),

/*------- UI Settings ---------*/
('ui_settings_grid_paging', '1', '1', 'boolean'),
('ui_settings_grid_page_size', '20', '20', 'number'),

/*------ Customer Banks Management Settings ------*/
('customer_banks_babies_reduce_from_allocation', '0', '0', 'boolean')
as new_settings
ON DUPLICATE KEY UPDATE
	value=new_settings.value, 
	default_value=new_settings.default_value, 
	value_type=new_settings.value_type;

SET FOREIGN_KEY_CHECKS = 1;
select "Creation done", CURRENT_TIMESTAMP;
