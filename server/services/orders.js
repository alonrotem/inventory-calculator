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
const { buildListQuery, columnCondition } = require('./list-query');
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

    // Only the wings of the hats which the wall and crown allocations cover (babies_covered: also when the hat is tentative because of its tails)
    // take their babies from the allocations; a hat without babies_covered takes them when it is not tentative.
    const covered_wings = customerHat.single_hat_orders
        .filter(hat_order => hat_order.babies_covered ?? !hat_order.is_tentative)
        .reduce((sum, hat_order) => sum + (hat_order.wing_quantity * hat_order.num_of_hats), 0);
    const is_tentative = !(covered_wings > 0);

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
        // (not assigned to customers: the wing it was made from is the one which the customers choose from)
        customerHat.wing.id = 0;
        customerHat.wing.customers = [];
        let wing_info =  await wings.save(customerHat.wing, active_connection);
        wing_id = wing_info.wing_id;


        //reduce the material from the customer's banks
        if(!is_tentative){
            babies_moved = await customers.moveBabiesToOrder(
                wing_id,
                covered_wings,
                customerHat.wall_allocation_id,
                customerHat.crown_allocation_id,
                active_connection
            );
        }
    }

    // The tails: half of the wings on each side. This is independent of the order being tentative (which is only about the wall/crown banks):
    // whatever tails the allocation has move from the remaining quantity to tails_in_orders, and what is missing is the overdraft (shared out between the orders below).
    const tails_per_side = total_num_of_wings/2;
    const overdraft_r = await customers.moveTailsToOrder(
        customerHat.tails_allocation_id_r,
        tails_per_side,
        active_connection);
    const overdraft_l = await customers.moveTailsToOrder(
        customerHat.tails_allocation_id_l,
        tails_per_side,
        active_connection);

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
            mayler_width,
            hr_width,
            hl_width,
            crown_visible,
            crown_length,
            hair_extensions,
            order_date
        )
        VALUES 
        ((?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?),(?)) as new_hats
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
            mayler_width=new_hats.mayler_width,
            hr_width=new_hats.hr_width,
            hl_width=new_hats.hl_width,
            crown_visible=new_hats.crown_visible,
            crown_length=new_hats.crown_length,
            hair_extensions=new_hats.hair_extensions,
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
            customerHat.mayler_width,
            customerHat.hr_width,
            customerHat.hl_width,
            customerHat.crown_visible,
            customerHat.crown_length,
            hair_extensions_json(customerHat.hair_extensions),
            customerHat.order_date
        ],
        active_connection
    );
    hat_id = (customerHat.id == 0)? hat_save.insertId : customerHat.id;
    if(covered_wings > 0){
        // a tentative order which took its babies has them reserved (see get_reserved_segments)
        await db.transaction_query(`update customer_hats set reserved_segments=(?) where id=(?)`, [JSON.stringify(SEGMENTS), hat_id], active_connection);
    }

    // the material ledger: the babies (not for tentative orders) and the tails which moved from their allocations to this order
    if(!is_tentative){
        await transaction_history.track_babies_to_order(active_connection, {
            allocation_id: customerHat.wall_allocation_id, customer_hat_id: hat_id,
            babies: babies_moved?.wall, user: currentUserId, wing_id
        });
        await transaction_history.track_babies_to_order(active_connection, {
            allocation_id: customerHat.crown_allocation_id, customer_hat_id: hat_id,
            babies: babies_moved?.crown, user: currentUserId, wing_id
        });
    }
    await transaction_history.track_tails_to_order(active_connection, {
        allocation_id: customerHat.tails_allocation_id_r, customer_hat_id: hat_id,
        count: tails_per_side - overdraft_r, user: currentUserId, side: 'r'
    });
    await transaction_history.track_tails_to_order(active_connection, {
        allocation_id: customerHat.tails_allocation_id_l, customer_hat_id: hat_id,
        count: tails_per_side - overdraft_l, user: currentUserId, side: 'l'
    });

    let order_seq_id = 1;
    const order_seq_number_rec_query = await db.query(`
        select order_seq_number from customers where id=${customerHat.customer_id}`
    );
    const order_seq_number_rec = helper.emptyOrSingle(order_seq_number_rec_query);        
    if(!helper.isEmptyObj(order_seq_number_rec)) {
        order_seq_id = parseInt(order_seq_number_rec["order_seq_number"]);
    }
    const original_order_seq = order_seq_id;

    // The tails that were moved from the allocations go to the first order, then to the second one, and so on.
    // When there are no more tails, the rest of the order's tails are its overdraft.
    let available_tails_r = tails_per_side - overdraft_r;
    let available_tails_l = tails_per_side - overdraft_l;

    // save individual hat orders
    if(customerHat.single_hat_orders && customerHat.single_hat_orders.length > 0){

        //customerHat.single_hat_orders.forEach(async single_hat_order => {
        for(let i=0; i < customerHat.single_hat_orders.length; i++){
            let single_hat_order = customerHat.single_hat_orders[i];
            
            let id = 0;//(single_hat_order.id < 0)? 0: single_hat_order.id;
            let num_of_hats = (single_hat_order.num_of_hats <= 0)? 1 : single_hat_order.num_of_hats;

            // half of the wings of the order on each side
            const order_tails_per_side = (single_hat_order.wing_quantity * num_of_hats) / 2;
            const rec_overdraft_r = Math.max(order_tails_per_side - available_tails_r, 0);
            available_tails_r = Math.max(available_tails_r - order_tails_per_side, 0);
            const rec_overdraft_l = Math.max(order_tails_per_side - available_tails_l, 0);
            available_tails_l = Math.max(available_tails_l - order_tails_per_side, 0);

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
                        rec_overdraft_l,
                        rec_overdraft_r,
                        customerHat.isurgent,
                        customerHat.white_hair,
                        customerHat.white_hair_notes,
                        customerHat.order_notes
                    ],
                    active_connection
            );

            order_seq_id++;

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

// ---------- the babies of an order, and the ones missing from its allocations ----------

// the statuses in which an order can still be edited
const EDITABLE_STATUSES = ['new', 'tentative'];
const same_length = 'abs(length - (?)) < 0.001';

// customer_hats.missing_babies: [{ segment: 'wall'|'crown', length, count, positions: ['L4', ...] }]
// The hair extensions of a hat, as the JSON that is stored: {length, positions}, or null when there are none.
// length: 0.5 to 3 cm in steps of 0.5; positions: L babies (L9, L8, ...).
function hair_extensions_json(value){
    if(!value){
        return null;
    }
    const extensions = (typeof value === 'string') ? (() => { try { return JSON.parse(value); } catch(error) { return null; } })() : value;
    const length = Math.round(Number(extensions?.length) * 2) / 2;
    const positions = Array.isArray(extensions?.positions) ? [...new Set(extensions.positions.map(p => String(p).toUpperCase()))] : [];
    if(!(length >= 0.5 && length <= 3) || positions.length == 0 || positions.some(p => !/^L\d{1,3}$/.test(p))){
        return null;
    }
    return JSON.stringify({ length, positions });
}

