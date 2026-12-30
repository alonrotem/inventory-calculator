const i18n = require('./i18n');
const db = require('./db');
const helper = require('../helper');
const config = require('../config');
//const babies = require('./babies');
const customers = require('./customers');
const transaction_history = require('./transaction_history');
const { raw } = require('mysql2');
const { buildListQuery } = require('./list-query');

async function getSingle(id){
    const rows = await db.query(
      `SELECT  id, name,  color, allow_shortening_babies_in_pairs, is_usable_for_h_material, thick_outline_in_print,
        created_at, updated_at, created_by, updated_by
      FROM raw_materials WHERE id=${id}`
      /*
      /purchased_at, purchase_quantity, remaining_quantity, 
        quantity_units, units_per_kg, vendor_name, origin_country, price, 
        currency, notes,
        */
    );
    const raw_material = helper.emptyOrSingle(rows);
    if(!helper.isEmptyObj(raw_material)){
      const purchases = await db.query(
        `
        select rmp.* from raw_material_purchases rmp
        where rmp.raw_material_id=${id} and (
          -- a purchase without banks yet (banks are added after the purchase), or one with a bank of a real customer.
          -- Only the purchases whose banks all belong to demo customers are hidden.
          not exists (select 1 from customer_banks cb where cb.raw_material_purchase_id=rmp.id)
          or exists (
            select 1 from customer_banks cb join customers c on cb.customer_id = c.id
            where cb.raw_material_purchase_id=rmp.id and c.is_demo_customer = 0
          )
        )
        order by rmp.purchased_at desc;`);
      raw_material.purchases = helper.emptyOrRows(purchases);

      // how many ordered hats were made from each purchase (not counting the cancelled orders)
      const purchase_orders = await getOrdersOfPurchases(raw_material.purchases.map(p => p.id));
      for(const purchase of raw_material.purchases){
        purchase.hats_count = purchase_orders
          .filter(o => o.purchase_id == purchase.id && o.order_status !== 'cancelled')
          .reduce((acc, o) => acc + o.num_of_hats, 0);
      }

      const customer_bank_rows = await db.query(
        `select 
        cb.id, c.name, c.business_name, cb.raw_material_purchase_id, cb.customer_id, cb.quantity, cb.remaining_quantity, cb.quantity_units, cb.quantity_in_kg,
        EXISTS (
          select 1 from customer_banks_allocations cba
          join customer_hats ch on cba.id in (ch.tails_allocation_id_r, ch.tails_allocation_id_l, ch.wall_allocation_id, ch.crown_allocation_id)
          where cba.customer_bank_id = cb.id
        ) as bank_in_use
        FROM customer_banks cb left join customers c on cb.customer_id = c.id
        left join raw_material_purchases rmp on rmp.id = cb.raw_material_purchase_id 
        left join raw_materials rm on rmp.raw_material_id = rm.id
        WHERE rm.id=${id} and c.is_demo_customer=0 order by c.name;`);
      const customer_banks = helper.emptyOrRows(customer_bank_rows);
      raw_material.customer_banks = customer_banks;
    }
    return raw_material;
}

