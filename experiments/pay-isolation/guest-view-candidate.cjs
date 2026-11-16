'use strict';
const assert=require('node:assert/strict');
function viewCandidate(source){
  function once(before,after){assert.equal(source.split(before).length,2,'Guest view source changed; review required');source=source.replace(before,after);}
  if(source.includes('getOrderDetailWorkflow') && source.includes('useSession = false')) {
    assert.ok(source.includes('!await verify()'));
    once('import { GUEST_ORDER_ACCESS_MODULE } from "../modules/guest-order-access"','const GUEST_ORDER_ACCESS_MODULE = "guestOrderAccess"');
    return source;
  }
  once('import { Modules } from "@medusajs/framework/utils"','import { getOrderDetailWorkflow } from "@medusajs/medusa/core-flows"');
  once('import { GUEST_ORDER_ACCESS_MODULE } from "../modules/guest-order-access"','const GUEST_ORDER_ACCESS_MODULE = "guestOrderAccess"');
  once('  token: unknown\n','  token: unknown,\n  useSession = false\n');
  once('const accessGranted = await accessService.verifyGuestOrderAccess(orderId, token)',
    'const verify = () => useSession ? accessService.verifyGuestOrderSession(orderId, token) : accessService.verifyGuestOrderAccess(orderId, token)\n  const accessGranted = await verify()');
  const start=source.indexOf('  const orderService = container.resolve<IOrderModuleService>');
  const end=source.indexOf('  // Keep the guest and completed constraints',start);
  assert.ok(start>=0&&end>start);
  source=source.slice(0,start)+`  const {result: order} = await getOrderDetailWorkflow(container).run({input:{order_id:orderId,fields:[
    "id","display_id","status","customer_id","currency_code","total",
    "items.product_title","items.title","items.variant_title","items.thumbnail","items.quantity","items.unit_price"
  ]}})

`+source.slice(end);
  once('if (order.status !== "completed" || order.customer_id) return null',
    'if (!order || order.id !== orderId || !["pending","completed"].includes(order.status) || order.customer_id || !await verify()) return null');
  return source;
}
module.exports={viewCandidate};
