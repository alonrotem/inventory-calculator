const i18n = require('./i18n');
const db = require('./db');
const helper = require('../helper');
const transaction_history = require('./transaction_history');
const users = require('./users');
const wings = require('./wings');
const { raw } = require('mysql2');
const { logger } = require('../logger');
const { buildListQuery } = require('./list-query');

async function getSingle(id, currentUserId, active_connection = null){

  if(!await canUserAccessThisCustomer(id, currentUserId, "R", active_connection)){
    throw i18n.translatable_error(403, 'server:customers.no_view');
  }

  const can_user_access_advanced_customer_fields = await canUserAccessAdvancedCustomerFeatures(currentUserId, "R");
  const advanced_fields = 
    (can_user_access_advanced_customer_fields)? 
      ', c.allow_calculation_advisor': 
      '';

  const rows = await db.query(
    `select 
      c.id, c.name, c.business_name, c.email, c.phone, c.tax_id, c.notes, c.customer_code, c.order_seq_number,
        ${ADDRESS_FIELDS.map(field => 'c.' + field).join(', ')},
        c.created_at, c.updated_at, c.created_by, c.updated_by, c.is_demo_customer,
        c.default_mayler_width, default_num_of_wings_per_hat, is_disabled, c.disabled_customer_message, c.expecting_customer_info_from_user
        ${advanced_fields}
     from customers c where c.id=(?);`, [id]);
  
  
  const customer = helper.emptyOrSingle(rows);
  if(!can_user_access_advanced_customer_fields && customer.is_disabled){
    throw i18n.translatable_error(403, 'server:customers.no_access');  
  }

  if(!helper.isEmptyObj(customer)) {
    const customer_banks_recs =  await db.query(
      `select 
          rm.name raw_material_name, rm.color raw_material_color,
          rmp.quantity_units raw_material_quantity_units, 
          rm.allow_shortening_babies_in_pairs allow_shortening_babies_in_pairs,
          rm. is_usable_for_h_material is_material_usable_for_h_material,      
          cb.id, cb.customer_id, 
          cb.raw_material_purchase_id,
          rmp.raw_material_id, cb.quantity, cb.remaining_quantity 
          
      from customer_banks cb
            left join raw_material_purchases rmp on cb.raw_material_purchase_id = rmp.id
            left join raw_materials rm on rmp.raw_material_id  = rm.id
            where cb.customer_id=(?);`, [id]);
    const customer_banks = helper.emptyOrRows(customer_banks_recs);
    customer.banks = customer_banks;

    const customer_banks_allocations_recs =  await db.query(
      `select 
        cbb.id, cbb.customer_bank_id, cbb.quantity, cbb.remaining_quantity, cbb.allocation_type, cbb.tails_quantity, cbb.tails_in_orders
      from customer_banks_allocations cbb 
      where cbb.customer_bank_id in (select cb.id from customer_banks cb where cb.customer_id=(?));`, [id]);
    const customer_banks_allocations = helper.emptyOrRows(customer_banks_allocations_recs);
    customer.banks_baby_allocations = customer_banks_allocations;

    customer.babies =  helper.emptyOrRows(await db.query(
      `select 
        b.id, b.allocation_id, b.length, b.quantity, quantity_in_pending_orders
      from allocation_babies b 
      where b.allocation_id in (select cbb.id
      from customer_banks_allocations cbb 
      where cbb.customer_bank_id in (select cb.id from customer_banks cb where cb.customer_id=(?)));`,[id]));

    customer.knives = helper.emptyOrRows(await db.query(
      `select 
        k.id, 
        CONCAT(k.name, ' - ', k.width_cm) name 
      from 
        customers c
        inner join customer_knives ck on c.id = ck.customer_id
        inner join knives k on k.id=ck.knife 
      where c.id=(?);`, [id]))
      .map(k => { return { id: k.id, name: k.name } });

    await hide_customer_fields(customer, currentUserId);
  }
  return customer;
}

// Does the user have the permission (R, C, U or D) in the area, by any of their roles?
async function userHasAreaPermission(userId, area, permission){
  if(!userId){
    return false;
  }
  const rows = helper.emptyOrRows(await db.query(
    `select rp.permissions
      from users u
      inner join user_roles ur on u.id=ur.user_id
      inner join role_permissions rp on rp.role_id=ur.role_id
      where u.id=(?) and rp.area=(?)`,
    [userId, area]));
  return rows.some(r => (r["permissions"] ?? '').indexOf(permission) >= 0);
}

// the address columns of customers, users and account requests, and their sizes. country is a code from the countries table
const ADDRESS_FIELD_SIZES = { address: 255, city: 100, state: 100, postal_code: 20, country: 2 };
const ADDRESS_FIELDS = Object.keys(ADDRESS_FIELD_SIZES);

// an address field as it is stored: trimmed, and NULL when empty
function address_value(field, value){
  return String(value ?? '').trim().slice(0, ADDRESS_FIELD_SIZES[field]) || null;
}

// The details of a customer (name, business name, tax id, email, phone, address, notes) and its code are seen only by users with R on
// customer_details and customer_code. For the others they are empty. (Calls with no user are internal ones, and see everything.)
async function hide_customer_fields(customer, userId){
  if(!userId || helper.isEmptyObj(customer)){
    return customer;
  }
  if(!await userHasAreaPermission(userId, 'customer_details', 'R')){
    customer.name = '';
    customer.business_name = null;
    customer.email = null;
    customer.phone = null;
    customer.tax_id = null;
    customer.notes = null;
    ADDRESS_FIELDS.forEach(field => customer[field] = null);
  }
  if(!await userHasAreaPermission(userId, 'customer_code', 'R')){
    customer.customer_code = null;
  }
  return customer;
}

// the details a customer's user can be asked to fill in
const CUSTOMER_INFO_FIELDS = ['name', 'business_name', 'tax_id', 'email', 'phone', ...ADDRESS_FIELDS];

// the customer whose details the user is asked to fill in, or null
async function get_pending_info(userId){
  const customer = helper.emptyOrSingle(await db.query(
    `select c.id, c.name, c.business_name, c.tax_id, c.email, c.phone, ${ADDRESS_FIELDS.map(field => 'c.' + field).join(', ')}
      from customers c inner join user_customers uc on uc.customer_id = c.id
      where uc.user_id=(?) and c.expecting_customer_info_from_user=1 and c.is_disabled=0
      order by c.id limit 1`, [userId]));
  return helper.isEmptyObj(customer) ? null : customer;
}

// Saves the details a customer is expecting. This is the one way a user without U on customer_details changes them:
// only these fields, only of a customer they are linked to, and only while it is expecting them.
// Those who may edit the details of the customer anyway (e.g. an admin, from the customer's page) need no link to it.
async function save_pending_info(customerId, info, userId){
  const values = CUSTOMER_INFO_FIELDS.map(field => ADDRESS_FIELDS.includes(field) ?
    address_value(field, info?.[field]) : String(info?.[field] ?? '').trim().slice(0, 255));
  if(!values[0]){   // the name
    throw i18n.translatable_error(400, 'server:customers.no_save');
  }
  const can_edit = await userHasAreaPermission(userId, 'customer_details', 'U') && await canUserAccessThisCustomer(customerId, userId, 'U');
  const own_customer_only = can_edit ? '' : 'inner join user_customers uc on uc.customer_id = c.id and uc.user_id=(?)';
  const result = await db.query(
    `update customers c ${own_customer_only}
      set ${CUSTOMER_INFO_FIELDS.map(field => `c.${field}=(?)`).join(', ')},
        c.expecting_customer_info_from_user=0, c.updated_by=(?)
      where c.id=(?) and c.expecting_customer_info_from_user=1 and c.is_disabled=0`,
    [...(can_edit ? [] : [userId]), ...values, userId, customerId]);
  if(!result.affectedRows){
    throw i18n.translatable_error(403, 'server:customers.no_save');
  }
  return { message: i18n.tr('server:customers.saved') };
}