// The orders made from purchases: the babies/tails of the order came from an allocation of one of the purchase's banks.
// The material ledger finds the allocations which do not exist anymore.
// Returns a row per purchase and order: { purchase_id, order_id, hat_id_with_customer, customer_name, num_of_hats, wing_quantity,
//   order_status, status_date, from_wall, from_crown, from_hl, from_hr }
async function getOrdersOfPurchases(purchase_ids){
  const ids = (purchase_ids || []).map(Number).filter(n => n > 0);
  if(ids.length == 0){
    return [];
  }
  const id_list = ids.join(',');
  const rows = helper.emptyOrRows(await db.query(
    `WITH pa AS (
        SELECT a.id allocation_id, cb.raw_material_purchase_id purchase_id
          FROM customer_banks_allocations a
          JOIN customer_banks cb ON cb.id = a.customer_bank_id
         WHERE cb.raw_material_purchase_id IN (${id_list})
        UNION
        SELECT th.allocation_id, th.purchase_id
          FROM transaction_history th
         WHERE th.allocation_id IS NOT NULL AND th.purchase_id IN (${id_list})
    )
    SELECT pa.purchase_id, o.id order_id, o.customer_order_seq_number, c.customer_code, c.name customer_name,
        o.num_of_hats, o.wing_quantity,
        MAX(ch.wall_allocation_id = pa.allocation_id) from_wall,
        MAX(ch.crown_allocation_id = pa.allocation_id) from_crown,
        MAX(ch.tails_allocation_id_l = pa.allocation_id) from_hl,
        MAX(ch.tails_allocation_id_r = pa.allocation_id) from_hr,
        (SELECT os.order_status FROM orders_status os WHERE os.order_id = o.id ORDER BY os.date DESC, os.id DESC LIMIT 1) order_status,
        (SELECT os.date FROM orders_status os WHERE os.order_id = o.id ORDER BY os.date DESC, os.id DESC LIMIT 1) status_date
    FROM pa
        JOIN customer_hats ch ON pa.allocation_id IN (ch.wall_allocation_id, ch.crown_allocation_id, ch.tails_allocation_id_l, ch.tails_allocation_id_r)
        JOIN orders o ON o.customer_hat_id = ch.id
        LEFT JOIN customers c ON c.id = ch.customer_id
    GROUP BY pa.purchase_id, o.id, o.customer_order_seq_number, c.customer_code, c.name, o.num_of_hats, o.wing_quantity
    ORDER BY pa.purchase_id, o.id DESC`));
  return rows.map(r => ({
    purchase_id: r.purchase_id,
    order_id: r.order_id,
    hat_id_with_customer: `${r.customer_code ?? ''}${r.customer_order_seq_number}`,
    customer_name: r.customer_name,
    num_of_hats: Number(r.num_of_hats),
    wing_quantity: Number(r.wing_quantity),
    order_status: r.order_status,
    status_date: r.status_date,
    from_wall: !!r.from_wall,
    from_crown: !!r.from_crown,
    from_hl: !!r.from_hl,
    from_hr: !!r.from_hr
  }));
}

// the orders (all the statuses) which were made from one purchase
async function getOrdersOfPurchase(purchase_id){
  return await getOrdersOfPurchases([purchase_id]);
}

// the columns of the list that can be sorted and filtered: the aliases of the select (the list is grouped, so it is filtered with HAVING)
const LIST_COLUMNS = {
  name: { sql: 'name', type: 'text' },
  total_quantity: { sql: 'total_quantity', type: 'number' },
  last_purchase: { sql: "DATE_FORMAT(last_purchase, '%Y-%m-%d')", type: 'text' },
  last_update_by: { sql: 'last_update_by', type: 'text' }
};

// `list` (optional): { sort_column, sort_direction, filter_column, filter_expression }, see list-query.js
async function getMultiple(page = 1, perPage, list = {}){
  let subset =  '';
  if(page && perPage && page > 0 && perPage > 0)
  {
    const offset = helper.getOffset(page, perPage);
    subset = `LIMIT ${offset},${perPage}`
  }
  const { where: having, params, orderBy } = buildListQuery(list, LIST_COLUMNS, 'last_purchase DESC', 'HAVING');
  const latest = `WITH latest_purchases AS (
        SELECT 
            rmp.*,
            ROW_NUMBER() OVER (
                PARTITION BY rmp.raw_material_id 
                ORDER BY rmp.purchased_at DESC, rmp.id DESC
            ) AS rn
        FROM raw_material_purchases rmp
    )`;
  const list_select = `SELECT 
        rm.id,
        rm.name,
        rm.color,
        COALESCE(SUM(rmp.purchase_quantity), 0) AS total_quantity,
        COALESCE(SUM(rmp.remaining_quantity), 0) AS total_remaining,
        MAX(rmp.purchased_at) AS last_purchase,
        lp.quantity_units AS last_purchase_quantity_units,
        CONCAT(u.firstname, ' ', u.lastname) AS last_update_by
    FROM raw_materials rm
    LEFT JOIN raw_material_purchases rmp 
        ON rm.id = rmp.raw_material_id
    LEFT JOIN latest_purchases lp 
        ON rm.id = lp.raw_material_id AND lp.rn = 1
    LEFT JOIN users u 
        ON u.id = lp.updated_by
    GROUP BY 
        rm.id, rm.name, rm.color, lp.quantity_units, u.firstname, u.lastname
    ${having}`;
  const rows = await db.query(
    `${latest}
    ${list_select}
    ${orderBy} ${subset}`,
    params
  );
  const total = await db.query(
    `${latest}
    SELECT count(*) as count FROM (${list_select}) AS filtered_list`,
    params
  );
  const total_records = total[0].count;
  /*
  const babies_quantity = await db.query(
    `select sum(quantity) as quantity from babies;`
  );
  const total_babies = babies_quantity[0]['quantity'];
  */
  const total_pages = Math.ceil(total_records / perPage);
  const data = helper.emptyOrRows(rows);
  const meta = {page, total_records, total_pages};

  return {
    data,
    meta
  }
}

