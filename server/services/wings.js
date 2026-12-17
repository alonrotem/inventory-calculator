const i18n = require('./i18n');
const db = require('./db');
const helper = require('../helper');
const config = require('../config');
const { raw } = require('mysql2');
const { logger } = require('../logger')
const { buildListQuery } = require('./list-query');
const { crown_width_cm } = require('./knife_geometry');

// The crown width of a wing is the length of the crown region of its knife (knife editor), in cm: null when there is no knife or no such region.
// It is not stored in the wing.
async function crown_width_of_knives(knife_ids){
  const ids = [...new Set((knife_ids || []).map(Number).filter(id => id > 0))];
  if(ids.length == 0){
    return {};
  }
  const rows = helper.emptyOrRows(await db.query(`select id, data from knives where id in (?)`, [ids]));
  return Object.fromEntries(rows.map(knife => [knife.id, crown_width_cm(knife.data)]));
}

async function getSingle(id){
    const rows = await db.query(
      `select id, name, knife, knife_id, split_l1, top_tilt, top_opening, crown_tilt, left_tilt, right_tilt, allow_shortening_babies_in_pairs from wings where id=${id}` //width 5 - 11
    );
    const wing = helper.emptyOrSingle(rows);
    if(!helper.isEmptyObj(wing)) {
        wing.crown_width = (await crown_width_of_knives([wing.knife_id]))[wing.knife_id] ?? null;
        const wing_babies = await db.query(
          `
select  wb.id, wb.parent_wing_id, wb.position, wb.length from (
select id, parent_wing_id, position, length, REGEXP_SUBSTR(position, '^[^\\d]+') pos_name, CAST(REGEXP_SUBSTR(position, '\\d+') as unsigned) pos_num 
from wings_babies
              where parent_wing_id=${id}
              order by pos_name, pos_num) wb;          
          `
          /*
            `select id, parent_wing_id, position, length from wings_babies 
              where parent_wing_id=${id}
              order by position;`
          */
          );
        const babies = helper.emptyOrRows(wing_babies);
        wing.babies = babies;

        wing.customers = helper.emptyOrRows(await db.query(
          `select c.id, c.name, c.is_demo_customer from customers c inner join wings_customers wc on c.id=wc.customer_id where wc.wing_id=(?)`, [id]
        ));
    }
    return wing;
}

async function getSingleWingByName(name){
  const rows = await db.query(
    `select id, name, knife, knife_id, split_l1, top_tilt, top_opening, crown_tilt, left_tilt, right_tilt, allow_shortening_babies_in_pairs from wings where name=(?)`, [name]
  );
  const data = helper.emptyOrSingle(rows);
  //console.log(helper.isEmptyObj(data));
  if(!helper.isEmptyObj(data)) {
      data.crown_width = (await crown_width_of_knives([data.knife_id]))[data.knife_id] ?? null;
      const wing_babies = await db.query(
          `select id, parent_wing_id, position, length from wings_babies 
            where parent_wing_id=${data['id']}
            order by position;`
        );
      const babies = helper.emptyOrRows(wing_babies);
      data.babies = babies;
  }
  return data;
}

// the columns of the list that can be sorted and filtered (the list is grouped, so it is filtered with HAVING)
const LIST_COLUMNS = {
  name: { sql: 'w.name', type: 'text' },
  customer_name: { sql: 'customer_name', type: 'text' },
  customer_code: { sql: 'customer_code', type: 'text' },
  knife: { sql: 'knife_name', type: 'text' },
  knife_width: { sql: 'knife_width', type: 'number' },
  Left: { sql: '`Left`', type: 'number' },
  Right: { sql: '`Right`', type: 'number' },
  Top: { sql: '`top_length`', type: 'number' },     // the length of the top baby
  Crown: { sql: '`Crown`', type: 'number' }
};