// the hair extensions as the client gets them: {length, positions}, or null
function hair_extensions_from_db(value){
    const json = hair_extensions_json(value);
    return json ? JSON.parse(json) : null;
}

function parse_missing(value){
    if(!value){
        return [];
    }
    try {
        const list = (typeof value === 'string') ? JSON.parse(value) : value;
        return Array.isArray(list) ? list : [];
    }
    catch(error){
        logger.error(`Invalid missing_babies value: ${error.message}`);
        return [];
    }
}

// An order which started as tentative never took babies from the allocations
async function order_was_tentative(order_id, conn){
    const first_status = helper.emptyOrSingle(await db.transaction_query(
        `select order_status from orders_status where order_id=(?) order by date asc, id asc limit 1`,
        [order_id], conn));
    return !helper.isEmptyObj(first_status) && first_status["order_status"] === 'tentative';
}

const SEGMENTS = ['wall', 'crown'];

// The parts of an order (wall, crown) which took their babies from their allocations: all of them, unless the order started as
// tentative; then those whose allocation was picked since (customer_hats.reserved_segments).
async function get_reserved_segments(order_id, hat_reserved, conn){
    return (await order_was_tentative(order_id, conn)) ? SEGMENTS.filter(s => parse_missing(hat_reserved).includes(s)) : [...SEGMENTS];
}

// Orders placed together share their hat: before changing it for one of them, that one gets a hat of its own, so the others stay
// as they were. Returns the id of the hat of the order.
async function give_order_own_hat(order_id, hat_id, conn){
    const others = helper.emptyOrSingle(await db.transaction_query(
        `select count(*) count from orders where customer_hat_id=(?) and id<>(?)`, [hat_id, order_id], conn));
    if(!(Number(others.count) > 0)){
        return hat_id;
    }
    const columns = `hat_material_id, crown_material_id, tails_material_id_r, tails_material_id_l, wing_id, original_wing_name, customer_id,
        shorten_top_by, shorten_crown_by, wall_allocation_id, crown_allocation_id, tails_allocation_id_r, tails_allocation_id_l,
        mayler_width, hr_width, hl_width, crown_visible, crown_length, hair_extensions, order_date, missing_babies, reserved_segments`;
    const copy = await db.transaction_query(
        `insert into customer_hats (${columns}) select ${columns} from customer_hats where id=(?)`, [hat_id], conn);
    await db.transaction_query(`update orders set customer_hat_id=(?) where id=(?)`, [copy.insertId, order_id], conn);
    return copy.insertId;
}

// How many of the missing babies are still not in their allocations (still_missing). Nothing is moved.
// `query` reads either on its own or inside a transaction.
async function with_current_stock(missing, hat, query){
    const left = {};     // what each allocation has of each length: the wall and the crown may share an allocation
    const result = [];
    for(const entry of missing){
        const allocation_id = Number(entry.segment === 'crown' ? hat.crown_allocation_id : hat.wall_allocation_id) || 0;
        const key = `${allocation_id}|${entry.length}`;
        if(!(key in left)){
            const stock = helper.emptyOrSingle(await query(
                `select coalesce(sum(greatest(quantity, 0)), 0) quantity from allocation_babies where allocation_id=(?) and ${same_length}`,
                [allocation_id, entry.length]));
            left[key] = Number(stock.quantity) || 0;
        }
        const found = Math.min(left[key], entry.count);
        left[key] -= found;
        result.push({ ...entry, still_missing: entry.count - found });
    }
    return result;
}

// Moves what an allocation has of the needed babies ([{ length, count }]) to the orders.
// Returns what was moved, and what the allocation does not have.
async function take_babies(allocation_id, needs, conn){
    const taken = [];
    const missing = [];
    for(const need of needs){
        const rows = helper.emptyOrRows(await db.transaction_query(
            `select id, quantity from allocation_babies where allocation_id=(?) and ${same_length} order by id for update`,
            [Number(allocation_id) || 0, need.length], conn));
        let wanted = need.count;
        for(const row of rows){
            const count = Math.min(Math.max(Number(row.quantity) || 0, 0), wanted);
            if(count <= 0){
                continue;
            }
            await db.transaction_query(
                `update allocation_babies set quantity = quantity - (?), quantity_in_pending_orders = quantity_in_pending_orders + (?) where id=(?)`,
                [count, count, row.id], conn);
            wanted -= count;
        }
        if(wanted < need.count){
            taken.push({ length: need.length, count: need.count - wanted });
        }
        if(wanted > 0){
            missing.push({ ...need, count: wanted });
        }
    }
    return { taken, missing };
}

// What a wing needs of each length (wall or crown) for `wings` wings.
// The positions that changed (compared to old_lengths: position -> length) come first: they are the ones shown as missing.
function babies_needed(babies, is_crown, wings, old_lengths){
    const by_length = new Map();
    for(const baby of babies){
        if(baby.position.toUpperCase().startsWith('C') !== is_crown){
            continue;
        }
        if(!by_length.has(baby.length)){
            by_length.set(baby.length, []);
        }
        by_length.get(baby.length).push(baby.position);
    }
    return [...by_length.entries()].map(([length, positions]) => ({
        length,
        count: positions.length * wings,
        positions: positions.sort((a, b) => Number(old_lengths[a] === length) - Number(old_lengths[b] === length))
    }));
}