async function getNames(for_customer_id){

  //get all material names in the system
  let query = `
    select distinct id, name, color, allow_shortening_babies_in_pairs, is_usable_for_h_material, 1 as has_banks_for_current_customer from raw_materials
    order by name, color;`;

  //or get just ones which are in bank(s) of a specific customer
  if(for_customer_id && for_customer_id > 0){
    query = `
      SELECT 
          rm.id, name, color, allow_shortening_babies_in_pairs, is_usable_for_h_material,
          EXISTS (
              SELECT 1
              FROM raw_material_purchases rmp
              JOIN customer_banks cb ON cb.raw_material_purchase_id = rmp.id
              WHERE rmp.raw_material_id = rm.id
                AND cb.customer_id = ${for_customer_id}
          ) AS has_banks_for_current_customer
      FROM
          raw_materials rm
      order by name, color;`;
  }

  const result = await db.query(query);
    /*
    union
    select hat_material as name from hats union
    select crown_material as name from hats   
    */
  const data = helper.emptyOrRows(result);//.map(material => material.name);
  return (data);
}

async function getColors() {
    let query = `select color from material_colors order by priority;`;
    const result = await db.query(query);
    const data = helper.emptyOrRows(result).map(item => item.color);
    return (data);
}

async function getQuantityUnitTypes() {
  const result = await helper.getEnumValues('raw_material_purchases', 'quantity_units');
  const data = helper.emptyOrRows(result).map(rec => rec.enum_values);
  return (data);
}