// `list` (optional): { sort_column, sort_direction, filter_column, filter_expression }, see list-query.js
async function getMultiple(page = 1, perPage, customer_id, customer_wings_only=false, list = {}) {
  let subset =  '';
  if(page && perPage && page > 0 && perPage > 0)
  {
    const offset = helper.getOffset(page, perPage);
    subset = `LIMIT ${offset},${perPage}`
  }
  let customer_filter = '';
  if(customer_id && customer_id > 0) {
    if(customer_wings_only){
      customer_filter = `and (wc.customer_id=${customer_id}) `;
    }
    else {
      customer_filter = `and (wc.customer_id is null or wc.customer_id=${customer_id}) `;
    }
    customer_filter += `and (w.knife_id in (select knife from customer_knives where customer_id=${customer_id})) `;
  }
  else if(customer_wings_only) {
    // all wings, but only the ones assigned to some customer
    customer_filter = `and (wc.customer_id is not null) `;
  }

  const { where: having, params, orderBy } = buildListQuery(list, LIST_COLUMNS, 'w.name', 'HAVING');
  const wings_select = `SELECT
        w.id, w.name,
        EXISTS (SELECT 1 FROM wings_customers wc2 WHERE wc2.wing_id = w.id) AS is_customer_wing,
        w.knife_id, k.name AS knife_name, k.width_cm AS knife_width,
        w.split_l1,
        GROUP_CONCAT(DISTINCT c.id) AS customer_id,
        GROUP_CONCAT(DISTINCT c.name ORDER BY c.name SEPARATOR ', ') AS customer_name,
        GROUP_CONCAT(DISTINCT c.customer_code ORDER BY c.customer_code SEPARATOR ', ') AS customer_code,
        (SELECT COUNT(*) FROM wings_babies wb
            WHERE wb.parent_wing_id = w.id AND wb.position LIKE 'L%') AS 'Left',
        (SELECT COUNT(*) FROM wings_babies wb
            WHERE wb.parent_wing_id = w.id AND wb.position LIKE 'R%') AS 'Right',
        (SELECT COUNT(*) FROM wings_babies wb
            WHERE wb.parent_wing_id = w.id AND wb.position LIKE 'T%') AS 'Top',
        (SELECT COUNT(*) FROM wings_babies wb
            WHERE wb.parent_wing_id = w.id AND wb.position LIKE 'C%') AS 'Crown',
        (SELECT MAX(wb.length) FROM wings_babies wb
            WHERE wb.parent_wing_id = w.id AND wb.position LIKE 'C%') AS crown_longest,
        (SELECT MAX(wb.length) FROM wings_babies wb
            WHERE wb.parent_wing_id = w.id AND wb.position LIKE 'T%') AS top_length,
        COALESCE(k.width_cm, 0)
          + COALESCE((SELECT MAX(wb.length) FROM wings_babies wb WHERE wb.parent_wing_id = w.id AND wb.position LIKE 'C%'), 0)
          + COALESCE((SELECT MAX(wb.length) FROM wings_babies wb WHERE wb.parent_wing_id = w.id AND wb.position = 'L1'), 0) AS net_height
    FROM wings w
    LEFT JOIN wings_customers wc ON wc.wing_id = w.id
    LEFT JOIN customers c ON c.id = wc.customer_id
    LEFT JOIN knives k ON k.id = w.knife_id
    WHERE w.id NOT IN (SELECT wing_id FROM customer_hats ch)
     ${customer_filter}
    GROUP BY w.id, w.name, w.knife_id, k.name, k.width_cm, w.split_l1
    ${having}`;
  const rows = await db.query(
    `${wings_select}
    ${orderBy} ${subset};`,
    params
  );

  const total = await db.query(
    `SELECT COUNT(*) AS count FROM (${wings_select}) AS filtered_list`,
    params
  );

  const total_records = total[0].count;
  const total_pages = Math.ceil(total_records / perPage);
  const data = helper.emptyOrRows(rows);
  const meta = {page, total_records, total_pages};

  return {
    data,
    meta
  }
}

async function getWingsForCustomer(customerId, customer_wings_only=false, list = {}) {
  return await getMultiple(undefined, 0, customerId, customer_wings_only, list);
}