//get the demo customer for the user (if the user is a demo customer). If there isn't one, it will be created and returned
async function getDemoCustomerForUserId(user_id, active_connection=null){
  //check if there is an active connection called from another function, or this call is a standalone
  let self_executing = false;
  if(!active_connection) {
    // logger.info("transaction start 2");
    active_connection = await db.trasnaction_start();
    self_executing = true;
  }

  try {
    const user = await users.getSingle(user_id);
    
    if(!user || helper.isEmptyObj(user)){
      throw i18n.fail('server:customers.user_not_found', { id: user_id });
    }

    if(!user.is_demo_customer){
      throw i18n.fail('server:customers.not_demo', { id: user_id });
    }

    let demo_customer_rec = helper.emptyOrSingle(await db.query(
      `select uc.customer_id 
        from 
          user_customers uc 
          inner join customers c on uc.customer_id = c.id
        where uc.user_id=(?) and c.is_demo_customer=1 and c.is_disabled=0
        limit 1`, 
      [user_id]));
    if(!demo_customer_rec || helper.isEmptyObj(demo_customer_rec)){
      //create a new demo customer for this user
      const new_customer = await save({
          id: 0,  name: `${user.firstname} ${user.lastname}`,
          business_name: 'Demo customer', email: user.email, phone: user.phone,  
          tax_id: '', customer_code: 'DEMO', created_by: user_id, updated_by: user_id,
          order_seq_number: 0, allow_calculation_advisor: true,
          banks: [], banks_baby_allocations: [], babies: [], is_demo_customer: true
      }, user_id, active_connection);

      await db.transaction_query(
        `insert into user_customers (user_id, customer_id) values (?, ?);`, 
        [user_id, new_customer.customer.id], 
        active_connection); 

      if(self_executing)
        db.transaction_commit(active_connection);

      return new_customer["customer"];
    }
    else {
      //return a customer by this id
      return await getSingle(demo_customer_rec.customer_id);
    }
  }
  catch(error){
    db.transaction_rollback(active_connection);
    throw(error);
  }
  finally {
    if(self_executing){
      db.transaction_release(active_connection);
    }
  }      
}

// the columns of the list that can be sorted and filtered: the aliases of the select (the list is grouped, so it is filtered with HAVING)
const LIST_COLUMNS = {
  name: { sql: 'name', type: 'text' },
  business_name: { sql: 'business_name', type: 'text' },
  customer_code: { sql: 'customer_code', type: 'text' },
  bank_count: { sql: 'bank_count', type: 'number' },
  allocation_count: { sql: 'allocation_count', type: 'number' }
};

// `list` (optional): { sort_column, sort_direction, filter_column, filter_expression }, see list-query.js
async function getMultiple(page = 1, perPage=0, currentUserId, list = {}){
  //if the user is a demo customer, return only the demo customer assigned to him (there should be only one)
  const user = await users.getSingle(currentUserId);
  if(user && !helper.isEmptyObj(user) && user.is_demo_customer){
    const demo_customer = helper.emptyOrSingle(await db.query(
      `SELECT DISTINCT c.id, c.name, c.business_name, c.customer_code, c.email, c.phone, c.tax_id, c.created_at, c.updated_at, c.created_by, c.updated_by, c.is_demo_customer,
          COUNT(cb.customer_id) AS bank_count,
                  COALESCE(SUM(work_allocations.allocation_count), 0) AS allocation_count
          FROM customers c
          LEFT JOIN user_customers uc ON uc.customer_id = c.id 
          LEFT JOIN  customer_banks cb ON c.id = cb.customer_id
              LEFT JOIN 
                  (SELECT customer_bank_id,  COUNT(*) AS allocation_count FROM customer_banks_allocations
                  GROUP BY customer_bank_id) work_allocations 
              ON cb.id = work_allocations.customer_bank_id
        where uc.user_id = (?) and c.is_demo_customer and c.is_disabled=0
        group by c.id 
        limit 1`, 
      [currentUserId]));
    if(helper.isEmptyObj(demo_customer)){
      return {
        data: [],
        meta: {page: 1, total_records: 0, total_pages: 1}
      }
    }
    else {
      return {
        data: [demo_customer],
        meta: {page: 1, total_records: 1, total_pages: 1}
      };
    }
  }
  
  let subset =  '';
  if(page && perPage && page > 0 && perPage > 0)
  {
    const offset = helper.getOffset(page, perPage);
    subset = `LIMIT ${offset},${perPage}`
  }
  // the columns that the user may see are the only ones they can filter and sort by
  const can_see_details = await userHasAreaPermission(currentUserId, 'customer_details', 'R');
  const can_see_code = await userHasAreaPermission(currentUserId, 'customer_code', 'R');
  const list_columns = { ...LIST_COLUMNS };
  if(!can_see_details){
    delete list_columns.name;
    delete list_columns.business_name;
  }
  if(!can_see_code){
    delete list_columns.customer_code;
  }
  // only the customers that the current user can see, by their role(s)
  const { where: having, params: filter_params, orderBy } = buildListQuery(list, list_columns, 'c.id', 'HAVING');
  const permissions = `WITH user_permissions AS (
    select 
      rp.area,
      rp.permissions
    FROM users u
    JOIN user_roles ur ON ur.user_id = u.id
    JOIN roles r ON r.id = ur.role_id
    JOIN role_permissions rp ON rp.role_id = r.id
    WHERE u.id = (?)
  )`;
  const visible_customers = `SELECT DISTINCT c.id, c.name, c.business_name, c.customer_code, c.email, c.phone, c.tax_id, c.created_at, c.updated_at, c.created_by, c.updated_by, c.is_demo_customer,
  c.is_disabled,
  COUNT(cb.customer_id) AS bank_count,
          COALESCE(SUM(work_allocations.allocation_count), 0) AS allocation_count
  FROM customers c
  LEFT JOIN user_customers uc ON uc.customer_id = c.id AND uc.user_id = (?)
  LEFT JOIN  customer_banks cb ON c.id = cb.customer_id
      LEFT JOIN 
          (SELECT customer_bank_id,  COUNT(*) AS allocation_count FROM customer_banks_allocations
          GROUP BY customer_bank_id) work_allocations 
      ON cb.id = work_allocations.customer_bank_id

  WHERE 
    -- Must have 'R' permission on 'customers' area
    (
      -- Case 1: Has 'customers' R but NO 'customer_resources_by_customer_id' R
      -- Return all customers
      (
        NOT EXISTS (
          SELECT 1 FROM user_permissions
          WHERE area = 'customer_resources_by_customer_id'
            AND permissions LIKE '%R%'
        )
      )
      OR
      -- Case 2: Has both 'customers' R AND 'customer_resources_by_customer_id' R
      -- Return only linked customers
      (
        EXISTS (
          SELECT 1 FROM user_permissions
          WHERE area = 'customer_resources_by_customer_id'
            AND permissions LIKE '%R%'
        )
        AND uc.user_id IS NOT NULL
      )
    )
    -- Disabled customers are visible only to users with 'R' on 'customers_advanced_features'
    AND (
      c.is_disabled = 0
      OR EXISTS (
        SELECT 1 FROM user_permissions
        WHERE area = 'customers_advanced_features'
          AND permissions LIKE '%R%'
      )
    )
    GROUP BY c.id ${having}`;
  const rows = await db.query(
    `${permissions}
    ${visible_customers}
    ${orderBy} ${subset};`,
    [currentUserId, currentUserId, ...filter_params]);

  const total = await db.query(
    `${permissions}
    SELECT count(*) count FROM (${visible_customers}) AS filtered_list;`,
    [currentUserId, currentUserId, ...filter_params]
  );
  const total_records = total[0].count;

  const total_pages = Math.ceil(total_records / perPage);
  const data = helper.emptyOrRows(rows);
  // what the user does not see is not sent
  for(const row of data){
    if(!can_see_details){
      row.name = '';
      row.business_name = null;
      row.email = null;
      row.phone = null;
      row.tax_id = null;
    }
    if(!can_see_code){
      row.customer_code = null;
    }
  }
  const meta = {page, total_records, total_pages};

  return {
    data,
    meta
  }
}

async function getNames(currentUserId){
  // the names are details of the customers
  if(!await userHasAreaPermission(currentUserId, 'customer_details', 'R')){
    return [];
  }
  const result = await db.query(`
    select distinct name from customers where is_disabled=0
    order by name;`);
  const data = helper.emptyOrRows(result).map(material => material.name);
  return (data);
}

