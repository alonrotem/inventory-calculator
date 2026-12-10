const i18n = require('../services/i18n');
const express = require('express');
const router = express.Router();
const customers = require('../services/customers');
const { logger } =  require('../logger');
const { auth_request } = require('../middleware/auth_request');

/* GET customers */
/* curl -i -X GET \
    -H 'Accept: application/json' \
    -H 'Content-type: application/json' \
        http://localhost:3000/customers/
*/
router.get('/',
  auth_request([{requiredArea:'customers', requiredPermission:'R'}, {requiredArea:'customer_resources_by_customer_id', requiredPermission:'R'}]), 
  async function(req, res, next) {
  try {
    logger.info(`get /customers/ page=${req.query.page}, perPage=${req.query.perPage}, sort=${req.query.sort_column} ${req.query.sort_direction}, filter=${req.query.filter_column} ${req.query.filter_expression}`);
    let response = await customers.getMultiple(req.query.page, req.query.perPage, req["auth_token"].id, req.query);
    logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
    res.json(response);
  } 
  catch (err) {
    logger.error(`Error getting all customers: ${err.message}`);
    if(err.status){
      res.status(err.status).json(i18n.error_body(req, err));
    }
    else {
      next(err);
    }
  }
});

/* GET customer */
/*
curl -i -X GET \
    -H 'Accept: application/json' \
    -H 'Content-type: application/json' \
        http://localhost:3000/customers/10
*/
router.get('/single/:id', 
  auth_request([{requiredArea:'customers', requiredPermission:'R'}, {requiredArea:'customer_resources_by_customer_id', requiredPermission:'R'}]), 
  async function(req, res, next) {
    try {
      logger.info(`get /customers/single/${req.params.id}`);

      let response = await customers.getSingle(req.params.id, req["auth_token"].id);
      logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
      res.json(response);
    } catch (err) {
      logger.error(`Error getting customer with ID ${ req.params.id }`, err.message);
      if(err.status){
        res.status(err.status).json(i18n.error_body(req, err));
      }
      else {
        next(err);
      }
    }
  });

  // the customer whose details the logged in user is asked to fill in (null: none)
  router.get('/pending_info', auth_request(), async function(req, res, next) {
    try {
      logger.info(`get /customers/pending_info`);
      res.json(await customers.get_pending_info(req["auth_token"].id));
    } catch (err) {
      logger.error(`Error getting the pending customer details: ${err.message}`);
      next(err);
    }
  });

  // the user sends those details; the checks are in save_pending_info, the user's permissions do not cover this
  router.put('/pending_info/:id', auth_request(), async function(req, res, next) {
    try {
      logger.info(`put /customers/pending_info/${req.params.id}`);
      res.json(await customers.save_pending_info(req.params.id, req.body, req["auth_token"].id));
    } catch (err) {
      logger.error(`Error saving the pending customer details: ${err.message}`);
      if(err.status){
        res.status(err.status).json(i18n.error_body(req, err));
      }
      else {
        next(err);
      }
    }
  });

  //get demo customer by user id
  router.get('/demo/:user_id', auth_request(), async function(req, res, next) {
    try {
      logger.info(`get /customers/demo/${req.params.user_id}`);

      let response = await customers.getDemoCustomerForUserId(req.params.user_id);
      logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
      res.json(response);
    } catch (err) {
      logger.error(`Error getting demo customer for user with ID ${ req.params.user_id }`, err.message);
      if(err.status){
        res.status(err.status).json(i18n.error_body(req, err));
      }
      else {
        next(err);
      }
    }
  });

  router.get('/names',
    auth_request([{requiredArea:'customers', requiredPermission:'R'}, {requiredArea:'customer_resources_by_customer_id', requiredPermission:'R'}]), 
    async function(req, res, next) {
    try {
      logger.info(`get /customers/names/`);
      let response = await customers.getNames(req["auth_token"].id);
      logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
      res.json(response);
    } catch (err) {
      logger.error(`Error getting customers names: ${err.message}`);
      next(err);
      if(err.status){
        res.status(err.status).json(i18n.error_body(req, err));
      }
      else {
        next(err);
      }      
    }
  });

