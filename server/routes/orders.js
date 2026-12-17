const i18n = require('../services/i18n');
const express = require('express');
const router = express.Router();
const orders = require('../services/orders');
const multer = require('multer');
//const path = require('path');
//const fs = require('fs');
const { logger } =  require('../logger');
const { auth_request } = require('../middleware/auth_request');

  router.put('/', 
    auth_request([{requiredArea:'orders', requiredPermission:'R'}, {requiredArea:'orders_resources_by_customer_id', requiredPermission:'R'}]), 
    async function(req, res, next) {
    logger.info(`put /orders/`);
    try {
      logger.debug(`Body: ${ JSON.stringify(req.body) }`)
      const response = await orders.create(req.body, req["auth_token"].id);
      logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
      res.json(response);
    } 
    catch (err) {
      logger.error(`Error while saving order ${err.message}`);
      next(err);
    }
  });

  router.put('/:id',
    auth_request([{requiredArea:'orders', requiredPermission:'R'}, {requiredArea:'orders_resources_by_customer_id', requiredPermission:'R'}]),
    async function(req, res, next) {
      logger.info(`put /orders/${req.params.id}`);
      try {
        logger.debug(`Body: ${ JSON.stringify(req.body) }`)
        const response = await orders.update(req.params.id, req.body, req["auth_token"].id);
        logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
        res.json(response);
      }
      catch (err) {
        logger.error(`Error updating order ${ req.params.id }: ${err.message}`);
        if(err.status){
          res.status(err.status).json(i18n.error_body(req, err));
        }
        else {
          next(err);
        }
      }
    });

  router.get('/', 
    auth_request([{requiredArea:'orders', requiredPermission:'R'}, {requiredArea:'orders_resources_by_customer_id', requiredPermission:'R'}]), 
    async function(req, res, next) {
     logger.info(`get /orders/ page=${req.query.page}, perPage=${req.query.perPage}, customer_id=${req.query.customer_id}, sort=${req.query.sort_column} ${req.query.sort_direction}, filter=${req.query.filter_column} ${req.query.filter_expression}, status=${req.query.status}, urgent=${req.query.urgent}`);
    try {
        const response = await orders.get_orders_list(req.query.page, req.query.perPage, req.query.customer_id, req["auth_token"].id, req.query);
        logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
        res.json(response);
    } 
    catch (err) {
      logger.error(`Error getting orders: ${err.message}`);
      if(err.status){
        res.status(err.status).json(i18n.error_body(req, err));
      }
      else {
        next(err);
      }
    }
  });

  router.get('/:id/material_sources',
    auth_request([{requiredArea:'orders', requiredPermission:'R'}]),
    async function(req, res, next) {
      logger.info(`get /orders/${req.params.id}/material_sources`);
      try {
        const response = await orders.get_order_material_sources(req.params.id, req["auth_token"].id);
        logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
        res.json(response);
      }
      catch (err) {
        logger.error(`Error getting the material sources of order ${ req.params.id }: ${err.message}`);
        if(err.status){
          res.status(err.status).json(i18n.error_body(req, err));
        }
        else {
          next(err);
        }
      }
    });

  router.get('/:id/status_history',
    auth_request([{requiredArea:'orders', requiredPermission:'R'}, {requiredArea:'orders_resources_by_customer_id', requiredPermission:'R'}]),
    async function(req, res, next) {
      logger.info(`get /orders/${req.params.id}/status_history`);
      try {
        const response = await orders.get_order_status_history(req.params.id, req["auth_token"].id);
        logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
        res.json(response);
      }
      catch (err) {
        logger.error(`Error getting the status history of order ${ req.params.id }: ${err.message}`);
        if(err.status){
          res.status(err.status).json(i18n.error_body(req, err));
        }
        else {
          next(err);
        }
      }
    });

  // picking the allocations of a tentative order
  router.get('/:id/allocation_options',
    auth_request([{requiredArea:'orders', requiredPermission:'R'}, {requiredArea:'orders_resources_by_customer_id', requiredPermission:'R'}]),
    async function(req, res, next) {
      logger.info(`get /orders/${req.params.id}/allocation_options`);
      try {
        res.json(await orders.get_allocation_options(req.params.id, req.query.segments, req["auth_token"].id));
      }
      catch (err) {
        logger.error(`Error getting the allocations for order ${ req.params.id }: ${err.message}`);
        if(err.status){
          res.status(err.status).json(i18n.error_body(req, err));
        }
        else {
          next(err);
        }
      }
    });

  router.post('/:id/allocation',
    auth_request([{requiredArea:'orders', requiredPermission:'R'}, {requiredArea:'orders_resources_by_customer_id', requiredPermission:'R'}]),
    async function(req, res, next) {
      logger.info(`post /orders/${req.params.id}/allocation`);
      try {
        logger.debug(`Body: ${ JSON.stringify(req.body) }`)
        res.json(await orders.pick_allocation(req.params.id, req.body?.segments, req.body?.allocation_id, req["auth_token"].id));
      }
      catch (err) {
        logger.error(`Error picking an allocation for order ${ req.params.id }: ${err.message}`);
        if(err.status){
          res.status(err.status).json(i18n.error_body(req, err));
        }
        else {
          next(err);
        }
      }
    });

  // picking the tails allocations (HL / HR) of a tentative order with a tails overdraft
  router.get('/:id/tails_options',
    auth_request([{requiredArea:'orders', requiredPermission:'R'}, {requiredArea:'orders_resources_by_customer_id', requiredPermission:'R'}]),
    async function(req, res, next) {
      logger.info(`get /orders/${req.params.id}/tails_options`);
      try {
        res.json(await orders.get_tails_options(req.params.id, req["auth_token"].id));
      }
      catch (err) {
        logger.error(`Error getting the tails allocations for order ${ req.params.id }: ${err.message}`);
        if(err.status){
          res.status(err.status).json(i18n.error_body(req, err));
        }
        else {
          next(err);
        }
      }
    });

  router.post('/:id/tails',
    auth_request([{requiredArea:'orders', requiredPermission:'R'}, {requiredArea:'orders_resources_by_customer_id', requiredPermission:'R'}]),
    async function(req, res, next) {
      logger.info(`post /orders/${req.params.id}/tails`);
      try {
        logger.debug(`Body: ${ JSON.stringify(req.body) }`)
        res.json(await orders.pick_tails(req.params.id, req.body, req["auth_token"].id));
      }
      catch (err) {
        logger.error(`Error picking tails allocations for order ${ req.params.id }: ${err.message}`);
        if(err.status){
          res.status(err.status).json(i18n.error_body(req, err));
        }
        else {
          next(err);
        }
      }
    });

  router.get('/:id', 
    auth_request([{requiredArea:'orders', requiredPermission:'R'}, {requiredArea:'orders_resources_by_customer_id', requiredPermission:'R'}]), 
    async function(req, res, next) {
      logger.info(`get /orders/${req.params.id}`);
      try {
        const response = await orders.get_order_details(req.params.id, req["auth_token"].id);
        logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
        res.json(response);
      } 
      catch (err) {
        logger.error(`Error getting order details with ID ${ req.params.id }: ${err.message}`);
        if(err.status){
          res.status(err.status).json(i18n.error_body(req, err));
        }
        else {
          next(err);
        }
      }
    });

    router.post('/property', 
      auth_request([{requiredArea:'orders', requiredPermission:'U'}]), 
      async function(req, res, next) {
      logger.info(`post /orders/property`);
      logger.debug(`Body: ${ JSON.stringify(req.body) }`)
      try {
        const response  = await orders.update_order_property(req.body, req["auth_token"].id);
        logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
        res.json(response);
      } 
      catch (err) {
        logger.error(`Error updating order property (post): ${err.message}`);
        if(err.status){
          res.status(err.status).json(i18n.error_body(req, err));
        }
        else {
          next(err);
        }
      }
    });

    router.post('/status',
      auth_request([{requiredArea:'orders', requiredPermission:'C'}, {requiredArea:'orders', requiredPermission:'R'}, {requiredArea:'orders', requiredPermission:'D'}]),
      async function(req, res, next) {
      logger.info(`post /orders/status order_id=${req.body?.order_id} status=${req.body?.order_status}`);
      try {
        const response  = await orders.change_order_status(req.body?.order_id, req.body?.order_status, req.body?.notes, req["auth_token"].id);
        logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
        res.json(response);
      }
      catch (err) {
        logger.error(`Error changing order status (post): ${err.message}`);
        if(err.status){
          res.status(err.status).json(i18n.error_body(req, err));
        }
        else {
          next(err);
        }
      }
    });

  module.exports = router;