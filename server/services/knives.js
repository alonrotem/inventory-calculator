const db = require('./db');
const helper = require('../helper');
const i18n = require('./i18n');
const { buildListQuery } = require('./list-query');
const { crown_width_cm } = require('./knife_geometry');

// A knife is { id, name, width_cm, data }: `name` (unique) and `width_cm` have their own columns,
// `data` holds the drawing (size_cm, nodes, regions) as JSON.

// errors are translatable_error(status, key, params): answered in the language of the request (see index.js)
const default_t = (key, params) => i18n.t(i18n.default_language(), key, params);

async function getSingle(id){
  const rows = await db.query(
    `SELECT id, name, width_cm, allow_for_demo_customers, calculate_wings_by_crown, data, created_at, updated_at, created_by, updated_by
    FROM knives WHERE id=(?)`,
    [id]
  );
  // mysql2 returns the JSON column already parsed
  const knife = helper.emptyOrSingle(rows);
  if(!helper.isEmptyObj(knife)){
    knife.crown_cm = crown_width_cm(knife.data);      // the length of its crown region
  }
  return knife;
}

// the columns of the list that can be sorted and filtered
const LIST_COLUMNS = {
  name: { sql: 'name', type: 'text' },
  width_cm: { sql: 'width_cm', type: 'number' }
};

// for lists: without the drawing data, unless with_shape (e.g. for thumbnails).
// `list` (optional): { sort_column, sort_direction, filter_column, filter_expression }, see list-query.js
async function getMultiple(page = 1, perPage, with_shape = false, list = {}){
  let subset = '';
  if(page && perPage && page > 0 && perPage > 0)
  {
    const offset = helper.getOffset(page, perPage);
    subset = `LIMIT ${offset},${perPage}`
  }
  const { where, params, orderBy } = buildListQuery(list, LIST_COLUMNS, 'name');
  const rows = await db.query(
    `SELECT id, name, width_cm, allow_for_demo_customers, calculate_wings_by_crown, data FROM knives ${where} ${orderBy} ${subset}`,
    params
  );
  const total = await db.query(
    `SELECT count(*) as count FROM knives ${where}`,
    params
  );
  const total_records = total[0].count;
  const total_pages = (perPage > 0)? Math.ceil(total_records / perPage) : 1;
  // the length of the crown region of each knife (the wings' crown width); the drawings are for the ones who ask
  const data = helper.emptyOrRows(rows).map(knife => {
    const { data: shape, ...listed } = knife;
    return { ...listed, crown_cm: crown_width_cm(shape), ...(with_shape ? { data: shape } : {}) };
  });
  const meta = {page, total_records, total_pages};

  return {
    data,
    meta
  }
}

//create or update. `t` translates the answer's message (req.t of the request)
async function save(knife, currentUserId, t = default_t){
  const name = (knife?.name ?? '').trim();
  if(!name){
    throw i18n.translatable_error(400, 'knives:server.name_required');
  }
  const width_cm = Number(knife.width_cm);
  if(!(width_cm > 0)){
    throw i18n.translatable_error(400, 'knives:server.width_required');
  }
  if(!knife.data || !Array.isArray(knife.data.nodes) || knife.data.nodes.length < 3){
    throw i18n.translatable_error(400, 'knives:server.outline_required');
  }
  // undefined (e.g. saved by the knife editor, which doesn't know it): an existing knife keeps its value
  const allow_for_demo_customers = (knife.allow_for_demo_customers === undefined)? null : (knife.allow_for_demo_customers ? 1 : 0);
  const calculate_wings_by_crown = (knife.calculate_wings_by_crown === undefined)? null : (knife.calculate_wings_by_crown ? 1 : 0);
  const isNew = !(knife.id > 0);

  // name and width have their own columns; they (and any id/version) are not stored inside the JSON
  const { name: _name, width_cm: _width_cm, allow_for_demo_customers: _allow, calculate_wings_by_crown: _calc, id: _id, version: _version, ...data } = knife.data;

  const same_name = helper.emptyOrSingle(await db.query(
    `SELECT id FROM knives WHERE name=(?) AND id<>(?)`,
    [name, isNew? 0 : knife.id]
  ));
  if(!helper.isEmptyObj(same_name)){
    throw i18n.translatable_error(409, 'knives:server.name_exists', { name });
  }

  let knife_id = knife.id;
  try {
    if(isNew){
      const result = await db.query(
        `INSERT INTO knives (name, width_cm, allow_for_demo_customers, calculate_wings_by_crown, data, created_by, updated_by) VALUES ((?), (?), (?), (?), (?), (?), (?))`,
        [name, width_cm, allow_for_demo_customers ?? 0, calculate_wings_by_crown ?? 0, JSON.stringify(data), currentUserId, currentUserId]
      );
      knife_id = result.insertId;
    }
    else {
      const result = await db.query(
        `UPDATE knives SET name=(?), width_cm=(?), allow_for_demo_customers=COALESCE((?), allow_for_demo_customers), calculate_wings_by_crown=COALESCE((?), calculate_wings_by_crown), data=(?), updated_by=(?) WHERE id=(?)`,
        [name, width_cm, allow_for_demo_customers, calculate_wings_by_crown, JSON.stringify(data), currentUserId, knife.id]
      );
      if(!result.affectedRows){
        throw i18n.translatable_error(404, 'knives:server.not_found', { id: knife.id });
      }
    }
  }
  catch(error){
    // a knife with the same name saved meanwhile (unique name)
    if(error.code == 'ER_DUP_ENTRY'){
      throw i18n.translatable_error(409, 'knives:server.name_exists', { name });
    }
    throw(error);
  }

  const message = t(isNew? 'knives:server.created' : 'knives:server.updated', { name });
  return {message, knife: await getSingle(knife_id)};
}

// a knife used by wings can't be deleted (fk_wings_knife)
async function inUseError(id){
  const wings = helper.emptyOrRows(await db.query(`SELECT name FROM wings WHERE knife_id=(?) ORDER BY name`, [id]));
  if(!wings.length){
    return null;
  }
  // the names of the first few wings; when there are more, the message says "including"
  const names = wings.slice(0, 3).map(w => `'${w.name}'`);
  return i18n.translatable_error(409, wings.length > names.length ? 'knives:server.in_use_including' : 'knives:server.in_use', { count: wings.length, names });
}

async function remove(id, t = default_t){
  const inUse = await inUseError(id);
  if(inUse){
    throw inUse;
  }
  let result;
  try {
    result = await db.query(`DELETE FROM knives WHERE id=(?)`, [id]);
  }
  catch(error){
    // a wing got this knife meanwhile
    if(error.code === 'ER_ROW_IS_REFERENCED_2'){
      throw (await inUseError(id)) ?? error;
    }
    throw error;
  }
  if(!result.affectedRows){
    throw i18n.translatable_error(404, 'knives:server.not_found', { id });
  }
  return {message: t('knives:server.deleted')};
}

module.exports = {
  getSingle,
  getMultiple,
  save,
  remove
}