/* POST: create customer */
/*
curl -i -X POST \
    -H 'Accept: application/json' \
    -H 'Content-type: application/json' \
    --data "{  \"name\":\"Test's material\",  \"purchased_at\": \"2024-05-01\", \"weight\": 100, \"created_by\": 2 }" \
        http://localhost:3000/customers/

router.post('/', async function(req, res, next) {
    try {
      res.json(await customers.save(req.body));
    } catch (err) {
      console.error(`Error while creating customer `, err.message);
      next(err);
    }
  });
*/
  // PUT (create/update) customer
  /*
    curl -i \
        -X PUT \
        -H 'Accept: application/json' \
        -H 'Content-type: application/json' \
        --data "{  \"name\":\"Alon's\",  \"purchased_at\": \"2024-05-01\", \"weight\": 100, \"updated_by\": 4 }" \
        http://localhost:3000/babies/12
  */
  router.put('/', 
    auth_request([{requiredArea:'customers', requiredPermission:'U'}, {requiredArea:'customer_resources_by_customer_id', requiredPermission:'U'}]),
    async function(req, res, next) {
    try {
      logger.info(`put /customers/`);
      logger.debug(JSON.stringify(req.body));

      let response = await customers.save(req.body, req["auth_token"].id);
      logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
      res.json(response);     
    } catch (err) {
      logger.error(`Error updating customer ${ err.message }`);
      if(err.status){
        res.status(err.status).json(i18n.error_body(req, err));
      }
      else {
        next(err);
      }
    }
  });

/* PUT: save only the babies of the allocations of a customer. For users who manage babies (bank_baby_management)
   but not the customer itself, its banks and allocations: see save_babies */
router.put('/:id/babies',
  auth_request([{requiredArea:'bank_baby_management', requiredPermission:'U'}]),
  async function(req, res, next) {
    try {
      logger.info(`put /customers/${req.params.id}/babies`);
      // the customer of the address is the one that is saved
      let response = await customers.save_babies({ ...req.body, id: req.params.id }, req["auth_token"].id);
      logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
      res.json(response);
    } catch (err) {
      logger.error(`Error saving the babies of customer ${req.params.id}: ${err.message}`);
      if(err.status){
        res.status(err.status).json(i18n.error_body(req, err));
      }
      else {
        next(err);
      }
    }
  });

/* DELETE baby */
/*
curl -i -X DELETE \
    -H 'Accept: application/json' \
    -H 'Content-type: application/json' \
        http://localhost:3000/babies/10
*/
router.delete('/:id', 
  auth_request([{requiredArea:'customers', requiredPermission:'D'}, {requiredArea:'customer_resources_by_customer_id', requiredPermission:'D'}]), 
  async function(req, res, next) {
    try {
      logger.info(`delete /customers/${req.params.id}`);
      let response = await customers.remove(req.params.id, req["auth_token"].id);
      logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
      res.json(response);
    } catch (err) {
      logger.error(`Error deleting customer ${err.message}`);
      if(err.status){
        res.status(err.status).json(i18n.error_body(req, err));
      }
      else {
        next(err);
      }
    }
  });

/* POST: clean up the data of a customer: { orders, allocations, banks } */
router.post('/:id/clean_up',
  auth_request([{requiredArea:'customers', requiredPermission:'D'}, {requiredArea:'customer_resources_by_customer_id', requiredPermission:'D'}]),
  async function(req, res, next) {
    try {
      logger.info(`post /customers/${req.params.id}/clean_up ${JSON.stringify(req.body)}`);
      let response = await customers.clean_up(req.params.id, req.body, req["auth_token"].id);
      logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
      res.json(response);
    } catch (err) {
      logger.error(`Error cleaning up customer ${err.message}`);
      if(err.status){
        res.status(err.status).json(i18n.error_body(req, err));
      }
      else {
        next(err);
      }
    }
  });

module.exports = router;