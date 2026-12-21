const db = require('./db');
const helper = require('../helper');
const i18n = require('./i18n');

// The baby cutting reports: what a worker reported after cutting babies of an allocation (see the allocation_report table),
// and the employees (names) the reports are made for.

// 'YYYY-MM-DD', 'YYYY-MM-DD HH:MM[:SS]' or 'YYYY-MM-DDTHH:MM[:SS]' (no time zone: the date is kept as it was typed) -> a DATETIME value, or null
function datetime_value(value) {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  const match = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(String(value));
  if (!match) {
    throw i18n.translatable_error(400, 'server:allocation_reports.invalid');
  }
  const time = `${match[2] ?? '00'}:${match[3] ?? '00'}:${match[4] ?? '00'}`;
  const result = `${match[1]} ${time}`;
  if (Number.isNaN(Date.parse(result.replace(' ', 'T')))) {
    throw i18n.translatable_error(400, 'server:allocation_reports.invalid');
  }
  return result;
}

async function list_employees() {
  return helper.emptyOrRows(await db.query(`select id, name from employees order by name`, []));
}

// The employee of a report: the id of an existing one, or a name (an existing employee with the same name is used, else it is added).
async function employee_id_for(body, connection) {
  const id = Number(body.employee_id);
  if (id > 0) {
    const found = helper.emptyOrSingle(await db.transaction_query(`select id from employees where id=(?)`, [id], connection));
    if (!helper.isEmptyObj(found)) {
      return found.id;
    }
  }
  const name = String(body.employee_name ?? '').trim();
  if (!name) {
    throw i18n.translatable_error(400, 'server:allocation_reports.employee');
  }
  const existing = helper.emptyOrSingle(await db.transaction_query(`select id from employees where name=(?)`, [name], connection));
  if (!helper.isEmptyObj(existing)) {
    return existing.id;
  }
  const insert = await db.transaction_query(`insert into employees (name) values ((?))`, [name], connection);
  return insert.insertId;
}

// Saves the baby cutting reports of an allocation, in the transaction that saves the customer (so a report is saved only together with the
// babies and the remaining quantity it reports on).
// reports: [{ employee_id | employee_name, start_date, end_date, babies_cut, allocation_quantity, remaining_quantity }]
// The customer and the purchase are not stored: they are those of the allocation.
async function insert_reports(connection, allocation_id, reports, currentUserId) {
  if (!Array.isArray(reports) || reports.length == 0) {
    return;
  }
  const allocation = helper.emptyOrSingle(await db.transaction_query(
    `select id, quantity from customer_banks_allocations where id=(?)`, [Number(allocation_id)], connection));
  if (helper.isEmptyObj(allocation)) {
    throw i18n.translatable_error(404, 'server:allocation_reports.allocation');
  }
  for (const report of reports) {
    // the same rules as the dialog of the report: whole numbers, not empty and not negative; the remaining quantity is up to the quantity of the allocation
    const allocation_quantity = Number(allocation.quantity);
    const babies_cut = report?.babies_cut === null || report?.babies_cut === '' ? NaN : Number(report?.babies_cut);
    const remaining_quantity = report?.remaining_quantity === null || report?.remaining_quantity === '' ? NaN : Number(report?.remaining_quantity);
    if (!Number.isInteger(babies_cut) || babies_cut < 0 ||
        !Number.isInteger(remaining_quantity) || remaining_quantity < 0 || remaining_quantity > allocation_quantity) {
      throw i18n.translatable_error(400, 'server:allocation_reports.invalid');
    }
    // both dates are mandatory
    const start_date = datetime_value(report.start_date);
    const end_date = datetime_value(report.end_date);
    if (!start_date || !end_date) {
      throw i18n.translatable_error(400, 'server:allocation_reports.dates_required');
    }
    if (end_date < start_date) {
      throw i18n.translatable_error(400, 'server:allocation_reports.date');
    }
    const employee_id = await employee_id_for(report, connection);
    await db.transaction_query(
      `insert into allocation_report
         (employee_id, start_date, end_date, allocation_id, babies_cut, allocation_quantity, remaining_quantity, created_by)
       values ((?),(?),(?),(?),(?),(?),(?),(?))`,
      [employee_id, start_date, end_date, allocation.id, Math.round(babies_cut), allocation_quantity, remaining_quantity, currentUserId ?? null],
      connection);
  }
}

// The reports of an allocation, the latest end date first
async function list_reports(allocation_id, currentUserId) {
  const allocation = helper.emptyOrSingle(await db.query(
    `select a.id, cb.customer_id from customer_banks_allocations a inner join customer_banks cb on cb.id = a.customer_bank_id where a.id=(?)`,
    [Number(allocation_id)]));
  if (helper.isEmptyObj(allocation)) {
    throw i18n.translatable_error(404, 'server:allocation_reports.allocation');
  }
  // (required here: customers requires this file too)
  if (!await require('./customers').canUserAccessThisCustomer(allocation.customer_id, currentUserId, 'R')) {
    throw i18n.translatable_error(403, 'server:customers.no_access');
  }
  return helper.emptyOrRows(await db.query(
    `select r.id, e.name employee_name, r.babies_cut,
            date_format(r.start_date, '%Y-%m-%d %H:%i:%s') start_date, date_format(r.end_date, '%Y-%m-%d %H:%i:%s') end_date
       from allocation_report r inner join employees e on e.id = r.employee_id
      where r.allocation_id=(?)
      order by r.end_date desc, r.id desc`, [allocation.id]));
}

module.exports = { list_employees, insert_reports, list_reports };
