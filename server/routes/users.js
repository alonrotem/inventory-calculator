const express = require('express');
const router = express.Router();
const users = require('../services/users');
const { auth_request, parseAuthToken } = require('../middleware/auth_request');
const { logger } =  require('../logger');
const jwt = require("jsonwebtoken");
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const config = require('../config');

const memoryStorage = multer.memoryStorage();
const upload = multer({ storage: memoryStorage });

// Get all users (paged)
router.get('/', auth_request([{ requiredArea: 'user_management', requiredPermission: 'R' }]), async function(req, res, next) {
  logger.info(`get /users/ page=${req.query.page}, perPage=${req.query.perPage}, sort=${req.query.sort_column} ${req.query.sort_direction}, filter=${req.query.filter_column} ${req.query.filter_expression}`);
  try {
    const response = await users.getMultiple(req.query.page, req.query.perPage, req.query);
    logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
    res.json(response);
  } 
  catch (err) {
    logger.error(`Error getting users ${err.message}`);
    next(err);
  }
});

router.delete('/:id', auth_request([{ requiredArea: 'user_management', requiredPermission: 'D' }]), async function(req, res, next) {
  logger.info(`delete /users/${req.params.id}`);
  try {
    const response = await users.remove(req.params.id);
    logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
    res.json(response);
  }
  catch (err) {
    logger.error(`Error deleting user with ID ${req.params.id}: ${err.message}`);
    next(err);
  }
});

//get user invitations (paged)
router.get('/invitations', auth_request([{ requiredArea: 'user_management', requiredPermission: 'R' }]), async function(req, res, next) {
  logger.info(`get /users/invitations page=${req.query.page}, perPage=${req.query.perPage}, sort=${req.query.sort_column} ${req.query.sort_direction}, filter=${req.query.filter_column} ${req.query.filter_expression}`);
  try {
    const response = await users.getInvitations(req.query.page, req.query.perPage, req.query);
    logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
    res.json(response);
  } 
  catch (err) {
    logger.error(`Error getting invitations ${err.message}`);
    next(err);
  }
});

router.get('/invitation/:id', auth_request([{ requiredArea: 'user_management', requiredPermission: 'R' }]), async function(req, res, next) {
  logger.info(`get /users/invitation/${req.params.id}`);
  try {
    const response = await users.getInvitationDetails(req.params.id);
    logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
    res.json(response);
  } 
  catch (err) {
    logger.error(`Error getting invitation details: ${err.message}`);
    next(err);
  }
});

router.post('/invitation/:id/resend', auth_request([{ requiredArea: 'user_management', requiredPermission: 'C' }]), async function(req, res, next) {
  logger.info(`post /users/invitation/${req.params.id}/resend`);
  try {
    const response = await users.resendInvitation(req.params.id);
    logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
    res.json(response);
  } 
  catch (err) {
    logger.error(`Error resending invitation: ${err.message}`);
    next(err);
  }
});

router.post('/invitation/:id/cancel', auth_request([{ requiredArea: 'user_management', requiredPermission: 'U' }]), async function(req, res, next) {
  logger.info(`post /users/invitation/${req.params.id}/cancel`);
  try {
    const response = await users.cancelInvitation(req.params.id);
    logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
    res.json(response);
  } 
  catch (err) {
    logger.error(`Error canceling invitation: ${err.message}`);
    next(err);
  }
});

router.post('/invitation/update', auth_request([{ requiredArea: 'user_management', requiredPermission: 'U' }]), async function(req, res, next) {
  logger.info(`post /users/invitation/${req.params.id}/update`);
  try {
    const response = await users.updateInvitation(req.body);
    logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
    res.json(response);
  } 
  catch (err) {
    logger.error(`Error updating invitation: ${err.message}`);
    next(err);
  }
});

router.delete('/invitation/:id', auth_request([{ requiredArea: 'user_management', requiredPermission: 'D' }]), async function(req, res, next) {
  logger.info(`delete /users/invitation/${req.params.id}`);
  try {
    const response = await users.deleteInvitation(req.params.id);
    logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
    res.json(response);
  }
  catch (err) {
    logger.error(`Error deleting invitation: ${err.message}`);
    next(err);
  }
});