//active_connection is used in case the customer was just created and not committed yet
async function canUserAccessThisCustomer(customerId, userId, required_permission_level, active_connection=null) {
  //no user? no access
  if(!userId || userId <= 0){
    return false;
  }

  const user = helper.emptyOrSingle(await db.transaction_query(`select is_demo_customer from users where id=(?);`, [userId], active_connection));
  if(!user || helper.isEmptyObj(user)){
    return false;
  }
  else {
    //demo customers can access only their own customer (which is created for them when they log in the first time)
    if(user.is_demo_customer){
      if(customerId > 0) {
        const linked_customer_rec = helper.emptyOrSingle(await db.transaction_query(
        `select c.is_demo_customer, c.is_disabled  from customers c inner join user_customers uc on c.id = uc.customer_id
            where uc.user_id=(?) and uc.customer_id=(?);`, [userId, customerId], active_connection));
        if(helper.isEmptyObj(linked_customer_rec) || !linked_customer_rec.is_demo_customer || linked_customer_rec.is_disabled){
          return false;
        }
        else {
          return true;
        }
      }
      //user is a demo customer, but there is no customer in the system yet. then it's ok
      else {
        return true;
      }
    }
  }

  const user_customer_permissions = helper.emptyOrRows(await db.query(
    `select rp.area, rp.permissions
      from 
        users u 
        inner join user_roles ur on u.id=ur.user_id
        inner join role_permissions rp on rp.role_id=ur.role_id 
      where 
        u.id=? and rp.area in ('customers', 'customer_resources_by_customer_id', 'customers_advanced_features', 'bank_baby_management')`,
      [userId]));

    if(user_customer_permissions.length > 0){
      const permissions_for_all_customers = user_customer_permissions.find(p => p["area"] == 'customers');
      const permissions_for_assigned_customers = user_customer_permissions.find(p => p["area"] == 'customer_resources_by_customer_id');

      //create a new customer, if the user has permissions for it
      if(customerId <= 0 && permissions_for_all_customers["permissions"].indexOf("C") >= 0){
        return true;
      }

      //check if the customer is disabled
      const customer_disabled_rec = helper.emptyOrSingle(await db.transaction_query(`select is_disabled from customers where id=(?)`, [customerId], active_connection));
      //if customer exists, check if it's disabled, and the user cannot access disabled customers
      if(!helper.isEmptyObj(customer_disabled_rec)){
        if(!await canUserAccessAdvancedCustomerFeatures(userId, 'R') && customer_disabled_rec.is_disabled==1){
          return false;
        }
      }
      //no customer found
      else {
        return false;
      }

      //user has no permissions for all orders
      if(!permissions_for_all_customers || permissions_for_all_customers["permissions"].indexOf(required_permission_level) < 0) {
          const assigned_user_customers = helper.emptyOrRows(await db.transaction_query(
              `select customer_id from user_customers where user_id=(?);`, 
              [userId], active_connection));
          
          const user_has_permissions_for_specific_customer = assigned_user_customers.find(assigned_customer => assigned_customer["customer_id"] == customerId);

          //check permissions to create specific customer's orders
          if(!permissions_for_assigned_customers || 
              permissions_for_assigned_customers["permissions"].indexOf(required_permission_level) < 0 || 
              !user_has_permissions_for_specific_customer) {
              return false;
          }
      }
      return true;
    }
    else {
        return false;
    }
}

async function canUserAccessAdvancedCustomerFeatures(currentUserId, required_permission_level){
  const user = helper.emptyOrSingle(await db.query(`select is_demo_customer from users where id=(?);`, [currentUserId]));
  if(user && !helper.isEmptyObj(user) && user["is_demo_customer"]==1){
    return false;
  }

  const advanced_customer_permissions = helper.emptyOrSingle(await db.query(
  `select rp.area, rp.permissions  
      from users u inner join user_roles ur on u.id=ur.user_id
      inner join roles r on r.id=ur.role_id
      inner join role_permissions rp on rp.role_id=r.id
    where u.id=(?) and rp.area='customers_advanced_features';`, [currentUserId]));

  if(
    (!helper.isEmptyObj(advanced_customer_permissions)) && 
    (advanced_customer_permissions["permissions"].indexOf(required_permission_level) >=0))
  {
    return true;
  }
  return false;
}

async function save(customer, currentUserId, active_connection=null){

  if(!await canUserAccessThisCustomer(customer.id, currentUserId, ((customer.id)<=0)? "C": "U")){
    throw i18n.translatable_error(403, 'server:customers.no_save');    
  }

  //check if there is an active connection called from another function, or this call is a standalone
  let self_executing = false;
  if(!active_connection) {
    // logger.info("transaction start 2");
    active_connection = await db.trasnaction_start();
    self_executing = true;
  }

  try {
  const isNew = customer.id <= 0;

  // The details of an existing customer (name, business name, email, phone, tax id) and its code are changed only by users with U on
  // customer_details and customer_code. For the others, what was sent is ignored and the stored values stay.
  if(!isNew){
    const can_edit_details = await userHasAreaPermission(currentUserId, 'customer_details', 'U');
    const can_edit_code = await userHasAreaPermission(currentUserId, 'customer_code', 'U');
    if(!can_edit_details || !can_edit_code){
      const stored = helper.emptyOrSingle(await db.transaction_query(
        `select name, business_name, email, phone, tax_id, customer_code, ${ADDRESS_FIELDS.join(', ')} from customers where id=(?)`, [customer.id], active_connection));
      if(!helper.isEmptyObj(stored)){
        if(!can_edit_details){
          customer.name = stored.name;
          customer.business_name = stored.business_name;
          customer.email = stored.email;
          customer.phone = stored.phone;
          customer.tax_id = stored.tax_id;
          ADDRESS_FIELDS.forEach(field => customer[field] = stored[field]);
        }
        if(!can_edit_code){
          customer.customer_code = stored.customer_code;
        }
      }
    }
  }

  // A new customer can be created expecting its user to fill in its details. For an existing one this ends
  // when someone who may edit the details changes them (otherwise the column is left as it is).
  let expecting_info = isNew ? !!customer.expecting_customer_info_from_user : undefined;
  if(!isNew && await userHasAreaPermission(currentUserId, 'customer_details', 'U')){
    const stored = helper.emptyOrSingle(await db.transaction_query(
      `select name, business_name, email, phone, tax_id, ${ADDRESS_FIELDS.join(', ')} from customers where id=(?)`, [customer.id], active_connection));
    const as_text = value => String(value ?? '').trim();
    if(!helper.isEmptyObj(stored) && CUSTOMER_INFO_FIELDS.some(field => customer[field] !== undefined && as_text(customer[field]) !== as_text(stored[field]))){
      expecting_info = false;
    }
  }

   let columns = [
    "id", "name", "business_name", "email", "phone", "tax_id", 
    "customer_code", "created_at", "updated_at", "created_by", "updated_by", "is_demo_customer"
  ];
  let values = [
    customer.id, customer.name, customer.business_name, customer.email, customer.phone,
    customer.tax_id, customer.customer_code, (isNew)? helper.nowDateStr(): helper.formatDate(customer.created_at),
    helper.nowDateStr(), customer.created_by, customer.updated_by, customer.is_demo_customer
  ];
  
  // address fields which were not sent are left as they are
  ADDRESS_FIELDS.filter(field => customer[field] !== undefined).forEach(field => {
    columns.push(field);
    values.push(address_value(field, customer[field]));
  });

  if(expecting_info !== undefined){
    columns.push("expecting_customer_info_from_user");
    values.push(expecting_info);
  }

  if(await canUserAccessAdvancedCustomerFeatures(currentUserId, 'U') && (customer.allow_calculation_advisor != null) && (customer.allow_calculation_advisor != undefined)){
    columns.push("allow_calculation_advisor");
    values.push(customer.allow_calculation_advisor);

    columns.push("default_num_of_wings_per_hat");
    values.push(customer.default_num_of_wings_per_hat ?? null);

    columns.push("default_mayler_width");
    values.push(customer.default_mayler_width ?? null);

    columns.push("is_disabled");
    values.push(helper.var_to_bool(customer.is_disabled));

    // the message for the customer's users while it is disabled (none when it is not)
    columns.push("disabled_customer_message");
    values.push(helper.var_to_bool(customer.is_disabled) ? ((customer.disabled_customer_message ?? '').trim() || null) : null);
  }

  const result = await db.transaction_query(`
    INSERT INTO customers (${columns.join(", ")})
    VALUES 
    (${columns.map(c => "(?)").join(", ")}) 
    as new_customers
    ON DUPLICATE KEY UPDATE
    ${columns.map(c => c+"=new_customers." + c).join(", ")}`,
    values,
    active_connection);
  

    customer.id = (isNew)? result.insertId : customer.id;
    let bank_ids_info = await sync_customer_banks(customer, active_connection, currentUserId);

    await db.transaction_query(`delete from customer_knives where customer_id=(?);`, [customer.id], active_connection);
    if(customer.knives && customer.knives.length > 0){
      const knife_values = customer.knives.map(knife => [customer.id, knife.id]);
      await db.transaction_query(`insert into customer_knives (customer_id, knife) values ?`, [knife_values], active_connection);
    }

    if(self_executing) {
      await db.transaction_commit(active_connection);
    }

    let saved_customer = await getSingle(customer.id, currentUserId, active_connection);
    //if this is a part of a different transaction (e.g. assigning a new customer to a user),
    //the saved_customer will be empty. Just temporarily manually populate it.
    if(helper.isEmptyObj(saved_customer)){
      saved_customer = {
        id: customer.id,
        name: customer.name,
        business_name: customer.business_name,
        email: customer.email,
        phone: customer.phone,
        tax_id: customer.tax_id,
        customer_code: customer.customer_code,
        order_seq_number: 1,
        created_at: helper.nowDateStr(),
        updated_at: helper.nowDateStr(),
        created_by: 0,
        updated_by:0
      }
    }
    //console.dir(bank_ids_info, {depth: null});
    
    if(saved_customer.banks){
      saved_customer.banks.forEach(saved_bank => {
        let bank_id = bank_ids_info.bank_ids.find(bank_id_info => bank_id_info.post_save_id == saved_bank.id);
        //console.log("found saved bank info. before: " + bank_id.pre_save_id + " -after-> " + saved_bank.id);
        if(bank_id){
          saved_bank.pre_save_id = bank_id.pre_save_id;
        }
      });

    saved_customer.banks_baby_allocations.forEach(saved_allocation => {
      let alloc_id = bank_ids_info.allocation_ids.find(allocation_id_info => allocation_id_info.post_save_id == saved_allocation.id);
      //console.log("found saved allocation info. before: " + alloc_id.pre_save_id + " -after-> " + saved_allocation.id);
      if(alloc_id){
        saved_allocation.pre_save_id = alloc_id.pre_save_id;
      }
    });
  }

    return { 
      message: i18n.tr('server:customers.saved'),
      customer: saved_customer
    };
  }
  catch(error){
    db.transaction_rollback(active_connection);
    throw(error);
  }
  finally {
    if(self_executing){
      db.transaction_release(active_connection);
    }
  }      
}

