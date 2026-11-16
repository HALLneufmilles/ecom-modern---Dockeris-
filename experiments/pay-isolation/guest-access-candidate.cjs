'use strict';
const assert=require('node:assert/strict');
const {finalizedSql:proofSQL}=require('../../medusa/apps/backend/src/modules/guest-order-access/financial-proof.cjs');
// Reuse the operational service unchanged; never weaken completed eligibility.
function accessCandidate(source){
 assert.ok(source.includes('require("./financial-proof.cjs")'));
 assert.ok(source.includes('.raw(finalizedSql)'));
 assert.ok(source.includes('order.a2_finalized === true && !order.customer_id'));
 return source+'\nexport const createGuestAccessLabService = (connection: any) => new GuestOrderAccessTokenService(createStore(connection))\n';
}
module.exports={accessCandidate,proofSQL};