// Syncs the purchases of a raw material, and their customer banks, with the database:
// * purchases (and their banks) which are no longer in rawMaterial.purchases are deleted
// * banks which are no longer in rawMaterial.customer_banks are deleted
// * purchases and banks with an id > 0 are updated, ones with an id <= 0 are inserted
// Must run inside a transaction (active_connection).
async function sync_raw_material_purchases(rawMaterial, raw_material_id, currentUserId, active_connection){
  const purchases = rawMaterial.purchases ?? [];
  const banks = rawMaterial.customer_banks ?? [];
  const purchase_ids_to_keep = purchases.filter(p => p.id > 0).map(p => p.id);
  const bank_ids_to_keep = banks.filter(b => b.id > 0).map(b => b.id);

  // The material ledger: what is about to be deleted gives its material back first
  // (a deleted purchase takes its banks with it, and leaves the system)
  const doomed_purchases = helper.emptyOrRows(await db.transaction_query(
    `SELECT id FROM raw_material_purchases WHERE raw_material_id = (?)` + ((purchase_ids_to_keep.length > 0)? ` AND id NOT IN (?)` : ``),
    (purchase_ids_to_keep.length > 0)? [raw_material_id, purchase_ids_to_keep] : [raw_material_id],
    active_connection
  )).map(p => p.id);
  // a purchase which orders took from stays
  const orders_of_doomed = new Set((await getOrdersOfPurchases(doomed_purchases)).map(order => order.order_id));
  if(orders_of_doomed.size > 0){
    throw i18n.translatable_error(409, 'server:raw.purchase_in_orders', { count: orders_of_doomed.size });
  }
  for(const doomed_purchase_id of doomed_purchases){
    await transaction_history.release_purchase(active_connection, doomed_purchase_id, currentUserId);
  }
  const doomed_banks = helper.emptyOrRows(await db.transaction_query(
    `SELECT cb.id FROM customer_banks cb
      JOIN raw_material_purchases rmp ON rmp.id = cb.raw_material_purchase_id
      WHERE rmp.raw_material_id = (?)` + ((doomed_purchases.length > 0)? ` AND rmp.id NOT IN (?)` : ``) + ((bank_ids_to_keep.length > 0)? ` AND cb.id NOT IN (?)` : ``),
    [raw_material_id].concat((doomed_purchases.length > 0)? [doomed_purchases] : [], (bank_ids_to_keep.length > 0)? [bank_ids_to_keep] : []),
    active_connection
  )).map(b => b.id);
  for(const doomed_bank_id of doomed_banks){
    await transaction_history.release_bank(active_connection, doomed_bank_id, currentUserId);
  }

  // 1. banks which are no longer in the collection
  const banks_deletion = await db.transaction_query(
    `DELETE cb FROM customer_banks cb
      JOIN raw_material_purchases rmp ON rmp.id = cb.raw_material_purchase_id
      WHERE rmp.raw_material_id = (?)` + ((bank_ids_to_keep.length > 0)? ` AND cb.id NOT IN (?)` : ``),
    (bank_ids_to_keep.length > 0)? [raw_material_id, bank_ids_to_keep] : [raw_material_id],
    active_connection
  );

  // 2. purchases which are no longer in the collection (their remaining banks go with them)
  const orphan_banks_deletion = await db.transaction_query(
    `DELETE cb FROM customer_banks cb
      JOIN raw_material_purchases rmp ON rmp.id = cb.raw_material_purchase_id
      WHERE rmp.raw_material_id = (?)` + ((purchase_ids_to_keep.length > 0)? ` AND rmp.id NOT IN (?)` : ``),
    (purchase_ids_to_keep.length > 0)? [raw_material_id, purchase_ids_to_keep] : [raw_material_id],
    active_connection
  );
  const purchases_deletion = await db.transaction_query(
    `DELETE FROM raw_material_purchases WHERE raw_material_id = (?)` + ((purchase_ids_to_keep.length > 0)? ` AND id NOT IN (?)` : ``),
    (purchase_ids_to_keep.length > 0)? [raw_material_id, purchase_ids_to_keep] : [raw_material_id],
    active_connection
  );

  // 3. add/update the purchases, each followed by its banks
  let purchases_saved = 0;
  let banks_saved = 0;
  let customers_created = 0;
  for(const purchase of purchases){
    const is_new_purchase = purchase.id <= 0;
    const purchase_before = await transaction_history.snapshot_purchase(active_connection, purchase.id);
    const purchase_result = await db.transaction_query(
      `INSERT INTO raw_material_purchases
        (id, raw_material_id, purchased_at, purchase_quantity, remaining_quantity, quantity_units,
         units_per_kg, vendor_name, origin_country, price, currency, notes, updated_by)
      VALUES
        ((?), (?), (?), (?), (?), (?), (?), (?), (?), (?), (?), (?), (?))
      as new_purchase
      ON DUPLICATE KEY UPDATE
        raw_material_id = new_purchase.raw_material_id,
        purchased_at = new_purchase.purchased_at,
        purchase_quantity = new_purchase.purchase_quantity,
        remaining_quantity = new_purchase.remaining_quantity,
        quantity_units = new_purchase.quantity_units,
        units_per_kg = new_purchase.units_per_kg,
        vendor_name = new_purchase.vendor_name,
        origin_country = new_purchase.origin_country,
        price = new_purchase.price,
        currency = new_purchase.currency,
        notes = new_purchase.notes,
        updated_by = new_purchase.updated_by`,
      [
        (is_new_purchase)? null : purchase.id,  // null: the database assigns a new id
        raw_material_id,
        helper.formatDate(purchase.purchased_at),
        purchase.purchase_quantity,
        purchase.remaining_quantity,
        purchase.quantity_units,
        purchase.units_per_kg || null,
        purchase.vendor_name || null,
        purchase.origin_country || null,  // foreign keys: an empty string would be rejected
        purchase.price || null,
        purchase.currency || null,
        purchase.notes || null,
        currentUserId
      ],
      active_connection
    );
    purchases_saved++;
    const purchase_db_id = (is_new_purchase)? purchase_result.insertId : purchase.id;
    await transaction_history.track_purchase(
      active_connection, purchase_before, purchase_db_id,
      { quantity: purchase.purchase_quantity, remaining: purchase.remaining_quantity }, currentUserId);

    // banks are linked to the purchase by the id it had on the client (negative/0 for a new purchase)
    const purchase_banks = banks.filter(b => b.raw_material_purchase_id == purchase.id);
    for(const bank of purchase_banks){
      let customer_id = bank.customer_id;
      if(!customer_id || customer_id <= 0){
        // a customer that doesn't exist yet, entered by name
        const new_customer = await db.transaction_query(
          `INSERT INTO customers (name) VALUES ((?))`,
          [bank.name],
          active_connection
        );
        customer_id = new_customer.insertId;
        customers_created += new_customer.affectedRows;
      }
      const bank_before = await transaction_history.snapshot_bank(active_connection, bank.id);
      const bank_result = await db.transaction_query(
        `INSERT INTO customer_banks
          (id, customer_id, raw_material_purchase_id, quantity, remaining_quantity, quantity_units, quantity_in_kg)
        VALUES
          ((?), (?), (?), (?), (?), (?), (?))
        as new_customer_bank
        ON DUPLICATE KEY UPDATE
          customer_id = new_customer_bank.customer_id,
          raw_material_purchase_id = new_customer_bank.raw_material_purchase_id,
          quantity = new_customer_bank.quantity,
          remaining_quantity = new_customer_bank.remaining_quantity,
          quantity_units = new_customer_bank.quantity_units,
          quantity_in_kg = new_customer_bank.quantity_in_kg`,
        [
          (bank.id > 0)? bank.id : null,
          customer_id,
          purchase_db_id,
          bank.quantity,
          bank.remaining_quantity,
          bank.quantity_units || 'units',
          bank.quantity_in_kg || 0
        ],
        active_connection
      );
      await transaction_history.track_bank(
        active_connection, bank_before, (bank.id > 0)? bank.id : bank_result.insertId,
        { purchase_id: purchase_db_id, quantity: bank.quantity, remaining: bank.remaining_quantity }, currentUserId);
      banks_saved++;
    }
  }

  const deleted_purchases = purchases_deletion.affectedRows;
  const deleted_banks = banks_deletion.affectedRows + orphan_banks_deletion.affectedRows;
  const parts = [i18n.tr('server:raw.purchases_saved', { count: purchases_saved }), i18n.tr('server:raw.banks_saved', { count: banks_saved })];
  if(deleted_purchases > 0) parts.push(i18n.tr('server:raw.purchases_removed', { count: deleted_purchases }));
  if(deleted_banks > 0) parts.push(i18n.tr('server:raw.banks_removed', { count: deleted_banks }));
  if(customers_created > 0) parts.push(i18n.tr('server:raw.customers_created', { count: customers_created }));
  return { message: ', ' + i18n.tr('server:raw.details', { parts }) };
}