// Get a user by ID
router.get('/details/:id', auth_request(), async function(req, res, next) {
  logger.info(`get /users/details/${req.params.id}`);
  try {
    //check if the current user is asking for their own details.
    //If not, check permissions.
    const current_user_id = req["auth_token"].id;
    if(current_user_id != req.params.id && !await users.doesUserHavePermissions(current_user_id, [{ requiredArea: 'user_management', requiredPermission: 'R' }])) {
      return res.status(403).json({ error: req.t('server:auth.forbidden') });
    }

    const response = await users.getSingle(req.params.id);
    logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
    res.json(response);
  } 
  catch (err) {
    logger.error(`Error getting user with Id ${req.params.id}: ${err.message}`);
    next(err);
  }
});

router.post('/', auth_request([{ requiredArea: 'user_management', requiredPermission: 'U' }]), upload.single('photo'), async function(req, res, next) {
  let profile_photo_path = "";
  try {
    if(req.file && req.file.buffer){
      const buffer = req.file.buffer;

      // Now you can process and save manually
      const filename = `${Date.now()}-${req.file.originalname}`;
      const filepath = path.join(config.userUploadDir, filename);
      profile_photo_path = path.posix.join(config.user_pictures_path, filename);
      
      fs.writeFileSync(filepath, buffer);
      //file is available at <server>/uploads/images/users/1767022665227-photo.png
  }

  const updatedUser = await users.updateUser(req.body, profile_photo_path, req["auth_token"]);
  res.status(200).send(updatedUser);
 } 
  catch (err) {
    logger.error(`Error saving user: ${err.message}`);
    if(profile_photo_path) {
      fs.rmSync(path.join(config.server_root, profile_photo_path), {
          force: true,
      });
    }    
    next(err);
  }    
});

// sign up a new user
router.post('/signup', async function(req, res, next) {
  logger.info(`post /users/signup`);
  logger.debug(`Body: ${ JSON.stringify(req.body) }`)
  try {
    const { firstname, lastname, email, username, password, role, is_demo_customer } = req.body;
    const response  = await users.signup(firstname, lastname, email, username, password, role, is_demo_customer);
    logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
    res.json(response);
  } 
  catch (err) {
    logger.error(`Error signing up: ${err.message}`);
    next(err);
  }
});

// verify the user's account based on the code in the email
router.post('/verify-user-account-code', async function(req, res, next) {
  logger.info(`post /users/verify-user-account-code`);
  logger.debug(`Body: ${ JSON.stringify(req.body) }`);
  try {
    const response  = await users.verifyUserSignupCode(req.body.code);
    res.json(response);
    logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
  } 
  catch (err) {
    logger.error(`Error verifying user account: ${err.message}`);
    next(err);
  }
});

// verify the user's new email address based on the code in the email
router.post('/verify-new-email-code', async function(req, res, next) {
  logger.info(`post /users/verify-new-email-code`);
  logger.debug(`Body: ${ JSON.stringify(req.body) }`);
  try {
    const response  = await users.verifyNewUserEmailCode(req.body.email_verification_code, req.body.cancel_new_address);
    res.json(response);
    logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
  } 
  catch (err) {
    logger.error(`Error verifying new email: ${err.message}`);
    next(err);
  }
});

router.post('/reset-password', async function(req, res, next) {
  logger.info(`post /users/reset-password`);
  logger.debug(`Body: ${ JSON.stringify(req.body) }`);
  try {
    let user_id = -1;
    const user_record = await users.getUserRecord_by_pending_verification_code(req.body.code);
    if(!user_record || !user_record.id){
      return res.status(400).send({ message: req.t('server:users.invalid_code') });
    }
    else {
      user_id = user_record.id;
    }

    const response  = await users.reset_password(req.body.code, req.body.password, req.body.sign_out_from_all);
    
    if(req.body.sign_out_from_all){
      const login_ids = (await users.get_logins(null, [user_id])).map(login => login.id);
      let refresh_token = req.cookies.refresh_token;
      await users.clear_logins(login_ids, refresh_token, user_id);
      await users.logout(refresh_token);
      res.clearCookie('refresh_token');
    }

    res.json(response);
    logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
  } 
  catch (err) {
    logger.error(`Error resetting the password: ${err.message}`);
    next(err);
  }
});

