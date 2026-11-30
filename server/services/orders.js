const i18n = require('./i18n');
const db = require('./db');
const helper = require('../helper');
const config = require('../config');
const { raw } = require('mysql2');
const path = require('path');
const fs = require('fs');
const wings = require('./wings');
const customers = require('./customers');
const transaction_history = require('./transaction_history');
const { buildListQuery } = require('./list-query');
const { logger } = require("../logger");

async function can_user_access_customer_orders(user_id, customer_id, required_permission_level){
    //check the user's type of permissions for orders
    const current_user_permissions = helper.emptyOrRows(await db.query(
        `select rp.area, rp.permissions
        from 
            role_permissions rp 
            inner join user_roles ur on rp.role_id=ur.role_id 
            inner join users u on u.id=ur.user_id
        where 
            u.id=(?) and area in ('orders', 'orders_resources_by_customer_id')`, 
        [user_id]));

    if(current_user_permissions.length > 0){
        const permissions_for_all_orders = current_user_permissions.find(p => p["area"] == 'orders');
        const permissions_for_assigned_customers_orders = current_user_permissions.find(p => p["area"] == 'orders_resources_by_customer_id');

        //user has no permissions for all orders
        if(!permissions_for_all_orders || permissions_for_all_orders["permissions"].indexOf(required_permission_level) < 0) {
            const assigned_user_customers = helper.emptyOrRows(await db.query(
                `select customer_id from user_customers where user_id=(?);`, 
                [user_id]));
            
            const user_has_permissions_for_specific_customer = assigned_user_customers.find(assigned_customer => assigned_customer["customer_id"] == customer_id);

            //check permissions to create specific customer's orders
            if(!permissions_for_assigned_customers_orders || 
                permissions_for_assigned_customers_orders["permissions"].indexOf(required_permission_level) < 0 || 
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

// Who may change the status of orders: users with C, R or D on the 'orders' area (they manage orders).
// Users with only the 'orders_resources_by_customer_id' area (their own customers' orders) may not.
async function can_user_change_order_status(user_id){
    const permissions = helper.emptyOrRows(await db.query(
        `select rp.permissions
        from
            role_permissions rp
            inner join user_roles ur on rp.role_id=ur.role_id
        where
            ur.user_id=(?) and rp.area='orders'`,
        [user_id]));
    return permissions.some(p => ['C', 'R', 'D'].some(letter => (p["permissions"] || '').indexOf(letter) >= 0));
}

async function create(customerHat, currentUserId, active_connection=null){

    if(!await can_user_access_customer_orders(currentUserId, customerHat.customer_id, "C")){
        throw i18n.translatable_error(403, 'server:orders.no_create');
    }

  //check if there is an active connection called from another function, or this call is a standalone
  let self_executing = false;
  if(!active_connection) {
    active_connection = await db.trasnaction_start();
    self_executing = true;
  }
  try {
     
    let wing_id = -1;
    let hat_id = -1;
    let order_id = -1;
    let babies_moved = null;   // what moved from the allocations to the order, for the material ledger

    let total_num_of_hats = 0;
    let total_num_of_wings = 0;
    customerHat.single_hat_orders.forEach((hat_order) => {
        //basically hat_order.num_of_hats should be 1 on every order
        //but in theory duplicated hats can be requested,
        //hence counting with this loop, to find hats and wings in total
        total_num_of_hats += hat_order.num_of_hats;
        total_num_of_wings += (hat_order.wing_quantity * hat_order.num_of_hats);
    });

    //if the actual order is marked as tentative
    const is_tentative = (
        customerHat && 
        customerHat.single_hat_orders && 
        customerHat.single_hat_orders.length > 0 && 
        customerHat.single_hat_orders[0].is_tentative);

    // save the wing specs & babies
    if(customerHat.wing) {

        if(customerHat.save_wing_for_customer && customerHat.save_wing_name_for_customer){
            //Save the wing as a regular wing, with the name in save_wing_name_for_customer
            let wing_to_save = JSON.parse(JSON.stringify(customerHat.wing));
            wing_to_save.name = customerHat.save_wing_name_for_customer;
            wing_to_save.customers = [ { id: customerHat.customer_id } ];
            let wing_info =  await wings.save(wing_to_save, active_connection);

            //Assign the original wing to the order, but with the original name (not the one in save_wing_name_for_customer)
            //customerHat.wing.id = wing_info.wing_id;
            customerHat.original_wing_name = customerHat.save_wing_name_for_customer;
        }

        // set the wing id to 0 before saving, to add it to the current order only
        customerHat.wing.id = 0;
        let wing_info =  await wings.save(customerHat.wing, active_connection);
        wing_id = wing_info.wing_id;


        //reduce the material from the customer's banks
        if(!is_tentative){
            babies_moved = await customers.moveBabiesToOrder(
                wing_id,
                total_num_of_wings,
                customerHat.wall_allocation_id,
                customerHat.crown_allocation_id,
                active_connection
            );
        }
    }

    let 
        overdraft_r = 0, 
        overdraft_l = 0,
        total_tails_in_allocation_l = 0,
        total_tails_in_allocation_r = 0;

    if(!is_tentative){
        overdraft_r = await customers.moveTailsToOrder(
            customerHat.tails_allocation_id_r, 
            total_num_of_wings/2, 
            active_connection);
        total_tails_in_allocation_r = total_num_of_wings - overdraft_r;

        overdraft_l = await customers.moveTailsToOrder(
            customerHat.tails_allocation_id_l, 
            total_num_of_wings/2, 
            active_connection);
        total_tails_in_allocation_l = total_num_of_wings - overdraft_l;
    }
    else {
        overdraft_r = total_num_of_wings/2;
        overdraft_l = total_num_of_wings/2;
    }

    // save the hat specs
    const hat_save = await db.transaction_query(
        `INSERT INTO customer_hats (
            id,
            hat_material_id,
            crown_material_id,
            tails_material_id_r,
            tails_material_id_l,
            wing_id,
            original_wing_name,
            customer_id,
            shorten_top_by,
            shorten_crown_by,
            wall_allocation_id,
            crown_allocation_id,
            tails_allocation_id_r,
            tails_allocation_id_l,
            tails_overdraft_r,
            tails_overdraft_l,
            mayler_width,
            hr_width,
            hl_width,
            crown_visible,
            crown_length,
            order_date
        )
        VALUES 
        ((?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?)) as new_hats
        ON DUPLICATE KEY UPDATE
            id=new_hats.id,
            hat_material_id=new_hats.hat_material_id,
            crown_material_id=new_hats.crown_material_id,
            tails_material_id_r=new_hats.tails_material_id_r,
            tails_material_id_l=new_hats.tails_material_id_l,
            wing_id=new_hats.wing_id,
            original_wing_name=new_hats.original_wing_name,
            customer_id=new_hats.customer_id,
            shorten_top_by=new_hats.shorten_top_by,
            shorten_crown_by=new_hats.shorten_crown_by,
            wall_allocation_id=new_hats.wall_allocation_id,
            crown_allocation_id=new_hats.crown_allocation_id,
            tails_allocation_id_r=new_hats.tails_allocation_id_r,
            tails_allocation_id_l=new_hats.tails_allocation_id_l,
            tails_overdraft_r=new_hats.tails_overdraft_r,
            tails_overdraft_l=new_hats.tails_overdraft_l,
            mayler_width=new_hats.mayler_width,
            hr_width=new_hats.hr_width,
            hl_width=new_hats.hl_width,
            crown_visible=new_hats.crown_visible,
            crown_length=new_hats.crown_length,
            order_date=new_hats.order_date`,
        [ 
            customerHat.id,
            customerHat.hat_material_id,
            customerHat.crown_material_id,
            (customerHat.tails_material_id_r)?? 0,
            (customerHat.tails_material_id_l)?? 0,
            wing_id,
            customerHat.original_wing_name,
            customerHat.customer_id,
            customerHat.shorten_top_by,
            customerHat.shorten_crown_by,
            customerHat.wall_allocation_id,
            customerHat.crown_allocation_id,
            (customerHat.tails_allocation_id_r)?? 0,
            (customerHat.tails_allocation_id_l)?? 0,
            overdraft_r,
            overdraft_l,
            customerHat.mayler_width,
            customerHat.hr_width,
            customerHat.hl_width,
            customerHat.crown_visible,
            customerHat.crown_length,
            customerHat.order_date
        ],
        active_connection
    );
    hat_id = (customerHat.id == 0)? hat_save.insertId : customerHat.id;

    // the material ledger: the babies and tails which moved from their allocations to this order
    if(!is_tentative){
        await transaction_history.track_babies_to_order(active_connection, {
            allocation_id: customerHat.wall_allocation_id, customer_hat_id: hat_id,
            babies: babies_moved?.wall, user: currentUserId, wing_id
        });
        await transaction_history.track_babies_to_order(active_connection, {
            allocation_id: customerHat.crown_allocation_id, customer_hat_id: hat_id,
            babies: babies_moved?.crown, user: currentUserId, wing_id
        });
        await transaction_history.track_tails_to_order(active_connection, {
            allocation_id: customerHat.tails_allocation_id_r, customer_hat_id: hat_id,
            count: (total_num_of_wings/2) - overdraft_r, user: currentUserId, side: 'r'
        });
        await transaction_history.track_tails_to_order(active_connection, {
            allocation_id: customerHat.tails_allocation_id_l, customer_hat_id: hat_id,
            count: (total_num_of_wings/2) - overdraft_l, user: currentUserId, side: 'l'
        });
    }

    let order_seq_id = 1;
    const order_seq_number_rec_query = await db.query(`
        select order_seq_number from customers where id=${customerHat.customer_id}`
    );
    const order_seq_number_rec = helper.emptyOrSingle(order_seq_number_rec_query);        
    if(!helper.isEmptyObj(order_seq_number_rec)) {
        order_seq_id = parseInt(order_seq_number_rec["order_seq_number"]);
    }
    const original_order_seq = order_seq_id;

    // save individual hat orders
    if(customerHat.single_hat_orders && customerHat.single_hat_orders.length > 0){

        //customerHat.single_hat_orders.forEach(async single_hat_order => {
        for(let i=0; i < customerHat.single_hat_orders.length; i++){
            let single_hat_order = customerHat.single_hat_orders[i];
            
            let id = 0;//(single_hat_order.id < 0)? 0: single_hat_order.id;
            let num_of_hats = (single_hat_order.num_of_hats <= 0)? 1 : single_hat_order.num_of_hats;
            let rec_overdraft_r = 0, rec_overdraft_l = 0;

            //total_num_of_wings
            //overdraft
            //total_tails_in_allocation
            
            //if we have enough tails in the allocation than the number of wings for this hat
            if (total_tails_in_allocation_r >= single_hat_order.wing_quantity/2){
                total_tails_in_allocation_r -= single_hat_order.wing_quantity/2;
                rec_overdraft_r = 0;
            }
            else {
                //we don't have enough tails in the allocation, but we have some
                if(total_tails_in_allocation_r > 0){
                    rec_overdraft_r = ((single_hat_order.wing_quantity/2) - total_tails_in_allocation_r);
                    total_tails_in_allocation_r = 0;
                }
                else {
                    rec_overdraft_r = single_hat_order.wing_quantity/2;
                }
            }
        
           //if we have enough tails in the allocation than the number of wings for this hat
            if (total_tails_in_allocation_l >= single_hat_order.wing_quantity/2){
                total_tails_in_allocation_l -= single_hat_order.wing_quantity/2;
                rec_overdraft_l = 0;
            }
            else {
                //we don't have enough tails in the allocation, but we have some
                if(total_tails_in_allocation_l > 0){
                    rec_overdraft_l = ((single_hat_order.wing_quantity/2) - total_tails_in_allocation_l);
                    total_tails_in_allocation_l = 0;
                }
                else {
                    rec_overdraft_l = single_hat_order.wing_quantity/2;
                }
            }
            /* 
            total wings	484
            in allocation	 50
            overdraft	434

            hat-wings: 44
            if hat-wings > in allocation
                in allocation -= hat-wings
                order.overdraft = 0

            in allocation 4
            hat-wings: 44
            overdraft: 434
            if in allocation > 0
            if hat-wings <= in allocation
                in allocation = 0
                order.overdraft = (hat-wings - in allocation) //4
                

            in allocation 0
            hat-wings: 44
            overdraft: 394
            if in allocation == 0
                order.overdraft = hat-wings

            overdraft -= order.overdraft        
            */

            const order_save = await db.transaction_query(
                `INSERT INTO orders (
                    id,
                    customer_hat_id,
                    customer_order_seq_number,
                    wing_quantity,
                    num_of_hats,
                    kippa_size,
                    diameter_inches,
                    ordering_customer_name,
                    tails_overdraft_l,
                    tails_overdraft_r,
                    isurgent,
                    white_hair,
                    white_hair_notes,
                    order_notes
                )
                VALUES
                ((?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?)) as new_order
                ON DUPLICATE KEY UPDATE
                    id=new_order.id,
                    customer_hat_id=new_order.customer_hat_id,
                    customer_order_seq_number=new_order.customer_order_seq_number,
                    wing_quantity=new_order.wing_quantity,
                    num_of_hats=new_order.num_of_hats,
                    kippa_size=new_order.kippa_size,
                    diameter_inches=new_order.diameter_inches,
                    ordering_customer_name=new_order.ordering_customer_name,
                    tails_overdraft_r=new_order.tails_overdraft_r,
                    tails_overdraft_l=new_order.tails_overdraft_l,
                    isurgent=new_order.isurgent,
                    white_hair=new_order.white_hair,
                    white_hair_notes=new_order.white_hair_notes,
                    order_notes=new_order.order_notes`,
                    [
                        id,
                        hat_id,
                        order_seq_id,
                        single_hat_order.wing_quantity,
                        num_of_hats,
                        single_hat_order.kippa_size,
                        single_hat_order.diameter_inches,
                        single_hat_order.ordering_customer_name,
                        rec_overdraft_r,
                        rec_overdraft_l,
                        customerHat.isurgent,
                        customerHat.white_hair,
                        customerHat.white_hair_notes,
                        customerHat.order_notes
                    ],
                    active_connection
            );

            order_seq_id++;
            //overdraft -= rec_overdraft;

            let order_save_id = order_save.insertId;

            const order_status_save = await db.transaction_query(
                `INSERT INTO orders_status (
                    id,
                    order_id,
                    date,
                    order_status,
                    notes,
                    updated_by
                )
                VALUES
                ((?),(?),(?),(?),(?),(?)) as new_order_status
                ON DUPLICATE KEY UPDATE
                    id=new_order_status.id,
                    order_id=new_order_status.order_id,
                    date=new_order_status.date,
                    order_status=new_order_status.order_status,
                    notes=new_order_status.notes,
                    updated_by=new_order_status.updated_by`,
                    [
                        0,
                        order_save_id,
                        new Date(),
                        (single_hat_order.is_tentative)? 'tentative':'new',
                        customerHat.order_notes,
                        currentUserId
                    ],
                    active_connection
                );
            }
    }

    if(original_order_seq != order_seq_id){
        await db.transaction_query(
            `update customers
                set order_seq_number=(?) 
                where id=(?)`
                ,
            [
                order_seq_id,
                customerHat.customer_id
            ],
            active_connection
        );
    }

    message = i18n.tr('server:orders.placed');
    if(self_executing) {
        await db.transaction_commit(active_connection);
    }        
    return {message};
    //}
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

// the order of the statuses in the list (and what the status column is sorted by)
const ORDER_STATUSES = ['new', 'tentative', 'inline', 'shipped', 'onhold', 'ready', 'completed', 'cancelled'];

// the statuses an order can be changed to, from each status (the web app has the same, see STATUS_TRANSITIONS in types.ts)
const STATUS_TRANSITIONS = {
    new: ['inline', 'onhold', 'cancelled'],
    tentative: ['inline', 'onhold', 'cancelled'],
    onhold: ['inline', 'cancelled'],
    inline: ['ready', 'cancelled'],
    ready: ['shipped'],
    shipped: ['completed'],
    completed: [],
    cancelled: []
};
const STATUS_ORDER_SQL = `FIELD(order_status, ${ORDER_STATUSES.map(s => `'${s}'`).join(', ')})`;

// the columns of the orders list that are filtered (see list-query.js)
const ORDERS_LIST_COLUMNS = {
    hat_id_with_customer: { type: 'text', sql: 'hat_id_with_customer',
        // the customer's code, then the number (A2 before A10)
        sort: `CONCAT(REGEXP_REPLACE(hat_id_with_customer, '[0-9]+$', ''), LPAD(REGEXP_SUBSTR(hat_id_with_customer, '[0-9]+$'), 10, '0'))` },
    customer_name: { type: 'text', sql: 'customer_name' },
    ordering_customer: { type: 'text', sql: 'ordering_customer' },
    wall: { type: 'text', sql: 'wall' },
    kippa_size: { type: 'number', sql: 'kippa_size' },
    wing_quantity: { type: 'number', sql: 'wing_quantity' },
    crown: { type: 'text', sql: 'crown' },
    crown_visible: { type: 'number', sql: 'crown_visible' },
    crown_length: { type: 'number', sql: 'crown_length' },
    knife_name: { type: 'text', sql: 'knife_name' },
    white_hair_notes: { type: 'text', sql: 'white_hair_notes' },
    order_notes: { type: 'text', sql: 'order_notes' }
};
// columns that can only be sorted (they are filtered by their own controls, or not at all)
const ORDERS_SORT_ONLY = {
    order_id: 'order_id',
    order_status: STATUS_ORDER_SQL,
    isurgent: 'isurgent',
    white_hair: 'white_hair',
    date: 'date'
};
// new and tentative together, then inline ... cancelled; the latest first within the same rank
const ORDERS_DEFAULT_SORT = `IF(order_status = 'tentative', FIELD('new', ${ORDER_STATUSES.map(s => `'${s}'`).join(', ')}), ${STATUS_ORDER_SQL}), date DESC, order_id DESC`;

// `list` (optional): { sort_column, sort_direction, filter_column, filter_expression, status, urgent }, see list-query.js
//   status: only the orders in this status;  urgent ('1'): only the urgent orders
async function get_orders_list(page = 1, perPage, customer_id, currentUserId, list = {}){
    let subset =  '';
    let customer_filter = '';
    customer_id = Number(customer_id) || 0;

    //check the user's type of permissions for orders
    const current_user_permissions = helper.emptyOrRows(await db.query(
        `select rp.area, rp.permissions
        from 
            role_permissions rp 
            inner join user_roles ur on rp.role_id=ur.role_id 
            inner join users u on u.id=ur.user_id
        where 
            u.id=(?) and area in ('orders', 'orders_resources_by_customer_id')`, 
        [currentUserId]));
    if(current_user_permissions.length > 0){
        const permissions_for_all_orders = current_user_permissions.find(p => p["area"] == 'orders');
        const permissions_for_assigned_customers_orders = current_user_permissions.find(p => p["area"] == 'orders_resources_by_customer_id');

        if(permissions_for_all_orders && permissions_for_all_orders["permissions"].indexOf("R") >= 0){
            //user is allowed to view all customers and orders.
            //still filter the requested custmer
            if(customer_id && customer_id > 0) {
                customer_filter = `ch.customer_id=${customer_id}`;
            }             
        }
        else {
            if(permissions_for_assigned_customers_orders && permissions_for_assigned_customers_orders["permissions"].indexOf("R") >= 0){
                //user is allowed specific customers orders only
                const assigned_user_customers = helper.emptyOrRows(await db.query(
                    `select customer_id from user_customers where user_id=(?);`, 
                    [currentUserId]));

                if(customer_id && customer_id > 0) {
                    const is_customer_allowed = assigned_user_customers.find(c => c["customer_id"] == customer_id);
                    if(is_customer_allowed) {
                        customer_filter = `ch.customer_id=${customer_id}`;
                    }
                    else {
                        throw i18n.translatable_error(403, 'server:orders.not_allowed_access');
                    }
                }
                else {
                    const allowed_customer_ids = assigned_user_customers.map(c => c["customer_id"]).join(",");
                    customer_filter = `ch.customer_id in (${allowed_customer_ids || 'NULL'})`;
                }
            }
        }
    }
    else {
        throw i18n.translatable_error(403, 'server:orders.no_access');
    }
    
    if(page && perPage && page > 0 && perPage > 0) {
        const offset = helper.getOffset(page, perPage);
        subset = `LIMIT ${offset},${perPage}`
    }    

    const orders_select = 
        `select 
                o.id order_id,
                ch.id customer_hat_id,
                CASE WHEN c.customer_code IS NOT NULL 
                    THEN concat(c.customer_code, o.customer_order_seq_number)
                    ELSE o.customer_order_seq_number
                END AS hat_id_with_customer,
                os.order_status,
                o.isurgent,
                c.name customer_name,
                o.ordering_customer_name ordering_customer,
                concat(ch.original_wing_name, ' ', rm_wall.name, ' ', rm_wall.color) wall,
            o.kippa_size,
            o.diameter_inches,
            o.wing_quantity,
            concat(rm_crown.name, ' ', rm_crown.color) crown,
            ch.crown_visible,
            ch.crown_length,
            w.knife,
            COALESCE(k.name, CAST(w.knife AS CHAR)) knife_name,
            o.white_hair_notes,
            o.white_hair,
            concat(rm_tails_r.name, ' ', rm_tails_r.color) tails_r,
            concat(rm_tails_l.name, ' ', rm_tails_l.color) tails_l,
            o.tails_overdraft_r tails_overdraft_r,
            o.tails_overdraft_l tails_overdraft_l,
            ch.tails_allocation_id_r,
            ch.tails_allocation_id_l,
            os.date,
            o.order_notes
        from 
            customer_hats ch 
            left join orders o on o.customer_hat_id = ch.id
            left join customers c on ch.customer_id = c.id
            left join orders_status os on os.order_id = o.id
            left join wings w on ch.wing_id = w.id
            left join knives k on w.knife_id = k.id
            left join raw_materials rm_wall on ch.hat_material_id=rm_wall.id
            left join raw_materials rm_crown on ch.crown_material_id=rm_crown.id
            left join raw_materials rm_tails_r on ch.tails_material_id_r=rm_tails_r.id
            left join raw_materials rm_tails_l on ch.tails_material_id_l=rm_tails_l.id
        where c.is_disabled=0 and os.id = (select os2.id from orders_status os2 where os2.order_id = o.id order by os2.date desc, os2.id desc limit 1)
    ${(customer_filter=='')? ('') : (' and ' + customer_filter)}`;

    // filter and sort what the select returned (by the names of its columns)
    const { where: text_filter, params: filter_params, orderBy: column_order } = buildListQuery(list, ORDERS_LIST_COLUMNS, ORDERS_DEFAULT_SORT);
    const conditions = [];
    const params = [...filter_params];
    if(text_filter) {
        conditions.push(text_filter.replace(/^WHERE /, ''));
    }
    if(typeof list.status === 'string' && ORDER_STATUSES.includes(list.status)) {
        conditions.push('order_status = ?');
        params.push(list.status);
    }
    if(list.urgent === '1' || list.urgent === 'true' || list.urgent === 1 || list.urgent === true) {
        conditions.push('isurgent = 1');
    }
    const where = (conditions.length > 0) ? `WHERE ${conditions.join(' AND ')}` : '';

    let orderBy = column_order;
    if(typeof list.sort_column === 'string' && Object.prototype.hasOwnProperty.call(ORDERS_SORT_ONLY, list.sort_column)) {
        const direction = String(list.sort_direction).toLowerCase() === 'desc' ? 'DESC' : 'ASC';
        orderBy = `ORDER BY ${ORDERS_SORT_ONLY[list.sort_column]} ${direction}, ${ORDERS_DEFAULT_SORT}`;
    }

    const rows = await db.query(`select * from (${orders_select}) orders_list ${where} ${orderBy} ${subset}`, params);

    const total = await db.query(`select count(*) as count from (${orders_select}) orders_list ${where}`, params);
    const total_records = total[0].count;

    const total_pages = Math.ceil(total_records / perPage);
    const data = helper.emptyOrRows(rows);
    const meta = {page, total_records, total_pages};

    return {
        data,
        meta
    }
}


async function get_order_details(order_id, currentUserId){

    //check the order exists, and who the customer is and check permissiosn (before running the heavy query)
    let order_customer_id=-1;
    const order_rec = helper.emptyOrSingle(await db.query(
        `select ch.customer_id from orders o inner join customer_hats ch on o.customer_hat_id=ch.id where o.id=(?);`,
        [order_id]));
    if(helper.isEmptyObj(order_rec)){
        throw i18n.translatable_error(404, 'server:orders.invalid_order');
    }
    else {
        order_customer_id = order_rec["customer_id"];
    }
    if(!await can_user_access_customer_orders(currentUserId, order_customer_id, "R")){
        throw i18n.translatable_error(403, 'server:orders.not_allowed_access');
    }

    const rows = await db.query(
    `select 
        o.id,
        CASE WHEN c.customer_code IS NOT NULL 
            THEN concat(c.customer_code, o.customer_order_seq_number)
            ELSE o.customer_order_seq_number
        END AS hat_id_with_customer,
        #os.order_status,
        o.isurgent,
        c.name customer_name,
        
        (SELECT MIN(date) FROM orders_status WHERE order_id = o.id) AS create_date,
        (SELECT MAX(date) FROM orders_status WHERE order_id = o.id) AS last_update_date,
        (SELECT order_status FROM orders_status WHERE order_id = o.id ORDER BY date DESC LIMIT 1) AS last_status,
        
        ch.original_wing_name wing_name,
        rm_wall.name wall_material,
        rm_wall.color wall_material_color,

        o.kippa_size,
        o.diameter_inches,
        o.wing_quantity,

        rm_crown.name crown_material,
        rm_crown.color crown_material_color,
        
        ch.wall_allocation_id,
        ch.crown_allocation_id,
        ch.tails_allocation_id_l,
        ch.tails_allocation_id_r,

        ch.crown_visible,
        ch.crown_length,
        w.knife,
        o.white_hair_notes,
        o.white_hair,

        rm_tails_l.name h_material_l,
        rm_tails_l.color h_material_color_l,
        rm_tails_r.name h_materiall_r,
        rm_tails_r.color h_material_color_r,

        ch.shorten_top_by shorten_top_by,
        ch.shorten_crown_by shorten_crown_by,
        ch.tails_overdraft_l tails_overdraft_l,
        ch.tails_overdraft_r tails_overdraft_r,
        ch.mayler_width mayler_width,
        ch.hl_width  hl_width,
        ch.hr_width  hr_width,
        o.order_notes order_notes,
        ch.order_date original_order_date,
        ch.wing_id wing_id,
        w.knife_id knife_id,
        w.split_l1 split_l1, w.top_tilt top_tilt, w.top_opening top_opening,
        k.name knife_name,
        k.width_cm knife_width_cm

        from orders o
        left join customer_hats ch on o.customer_hat_id=ch.id
        left join customers c on ch.customer_id=c.id
        #left join orders_status os on os.order_id = o.id
        left join wings w on ch.wing_id = w.id
        left join knives k on w.knife_id = k.id
        left join raw_materials rm_wall on ch.hat_material_id=rm_wall.id
        left join raw_materials rm_crown on ch.crown_material_id=rm_crown.id
        left join raw_materials rm_tails_l on ch.tails_material_id_l=rm_tails_l.id
        left join raw_materials rm_tails_r on ch.tails_material_id_r=rm_tails_r.id
        where o.id=${order_id}`);

    let order_details = helper.emptyOrSingle(rows);

    if(!helper.isEmptyObj(order_details)) {
        const wing_babies = await db.query(
          `
            select  wb.id, wb.parent_wing_id, wb.position, wb.length from (
            select id, parent_wing_id, position, length, REGEXP_SUBSTR(position, '^[^\\d]+') pos_name, CAST(REGEXP_SUBSTR(position, '\\d+') as unsigned) pos_num 
            from wings_babies
            where parent_wing_id=${order_details["wing_id"]}
            order by pos_name, pos_num) wb;          
          `);
        const babies = helper.emptyOrRows(wing_babies);
        order_details.babies = babies;          
    }

    return order_details;
}

// The statuses an order has had, the latest first: which status, when, the notes and who changed it.
async function get_order_status_history(order_id, currentUserId){
    const order_rec = helper.emptyOrSingle(await db.query(
        `select ch.customer_id from orders o inner join customer_hats ch on o.customer_hat_id=ch.id where o.id=(?);`,
        [order_id]));
    if(helper.isEmptyObj(order_rec)){
        throw i18n.translatable_error(404, 'server:orders.invalid_order');
    }
    if(!await can_user_access_customer_orders(currentUserId, order_rec["customer_id"], "R")){
        throw i18n.translatable_error(403, 'server:orders.not_allowed_access');
    }
    return helper.emptyOrRows(await db.query(
        `select os.id, os.date, os.order_status, os.notes, os.updated_by, CONCAT_WS(' ', u.firstname, u.lastname) updated_by_name
        from orders_status os
            left join users u on u.id = os.updated_by
        where os.order_id=(?)
        order by os.date desc, os.id desc`,
        [order_id]));
}

async function update_order_property(propertyDetails, currentUserId, active_connection=null){

    //check the order exists, and who the customer is and check permissiosn (before running the heavy query)
    let order_customer_id=-1;
    const order_rec = helper.emptyOrSingle(await db.query(
        `select ch.customer_id from orders o inner join customer_hats ch on o.customer_hat_id=ch.id where o.id=(?);`,
        [propertyDetails["order_id"]]));
    if(helper.isEmptyObj(order_rec)){
        throw i18n.translatable_error(404, 'server:orders.invalid_order');
    }
    else {
        order_customer_id = order_rec["customer_id"];
    }
    if(!await can_user_access_customer_orders(currentUserId, order_customer_id, "U")){
        throw i18n.translatable_error(403, 'server:orders.not_allowed_update');
    }    


    let self_executing = false;
    if(!active_connection) {
        active_connection = await db.trasnaction_start();
        self_executing = true;
    }
    try {    
        //order_id, property, value
        const order_id = propertyDetails["order_id"];
        const propertyName = propertyDetails["property"];
        const propertyValue = propertyDetails["value"];
        let query = "";
        let params = [];
        let bool_value = false;

        switch(propertyName) {
            case "isurgent":
                bool_value = helper.var_to_bool(propertyValue);
                query = `update orders set isurgent=(?) where id=(?)`;
                params = [ bool_value, order_id ];
                break;
            case "white_hair":
                bool_value = helper.var_to_bool(propertyValue);
                query = `update orders set white_hair=(?) where id=(?)`;
                params = [ bool_value, order_id ];
                break;
            case "white_hair_notes":
            case "order_notes":
                query = `update orders set ${propertyName}=(?) where id=(?)`;
                params = [ propertyValue, order_id ];
                break;
        }
        if(query != ""){
            await db.transaction_query(query, params, active_connection);
        }
        await db.transaction_commit(active_connection);
        return { "value": propertyValue };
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

// Changes the status of an order: a new record in orders_status (the latest record is the current status).
// The change must be one the current status allows (STATUS_TRANSITIONS).
async function change_order_status(order_id, new_status, notes, currentUserId, active_connection=null){

    const order_rec = helper.emptyOrSingle(await db.query(
        `select ch.customer_id from orders o inner join customer_hats ch on o.customer_hat_id=ch.id where o.id=(?);`,
        [order_id]));
    if(helper.isEmptyObj(order_rec)){
        throw i18n.translatable_error(404, 'server:orders.invalid_order');
    }
    if(!await can_user_change_order_status(currentUserId)){
        throw i18n.translatable_error(403, 'server:orders.status_change_not_permitted');
    }
    if(!ORDER_STATUSES.includes(new_status)){
        throw i18n.translatable_error(400, 'server:orders.invalid_status');
    }
    notes = (typeof notes === 'string') ? notes.trim().substring(0, 255) : '';

    let self_executing = false;
    if(!active_connection) {
        active_connection = await db.trasnaction_start();
        self_executing = true;
    }
    try {
        // the order is locked, so that two changes at once cannot both start from the same status
        await db.transaction_query(`select id from orders where id=(?) for update`, [order_id], active_connection);
        const current = helper.emptyOrSingle(await db.transaction_query(
            `select order_status from orders_status where order_id=(?) order by date desc, id desc limit 1`,
            [order_id], active_connection));
        const current_status = helper.isEmptyObj(current) ? null : current["order_status"];
        if(!current_status || !(STATUS_TRANSITIONS[current_status] || []).includes(new_status)){
            throw i18n.translatable_error(409, 'server:orders.status_change_not_allowed', { from: current_status, to: new_status });
        }

        const date = new Date();
        await db.transaction_query(
            `insert into orders_status (order_id, date, order_status, notes, updated_by) values ((?),(?),(?),(?),(?))`,
            [order_id, date, new_status, (notes == '') ? null : notes, currentUserId],
            active_connection);
        if(self_executing) {
            await db.transaction_commit(active_connection);
        }
        return { order_status: new_status, date };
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
    create,
    change_order_status,
    get_order_status_history,
    get_orders_list,
    get_order_details,
    update_order_property
}