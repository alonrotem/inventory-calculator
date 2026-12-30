const express = require('express');
const router = express.Router();
const reports = require('../services/allocation_reports');
const i18n = require('../services/i18n');
const { logger } = require('../logger');
const { auth_request } = require('../middleware/auth_request');

// The employees the baby cutting reports are made for
router.get('/employees',
  auth_request([{requiredArea:'bank_baby_management', requiredPermission:'C'}]),
  async function(req, res, next) {
    try {
      res.json(await reports.list_employees());
    } catch (err) {
      logger.error(`Error listing the employees: ${err.message}`);
      next(err);
    }
  });

// The reports of an allocation
router.get('/allocation/:id',
  auth_request([{requiredArea:'bank_baby_management', requiredPermission:'R'}]),
  async function(req, res, next) {
    try {
      res.json(await reports.list_reports(req.params.id, req["auth_token"].id));
    } catch (err) {
      logger.error(`Error listing the reports of allocation ${req.params.id}: ${err.message}`);
      if(err.status){
        res.status(err.status).json(i18n.error_body(req, err));
      }
      else {
        next(err);
      }
    }
  });

// The places quotas are sent to for work
router.get('/locations',
  auth_request([{requiredArea:'bank_baby_management', requiredPermission:'C'}]),
  async function(req, res, next) {
    try {
      res.json(await reports.list_locations());
    } catch (err) {
      logger.error(`Error listing the work locations: ${err.message}`);
      next(err);
    }
  });

// The quotas of an allocation that were sent for work
router.get('/quotas/allocation/:id',
  auth_request([{requiredArea:'bank_baby_management', requiredPermission:'R'}]),
  async function(req, res, next) {
    try {
      res.json(await reports.list_quotas(req.params.id, req["auth_token"].id));
    } catch (err) {
      logger.error(`Error listing the quotas of allocation ${req.params.id}: ${err.message}`);
      if(err.status){
        res.status(err.status).json(i18n.error_body(req, err));
      }
      else {
        next(err);
      }
    }
  });

// Records a quota sent for work
router.post('/quota',
  auth_request([{requiredArea:'bank_baby_management', requiredPermission:'C'}]),
  async function(req, res, next) {
    try {
      res.json(await reports.add_quota(req.body, req["auth_token"].id));
    } catch (err) {
      logger.error(`Error adding a quota sent for work: ${err.message}`);
      if(err.status){
        res.status(err.status).json(i18n.error_body(req, err));
      }
      else {
        next(err);
      }
    }
  });

module.exports = router;