router.post('/forgot-password', async function(req, res, next) {
  logger.info(`post /users/forgot-password`);
  logger.debug(`Body: ${ JSON.stringify(req.body) }`);
  try {
    const response  = await users.forgot_password(req.body.email_address);
    res.json(response);
    logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
  } 
  catch (err) {
    logger.error(`Error sending forgotten password email: ${err.message}`);
    next(err);
  }
});

// send a verification code to a newly registered user
router.post('/send-user-account-verification-code', async function(req, res, next) {
  logger.info(`post /users/send-user-account-verification-code`);
  logger.debug(`Body: ${ JSON.stringify(req.body) }`);
  try {
    const response  = await users.sendUserRegistrationVerificationCode(req.body.email_address);
    res.json(response);
    logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
  } 
  catch (err) {
    logger.error(`Error resending code up: ${err.message}`);
    next(err);
  }
});

//
// send a verification code to a newly registered user
router.post('/send-changed-email-verification-code', async function(req, res, next) {
  logger.info(`post /users/send-changed-email-verification-code`);
  logger.debug(`Body: ${ JSON.stringify(req.body) }`);
  try {
    const response  = await users.resendChangedEmailConfirmationCode(req.body.email_address);
    res.json(response);
    logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
  } 
  catch (err) {
    logger.error(`Error resending code up: ${err.message}`);
    next(err);
  }
});

// log a user into the system
router.post('/signin', async function(req, res, next) {
  logger.info(`post /users/signin`);
  logger.debug(`Body: ${ JSON.stringify(req.body) }`);

  try {
    const { access_token, refresh_token, refresh_token_expiration_date, userInfo, disabled_customer_messages } = 
      await users.signin(req.body.username_or_email, req.body.password, req.body.remember, req.ip, 
        req.body.origin_geolocation, req.body.origin_city, req.body.origin_country, req.body.origin_os, req.body.origin_browser,
        req.cookies);

    // clear the old cookie, if exists
    res.clearCookie('refresh_token', { httpOnly: true, sameSite: 'None', secure: true });

    // set a new cookie
    //console.log(`Refresh token cookie will expire in ${refresh_token_expiration_date}`);
    res.cookie('refresh_token', refresh_token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      expires: refresh_token_expiration_date,
    });

    response = { access_token, userInfo, disabled_customer_messages };

    logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
    res.status(200).send( response );
  } 
  catch (err) {
    console.log("--- Sign in error: ---")
    console.dir(err);
    logger.error(`Error signing in: ${err.message}`);
    next(err);
  }
});

// refresh the user's authorization token, if the refresh token is still alive
router.get('/refresh', async function(req, res, next) {
  logger.info(`post /users/refresh`);
  logger.debug(`Body: ${ JSON.stringify(req.body) }`);
  try {
    if(!req.cookies || !req.cookies.refresh_token){
      return res.status(401).send({ message: req.t('server:users.no_refresh_token_denied') });
    }
    const decoded_refresh_token = jwt.verify(req.cookies.refresh_token, process.env.AUTH_TOKEN_SECRET);

    const { access_token, refresh_token, refresh_token_expiration_date, unauthorizedMessage } = 
      await users.refresh_tokens(req.cookies.refresh_token, req.ip);

    if(!access_token || !refresh_token){
      return res.status(401).send({ message: unauthorizedMessage ?? req.t('server:auth.unauthorized') });
    }

    res.clearCookie('refresh_token', { httpOnly: true, sameSite: 'None', secure: true });

    // set a new cookie
    //console.log(`Refresh token cookie will expire in ${refresh_token_expiration_date}`);
    res.cookie('refresh_token', refresh_token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      //maxAge: refresh_token_expiration_Days * helper.millisecondsFrom.days,
      expires: refresh_token_expiration_date,
      //sameSite: 'Lax',
    });

    const response = { access_token };

    logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
    res.status(200).send( response );      
  }
  catch (err) {
    logger.error(`Token refresh error: ${err.message}`);
    next(err);
  }
});

