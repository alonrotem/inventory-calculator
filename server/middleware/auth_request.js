//const { all } = require('../routes/customers');
const users = require('../services/users');
const jwt = require('jsonwebtoken');

/**
 * Middleware to check authentication and implement the rolling session.
 * * Logic:
 * 1. Checks the token signature and short 10m expiry.
 * 2. If 'maxExp' is present (Remember Me), checks the 30-day absolute cutoff.
 * 3. If valid, generates a new token (rolling the 10m window) and sets a new cookie.
 * 4. If invalid, clears the cookie and sends a 401.
 */
//const authenticateRequest = async (req, res, next) => {
//auth_request([{ requiredArea: '', requiredPermission: '' }])
const auth_request = (requiredPermissions) => {
    return async (req, res, next) => {    
        try {
            const auth_token = await parseAuthToken(req);
            if(!auth_token){
                return res.status(401).send({ message: req.t('server:auth.no_session') });
            }
            else {
                req["auth_token"] = auth_token;

                if (!await users.doesUserHavePermissions(auth_token.id, requiredPermissions)) {
                    return res.status(403).json({ error: req.t('server:auth.forbidden') });
                }
            }
            next();
        }
        catch (err) {
            // Send 401 Unauthorized response
            return res.status(401).send({ message: req.t('server:auth.session_invalid') + ' ' + err });
        }
    }
}

/*
const authenticateRequest_with_params = async(throw_error) => {
    return async function (req, res, next) {
        try {
            let token = "";
            if(req.headers && req.headers.authorization && req.headers.authorization.indexOf("Bearer ") == 0){
                const bearer = req.headers.authorization.split(" ");
                if(bearer.length > 1) {
                    token = bearer[1];
                }
            }
            if(!token){
                return res.status(401).send({ message: req.t('server:auth.no_session') });
            }
            const auth_token = await jwt.verify(token, process.env.AUTH_TOKEN_SECRET);
            req["auth_token"] = auth_token;
            next();
        }
        catch (err) {
            // Send 401 Unauthorized response
            return res.status(401).send({ message: req.t('server:auth.session_invalid') + ' ' + err });
        }
    }
};
*/

const parseAuthToken = async (req) => {
    let token = "";
        if(req.headers && req.headers.authorization && req.headers.authorization.indexOf("Bearer ") == 0) {
        const bearer = req.headers.authorization.split(" ");
        if(bearer.length > 1) {
            token = bearer[1];
        }
    }
    if(!token){
        return null;
    }
    const auth_token = await jwt.verify(token, process.env.AUTH_TOKEN_SECRET);
    // a login that was logged out takes effect at once, not when its token expires
    if(!await users.is_login_active(auth_token.login_id, auth_token.id)){
        return null;
    }
    return auth_token;
}

module.exports = { 
    auth_request,
    parseAuthToken
};