// a material name as it is stored and compared: without spaces around it, and with single spaces inside it
function clean_name(name){
  return String(name ?? '').trim().replace(/\s+/g, ' ');
}

//create or update
async function save_material(rawMaterial, currentUserId, active_connection=null){
  //check if there is an active connection called from another function, or this call is a standalone
  let self_executing = false;
  if(!active_connection) {
    active_connection = await db.trasnaction_start();
    self_executing = true;
  }
  try {
    // names which differ only by spaces (or case) are the same material
    rawMaterial.name = clean_name(rawMaterial.name);
    rawMaterial.color = (rawMaterial.color == null)? rawMaterial.color : String(rawMaterial.color).trim();
    // only a new material, or a changed name or color, has to be unique: saving other changes (purchases, banks)
    // of a material must not fail because of another material that already looked the same
    const stored = (rawMaterial.id > 0)? helper.emptyOrSingle(await db.query(`select name, color from raw_materials where id=(?)`, [rawMaterial.id])) : null;
    const identity_changed = !stored || !stored.name || stored.color != rawMaterial.color || clean_name(stored.name) != rawMaterial.name;
    if(identity_changed){
      const materials_of_the_color = helper.emptyOrRows(await db.query(
        `select id, name from raw_materials where color=(?)`, 
        [rawMaterial.color]));
      if(materials_of_the_color.some(m => m.id != rawMaterial.id && 
         clean_name(m.name).toUpperCase() == rawMaterial.name.toUpperCase())){
        throw i18n.fail('server:raw.exists', { name: rawMaterial.name, color: rawMaterial.color });
      }
    }

    const isNew = rawMaterial.id <= 0;

    const result = await db.transaction_query(
      `INSERT INTO raw_materials 

        (id, name,  color,  
        is_usable_for_h_material, allow_shortening_babies_in_pairs, thick_outline_in_print,
        created_at, updated_at, created_by,  updated_by)
      VALUES 
      ((?), (?), (?), (?), (?), (?), (?), (?), (?), (?))
      as new_raw_materials
      ON DUPLICATE KEY UPDATE
        name = new_raw_materials.name,
        color = new_raw_materials.color,  
        is_usable_for_h_material = new_raw_materials.is_usable_for_h_material,
        allow_shortening_babies_in_pairs = new_raw_materials.allow_shortening_babies_in_pairs,
        thick_outline_in_print = new_raw_materials.thick_outline_in_print,
        created_at = new_raw_materials.created_at,  
        updated_at = new_raw_materials.updated_at,
        created_by = new_raw_materials.created_by,
        updated_by = new_raw_materials.updated_by`,
      [
        rawMaterial.id, 
        rawMaterial.name, 
        rawMaterial.color,
        rawMaterial.is_usable_for_h_material,
        rawMaterial.allow_shortening_babies_in_pairs,
        rawMaterial.thick_outline_in_print ? 1 : 0,
        (isNew)? helper.nowDateStr(): helper.formatDate(rawMaterial.created_at), 
        helper.nowDateStr(), 
        rawMaterial.created_by, 
        currentUserId
      ],
      active_connection
  );

  let raw_material_recordid = (isNew)? result.insertId : rawMaterial.id;

    let message = '';
    //console.log("New material ID: " + result.insertId + " ("+ rawMaterial.name +")");
    
    if (result.affectedRows) {
      message = i18n.tr(isNew ? 'server:raw.created' : 'server:raw.updated', { name: rawMaterial.name });
    }

    // purchases and their customer banks (replaces customers.sync_banks_for_raw_material, which still
    // used the old customer_banks.raw_material_id column)
    if(rawMaterial.purchases){
      const sync_result = await sync_raw_material_purchases(rawMaterial, raw_material_recordid, currentUserId, active_connection);
      message += sync_result.message;
    }
    if(self_executing) {
      await db.transaction_commit(active_connection);
    }
    const material = await getSingle(raw_material_recordid);
    
    return {message, material};
  }
  catch(error){
    if(self_executing) {
      await db.transaction_rollback(active_connection);
    }
    // the unique index on name+color caught what the check above missed (two saves at the same time)
    if(error && error.code == 'ER_DUP_ENTRY' && String(error.message).includes('uq_raw_materials_name_color')){
      throw i18n.fail('server:raw.exists', { name: rawMaterial.name, color: rawMaterial.color });
    }
    throw(error);
  }
  finally {
    if(self_executing) {
      await db.transaction_release(active_connection);
    }
  }  
}