//column names are shortened, to reduce traffic
async function getAllNonCustomerWingsAndBabies(wing_id_filter) {
  let wing_filter = "";
  if(wing_id_filter && wing_id_filter > 0) {
    wing_filter = `and w.id=${ wing_id_filter }`;
  }
  const rows = await db.query(
      `select w.id w_id, w.name w_n, w.split_l1 splt_l1, wb.id b_id, wb.position p, wb.length l, w.top_tilt t_tilt, w.top_opening t_open, w.crown_tilt c_tilt, w.left_tilt l_tilt, w.right_tilt r_tilt, w.knife_id k_id
        from wings w 
        inner join wings_babies wb on wb.parent_wing_id=w.id
        where
        w.id not in (select distinct wing_id from customer_hats)
        ${wing_filter}
        order by w.id, wb.position;`);
  const result = helper.emptyOrRows(rows);
  const crown_widths = await crown_width_of_knives(result.map(row => row.k_id));
  result.forEach(row => row.cr_wdt = crown_widths[row.k_id] ?? null);     // the crown width of the wing's knife
  return result;
}

async function getWingIdsAssignedToCustomer(customer_id) {
  return helper.emptyOrRows(await db.query(
    `select wing_id from wings_customers where customer_id=(?);`, [customer_id]
  )).map(rec => rec.wing_id);
}

async function save(wing, active_connection=null){
  //check if there is an active connection called from another function, or this call is a standalone
  let self_executing = false;
  if(!active_connection) {
    active_connection = await db.trasnaction_start();
    self_executing = true;
  }
  try {
    const wings_by_name = await db.query(`select * from wings where name=(?)`, [wing.name]);
    const rec = helper.emptyOrSingle(wings_by_name);
    if(rec && rec['name'] &&rec['name'].toUpperCase() == wing.name.toUpperCase() && (wing.id <= 0 || wing.id != rec['id'])){
      throw i18n.fail('server:wings.exists', { name: wing.name });
    }

    //if this is a new wing, all babies should be saved as new too (for example, duplicated for a customer)
    let isNewWing = wing.id <= 0;
    if(isNewWing && wing.babies){
      wing.babies.forEach(b => b.id = 0);
    }
    const result = await db.transaction_query(
      `INSERT INTO wings (id, name, knife, knife_id, allow_shortening_babies_in_pairs, split_l1, top_tilt, top_opening, crown_tilt, left_tilt, right_tilt)
        VALUES ((?), (?), (?), (?), (?), (?), (?), (?), (?), (?), (?)) as new_wing
        ON DUPLICATE KEY UPDATE
        name=new_wing.name, knife=new_wing.knife, knife_id=new_wing.knife_id, allow_shortening_babies_in_pairs=new_wing.allow_shortening_babies_in_pairs,
        split_l1=new_wing.split_l1, top_tilt=new_wing.top_tilt, top_opening=new_wing.top_opening, crown_tilt=new_wing.crown_tilt,
        left_tilt=new_wing.left_tilt, right_tilt=new_wing.right_tilt`,
        [ wing.id, wing.name, wing.knife, wing.knife_id || null, wing.allow_shortening_babies_in_pairs, wing.split_l1, wing.top_tilt || 0, wing.top_opening || 0,
          // the crown's right edge goes up or down by up to 20 degrees
          Math.max(-20, Math.min(20, Number(wing.crown_tilt) || 0)),
          // the lefts and the rights lean by up to 20 degrees too
          Math.max(-20, Math.min(20, Number(wing.left_tilt) || 0)),
          Math.max(-20, Math.min(20, Number(wing.right_tilt) || 0)) ],
        active_connection
    );

    let message = '';
    //console.log("New wing ID: " + result.insertId + " ("+ wing.name +")");

    if (result.affectedRows) {
      message = i18n.tr('server:wings.saved', { name: wing.name });
    }
    let wing_id = (wing.id)? wing.id : result.insertId;
    
    if(wing.babies)
    {
      await sync_babies_for_wing(wing.babies, wing_id, active_connection);
    }

    await db.transaction_query(`DELETE FROM wings_customers WHERE wing_id=${wing_id}`, [], active_connection );
    if(wing.customers && wing.customers.length > 0) {
      let customers_arr = wing.customers.map(c => [wing_id, c.id]).flat(1);
      let placeholder = Array(wing.customers.length).fill("(" + Array(2).fill("?").join(",") + ")").join(",");
      await db.transaction_query(
        `INSERT INTO wings_customers (wing_id, customer_id) VALUES ${placeholder}`,
        customers_arr,
        active_connection
      );
    }

    //console.log({ message: message, wing_id: wing_id });
    if(self_executing) {
      await db.transaction_commit(active_connection);
    }
    return {message, wing_id};
  }
  catch(error){
    if(self_executing) {
      await db.transaction_rollback(active_connection);
    }
      logger.error(error);
      throw(error);
  }
  finally {
    if(self_executing) {
      await db.transaction_release(active_connection);
    }
  }  
}
/*
async function getWingBabyPositions(){
  const result = await db.query(`select id, name from wing_positions;`);
  const data = helper.emptyOrRows(result);
  return data;
}*/