// get the logged in user status
router.get('/status', auth_request(), async function(req, res, next) {
  logger.info(`get /users/status`);
  try {
    // This is manually reassigned, to control which fields are returned
    const userInfo = await users.getBaseUserInfo(req["auth_token"].id);
    let return_data = {
      id: userInfo.id, 
      firstname: userInfo.firstname, 
      lastname: userInfo.lastname, 
      username: userInfo.username, 
      email: userInfo.email, 
      photo_url: userInfo.photo_url,
      area_permissions: userInfo.area_permissions,
      is_demo_customer: userInfo.is_demo_customer,
      demo_customer_id: userInfo.demo_customer_id
    };
    if(userInfo["roles"]){
      return_data["roles"] = userInfo["roles"];
    }
    res.json(return_data);
  } 
  catch (err) {
    next(err);
  }
});

// the web app is open: sent every minute, marks the user as online
router.post('/heartbeat', auth_request(), async function(req, res, next) {
  try {
    // auth_request answers 401 without a token, but still gets here
    if(!req["auth_token"]) return;
    await users.set_online(req["auth_token"].id);
    res.json(true);
  } 
  catch (err) {
    logger.error(`Heartbeat error: ${err.message}`);
    next(err);
  }
});

// get the logged in user profile info
router.get('/profile', auth_request(), async function(req, res, next) {
  logger.info(`get /users/status`);
  try {
    //let token = users.getAuthTokenFromHeader(req);
    //if (!token) {
    //    return res.status(401).send({ message: 'No token, authorization denied' });
    //}

    //const decoded = jwt.verify(token, process.env.AUTH_TOKEN_SECRET);
    //console.dir(decoded);
    const userInfo = await users.getUserProfile(req["auth_token"].id);
    let return_data = {
      id: userInfo.id, 
      firstname: userInfo.firstname, 
      lastname: userInfo.lastname, 
      username: userInfo.username, 
      email: userInfo.email, 
      photo_url: userInfo.photo_url,
      pending_new_email: userInfo.pending_new_email,
      phone: userInfo.phone,
      registered_on: userInfo.created_at,
      customers: userInfo.customers,
      is_demo_customer: userInfo.is_demo_customer
    };
    if(userInfo["roles"]){
      return_data["roles"] = userInfo["roles"];
    }
    res.json(return_data);
  } 
  catch (err) {
    next(err);
  }
});

// get the profile to finalize by pending verification code
router.get('/profile_by_code/:verification_code', async function(req, res, next) {
  logger.info(`get /users/profile_by_code`);
  try {
    const return_data = await users.getUserProfile_by_code(req.params.verification_code);
    res.json(return_data);
  } 
  catch (err) {
    next(err);
  }
});

//Update the user's profile
router.post('/profile', auth_request(), upload.single('photo'), async function(req, res, next) {
  let profile_photo_path = "";
  try {
    if(req.file && req.file.buffer){
      const buffer = req.file.buffer;

      // Now you can process and save manually
      const filename = `${Date.now()}-${req.file.originalname}`;
      const filepath = path.join(config.userUploadDir, filename);
      profile_photo_path = path.posix.join(config.user_pictures_path, filename);
      
      fs.writeFileSync(filepath, buffer);
      //file is available at <server>/uploads/images/users/1767022665227-photo.png
  }
  if(req["auth_token"] && req["auth_token"].id != req.body.id){
    return res.status(401).send({ message: req.t('server:users.wrong_profile') });
  }
  const updatedProfile = await users.saveUserProfile(req.body, profile_photo_path);
  res.status(200).send(updatedProfile);
 } 
  catch (err) {
    logger.error(`Error saving profile: ${err.message}`);
    if(profile_photo_path) {
      fs.rmSync(path.join(config.server_root, profile_photo_path), {
          force: true,
      });
    }    
    next(err);
  }    
});

//----------------------
//Update the user's profile
router.post('/profile_by_code', upload.single('photo'), async function(req, res, next) {
  let profile_photo_path = "";
  try {
    // save the file
    if(req.file && req.file.buffer){
      const buffer = req.file.buffer;
  
      // Now you can process and save manually
      const filename = `${Date.now()}-${req.file.originalname}`;
      const filepath = path.join(config.userUploadDir, filename);
      profile_photo_path = path.posix.join(config.user_pictures_path, filename);
      
      fs.writeFileSync(filepath, buffer);
      //file is available at <server>/uploads/images/users/1767022665227-photo.png
    }
    const updatedProfile = await users.saveUserProfile(req.body, profile_photo_path);
    res.status(200).send(updatedProfile);
 } 
  catch (err) {
    logger.error(`Logout error: ${err.message}`);
    if(profile_photo_path) {
      fs.rmSync(path.join(config.server_root, profile_photo_path), {
          force: true,
      });
    }    
    next(err);
  }    
});
//----------------------