//makes sure to delete all the banks, allocations and babies
//by where_rule (customer id, bank ides etc)
async function delete_all_customer_banks(where_rule, force=false, active_connection=null, user_id=null){
  //check if there is an active connection called from another function, or this call is a standalone
  let self_executing = false;
  if(!active_connection) {
    // logger.info("transaction start 2");
    active_connection = await db.trasnaction_start();
    self_executing = true;
  }

  try {
    if(!where_rule && !force){ 
      //console.log("Cannot delete all customer banks without a rule.");
      //console.log("Set force=true to force delete them all");
      return;
    }
  
    // the material ledger: the banks (and their allocations) give their material back before they are deleted
    await transaction_history.release_banks_where(active_connection, where_rule, user_id);

    const delete1 = await db.transaction_query(
      `delete from allocation_babies
      where allocation_id in 
      (select id from customer_banks_allocations 
        where customer_bank_id in 
        (select id from customer_banks ${where_rule}));`, 
      [], 
      active_connection);

    const delete2 = await db.transaction_query(
      `delete from customer_banks_allocations 
      where customer_bank_id in 
      (select id from customer_banks ${where_rule});`, 
      [], 
      active_connection);
    
      const deletion3  = await db.transaction_query(
      `DELETE FROM customer_banks ${where_rule};`, 
      [], 
      active_connection
    );
    if(self_executing) {
      await db.transaction_commit(active_connection);
    }    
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

// May the user set the tails (H material) that were cut from the tails allocations? Users who manage babies (bank_baby_management), and demo customers' users.
// Other users (e.g. customers) can create and resize tails allocations, but the tails inside them are not theirs to set.
async function canUserManageTails(userId){
  if(!userId){
    return false;
  }
  const user = helper.emptyOrSingle(await db.query(`select is_demo_customer from users where id=(?);`, [userId]));
  if(user && !helper.isEmptyObj(user) && user["is_demo_customer"] == 1){
    return true;
  }
  const rows = helper.emptyOrRows(await db.query(
    `select rp.permissions
      from users u
      inner join user_roles ur on u.id=ur.user_id
      inner join role_permissions rp on rp.role_id=ur.role_id
      where u.id=(?) and rp.area='bank_baby_management'`,
    [userId]));
  return rows.some(r => (r["permissions"] ?? '').indexOf('U') >= 0);
}

async function save_customer_bank (customer, bank_id, active_connection, user_id=null, can_manage_tails=false){
  //check if there is an active connection called from another function, or this call is a standalone

  let pre_save_bank_id = {
    bank_ids: {
      pre_save_id: bank_id,
      post_save_id: bank_id 
    },
    allocation_ids: []
  };

  let self_executing = false;
  if(!active_connection) {
    // logger.info("transaction start 3");
    active_connection = await db.trasnaction_start();
    self_executing = true;
  }

  try {
    //get the bank we are trying to save for the customer, by id
    //(can be a positive (existing), zero(new) or negative(new) id)
    let bank_by_id = customer.banks.filter(b => b.id == bank_id);
    let bank = null;
    if(bank_by_id.length > 0) {
      bank = bank_by_id[0];
    }
    else {
      //No bank with this ID
      //console.log("No bank with id " + bank_id + ". skipping save");
      return;
    }

    //--- THE MATERIAL LEDGER: allocations of this bank which are not in the customer anymore give their material back
    if(bank.id > 0) {
      const kept_allocation_ids = customer.banks_baby_allocations.filter(a => a.id > 0 && a.customer_bank_id == bank_id).map(a => a.id);
      const removed_allocations = await db.transaction_query(
        `select id from customer_banks_allocations where customer_bank_id=(?)` + ((kept_allocation_ids.length > 0)? ` and id not in (?)` : ``),
        (kept_allocation_ids.length > 0)? [bank.id, kept_allocation_ids] : [bank.id],
        active_connection);
      for(const removed of helper.emptyOrRows(removed_allocations)) {
        await transaction_history.release_allocation(active_connection, removed.id, user_id);
      }
    }
    const bank_before = await transaction_history.snapshot_bank(active_connection, bank.id);

    //--- SAVE THE BANK -------------------------
    //placeholder for the original bank id (may be <=0), and the new id created after an insert
    let original_bank_id = bank.id;
    let new_bank_id = bank.id;
    //new pending unattached banks may have a negative ID
    if(bank.id < 0){
      //set it to 0 for insert, and to get a new auto id from the db
      bank.id = 0;
    }
    //console.dir(bank);
    const bank_result = await db.transaction_query(`
      INSERT INTO customer_banks (id, customer_id, raw_material_purchase_id, quantity, remaining_quantity)
      VALUES 
      ((?),(?),(?),(?),(?))
      as new_customer_banks
      ON DUPLICATE KEY UPDATE
      customer_id=new_customer_banks.customer_id, raw_material_purchase_id=new_customer_banks.raw_material_purchase_id, 
      quantity=new_customer_banks.quantity, remaining_quantity=new_customer_banks.remaining_quantity`,
      [
        bank.id, 
        bank.customer_id, 
        bank.raw_material_purchase_id, 
        bank.quantity, 
        bank.remaining_quantity
      ], 
      active_connection);
    new_bank_id = (new_bank_id <= 0)? bank_result.insertId : new_bank_id;
    pre_save_bank_id.bank_ids.post_save_id = new_bank_id;
    await transaction_history.track_bank(
      active_connection, bank_before, new_bank_id,
      { purchase_id: bank.raw_material_purchase_id, quantity: bank.quantity, remaining: bank.remaining_quantity }, user_id);
    //---/SAVE THE BANK -------------------------

    //--- SAVE ALLOCATIONS OF THIS BANK -------------------------

    // remove non-existing allocations from the database
    let existing_bank_allocations = customer.banks_baby_allocations.filter(a => a.id > 0 && a.customer_bank_id == bank_id);

    if(existing_bank_allocations.length >= 0) {
      let existing_allocations_filter = "";
      if(existing_bank_allocations.length > 0) {
        let existing_bank_allocation_ids = existing_bank_allocations.map(a => a.id).join(",");

        existing_allocations_filter = `and id not in(${existing_bank_allocation_ids})`;
      }
      //First delete all the babies, which are connected to the non-existing allocations
      let delete_non_existing_babies = await db.transaction_query(
        `delete from allocation_babies 
          where allocation_id in 
          (select id from  customer_banks_allocations 
            where customer_bank_id=${new_bank_id} 
            ${existing_allocations_filter})`, 
        [], 
        active_connection);
      
      //then delete the allocations themselves  
      let delete_non_existing_allocations = await db.transaction_query(
        `delete from  customer_banks_allocations 
          where customer_bank_id=${new_bank_id} 
          ${existing_allocations_filter}`, 
          [], 
          active_connection);
    }

    //create/update allocation
    let allocations_for_this_bank = customer.banks_baby_allocations.filter(a => a.customer_bank_id == bank_id);

    for(allocation of allocations_for_this_bank){

      //is this allocation new?
      let original_allocation_id = allocation.id;
      let new_allocation_id = allocation.id;

      if(allocation.id < 0){
        //set it to 0 for insert
        allocation.id = 0;
      }

      //delete non-existing babies for this allocation, if this allocation is not new
      if(allocation.id > 0){
        let existing_babies = customer.babies.filter(baby => baby.allocation_id == allocation.id).map(baby => baby.id);
        let existing_babies_str = existing_babies.join(",");
        let existing_babies_filter = "";
        if(existing_babies.length > 0) {
          existing_babies_filter = `and id not in (${existing_babies_str})`
        }
        let del_non_existing_babies = await db.transaction_query(
          `delete from allocation_babies where allocation_id=${allocation.id} ${existing_babies_filter}`,
          [],
          active_connection
        );
      }


      let allocation_id = {
        pre_save_id: original_allocation_id,
        post_save_id: original_allocation_id
      };
      const allocation_before = await transaction_history.snapshot_allocation(active_connection, allocation.id);

      // the remaining tails of a babies allocation are what the user says (the babies do not change them): a whole number, up to the quantity
      if(allocation.allocation_type != 'tails'){
        const quantity = Number(allocation.quantity) || 0;
        allocation.remaining_quantity = Math.max(0, Math.min(quantity, Math.round(Number(allocation.remaining_quantity) || 0)));
      }

      // the tails of a tails allocation are set only by who manages babies: for others they stay as they are (none, in a new allocation)
      if(!can_manage_tails && allocation.allocation_type == 'tails'){
        const stored = (allocation.id > 0)
          ? helper.emptyOrSingle(await db.transaction_query(
              `select quantity, remaining_quantity, tails_quantity, tails_in_orders from customer_banks_allocations where id=(?)`, [allocation.id], active_connection))
          : null;
        allocation.tails_quantity = Number(stored?.tails_quantity ?? 0);
        allocation.tails_in_orders = Number(stored?.tails_in_orders ?? 0);
        const quantity = Number(allocation.quantity);
        const not_cut = quantity - allocation.tails_quantity - allocation.tails_in_orders;
        if(not_cut < 0){
          throw i18n.translatable_error(400, 'server:customers.allocation_below_cut', { allocation: allocation.id });
        }
        // what is left follows the change of the quantity (a manager may have said it is less than what was not cut)
        allocation.remaining_quantity = (stored?.remaining_quantity === undefined || stored.remaining_quantity === null) ? not_cut :
          Math.max(0, Math.min(quantity, Number(stored.remaining_quantity) + quantity - Number(stored.quantity)));
      }

      // create/update the allocation
      const allocation_result = await db.transaction_query(
        `insert into customer_banks_allocations (id, customer_bank_id, quantity, remaining_quantity, allocation_type, tails_quantity, tails_in_orders)
        VALUES
        ((?),(?),(?),(?),(?),(?),(?))
        as new_customer_banks_allocations
        ON DUPLICATE KEY UPDATE
        customer_bank_id=new_customer_banks_allocations.customer_bank_id,
        quantity=new_customer_banks_allocations.quantity,
        remaining_quantity=new_customer_banks_allocations.remaining_quantity,
        allocation_type=new_customer_banks_allocations.allocation_type,
        tails_quantity=new_customer_banks_allocations.tails_quantity,
        tails_in_orders=new_customer_banks_allocations.tails_in_orders
        `,
      [
        allocation.id,
        new_bank_id,
        allocation.quantity,
        allocation.remaining_quantity,
        allocation.allocation_type,
        allocation.tails_quantity,
        allocation.tails_in_orders
      ],
      active_connection);
      new_allocation_id = (new_allocation_id <= 0)? allocation_result.insertId : new_allocation_id;
      allocation_id.post_save_id = new_allocation_id;
      pre_save_bank_id.allocation_ids.push(allocation_id);

      await transaction_history.track_allocation(
        active_connection, allocation_before, new_allocation_id,
        { quantity: allocation.quantity, remaining: allocation.remaining_quantity }, user_id);

      //find babies which are by the old (or new) allocation id and save them
      let babies_to_save = customer.babies.filter(b => b.allocation_id == original_allocation_id);
      if(babies_to_save.length > 0) {

        let babies_to_save_arr = babies_to_save.map(baby => 
          [
            (baby.id < 0)? 0 : baby.id,
            new_allocation_id,
            baby.length,
            baby.quantity,
            baby.quantity_in_pending_orders
          ]
        ).flat(1);
        let placeholder = Array(babies_to_save.length).fill("(" + Array(babies_to_save_arr.length / babies_to_save.length).fill("?").join(",") + ")").join(",");

        const babiesResult = await db.transaction_query(
          `INSERT INTO allocation_babies (id, allocation_id, length, quantity, quantity_in_pending_orders)
          VALUES ${placeholder}
          as new_babies
          ON DUPLICATE KEY UPDATE
          allocation_id=new_babies.allocation_id,
          length=new_babies.length,
          quantity=new_babies.quantity,
          quantity_in_pending_orders=new_babies.quantity_in_pending_orders`, 
          babies_to_save_arr,
          active_connection);
      }
    }
    if(self_executing) {
      await db.transaction_commit(active_connection);
    }

    return pre_save_bank_id;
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

async function sync_customer_banks(customer, active_connection, user_id=null){
  let bank_save_ids = {
    bank_ids: [],
    allocation_ids: []
  };
  //check if there is an active connection called from another function, or this call is a standalone
  let self_executing = false;
  if(!active_connection) {
    // logger.info("transaction start 4");
    active_connection = await db.trasnaction_start();
    self_executing = true;
  }

  try {
    //Customer object with no banks: make sure there are no banks in the DB
    if (customer.banks.length == 0) {
      await delete_all_customer_banks(`where customer_id=${customer.id}`, false, active_connection, user_id);
      return "";
    }

    let existing_banks = customer.banks.filter(bank => bank.id > 0);
    let new_banks = customer.banks.filter(bank => bank.id <= 0);
    const can_manage_tails = await canUserManageTails(user_id);

    //Make sure to remove all banks which are not relevant anymore
    if(existing_banks.length > 0) {
      let bank_ids_to_keep = existing_banks.map(bank => bank.id).join(",");
      if(bank_ids_to_keep.length > 0) {
        //remove irrelevant ones
        await delete_all_customer_banks(`where customer_id=${customer.id} and id not in (${bank_ids_to_keep})`, false, active_connection, user_id);
      }
    }
    for(bank of customer.banks){
      if(customer.is_demo_customer && bank.raw_material_purchase_id <= 0){
        //creating new banks for demo customers should create dummy purchases
        const purchase = await db.transaction_query(
        `INSERT INTO raw_material_purchases
          (id, raw_material_id, purchased_at, purchase_quantity, remaining_quantity,
          quantity_units, units_per_kg, vendor_name, origin_country, price, currency, notes, updated_by)
          VALUES
          ((?), (?), (?), (?), (?), (?), (?), (?), (?), (?), (?), (?), (?))
          as new_purchase
            ON DUPLICATE KEY UPDATE
              id = new_purchase.id,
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
            0, bank.raw_material_id, helper.nowDateStr(), 1000000, 1000000, 
            'units', 1, 'Demo vendor', 'bg', 0, 'EUR', 
            'Demo purchase for demo customer bank', 1
          ], 
          active_connection);
          bank.raw_material_purchase_id = purchase.insertId;
      }
      let ids_info = await save_customer_bank(customer, bank.id, active_connection, user_id, can_manage_tails);
      if(ids_info) {
        if(ids_info.bank_ids){
          bank_save_ids.bank_ids.push(ids_info.bank_ids);
        }
        if(ids_info.allocation_ids){
          bank_save_ids.allocation_ids = bank_save_ids.allocation_ids.concat(ids_info.allocation_ids);
        }
      }
    }
    //await customer.banks.forEach(b => save_customer_bank(customer, b.id));
    //existing_banks.forEach(b => save_customer_bank(customer, b.id));
    if(self_executing) {
      await db.transaction_commit(active_connection);
    }
    return bank_save_ids;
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
  

  // delete non-existing banks
  // create/update banks with IDs greater than 0
  // loop through banks with IDs less than 0
    // create the bank, get the ID, map the original < 0 id to the newly created one

  // for each bank allocation
  // delete non-existing allocations\
  // create/update banks with IDs greater than 0
  // loop through allocations with IDs less than 0
}



async function remove(id, currentUserId, active_connection=null){

  if(!await canUserAccessThisCustomer(id, currentUserId, "D")){
    throw i18n.translatable_error(403, 'server:customers.no_delete');    
  }

  //check if there is an active connection called from another function, or this call is a standalone
  let self_executing = false;
  if(!active_connection) {
    // logger.info("transaction start 5");
    active_connection = await db.trasnaction_start();
    self_executing = true;
  }

  try {

    // TODO!!!
    // DELETE CUSTOMER ORDERS!
    const customer_banks_select = `from customer_banks where customer_id = ${id}`;
    const customer_banks_allocation_select = `from customer_banks_allocations where customer_bank_id in (select id ${customer_banks_select})`;
    const babies_select = `from allocation_babies where allocation_id in (select id ${customer_banks_allocation_select})`;

    const customer_hat_id_selector = `from customer_hats where customer_id=${id}`;
    const customer_hat_ids_select = `select id ${customer_hat_id_selector}`;
    const order_id_select = `select id from orders where customer_hat_id in (${customer_hat_ids_select})`;
    const del_order_statuses = await db.transaction_query(`delete from orders_status where order_id in (${order_id_select})`, [], active_connection);
    const del_orders  = await db.transaction_query(`delete from orders where customer_hat_id in (${customer_hat_ids_select})`, [], active_connection);
    const hat_wing_ids = helper.emptyOrRows(await db.transaction_query(`select distinct wing_id ${customer_hat_id_selector}`, [], active_connection)).map(hat => hat.wing_id);
    const del_customer_hats  = await db.transaction_query(`delete ${customer_hat_id_selector}`,  [], active_connection);
    await wings.remove_unused(hat_wing_ids, active_connection);      // the wings of the orders go with them

    // the material ledger keeps its records: the customer's banks give their material back to their purchases
    await transaction_history.release_banks_where(active_connection, `where customer_id = ${id}`, currentUserId);
    const del_babies_result = await db.transaction_query(`DELETE ${babies_select}`, [], active_connection);
    const del_banks_allocations_result = await db.transaction_query(`DELETE ${customer_banks_allocation_select}`, [], active_connection);
    const del_banksresult = await db.transaction_query(`DELETE ${customer_banks_select}`, [], active_connection);
    const del_customer = await db.transaction_query(`DELETE from customers where id=${id}`, [], active_connection);

    //let message = 'Error in deleting customer';

    if (del_customer.affectedRows) {
      message = i18n.tr('server:customers.deleted');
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

/**
 * Cleans up the data of a customer, in one transaction. options: { orders, allocations, banks } (true to clean up).
 *  orders:      all the orders (and hats) are deleted; the babies and tails they took go back to their allocations
 *  allocations: all the allocations are deleted; their units go back to their banks
 *  banks:       all the banks (and their allocations) are deleted; their units go back to their purchases
 * The material ledger records each movement.
 */
async function clean_up(id, options, currentUserId){
  const do_orders = !!options?.orders;
  const do_banks = !!options?.banks;
  const do_allocations = !!options?.allocations || do_banks;     // the allocations of a bank go with it
  if(!do_orders && !do_allocations){
    throw i18n.translatable_error(400, 'server:customers.clean_up_nothing');
  }
  if(!await canUserAccessThisCustomer(id, currentUserId, "D") || !await canUserAccessAdvancedCustomerFeatures(currentUserId, "U")){
    throw i18n.translatable_error(403, 'server:customers.no_clean_up');
  }
  // (required here and not at the top of the file: orders.js requires this file)
  const orders = require('./orders');
  if(do_orders && !await orders.user_has_orders_area_permission(currentUserId, ['D'])){
    throw i18n.translatable_error(403, 'server:customers.no_clean_up');
  }

  const customer_id = Number(id);
  const active_connection = await db.trasnaction_start();
  try {
    const summary = { orders: 0, allocations: 0, banks: 0 };

    if(do_orders){
      summary.orders = await orders.delete_customer_orders(customer_id, currentUserId, active_connection);
    }

    const banks = helper.emptyOrRows(await db.transaction_query(
      `select id, raw_material_purchase_id from customer_banks where customer_id=(?)`, [customer_id], active_connection));
    const allocation_ids = helper.emptyOrRows(await db.transaction_query(
      `select id from customer_banks_allocations where customer_bank_id in (select id from customer_banks where customer_id=(?))`,
      [customer_id], active_connection)).map(a => a.id);

    if(do_banks){
      // the banks give their allocations back, and then themselves, to their purchases
      await delete_all_customer_banks(`where customer_id=${customer_id}`, false, active_connection, currentUserId);
      summary.banks = banks.length;
      summary.allocations = allocation_ids.length;
      const purchase_ids = [...new Set(banks.map(b => b.raw_material_purchase_id))];
      if(purchase_ids.length > 0){
        await db.transaction_query(
          `update raw_material_purchases rmp
            set rmp.remaining_quantity = rmp.purchase_quantity - COALESCE((select sum(cb.quantity) from customer_banks cb where cb.raw_material_purchase_id = rmp.id), 0)
            where rmp.id in (?)`,
          [purchase_ids], active_connection);
      }
    }
    else if(do_allocations && allocation_ids.length > 0){
      for(const allocation_id of allocation_ids){
        await transaction_history.release_allocation(active_connection, allocation_id, currentUserId);
      }
      await db.transaction_query(`delete from allocation_babies where allocation_id in (?)`, [allocation_ids], active_connection);
      await db.transaction_query(`delete from customer_banks_allocations where id in (?)`, [allocation_ids], active_connection);
      await db.transaction_query(`update customer_banks set remaining_quantity = quantity where customer_id=(?)`, [customer_id], active_connection);
      summary.allocations = allocation_ids.length;
    }

    await db.transaction_commit(active_connection);
    return { message: i18n.tr('server:customers.clean_up_done', summary), summary };
  }
  catch(error){
    await db.transaction_rollback(active_connection);
    throw(error);
  }
  finally {
    await db.transaction_release(active_connection);
  }
}

//add/remove/update customer banks for raw material
//gets the current state of banks per raw material.
// * removes ones from the db that are no longer there
// * adds new ones
// * updates existing ones, if needed
async function sync_banks_for_raw_material(banks, raw_material_id, active_connection=null)
{
    //check if there is an active connection called from another function, or this call is a standalone
    let self_executing = false;
    if(!active_connection) {
      // logger.info("transaction start 6");
      active_connection = await db.trasnaction_start();
      self_executing = true;
    }
  
    try {
      if(banks.length == 0){
        const deletion_result = await db.transaction_query(
          `DELETE FROM customer_banks WHERE raw_material_id=${ raw_material_id }`,
          [], 
          active_connection
        );
        if(self_executing) {
          await db.transaction_commit(active_connection);
        }    
        return "";
      }

    let message = ", ";
    
    //id of banks that should be existing (have IDs)
    let bank_ids_to_keep = banks.filter(bank => bank.id != 0).map(bank => bank.id).join(",");

    if(bank_ids_to_keep.length > 0) {
      //remove irrelevant ones
      const deletion_result = await db.transaction_query(
        `DELETE FROM customer_banks WHERE raw_material_id=${ raw_material_id } and id not in (${ bank_ids_to_keep })`,
        [],
        active_connection
      );
      if(deletion_result.affectedRows > 0) {
        message += deletion_result.affectedRows + " banks removed";
      }
      else {
        message += "No banks removed"
      }
    }
    else
    {
      message += "No banks to remove"
    }

    let banks_with_existing_customers = banks.filter(bank => bank.customer_id != 0);
    let banks_with_new_customers = banks.filter(bank => bank.customer_id == 0);
    let banks_updated = 0;
    let customers_created = 0;
    if(banks_with_existing_customers.length > 0) {
      // add or update existing ones

      // NEW IMPLEMENTATION
      banks_with_existing_customers.forEach(async (bank) => {
        const result = await db.transaction_query(
          `INSERT INTO customer_banks (id, customer_id, raw_material_id, quantity, remaining_quantity, quantity_in_kg) 
            VALUES 
            ((?), (?), (?), (?), (?), (?))
            as new_customer_banks
            ON DUPLICATE KEY UPDATE 
              customer_id=new_customer_banks.customer_id,
              raw_material_id=new_customer_banks.raw_material_id,
              quantity=new_customer_banks.quantity,
              remaining_quantity=new_customer_banks.remaining_quantity,
              quantity_in_kg=new_customer_banks.quantity_in_kg;`,
              [ 
                bank.id,
                bank.customer_id,
                raw_material_id,
                bank.quantity,
                bank.remaining_quantity,
                bank.quantity_in_kg
              ],
          active_connection
        );
        let bank_id = (bank.id == 0)? result.insertId : bank.id;
        banks_updated++;
      }); 
    }

    if(banks_with_new_customers.length > 0) {
      for(var i=0; i < banks_with_new_customers.length; i++) {
        const new_customer = await db.transaction_query(`INSERT INTO customers (name) VALUES ((?))`, 
          [banks_with_new_customers[i].name],
          active_connection);
        const new_customer_id = new_customer.insertId;
        customers_created += new_customer.affectedRows;
        
        const add_banks_for_new = await db.transaction_query(
          `INSERT INTO customer_banks (id, customer_id, raw_material_id, quantity, remaining_quantity, quantity_in_kg) 
            VALUES 
            ((?), (?), (?), (?), (?), (?))
            as new_customer_banks
            ON DUPLICATE KEY UPDATE 
              customer_id=new_customer_banks.customer_id,
              raw_material_id=new_customer_banks.raw_material_id,
              quantity=new_customer_banks.quantity,
              remaining_quantity=new_customer_banks.remaining_quantity,
              quantity_in_kg=new_customer_banks.quantity_in_kg;`,
          [
            banks_with_new_customers[i].id,
            new_customer_id,
            raw_material_id, 
            banks_with_new_customers[i].quantity, 
            banks_with_new_customers[i].remaining_quantity,
            banks_with_new_customers[i].quantity_in_kg
          ],
          active_connection
        );
        banks_updated += (add_banks_for_new.affectedRows);
        let bank_id = (banks_with_new_customers[i].id == 0)? add_banks_for_new.insertId : banks_with_new_customers[i].id;
      }
    }
    if(banks_updated > 0) {
      message += ", " + banks_updated + " banks created/updated";
    }
    if(customers_created > 0) {
      message += ", " + customers_created + " customers created";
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

async function moveBabiesToOrder(
  wing_id, 
  total_num_of_wings_in_all_hats,
  wall_allocation_id, 
  crown_allocation_id,
  active_connection=null
) 
{
  //check if there is an active connection called from another function, or this call is a standalone
  let self_executing = false;
  if(!active_connection) {
    // logger.info("transaction start 7");
    active_connection = await db.trasnaction_start();
    self_executing = true;
  }
  try {
  
  //this query returns: how many babies per each length we need for all the requested wings
  //by counting: how many babies of each length make the wing * total number of wings
  const wall_babies_records = await db.transaction_query(
    `select distinct length, count(length) * ${total_num_of_wings_in_all_hats} count
      from wings_babies where parent_wing_id=${wing_id} and position not like 'C%'
    group by length`,
    [],
    active_connection
  );
  const wall_babies_lengths_and_count_for_the_hat = helper.emptyOrRows(wall_babies_records);

  //this query does the same as the previous one, 
  //for counting the number of babies in the wing's crown per length
  const crown_babies_records = await db.transaction_query(
    `select distinct length, count(length) * ${total_num_of_wings_in_all_hats} count
      from wings_babies where parent_wing_id=${wing_id} and position like 'C%'
    group by length`,
    [],
    active_connection
  );
  const crown_babies_lengths_and_count_for_the_hat = helper.emptyOrRows(crown_babies_records);

  /*
  construct the query to dynamically update the allocation.
  Example structure:

  update babies set 
    quantity = case length
      when 12 then quantity-1
      when 11 then quantity-3
    end,
      quantity_in_pending_orders = case length 
        when 12 then quantity_in_pending_orders+1
        when 11 then quantity_in_pending_orders+3
    end
  where length in (12, 11) and allocation_id=2;
*/
  let wall_babies_quantity_update = "";
  let wall_babies_quantity_in_orders_update = "";
  let wall_babies_lengths = wall_babies_records.map(b => b["length"]).join(",");

  for(let b of wall_babies_lengths_and_count_for_the_hat) {
    wall_babies_quantity_update += `when ${b["length"]} then quantity - ${b["count"]} `;
    wall_babies_quantity_in_orders_update += `when ${b["length"]} then quantity_in_pending_orders + ${b["count"]} `;
  }
  let query_update_wall_allocation = `
      update allocation_babies set 
      quantity = case length
        ${wall_babies_quantity_update}
      end,
        quantity_in_pending_orders = case length 
          ${wall_babies_quantity_in_orders_update}
      end
      where length in (${wall_babies_lengths}) and allocation_id=${wall_allocation_id};`;


  let crown_babies_quantity_update = "";
  let crown_babies_quantity_in_orders_update = "";
  let crown_babies_lengths = crown_babies_records.map(b => b["length"]).join(",");

  for(let b of crown_babies_lengths_and_count_for_the_hat) {
    crown_babies_quantity_update += `when ${b["length"]} then quantity - ${b["count"]} `;
    crown_babies_quantity_in_orders_update += `when ${b["length"]} then quantity_in_pending_orders + ${b["count"]} `;
  }
  let query_update_crown_allocation = `
      update allocation_babies set 
      quantity = case length
        ${crown_babies_quantity_update}
      end,
        quantity_in_pending_orders = case length 
          ${crown_babies_quantity_in_orders_update}
      end
      where length in (${crown_babies_lengths}) and allocation_id=${crown_allocation_id};`;

    await db.transaction_query(query_update_wall_allocation, [], active_connection);
    await db.transaction_query(query_update_crown_allocation, [], active_connection);

    if(self_executing) {
      await db.transaction_commit(active_connection);
    }
    // what moved from the allocations to the order, for the material ledger
    return {
      wall: wall_babies_lengths_and_count_for_the_hat.map(b => ({ length: b.length, count: Number(b.count) })),
      crown: crown_babies_lengths_and_count_for_the_hat.map(b => ({ length: b.length, count: Number(b.count) }))
    };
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

async function moveTailsToOrder(
  tails_allocation_id,
  total_num_of_wings_in_all_hats,
  active_connection=null
){
  let overdraft = total_num_of_wings_in_all_hats;

  //check if there is an active connection called from another function, or this call is a standalone
  let self_executing = false;
  if(!active_connection) {
    active_connection = await db.trasnaction_start();
    self_executing = true;
  }
  try {

  //check if there is an allocation at all
  //total num of tails = total num of wings
  //if(allocation)
  //  if(tails in allocation <= total num of tails)
  //    move tails to order
  //  else
  //    move all the tails to order
  //    overdraft = total num of tails - the moved tails
  //else
  //  overdraft = total num of tails
  //return overdraft
    if(tails_allocation_id && tails_allocation_id != null && tails_allocation_id > 0){
      // read inside the transaction, and lock the allocation: when the left and the right tails use the same allocation,
      // the second move must see what the first one moved (a read on another connection would not)
      const current_tails_allocation = await db.transaction_query(`
        select tails_quantity, tails_in_orders
        from customer_banks_allocations
        where id=(?) for update;`,
        [Number(tails_allocation_id)],
        active_connection
      );
      const allocation = helper.emptyOrSingle(current_tails_allocation);
      if(!helper.isEmptyObj(allocation)) {
        // the tails are counted in halves (float columns)
        const tails_quantity_in_allocation = Number(allocation["tails_quantity"]) || 0;
        const tails_quantity_in_orders = Number(allocation["tails_in_orders"]) || 0;
        let adjusted_tails_quantity_in_allocation = tails_quantity_in_allocation;
        let adjusted_tails_in_orders_in_allocation = tails_quantity_in_orders;

        if(tails_quantity_in_allocation >= total_num_of_wings_in_all_hats) {
          adjusted_tails_quantity_in_allocation = tails_quantity_in_allocation - total_num_of_wings_in_all_hats;
          adjusted_tails_in_orders_in_allocation = tails_quantity_in_orders + total_num_of_wings_in_all_hats;
          overdraft = 0;
        }
        else {
          adjusted_tails_in_orders_in_allocation = tails_quantity_in_allocation + tails_quantity_in_orders;
          adjusted_tails_quantity_in_allocation = 0;
          //the remainder will be handled as overdraft at the customerHat definition
          overdraft -= tails_quantity_in_allocation;
        }

        await db.transaction_query(`
          UPDATE customer_banks_allocations 
          SET 
            tails_quantity = ${ adjusted_tails_quantity_in_allocation }, 
            tails_in_orders = ${ adjusted_tails_in_orders_in_allocation } 
          where id=${ tails_allocation_id };`,
          [],
          active_connection
        );
      }
    }
    return overdraft;
  }
  catch(error){
    logger.error(error.message);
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

// Can the user change the babies of the customer's allocations (the area bank_baby_management)? They must also be able to see the customer.
async function canUserManageBabies(userId, customerId){
  const rows = helper.emptyOrRows(await db.query(
    `select rp.permissions
      from users u
      inner join user_roles ur on u.id=ur.user_id
      inner join role_permissions rp on rp.role_id=ur.role_id
      where u.id=(?) and rp.area='bank_baby_management'`,
    [userId]));
  if(!rows.some(r => (r["permissions"] ?? '').indexOf('U') >= 0)){
    return false;
  }
  return await canUserAccessThisCustomer(customerId, userId, "R");
}

// Saves only the babies of the allocations of a customer (for users who may manage babies, but not the customer, its banks and allocations).
// customer: { id, babies: [{ id, allocation_id, length, quantity }], banks_baby_allocations: [{ id, tails_quantity }] } (the other fields are ignored).
// A baby with id <= 0 is new. The tails of tails allocations are the only thing taken from the allocations.
// What this does NOT accept from the client: the allocations and banks themselves, the babies' quantity in orders (it is only changed by orders),
// moving babies to another allocation, and deleting babies that are in orders.
// The remaining quantity of each babies allocation is calculated here: its quantity - all its babies (in stock and in orders).
async function save_babies(customer, currentUserId){
  const customer_id = Number(customer?.id);
  if(!(customer_id > 0) || !Array.isArray(customer?.babies)){
    throw i18n.translatable_error(400, 'server:customers.babies_invalid_request');
  }
  if(!await canUserManageBabies(currentUserId, customer_id)){
    throw i18n.translatable_error(403, 'server:customers.no_save_babies');
  }

  const active_connection = await db.trasnaction_start();
  try {
    // the babies allocations of this customer (locked, so two saves cannot both start from the same state)
    const all_allocations = helper.emptyOrRows(await db.transaction_query(
      `select a.id, a.quantity, a.allocation_type, a.tails_in_orders
         from customer_banks_allocations a
         inner join customer_banks cb on cb.id = a.customer_bank_id
        where cb.customer_id=(?) for update`,
      [customer_id], active_connection));
    const allocations = all_allocations.filter(a => a.allocation_type == 'babies');
    const tails_allocations = all_allocations.filter(a => a.allocation_type == 'tails');
    const allocation_ids = allocations.map(a => a.id);

    const existing = allocation_ids.length == 0 ? [] : helper.emptyOrRows(await db.transaction_query(
      `select id, allocation_id, length, quantity, quantity_in_pending_orders
         from allocation_babies where allocation_id in (?) for update`,
      [allocation_ids], active_connection));
    const existing_by_id = new Map(existing.map(b => [Number(b.id), b]));

    // check what the client sent
    const sent_ids = new Set();
    for(const baby of customer.babies){
      const length = Number(baby.length);
      const quantity = Number(baby.quantity);
      if(!(length > 0) || !(quantity >= 0) || !allocation_ids.includes(Number(baby.allocation_id))){
        throw i18n.translatable_error(400, 'server:customers.babies_invalid_request');
      }
      if(baby.id > 0){
        const current = existing_by_id.get(Number(baby.id));
        // an existing baby stays in its allocation; the length of one that is in orders cannot change
        if(!current || Number(current.allocation_id) != Number(baby.allocation_id) ||
           (Number(current.quantity_in_pending_orders) > 0 && Number(current.length) != length)){
          throw i18n.translatable_error(400, 'server:customers.babies_invalid_request');
        }
        sent_ids.add(Number(baby.id));
      }
    }

    // babies that are not sent anymore are deleted, unless they are in orders
    for(const current of existing){
      if(!sent_ids.has(Number(current.id))){
        if(Number(current.quantity_in_pending_orders) > 0){
          throw i18n.translatable_error(409, 'server:customers.babies_in_orders');
        }
        await db.transaction_query(`delete from allocation_babies where id=(?)`, [current.id], active_connection);
      }
    }

    // new and changed babies (the quantity in orders is always the one of the database)
    for(const baby of customer.babies){
      if(baby.id > 0){
        await db.transaction_query(
          `update allocation_babies set length=(?), quantity=(?) where id=(?)`,
          [Number(baby.length), Number(baby.quantity), baby.id], active_connection);
      }
      else {
        await db.transaction_query(
          `insert into allocation_babies (allocation_id, length, quantity, quantity_in_pending_orders) values ((?),(?),(?),0)`,
          [Number(baby.allocation_id), Number(baby.length), Number(baby.quantity)], active_connection);
      }
    }

    // the remaining tails of a babies allocation: the babies do not change them, the user says how many are left (when it is sent)
    for(const allocation of allocations){
      const sent = (Array.isArray(customer.banks_baby_allocations) ? customer.banks_baby_allocations : [])
        .find(a => Number(a.id) == Number(allocation.id));
      if(!sent || sent.remaining_quantity === undefined || sent.remaining_quantity === null){
        continue;     // not sent: stays as it is
      }
      const remaining = Number(sent.remaining_quantity);
      if(!Number.isInteger(remaining) || remaining < 0 || remaining > Number(allocation.quantity)){
        throw i18n.translatable_error(400, 'server:customers.babies_invalid_request');
      }
      await db.transaction_query(
        `update customer_banks_allocations set remaining_quantity=(?) where id=(?)`,
        [remaining, allocation.id], active_connection);
    }

    // the tails that were cut from the tails allocations (users who manage babies set them, see canUserManageTails).
    // Only the number of tails is taken from the client: the tails in orders are the database's, and so is the allocation itself.
    // The remaining quantity is what the user says. When it is not sent, it is the quantity - the tails in stock - the tails in orders.
    for(const allocation of tails_allocations){
      const sent = (Array.isArray(customer.banks_baby_allocations) ? customer.banks_baby_allocations : [])
        .find(a => Number(a.id) == Number(allocation.id));
      if(!sent || sent.tails_quantity === undefined || sent.tails_quantity === null){
        continue;     // not sent: stays as it is
      }
      const tails_quantity = Number(sent.tails_quantity);
      if(!Number.isFinite(tails_quantity) || tails_quantity < 0){
        throw i18n.translatable_error(400, 'server:customers.babies_invalid_request');
      }
      const quantity = Number(allocation.quantity);
      const said = sent.remaining_quantity === undefined || sent.remaining_quantity === null ? NaN : Number(sent.remaining_quantity);
      const remaining = Number.isFinite(said) ? Math.max(0, Math.min(quantity, said)) :
        quantity - tails_quantity - Number(allocation.tails_in_orders);
      await db.transaction_query(
        `update customer_banks_allocations set tails_quantity=(?), remaining_quantity=(?) where id=(?)`,
        [tails_quantity, remaining, allocation.id],
        active_connection);
    }

    await db.transaction_commit(active_connection);
  }
  catch(error){
    await db.transaction_rollback(active_connection);
    throw(error);
  }
  finally {
    await db.transaction_release(active_connection);
  }

  // the saved customer, in the same shape as the save of the whole customer returns it
  const saved_customer = await getSingle(customer_id, currentUserId);
  (saved_customer.banks ?? []).forEach(bank => { bank.pre_save_id = bank.id; });
  (saved_customer.banks_baby_allocations ?? []).forEach(allocation => { allocation.pre_save_id = allocation.id; });
  return {
    message: i18n.tr('server:customers.babies_saved'),
    customer: saved_customer
  };
}

module.exports = {
    save,
    save_babies,
    getSingle,
    getDemoCustomerForUserId,
    get_pending_info,
    save_pending_info,
    getMultiple,
    remove,
    clean_up,
    getNames,
    sync_banks_for_raw_material,
    moveBabiesToOrder,
    moveTailsToOrder,
    ADDRESS_FIELDS,
    address_value
}