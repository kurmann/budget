import {extraScopes} from '../js/server/expenses.js';
import {ORIGIN} from '../js/core/passkeys.js';
export function authorizationServer(resource) {
  return {issuer:ORIGIN, authorization_endpoint:ORIGIN+'/connect',token_endpoint:resource+'/token',
    registration_endpoint:resource+'/register',response_types_supported:['code'],
    grant_types_supported:['authorization_code','refresh_token'],token_endpoint_auth_methods_supported:['none'],
    code_challenge_methods_supported:['S256'],authorization_response_iss_parameter_supported:true,
    scopes_supported:['pots.read','plans.read','plans.create',...extraScopes]};
}