// Changes an order which is still new or tentative: the wing, the number of wings and the measurements. The materials and the
// allocations stay. What the order had taken goes back to the allocations, and what it needs now is taken.
// Babies which the allocations do not have are recorded on the hat, and the order is put on hold.
async function update(order_id, changes, currentUserId){
    const order_rec = helper.emptyOrSingle(await db.query(
        `select ch.customer_id from orders o inner join customer_hats ch on o.customer_hat_id=ch.id where o.id=(?);`,
        [order_id]));
    if(helper.isEmptyObj(order_rec)){
        throw i18n.translatable_error(404, 'server:orders.invalid_order');
    }
    // whoever may place orders for the customer may edit them
    if(!await can_user_access_customer_orders(currentUserId, order_rec["customer_id"], "C")){
        throw i18n.translatable_error(403, 'server:orders.not_allowed_update');
    }

    const wing = changes?.wing;
    const wing_quantity = Number(changes?.wing_quantity);
    const babies = Array.isArray(wing?.babies) ? wing.babies.map(b => ({ ...b, position: String(b.position), length: Number(b.length) })) : [];
    if(!Number.isInteger(wing_quantity) || wing_quantity <= 0 || babies.length == 0 || babies.some(b => !(b.length > 0))){
        throw i18n.translatable_error(400, 'server:orders.invalid_update');
    }

    const conn = await db.trasnaction_start();
    try {
        await db.transaction_query(`select id from orders where id=(?) for update`, [order_id], conn);
        const current = helper.emptyOrSingle(await db.transaction_query(
            `select order_status from orders_status where order_id=(?) order by date desc, id desc limit 1`,
            [order_id], conn));
        if(!EDITABLE_STATUSES.includes(current.order_status)){
            throw i18n.translatable_error(409, 'server:orders.edit_not_allowed');
        }
        const read_order = async () => helper.emptyOrSingle(await db.transaction_query(
            `select o.num_of_hats, ch.id hat_id, ch.wing_id, ch.original_wing_name, ch.wall_allocation_id, ch.crown_allocation_id,
                ch.tails_allocation_id_l, ch.tails_allocation_id_r, ch.reserved_segments
            from orders o inner join customer_hats ch on ch.id = o.customer_hat_id
            where o.id=(?)`,
            [order_id], conn));
        const before = await read_order();
        const old_lengths = {};
        for(const b of helper.emptyOrRows(await db.transaction_query(
            `select position, length from wings_babies where parent_wing_id=(?)`, [before.wing_id], conn))){
            old_lengths[b.position] = Number(b.length);
        }
        const reserved = await get_reserved_segments(order_id, before.reserved_segments, conn);

        await return_order_material(order_id, currentUserId, conn);
        const order = await read_order();     // an allocation which did not exist anymore was replaced

        const hat_id = await give_order_own_hat(order_id, order.hat_id, conn);

        // the changed wing is saved as a new one, which belongs to this order only
        const saved_wing = await wings.save({
            ...wing, id: 0, customers: [],
            // named after the wing the order was made from, and not after the name of its current wing (which has its own postfix)
            name: `${String(before.original_wing_name || wing.name || 'order').substring(0, 200)} #${order_id}-${Date.now()}`,
            babies: babies.map(b => ({ ...b }))
        }, conn);
        const wing_id = saved_wing.wing_id;

        const num_of_hats = Number(order.num_of_hats) > 0 ? Number(order.num_of_hats) : 1;
        const total_wings = wing_quantity * num_of_hats;

        // the tails: half of the wings on each side, what is missing is the overdraft
        const tails_per_side = total_wings / 2;
        const overdraft_r = await customers.moveTailsToOrder(order.tails_allocation_id_r, tails_per_side, conn);
        const overdraft_l = await customers.moveTailsToOrder(order.tails_allocation_id_l, tails_per_side, conn);
        for(const [side, allocation_id, overdraft] of [['r', order.tails_allocation_id_r, overdraft_r], ['l', order.tails_allocation_id_l, overdraft_l]]){
            await transaction_history.track_tails_to_order(conn, {
                allocation_id, customer_hat_id: hat_id, count: tails_per_side - overdraft, user: currentUserId, side
            });
        }

        const missing = [];
        for(const [segment, allocation_id] of [['wall', order.wall_allocation_id], ['crown', order.crown_allocation_id]]){
            if(reserved.includes(segment)){
                const result = await take_babies(allocation_id, babies_needed(babies, segment === 'crown', total_wings, old_lengths), conn);
                await transaction_history.track_babies_to_order(conn, {
                    allocation_id, customer_hat_id: hat_id, babies: result.taken, user: currentUserId, wing_id
                });
                missing.push(...result.missing.map(m => ({ segment, ...m })));
            }
        }

        await db.transaction_query(
            `update customer_hats set wing_id=(?), shorten_top_by=(?), shorten_crown_by=(?), mayler_width=(?), hr_width=(?), hl_width=(?),
                crown_visible=(?), crown_length=(?), hair_extensions=(?), missing_babies=(?)
            where id=(?)`,
            [wing_id, changes.shorten_top_by ?? 0, changes.shorten_crown_by ?? 0, changes.mayler_width, changes.hr_width, changes.hl_width,
                changes.crown_visible ?? 0, changes.crown_length ?? 0, hair_extensions_json(changes.hair_extensions),
                missing.length ? JSON.stringify(missing) : null, hat_id], conn);
        await db.transaction_query(
            `update orders set wing_quantity=(?), kippa_size=(?), diameter_inches=(?), white_hair=(?), white_hair_notes=(?),
                tails_overdraft_l=(?), tails_overdraft_r=(?)
            where id=(?)`,
            [wing_quantity, changes.kippa_size, changes.diameter_inches, helper.var_to_bool(changes.white_hair), changes.white_hair_notes ?? null,
                overdraft_l, overdraft_r, order_id], conn);
        // the previous wing is not needed anymore, unless another hat still has it
        await wings.remove_unused([before.wing_id], conn);

        // a tentative order which still has an allocation to pick stays tentative, so that it can be picked
        const order_status = (missing.length && !(current.order_status === 'tentative' && reserved.length < SEGMENTS.length)) ?
            'onhold' : current.order_status;
        await db.transaction_query(
            `insert into orders_status (order_id, date, order_status, notes, updated_by) values ((?),(?),(?),(?),(?))`,
            [order_id, new Date(), order_status, i18n.tr(order_status === 'onhold' ? 'server:orders.edited_missing' : 'server:orders.edited'), currentUserId], conn);

        await db.transaction_commit(conn);
        return {
            message: i18n.tr(order_status === 'onhold' ? 'server:orders.updated_onhold' : 'server:orders.updated'),
            order_status,
            missing_babies: missing
        };
    }
    catch(error){
        logger.error(error.message);
        await db.transaction_rollback(conn);
        throw(error);
    }
    finally {
        await db.transaction_release(conn);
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
// the columns that have a filter of their own: the request has them by name, with a number or a comparison (e.g. 42, >40, <=45)
const ORDERS_NUMBER_FILTERS = {
    total_height: { type: 'number', sql: 'total_height' },
    crown_longest: { type: 'number', sql: 'crown_longest' },
    top_length: { type: 'number', sql: 'top_length' }
};
// columns that can only be sorted (they are filtered by their own controls, or not at all)
const ORDERS_SORT_ONLY = {
    total_height: 'total_height',
    crown_longest: 'crown_longest',
    top_length: 'top_length',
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
            wb_summary.crown_longest,
            wb_summary.top_length,
            ROUND(COALESCE(k.width_cm, w.knife, 0) + COALESCE(wb_summary.l1_length, 0) + COALESCE(wb_summary.crown_longest, 0), 2) total_height,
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
            left join (
                select parent_wing_id,
                    max(case when position like 'C%' then length end) crown_longest,
                    max(case when position = 'TOP' then length end) top_length,
                    max(case when position = 'L1' then length end) l1_length
                from wings_babies
                group by parent_wing_id
            ) wb_summary on wb_summary.parent_wing_id = ch.wing_id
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
    for(const [name, column] of Object.entries(ORDERS_NUMBER_FILTERS)) {
        const expression = typeof list[name] === 'string' ? list[name].trim() : '';
        if(expression) {
            const condition = columnCondition(column, expression);
            conditions.push(condition.sql);
            params.push(...condition.params);
        }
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
        (COALESCE(rm_wall.thick_outline_in_print, 0) OR COALESCE(rm_crown.thick_outline_in_print, 0)) AS thick_outline_in_print,
        
        ch.wall_allocation_id,
        ch.crown_allocation_id,
        ch.tails_allocation_id_l,
        ch.tails_allocation_id_r,

        ch.crown_visible,
        ch.crown_length,
        wb_summary.crown_longest,
        wb_summary.top_length,
        ROUND(COALESCE(k.width_cm, w.knife, 0) + COALESCE(wb_summary.l1_length, 0) + COALESCE(wb_summary.crown_longest, 0), 2) total_height,
        w.knife,
        o.white_hair_notes,
        o.white_hair,

        rm_tails_l.name h_material_l,
        rm_tails_l.color h_material_color_l,
        rm_tails_r.name h_materiall_r,
        rm_tails_r.color h_material_color_r,

        ch.shorten_top_by shorten_top_by,
        ch.shorten_crown_by shorten_crown_by,
        o.tails_overdraft_l tails_overdraft_l,
        o.tails_overdraft_r tails_overdraft_r,
        ch.mayler_width mayler_width,
        ch.hl_width  hl_width,
        ch.hr_width  hr_width,
        o.order_notes order_notes,
        ch.order_date original_order_date,
        ch.wing_id wing_id,
        ch.customer_id customer_id,
        ch.hat_material_id, ch.crown_material_id, ch.tails_material_id_l, ch.tails_material_id_r,
        ch.hair_extensions,
        ch.missing_babies,
        ch.reserved_segments,
        o.num_of_hats,
        w.knife_id knife_id,
        w.split_l1 split_l1, w.top_tilt top_tilt, w.top_opening top_opening, w.crown_tilt crown_tilt, w.left_tilt left_tilt, w.right_tilt right_tilt,
        k.name knife_name,
        k.width_cm knife_width_cm

        from orders o
        left join customer_hats ch on o.customer_hat_id=ch.id
        left join customers c on ch.customer_id=c.id
        #left join orders_status os on os.order_id = o.id
        left join wings w on ch.wing_id = w.id
        left join knives k on w.knife_id = k.id
        left join (
            select parent_wing_id,
                max(case when position like 'C%' then length end) crown_longest,
                max(case when position = 'TOP' then length end) top_length,
                max(case when position = 'L1' then length end) l1_length
            from wings_babies
            group by parent_wing_id
        ) wb_summary on wb_summary.parent_wing_id = ch.wing_id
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
        order_details.hair_extensions = hair_extensions_from_db(order_details.hair_extensions);

        // the missing babies, as the allocations are now
        order_details.missing_babies = await with_current_stock(parse_missing(order_details.missing_babies), order_details, db.query);
        const first_status = helper.emptyOrSingle(await db.query(
            `select order_status from orders_status where order_id=(?) order by date asc, id asc limit 1`, [order_id]));
        order_details.pending_segments = first_status.order_status !== 'tentative' ? [] :
            SEGMENTS.filter(s => !parse_missing(order_details.reserved_segments).includes(s));
        delete order_details.reserved_segments;
        order_details.babies_reserved = order_details.pending_segments.length === 0;
        order_details.can_pick_allocations = order_details.last_status === 'tentative' &&
            await can_user_access_customer_orders(currentUserId, order_customer_id, "C");
        order_details.can_edit = EDITABLE_STATUSES.includes(order_details.last_status) &&
            await can_user_access_customer_orders(currentUserId, order_customer_id, "C");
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

// Does the user have one of the permissions on the 'orders' area? (the 'orders_resources_by_customer_id' area does not count)
async function user_has_orders_area_permission(user_id, letters){
    const permissions = helper.emptyOrRows(await db.query(
        `select rp.permissions
        from
            role_permissions rp
            inner join user_roles ur on rp.role_id=ur.role_id
        where
            ur.user_id=(?) and rp.area='orders'`,
        [user_id]));
    return permissions.some(p => letters.some(letter => (p["permissions"] || '').indexOf(letter) >= 0));
}

// The four segments of a hat, and the columns of customer_hats which say where the material of each one comes from
const MATERIAL_SEGMENTS = [
    { segment: 'wall',  allocation: 'wall_allocation_id',    material: 'hat_material_id' },
    { segment: 'crown', allocation: 'crown_allocation_id',   material: 'crown_material_id' },
    { segment: 'hl',    allocation: 'tails_allocation_id_l', material: 'tails_material_id_l' },
    { segment: 'hr',    allocation: 'tails_allocation_id_r', material: 'tails_material_id_r' }
];

// Where the material of each segment of the hat of an order (wall, crown, hl, hr) comes from:
// the allocation, its bank, the purchase (vendor, date) and the material (name, color).
// An allocation which was deleted since is found by the material ledger (allocation_deleted: true).
async function get_order_material_sources(order_id, currentUserId){
    const hat = helper.emptyOrSingle(await db.query(
        `select ch.* from orders o inner join customer_hats ch on o.customer_hat_id=ch.id where o.id=(?);`,
        [order_id]));
    if(helper.isEmptyObj(hat)){
        throw i18n.translatable_error(404, 'server:orders.invalid_order');
    }
    if(!await user_has_orders_area_permission(currentUserId, ['R'])){
        throw i18n.translatable_error(403, 'server:orders.not_allowed_access');
    }

    const result = [];
    for(const seg of MATERIAL_SEGMENTS){
        const allocation_id = Number(hat[seg.allocation]) || 0;
        let material_id = Number(hat[seg.material]) || 0;
        const entry = {
            segment: seg.segment,
            allocation_id,
            allocation_deleted: false,
            bank_id: null,
            purchase_id: null,
            vendor_name: null,
            purchased_at: null,
            material_id: null,
            material_name: null,
            material_color: null
        };
        if(allocation_id > 0){
            const live = helper.emptyOrSingle(await db.query(
                `select cb.id bank_id, rmp.id purchase_id, rmp.vendor_name, rmp.purchased_at, rmp.raw_material_id
                from customer_banks_allocations a
                    inner join customer_banks cb on cb.id = a.customer_bank_id
                    inner join raw_material_purchases rmp on rmp.id = cb.raw_material_purchase_id
                where a.id=(?)`,
                [allocation_id]));
            if(!helper.isEmptyObj(live)){
                entry.bank_id = live.bank_id;
                entry.purchase_id = live.purchase_id;
                entry.vendor_name = live.vendor_name;
                entry.purchased_at = live.purchased_at;
                material_id = live.raw_material_id || material_id;
            }
            else {
                // the allocation does not exist anymore: the ledger remembers where it was
                entry.allocation_deleted = true;
                const old = helper.emptyOrSingle(await db.query(
                    `select customer_bank_id, purchase_id, raw_material_id
                    from transaction_history
                    where allocation_id=(?) and purchase_id is not null
                    order by id desc limit 1`,
                    [allocation_id]));
                if(!helper.isEmptyObj(old)){
                    entry.bank_id = old.customer_bank_id;
                    entry.purchase_id = old.purchase_id;
                    material_id = old.raw_material_id || material_id;
                    const purchase = helper.emptyOrSingle(await db.query(
                        `select vendor_name, purchased_at from raw_material_purchases where id=(?)`,
                        [old.purchase_id]));
                    if(!helper.isEmptyObj(purchase)){
                        entry.vendor_name = purchase.vendor_name;
                        entry.purchased_at = purchase.purchased_at;
                    }
                }
            }
        }
        if(material_id > 0){
            const material = helper.emptyOrSingle(await db.query(
                `select id, name, color from raw_materials where id=(?)`, [material_id]));
            if(!helper.isEmptyObj(material)){
                entry.material_id = material.id;
                entry.material_name = material.name;
                entry.material_color = material.color;
            }
        }
        result.push(entry);
    }
    return result;
}

// An order is cancelled: its babies (wall, crown) and tails (hl, hr) go back to the allocations they were taken from.
// An allocation which does not exist anymore is added again to the customer's bank of the material (with no quantity of its own,
// the quantity of the allocation is set in the customer's banks). The movements are recorded in the material ledger.
// Call inside the transaction which changes the status.
async function return_order_material(order_id, currentUserId, conn){
    const summary = { babies: { wall: 0, crown: 0 }, tails: { l: 0, r: 0 }, created_allocations: [], warnings: [] };
    const order = helper.emptyOrSingle(await db.transaction_query(
        `select o.id, o.customer_hat_id, o.wing_quantity, o.num_of_hats, o.tails_overdraft_l, o.tails_overdraft_r,
            ch.customer_id, ch.wing_id, ch.hat_material_id, ch.crown_material_id, ch.tails_material_id_l, ch.tails_material_id_r,
            ch.wall_allocation_id, ch.crown_allocation_id, ch.tails_allocation_id_l, ch.tails_allocation_id_r, ch.missing_babies,
            ch.reserved_segments
        from orders o inner join customer_hats ch on ch.id = o.customer_hat_id
        where o.id=(?)`,
        [order_id], conn));
    if(helper.isEmptyObj(order)){
        return summary;
    }

    // a tentative order took babies only for the parts whose allocation was picked
    const reserved = await get_reserved_segments(order_id, order.reserved_segments, conn);
    const never_taken = parse_missing(order.missing_babies);

    const num_of_hats = Number(order.num_of_hats) > 0 ? Number(order.num_of_hats) : 1;
    const wings = Number(order.wing_quantity) * num_of_hats;

    // the allocation to give the material back to: the same one, or (when it does not exist anymore) a new one in the bank of the material
    const replaced = {};
    const allocation_to_return_to = async (allocation_id, material_id, type, segment) => {
        allocation_id = Number(allocation_id) || 0;
        if(allocation_id <= 0){
            return 0;      // there was no allocation: nothing was taken
        }
        if(replaced[allocation_id]){
            return replaced[allocation_id];
        }
        const existing = helper.emptyOrSingle(await db.transaction_query(
            `select id from customer_banks_allocations where id=(?) for update`, [allocation_id], conn));
        if(!helper.isEmptyObj(existing)){
            return allocation_id;
        }
        const bank = helper.emptyOrSingle(await db.transaction_query(
            `select cb.id
            from customer_banks cb inner join raw_material_purchases rmp on rmp.id = cb.raw_material_purchase_id
            where cb.customer_id=(?) and rmp.raw_material_id=(?)
            order by (cb.quantity - coalesce((select sum(a.quantity) from customer_banks_allocations a where a.customer_bank_id = cb.id), 0)) desc, cb.id
            limit 1`,
            [order.customer_id, material_id], conn));
        if(helper.isEmptyObj(bank)){
            summary.warnings.push({ segment, reason: 'no_bank_for_material' });
            logger.warn(`Order ${order_id}: the allocation ${allocation_id} (${segment}) does not exist, and the customer has no bank of the material ${material_id}`);
            return 0;
        }
        const insert = await db.transaction_query(
            `insert into customer_banks_allocations (customer_bank_id, quantity, remaining_quantity, allocation_type, tails_in_orders)
            values ((?), 0, 0, (?), 0)`,
            [bank.id, type], conn);
        const new_id = insert.insertId;
        // the hat points to the new allocation instead of the deleted one
        await db.transaction_query(
            `update customer_hats set
                wall_allocation_id = if(wall_allocation_id=(?), (?), wall_allocation_id),
                crown_allocation_id = if(crown_allocation_id=(?), (?), crown_allocation_id),
                tails_allocation_id_l = if(tails_allocation_id_l=(?), (?), tails_allocation_id_l),
                tails_allocation_id_r = if(tails_allocation_id_r=(?), (?), tails_allocation_id_r)
            where id=(?)`,
            [allocation_id, new_id, allocation_id, new_id, allocation_id, new_id, allocation_id, new_id, order.customer_hat_id], conn);
        replaced[allocation_id] = new_id;
        summary.created_allocations.push({ allocation_id: new_id, bank_id: bank.id, segment });
        return new_id;
    };

    // babies: what the wing needs of each length, for all the wings of the order
    const give_babies_back = async (segment, allocation_id, material_id, is_crown) => {
        const target = await allocation_to_return_to(allocation_id, material_id, 'babies', segment);
        if(target <= 0){
            return;
        }
        const babies = helper.emptyOrRows(await db.transaction_query(
            `select length, count(length) * (?) count
            from wings_babies where parent_wing_id=(?) and position ${is_crown ? '' : 'not '}like 'C%'
            group by length`,
            [wings, order.wing_id], conn)).map(b => ({
                length: b.length,
                // the babies which were missing were never taken
                count: Number(b.count) - never_taken
                    .filter(m => m.segment === segment && Math.abs(m.length - b.length) < 0.001)
                    .reduce((total, m) => total + m.count, 0)
            })).filter(b => b.count > 0);
        for(const b of babies){
            const updated = await db.transaction_query(
                `update allocation_babies set
                    quantity = quantity + (?),
                    quantity_in_pending_orders = greatest(quantity_in_pending_orders - (?), 0)
                where allocation_id=(?) and length=(?)`,
                [b.count, b.count, target, b.length], conn);
            if(!updated.affectedRows){
                await db.transaction_query(
                    `insert into allocation_babies (allocation_id, length, quantity, quantity_in_pending_orders) values ((?),(?),(?),0)`,
                    [target, b.length, b.count], conn);
            }
        }
        summary.babies[segment] = babies.reduce((acc, b) => acc + b.count, 0);
        await transaction_history.track_babies_from_order(conn, {
            allocation_id: target, customer_hat_id: order.customer_hat_id, babies,
            user: currentUserId, wing_id: order.wing_id, order_id
        });
    };
    if(reserved.includes('wall')){
        await give_babies_back('wall', order.wall_allocation_id, order.hat_material_id, false);
    }
    if(reserved.includes('crown')){
        await give_babies_back('crown', order.crown_allocation_id, order.crown_material_id, true);
    }

    // tails: half of the wings on each side; the overdraft of the order is what was never taken from the allocation
    const give_tails_back = async (side, allocation_id, material_id, overdraft) => {
        const count = Math.max(wings / 2 - (Number(overdraft) || 0), 0);
        if(count <= 0){
            return;
        }
        const target = await allocation_to_return_to(allocation_id, material_id, 'tails', 'h' + side);
        if(target <= 0){
            return;
        }
        await db.transaction_query(
            `update customer_banks_allocations set
                remaining_quantity = remaining_quantity + (?),
                tails_in_orders = greatest(tails_in_orders - (?), 0),
                quantity = greatest(quantity, remaining_quantity + tails_in_orders)
            where id=(?)`,
            [count, count, target], conn);
        summary.tails[side] = count;
        await transaction_history.track_tails_from_order(conn, {
            allocation_id: target, customer_hat_id: order.customer_hat_id, count,
            user: currentUserId, side, order_id
        });
    };
    await give_tails_back('l', order.tails_allocation_id_l, order.tails_material_id_l, order.tails_overdraft_l);
    await give_tails_back('r', order.tails_allocation_id_r, order.tails_material_id_r, order.tails_overdraft_r);

    return summary;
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

// Takes the babies an order was missing from its allocations; refuses (409) while they do not have all of them.
// Call inside the transaction which changes the status.
async function take_missing_babies(order_id, currentUserId, conn){
    const hat = helper.emptyOrSingle(await db.transaction_query(
        `select ch.id, ch.wing_id, ch.wall_allocation_id, ch.crown_allocation_id, ch.missing_babies
        from orders o inner join customer_hats ch on ch.id = o.customer_hat_id
        where o.id=(?) for update`,
        [order_id], conn));
    const missing = parse_missing(hat.missing_babies);
    if(missing.length == 0){
        return;
    }
    const taken = { wall: [], crown: [] };
    const still_missing = [];
    for(const entry of missing){
        const allocation_id = entry.segment === 'crown' ? hat.crown_allocation_id : hat.wall_allocation_id;
        const result = await take_babies(allocation_id, [entry], conn);
        taken[entry.segment].push(...result.taken);
        still_missing.push(...result.missing);
    }
    if(still_missing.length > 0){
        // the caller rolls back what was taken
        throw i18n.translatable_error(409, 'server:orders.missing_babies', {
            list: still_missing.map(m => `${m.length} x ${m.count}`).join(', ')
        });
    }
    for(const segment of ['wall', 'crown']){
        await transaction_history.track_babies_to_order(conn, {
            allocation_id: segment === 'crown' ? hat.crown_allocation_id : hat.wall_allocation_id,
            customer_hat_id: hat.id, babies: taken[segment], user: currentUserId, wing_id: hat.wing_id
        });
    }
    await db.transaction_query(`update customer_hats set missing_babies=null where id=(?)`, [hat.id], conn);
}

// What is needed to pick the allocation(s) of a tentative order. choice: 'wall', 'crown', or 'both' (one allocation for the two,
// when they are of the same material). Locks nothing by itself; `query` reads either on its own or inside a transaction.
async function allocation_pick_context(order_id, choice, currentUserId, query){
    const order = helper.emptyOrSingle(await query(
        `select o.id, o.wing_quantity, o.num_of_hats, o.tails_overdraft_l, o.tails_overdraft_r, ch.id hat_id, ch.customer_id, ch.wing_id,
            ch.hat_material_id, ch.crown_material_id, ch.wall_allocation_id, ch.crown_allocation_id, ch.missing_babies, ch.reserved_segments
        from orders o inner join customer_hats ch on ch.id = o.customer_hat_id
        where o.id=(?)`, [order_id]));
    if(helper.isEmptyObj(order)){
        throw i18n.translatable_error(404, 'server:orders.invalid_order');
    }
    // whoever may place orders for the customer may pick the allocations
    if(!await can_user_access_customer_orders(currentUserId, order.customer_id, "C")){
        throw i18n.translatable_error(403, 'server:orders.not_allowed_update');
    }
    const statuses = helper.emptyOrRows(await query(
        `select order_status from orders_status where order_id=(?) order by date asc, id asc`, [order_id]));
    const reserved = parse_missing(order.reserved_segments);
    const segments = choice === 'both' ? SEGMENTS : SEGMENTS.filter(s => s === choice);
    const material_id = segments[0] === 'crown' ? order.crown_material_id : order.hat_material_id;
    if(statuses.length === 0 || statuses[0].order_status !== 'tentative' || statuses[statuses.length - 1].order_status !== 'tentative' ||
        segments.length === 0 || segments.some(s => reserved.includes(s)) ||
        (choice === 'both' && order.hat_material_id !== order.crown_material_id)){
        throw i18n.translatable_error(409, 'server:orders.pick_not_allowed');
    }

    const babies = helper.emptyOrRows(await query(
        `select position, length from wings_babies where parent_wing_id=(?)`, [order.wing_id]))
        .map(b => ({ position: b.position, length: Number(b.length) }));
    const wings = Number(order.wing_quantity) * (Number(order.num_of_hats) > 0 ? Number(order.num_of_hats) : 1);
    const needs = segments.map(segment => ({ segment, babies: babies_needed(babies, segment === 'crown', wings, {}) }));
    const required = [];     // of each length, for all the picked parts together
    for(const need of needs.flatMap(n => n.babies)){
        const found = required.find(r => Math.abs(r.length - need.length) < 0.001);
        if(found){
            found.count += need.count;
        }
        else {
            required.push({ length: need.length, count: need.count });
        }
    }
    return { order, segments, material_id, needs, required, reserved };
}

// The babies allocations the customer has of the material, by bank, each with what it has and what the order needs of each length.
async function get_allocation_options(order_id, choice, currentUserId){
    const context = await allocation_pick_context(order_id, choice, currentUserId, db.query);
    const rows = helper.emptyOrRows(await db.query(
        `select cb.id bank_id, cb.raw_material_purchase_id purchase_id, a.id allocation_id, ab.length, ab.quantity
        from customer_banks cb
            inner join raw_material_purchases rmp on rmp.id = cb.raw_material_purchase_id
            inner join customer_banks_allocations a on a.customer_bank_id = cb.id and a.allocation_type = 'babies'
            left join allocation_babies ab on ab.allocation_id = a.id
        where cb.customer_id=(?) and rmp.raw_material_id=(?)
        order by cb.id, a.id, ab.length desc`,
        [context.order.customer_id, context.material_id]));
    const chosen = context.segments.map(s => s === 'crown' ? context.order.crown_allocation_id : context.order.wall_allocation_id);

    const banks = [];
    for(const row of rows){
        let bank = banks.find(b => b.id === row.bank_id);
        if(!bank){
            banks.push(bank = { id: row.bank_id, purchase_id: row.purchase_id, allocations: [] });
        }
        let allocation = bank.allocations.find(a => a.id === row.allocation_id);
        if(!allocation){
            bank.allocations.push(allocation = { id: row.allocation_id, chosen: chosen.includes(row.allocation_id), babies: [] });
        }
        if(row.length !== null){
            const length = Number(row.length);
            const found = allocation.babies.find(b => Math.abs(b.length - length) < 0.001);
            const quantity = Math.max(Number(row.quantity) || 0, 0);
            if(found){
                found.quantity += quantity;
            }
            else {
                allocation.babies.push({ length, quantity, required: 0 });
            }
        }
    }
    for(const allocation of banks.flatMap(b => b.allocations)){
        for(const need of context.required){
            const found = allocation.babies.find(b => Math.abs(b.length - need.length) < 0.001);
            if(found){
                found.required = need.count;
            }
            else {
                allocation.babies.push({ length: need.length, quantity: 0, required: need.count });
            }
        }
        allocation.babies.sort((a, b) => b.length - a.length);
        allocation.sufficient = allocation.babies.every(b => b.quantity >= b.required);
    }
    return { banks };
}

// Takes the babies of a part (or both) of a tentative order from the picked allocation. When all the parts have their babies and
// there is no tails overdraft, the order becomes new.
async function pick_allocation(order_id, choice, allocation_id, currentUserId){
    const conn = await db.trasnaction_start();
    try {
        await db.transaction_query(`select id from orders where id=(?) for update`, [order_id], conn);
        const query = (sql, values) => db.transaction_query(sql, values, conn);
        const { order, segments, material_id, needs, reserved } = await allocation_pick_context(order_id, choice, currentUserId, query);
        const allocation = helper.emptyOrSingle(await query(
            `select a.id from customer_banks_allocations a
                inner join customer_banks cb on cb.id = a.customer_bank_id
                inner join raw_material_purchases rmp on rmp.id = cb.raw_material_purchase_id
            where a.id=(?) and a.allocation_type='babies' and cb.customer_id=(?) and rmp.raw_material_id=(?)
            for update`,
            [Number(allocation_id) || 0, order.customer_id, material_id]));
        if(helper.isEmptyObj(allocation)){
            throw i18n.translatable_error(400, 'server:orders.pick_not_allowed');
        }

        const hat_id = await give_order_own_hat(order_id, order.hat_id, conn);
        for(const need of needs){
            const result = await take_babies(allocation.id, need.babies, conn);
            if(result.missing.length > 0){
                throw i18n.translatable_error(409, 'server:orders.pick_insufficient');     // what was taken is rolled back
            }
            await transaction_history.track_babies_to_order(conn, {
                allocation_id: allocation.id, customer_hat_id: hat_id, babies: result.taken, user: currentUserId, wing_id: order.wing_id
            });
        }
        const now_reserved = SEGMENTS.filter(s => reserved.includes(s) || segments.includes(s));
        const allocation_columns = segments.map(s => `${s}_allocation_id=(?)`).join(', ');
        await query(`update customer_hats set ${allocation_columns}, reserved_segments=(?) where id=(?)`,
            [...segments.map(() => allocation.id), JSON.stringify(now_reserved), hat_id]);

        let order_status = 'tentative';
        if(now_reserved.length === SEGMENTS.length && parse_missing(order.missing_babies).length === 0 &&
            !(Number(order.tails_overdraft_l) > 0) && !(Number(order.tails_overdraft_r) > 0)){
            order_status = 'new';
            await query(`insert into orders_status (order_id, date, order_status, notes, updated_by) values ((?),(?),(?),(?),(?))`,
                [order_id, new Date(), order_status, i18n.tr('server:orders.allocations_picked'), currentUserId]);
        }
        await db.transaction_commit(conn);
        return { message: i18n.tr('server:orders.updated'), order_status };
    }
    catch(error){
        logger.error(error.message);
        await db.transaction_rollback(conn);
        throw(error);
    }
    finally {
        await db.transaction_release(conn);
    }
}

// The tails overdraft of a tentative order: the sides (l, r) with an overdraft and no tails allocation yet (a side whose allocation
// covers only part of it is left as it is). `query` reads either on its own or inside a transaction.
async function tails_pick_context(order_id, currentUserId, query){
    const order = helper.emptyOrSingle(await query(
        `select o.id, o.tails_overdraft_l, o.tails_overdraft_r, ch.id hat_id, ch.customer_id,
            ch.tails_material_id_l, ch.tails_material_id_r, ch.tails_allocation_id_l, ch.tails_allocation_id_r,
            ch.missing_babies, ch.reserved_segments
        from orders o inner join customer_hats ch on ch.id = o.customer_hat_id
        where o.id=(?)`, [order_id]));
    if(helper.isEmptyObj(order)){
        throw i18n.translatable_error(404, 'server:orders.invalid_order');
    }
    if(!await can_user_access_customer_orders(currentUserId, order.customer_id, "C")){
        throw i18n.translatable_error(403, 'server:orders.not_allowed_update');
    }
    const statuses = helper.emptyOrRows(await query(
        `select order_status from orders_status where order_id=(?) order by date asc, id asc`, [order_id]));
    const sides = ['l', 'r']
        .filter(side => Number(order['tails_overdraft_' + side]) > 0 && !(Number(order['tails_allocation_id_' + side]) > 0))
        .map(side => ({ side, overdraft: Number(order['tails_overdraft_' + side]), material_id: Number(order['tails_material_id_' + side]) || 0 }));
    if(statuses.length === 0 || statuses[0].order_status !== 'tentative' || statuses[statuses.length - 1].order_status !== 'tentative' ||
        sides.length === 0){
        throw i18n.translatable_error(409, 'server:orders.pick_not_allowed');
    }
    return { order, sides };
}

// The tails allocations the customer has, by material and bank, and the sides of the order which need one.
// A side whose material was picked already has it locked (material_id > 0).
async function get_tails_options(order_id, currentUserId){
    const { order, sides } = await tails_pick_context(order_id, currentUserId, db.query);
    const rows = helper.emptyOrRows(await db.query(
        `select rm.id material_id, rm.name material_name, rm.color material_color,
            cb.id bank_id, cb.raw_material_purchase_id purchase_id, a.id allocation_id, a.remaining_quantity
        from customer_banks cb
            inner join raw_material_purchases rmp on rmp.id = cb.raw_material_purchase_id
            inner join raw_materials rm on rm.id = rmp.raw_material_id
            inner join customer_banks_allocations a on a.customer_bank_id = cb.id and a.allocation_type = 'tails'
        where cb.customer_id=(?)
        order by rm.name, rm.color, rm.id, cb.id, a.id`,
        [order.customer_id]));
    const materials = [];
    for(const row of rows){
        let material = materials.find(m => m.id === row.material_id);
        if(!material){
            materials.push(material = { id: row.material_id, name: row.material_name, color: row.material_color, banks: [] });
        }
        let bank = material.banks.find(b => b.id === row.bank_id);
        if(!bank){
            material.banks.push(bank = { id: row.bank_id, purchase_id: row.purchase_id, allocations: [] });
        }
        bank.allocations.push({ id: row.allocation_id, remaining_quantity: Number(row.remaining_quantity) || 0 });
    }
    return { sides, materials };
}

// Picks the tails allocation(s) of a tentative order for the sides (l, r) with an overdraft: picks = { l: allocation id, r: allocation id }
// (the same allocation for both when the user picked it so). The overdraft moves from the allocation to the order, and the order gets
// the allocation and its material. When nothing else is pending (babies of the wall and crown picked), the order becomes new.
async function pick_tails(order_id, picks, currentUserId){
    const conn = await db.trasnaction_start();
    try {
        await db.transaction_query(`select id from orders where id=(?) for update`, [order_id], conn);
        const query = (sql, values) => db.transaction_query(sql, values, conn);
        const { order, sides } = await tails_pick_context(order_id, currentUserId, query);

        // every side with an overdraft needs an allocation of the customer (of the picked material, when there is one)
        const chosen = [];
        for(const { side, overdraft, material_id } of sides){
            const allocation = helper.emptyOrSingle(await query(
                `select a.id, a.remaining_quantity, rmp.raw_material_id material_id
                from customer_banks_allocations a
                    inner join customer_banks cb on cb.id = a.customer_bank_id
                    inner join raw_material_purchases rmp on rmp.id = cb.raw_material_purchase_id
                where a.id=(?) and a.allocation_type='tails' and cb.customer_id=(?)
                for update`,
                [Number(picks?.[side]) || 0, order.customer_id]));
            if(helper.isEmptyObj(allocation) || (material_id > 0 && material_id !== allocation.material_id)){
                throw i18n.translatable_error(400, 'server:orders.pick_not_allowed');
            }
            chosen.push({ side, overdraft, allocation });
        }
        // an allocation which both sides use must have the tails of both
        for(const { allocation } of chosen){
            const needed = chosen.filter(c => c.allocation.id === allocation.id).reduce((sum, c) => sum + c.overdraft, 0);
            if((Number(allocation.remaining_quantity) || 0) < needed){
                throw i18n.translatable_error(409, 'server:orders.pick_tails_insufficient');
            }
        }

        const hat_id = await give_order_own_hat(order_id, order.hat_id, conn);
        for(const { side, overdraft, allocation } of chosen){
            const left = await customers.moveTailsToOrder(allocation.id, overdraft, conn);
            if(left > 0){
                throw i18n.translatable_error(409, 'server:orders.pick_tails_insufficient');     // what was moved is rolled back
            }
            await transaction_history.track_tails_to_order(conn, {
                allocation_id: allocation.id, customer_hat_id: hat_id, count: overdraft, user: currentUserId, side
            });
            await query(`update customer_hats set tails_allocation_id_${side}=(?), tails_material_id_${side}=(?) where id=(?)`,
                [allocation.id, allocation.material_id, hat_id]);
            await query(`update orders set tails_overdraft_${side}=0 where id=(?)`, [order_id]);
        }

        // the order is new when nothing else is pending: the babies reserved, none missing, and no overdraft left
        const overdraft_left = ['l', 'r'].some(side => !chosen.some(c => c.side === side) && Number(order['tails_overdraft_' + side]) > 0);
        let order_status = 'tentative';
        if(parse_missing(order.reserved_segments).length === SEGMENTS.length && parse_missing(order.missing_babies).length === 0 && !overdraft_left){
            order_status = 'new';
            await query(`insert into orders_status (order_id, date, order_status, notes, updated_by) values ((?),(?),(?),(?),(?))`,
                [order_id, new Date(), order_status, i18n.tr('server:orders.tails_picked'), currentUserId]);
        }
        await db.transaction_commit(conn);
        return { message: i18n.tr('server:orders.tails_picked'), order_status };
    }
    catch(error){
        logger.error(error.message);
        await db.transaction_rollback(conn);
        throw(error);
    }
    finally {
        await db.transaction_release(conn);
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

        // an order with missing babies can only be cancelled, until the allocations have them; then they are taken
        if(new_status !== 'cancelled'){
            await take_missing_babies(order_id, currentUserId, active_connection);
        }

        const date = new Date();
        await db.transaction_query(
            `insert into orders_status (order_id, date, order_status, notes, updated_by) values ((?),(?),(?),(?),(?))`,
            [order_id, date, new_status, (notes == '') ? null : notes, currentUserId],
            active_connection);
        // a cancelled order gives its babies and tails back to the allocations
        let returned = null;
        if(new_status === 'cancelled'){
            returned = await return_order_material(order_id, currentUserId, active_connection);
            await db.transaction_query(
                `update customer_hats set missing_babies=null where id=(select customer_hat_id from orders where id=(?))`,
                [order_id], active_connection);
            // every order placed raised the customer's order sequence number, so a cancelled one lowers it (never below 1)
            await db.transaction_query(
                `update customers set order_seq_number=greatest(order_seq_number-1, 1) where id=(?)`,
                [order_rec["customer_id"]], active_connection);
        }
        if(self_executing) {
            await db.transaction_commit(active_connection);
        }
        return { order_status: new_status, date, returned };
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

// Deletes all the orders of a customer, and its hats. What each order (that was not cancelled yet) took from the allocations goes back to them.
// Runs in the transaction of the caller (conn). Returns the number of orders that were deleted.
async function delete_customer_orders(customer_id, currentUserId, conn){
    const customer_orders = helper.emptyOrRows(await db.transaction_query(
        `select o.id,
            (select os.order_status from orders_status os where os.order_id = o.id order by os.date desc, os.id desc limit 1) last_status
        from orders o inner join customer_hats ch on ch.id = o.customer_hat_id
        where ch.customer_id=(?)
        order by o.id`,
        [customer_id], conn));
    for(const order of customer_orders){
        if(order.last_status !== 'cancelled'){      // a cancelled order has already given its material back
            await return_order_material(order.id, currentUserId, conn);
        }
    }
    const hat_wing_ids = helper.emptyOrRows(await db.transaction_query(
        `select distinct wing_id from customer_hats where customer_id=(?)`, [customer_id], conn)).map(hat => hat.wing_id);
    await db.transaction_query(
        `delete from orders_status where order_id in
            (select o.id from orders o inner join customer_hats ch on ch.id = o.customer_hat_id where ch.customer_id=(?))`,
        [customer_id], conn);
    await db.transaction_query(
        `delete from orders where customer_hat_id in (select id from customer_hats where customer_id=(?))`,
        [customer_id], conn);
    await db.transaction_query(`delete from customer_hats where customer_id=(?)`, [customer_id], conn);
    await wings.remove_unused(hat_wing_ids, conn);      // the wings of the orders go with them
    // no orders are left, so the numbering starts again
    await db.transaction_query(`update customers set order_seq_number=1 where id=(?)`, [customer_id], conn);
    return customer_orders.length;
}

module.exports = {
    get_allocation_options,
    pick_allocation,
    get_tails_options,
    pick_tails,
    create,
    update,
    delete_customer_orders,
    user_has_orders_area_permission,
    change_order_status,
    get_order_status_history,
    get_order_material_sources,
    get_orders_list,
    get_order_details,
    update_order_property
}