// The log of the sign-ins and logouts of a user: for those who manage users
router.get('/login_log/:id', auth_request([{ requiredArea: 'user_management', requiredPermission: 'R' }]), async function(req, res, next) {
  logger.info(`get /users/login_log/${req.params.id}`);
  try {
    const user_id = Number(req.params.id);
    if(!Number.isInteger(user_id) || user_id <= 0) {
      return res.status(400).json({ error: 'Invalid user id' });
    }
    res.status(200).send(await users.get_login_log(user_id));
  }
  catch (err) {
    logger.error(`Error getting the login log: ${err.message}`);
    next(err);
  }
});

// Get the current user's logins
router.get('/get_logins/:id', auth_request(), async function(req, res, next) {
  logger.info(`get /users/get_logins`);
  logger.debug(`Body: ${ JSON.stringify(req.body) }`);
  try {
    //if(!req.cookies || !req.cookies.refresh_token){
    //  return res.status(401).send({ message: req.t('server:users.no_refresh_token_denied') });
    //}
    
    const current_user_id = req["auth_token"].id;
    const user_id = Number(req.params.id) || current_user_id;

    // someone else's logins are for those who manage users
    if(user_id != current_user_id && !await users.doesUserHavePermissions(current_user_id, [{ requiredArea: 'user_management', requiredPermission: 'R' }])) {
      return res.status(403).json({ error: req.t('server:auth.forbidden') });
    }

    const logins = await users.get_logins(req.cookies.refresh_token, [user_id]);

    logger.debug(`RESPONSE: ${JSON.stringify(logins)}`);
    res.status(200).send( logins );      
  }
  catch (err) {
    logger.error(`Error getting user logins: ${err.message}`);
    next(err);
  }
});

router.post('/clear_logins', auth_request(), async function(req, res, next) {
  logger.info(`post /users/clear_logins`);
  logger.debug(`Body: ${ JSON.stringify(req.body) }`)
  try {

    if(!req.cookies || !req.cookies.refresh_token){
      return res.status(401).send({ message: req.t('server:users.no_refresh_token_denied') });
    }
    const current_user_id = req["auth_token"].id;

    const logins = await users.clear_logins(req.body.ids, req.cookies.refresh_token, current_user_id);
    logger.debug(`RESPONSE: ${JSON.stringify(logins)}`);
    res.status(200).send( logins );      

  } 
  catch (err) {
    logger.error(`Error clearing logins: ${err.message}`);
    next(err);
  }
});

//
router.post('/request_account', async function(req, res, next) {
  logger.info(`post /users/request_account`);
  logger.debug(`Body: ${ JSON.stringify(req.body) }`)
  try {
    const new_account_response = await users.request_account(req.body);
    logger.debug(`RESPONSE: ${JSON.stringify(new_account_response)}`);
    res.status(200).send( new_account_response );      

  } 
  catch (err) {
    logger.error(`Error requesting account: ${err.message}`);
    next(err);
  }
});

router.get('/account_requets', auth_request([{ requiredArea: 'user_management', requiredPermission: 'R' }]), async function(req, res, next) {
  logger.info(`get /users/account_requets/ page=${req.query.page}, perPage=${req.query.perPage}, sort=${req.query.sort_column} ${req.query.sort_direction}, filter=${req.query.filter_column} ${req.query.filter_expression}`);
  try {
    const response = await users.get_account_requests(req.query.page, req.query.perPage, req.query);
    logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
    res.json(response);
  } 
  catch (err) {
    logger.error(`Error getting account requests ${err.message}`);
    next(err);
  }
});


router.post('/invite_user', 
  auth_request([{ requiredArea: 'user_management', requiredPermission: 'C' }]),
  async function(req, res, next) {
  logger.info(`post /users/invite_user`);
  logger.debug(`Body: ${ JSON.stringify(req.body) }`)
  try {
    const invitation_response = await users.invite_user(req.body, req["auth_token"]);
    logger.debug(`RESPONSE: ${JSON.stringify(invitation_response)}`);
    res.status(200).send( invitation_response );      
  } 
  catch (err) {
    logger.error(`Error inviting user: ${err.message}`);
    next(err);
  }
});