async function getWingNames(customer_id){
  
  if(customer_id && customer_id > 0) {
    customer_filter = `where ch.customer_id=${customer_id}`;
  }
  else {
    customer_filter = `where ch.customer_id is null`;
  }

  const result = await db.query(
    `select distinct w.name 
      from wings w left join customer_hats ch on w.id=ch.wing_id 
    ${customer_filter} 
    order by w.name;`);
  const data = helper.emptyOrRows(result).map(wing => wing.name);
  return (data);
}
/*
async function update(id, wing){
    const result = await db.query(
      `UPDATE wings SET name=(?), width=(?) WHERE id=${id}`, [ wing.name, wing.width ]
    );
    //console.log("Updated wing ID: " + id + " ("+ wing.name +")");
    let message = i18n.tr('server:wings.update_failed');
  
    if (result.affectedRows) {
      message = i18n.tr('server:wings.updated', { name: wing.name });
    }
    if(wing.babies)
    {
      await sync_babies_for_wing(wing.babies, id);
    }
    return {message};
}*/

async function sync_babies_for_wing(babies, wing_id, active_connection=null) {
  //check if there is an active connection called from another function, or this call is a standalone
  let self_executing = false;
  if(!active_connection) {
    active_connection = await db.trasnaction_start();
    self_executing = true;
  }
  try {
    let message = "";
    const deletion_result = await db.transaction_query(`DELETE FROM wings_babies WHERE parent_wing_id=${ wing_id }`,
      [],
      active_connection
    );
    //console.log("====================");
    //console.dir(babies_arr);
    //console.log("====================");
    if(babies.length > 0){
      let babies_arr = babies.map(baby => 
        [
          baby.id,
          wing_id,
          baby.position,
          baby.length
        ]
      ).flat(1);
      let placeholder = Array(babies.length).fill("(" + Array(babies_arr.length / babies.length).fill("?").join(",") + ")").join(",");

      const update_result = await db.transaction_query(
        `INSERT INTO wings_babies 
        (id, parent_wing_id, position, length) 
        VALUES 
        ${placeholder} as new_wings_babies
        ON DUPLICATE KEY UPDATE
        parent_wing_id=new_wings_babies.parent_wing_id, position=new_wings_babies.position, length=new_wings_babies.length`,
        babies_arr,
        active_connection
      );
      message +=  update_result.affectedRows + " wing babies added/updated";
    }
    else
    {
      message += ", no wing babies to add/update";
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

async function remove(id, active_connection=null){
  //check if there is an active connection called from another function, or this call is a standalone
  let self_executing = false;
  if(!active_connection) {
    active_connection = await db.trasnaction_start();
    self_executing = true;
  }
  try {
        
    const result = await db.transaction_query(
      `DELETE FROM wings WHERE id=${id}`,
      [],
      active_connection
    );
  
    let message = '';
  
    if (result.affectedRows) {
      message = i18n.tr('server:wings.deleted');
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

// The wings of orders (each order has a wing of its own, named after the wing it was made from) which no hat uses anymore
// are deleted: the lists show every wing which a hat does not use. A wing which a hat still uses stays.
async function remove_unused(wing_ids, active_connection){
  const ids = [...new Set((wing_ids || []).map(Number).filter(id => id > 0))];
  if(ids.length == 0){
    return 0;
  }
  const result = await db.transaction_query(
    `DELETE FROM wings WHERE id IN (?) AND NOT EXISTS (SELECT 1 FROM customer_hats ch WHERE ch.wing_id = wings.id)`,
    [ids], active_connection);
  return result.affectedRows;
}

module.exports = {
  save,
  remove_unused,
  getSingle,
  getSingleWingByName,
  getMultiple,
  //update,
  remove,
  getWingsForCustomer,
  getWingNames,
  getAllNonCustomerWingsAndBabies,
  getWingIdsAssignedToCustomer
}