async function remove(id, currentUserId=null, active_connection=null){
  //check if there is an active connection called from another function, or this call is a standalone
  let self_executing = false;
  if(!active_connection) {
    active_connection = await db.trasnaction_start();
    self_executing = true;
  }
  try {
    // the ledger keeps its records; the material of the purchases (and their banks) leaves the system.
    // The banks are deleted with their purchases, which are deleted with the raw material (cascade)
    const purchases = helper.emptyOrRows(await db.transaction_query(`SELECT id FROM raw_material_purchases WHERE raw_material_id=(?)`, [id], active_connection));
    // An order which took from one of the purchases, or is made of the material (a tentative order took nothing yet),
    // would be deleted with it (cascade), so such a material stays
    const named_in = helper.emptyOrRows(await db.transaction_query(
      `SELECT o.id order_id FROM customer_hats ch JOIN orders o ON o.customer_hat_id = ch.id
        WHERE (?) IN (ch.hat_material_id, ch.crown_material_id, ch.tails_material_id_r, ch.tails_material_id_l)`, [id], active_connection));
    const taken_by = await getOrdersOfPurchases(purchases.map(purchase => purchase.id));
    const order_ids = new Set([...named_in, ...taken_by].map(order => order.order_id));
    if(order_ids.size > 0){
      throw i18n.translatable_error(409, 'server:raw.in_orders', { count: order_ids.size });
    }
    for(const purchase of purchases){
      await transaction_history.release_purchase(active_connection, purchase.id, currentUserId);
    }
    const result2 = await db.transaction_query(`DELETE FROM raw_materials WHERE id=${id}`, [], active_connection);
  
    let message = '';
  
    if (result2.affectedRows) {
      message = i18n.tr('server:raw.deleted');
    }
    if(self_executing) {
      await db.transaction_commit(active_connection);
    }    
    return {message};
  }
  catch(error){
    if(self_executing) {
      await db.transaction_rollback(active_connection);
    }
    throw(error);
  }
  finally {
    if(self_executing) {
      await db.transaction_release(active_connection);
    }
  }   
}

module.exports = {
    getSingle,
    getOrdersOfPurchase,
    getMultiple,
    save_material,
    sync_raw_material_purchases,
    remove,
    getNames,
    getColors,
    getQuantityUnitTypes
}