///users/account_requet/${id}
router.get('/account_requet/:id', auth_request([{ requiredArea: 'user_management', requiredPermission: 'R' }]), async function(req, res, next) {
  logger.info(`get /users/account_requet/${req.params.id}`);
  try {
    const response = await users.getAccountRequestDetails(req.params.id);
    logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
    res.json(response);
  } 
  catch (err) {
    logger.error(`Error getting account request with ID ${ req.params.id }: ${err.message}`);
    next(err);
  }
});

router.delete('/account_requet/:id', auth_request([{ requiredArea: 'user_management', requiredPermission: 'D' }]), async function(req, res, next) {
  logger.info(`delete /users/account_requet/${req.params.id}`);
  try {
    const response = await users.deleteccountRequest(req.params.id);
    logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
    res.json(response);
  } 
  catch (err) {
    logger.error(`Error deleting account request with ID ${ req.params.id }: ${err.message}`);
    next(err);
  }
});

router.get('/roles', auth_request([{ requiredArea: 'user_management', requiredPermission: 'R' }]), async function(req, res, next) {
  logger.info(`get /users/roles`);
  try {
    const response = await users.getRoles();
    logger.debug(`RESPONSE: ${JSON.stringify(response)}`);
    res.json(response);
  } 
  catch (err) {
    logger.error(`Error getting system roles: ${err.message}`);
    next(err);
  }
});

//}/users/account_requet/approve
router.post('/account_requet/approve', auth_request([{ requiredArea: 'user_management', requiredPermission: 'U' }]), async function(req, res, next) {
  logger.info(`post /users/account_requet/approve`);
  logger.debug(`Body: ${ JSON.stringify(req.body) }`)
  try {
    const new_account_response = await users.approve_account_request(req.body, req["auth_token"]);
    logger.debug(`RESPONSE: ${JSON.stringify(new_account_response)}`);
    res.status(200).send( new_account_response );      

  } 
  catch (err) {
    logger.error(`Error approving account request: ${err.message}`);
    next(err);
  }
});

router.post('/account_requet/decline', auth_request([{ requiredArea: 'user_management', requiredPermission: 'U' }]), async function(req, res, next) {
  logger.info(`post /users/account_requet/decline`);
  logger.debug(`Body: ${ JSON.stringify(req.body) }`)
  try {
    const decline_response = await users.decline_account_request(req.body);
    logger.debug(`RESPONSE: ${JSON.stringify(decline_response)}`);
    res.status(200).send( decline_response );      
  } 
  catch (err) {
    logger.error(`Error declining account request: ${err.message}`);
    next(err);
  }
});

router.post('/manual_add_user_temp', auth_request([{ requiredArea: 'user_management', requiredPermission: 'C' }]), async function(req, res, next) {
  logger.info(`post /users/manual_add_user_temp`);
  logger.debug(`Body: ${ JSON.stringify(req.body) }`)
  try {
    const new_account_response = await users.manual_add_user_temp(req.body);
    logger.debug(`RESPONSE: ${JSON.stringify(new_account_response)}`);
    res.status(200).send( new_account_response );
  } 
  catch (err) {
    logger.error(`Error manual_add_user_temp: ${err.message}`);
    next(err);
  }
});
//-------------------

// log out of the system
router.get('/logout', auth_request(), async function(req, res, next) {
  logger.info(`get /users/logout`);
  try {
    //let auth_token = users.getAuthTokenFromHeader(req);
    let refresh_token = req.cookies.refresh_token;
    
    await users.logout(refresh_token);
    if(req["auth_token"]) await users.set_offline(req["auth_token"].id);
    res.clearCookie('refresh_token');
    res.status(200).send({ message: req.t('server:users.logged_out') });
  } 
  catch (err) {
    logger.error(`Logout error: ${err.message}`);
    next(err);
  }
});

router.get('/admins_count', async function(req, res, next) {
  logger.info(`get /users/logout`);
  try {
    const count = await users.admins_count();

    res.status(200).send({ admins:  count});
  } 
  catch (err) {
    logger.error(`Admins count error: ${err.message}`);
    next(err);
  }
});

module.exports = router;