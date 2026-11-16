'use strict';
const assert=require('node:assert/strict');
const {getCartInventoryAvailability}=require('./utils/cart-inventory-availability.js');
async function prepareGuestStock(container,database,fixture,quantity){
  const cart=await container.resolve('cart').retrieveCart(fixture.cart_id,{relations:['items']});
  assert.equal(cart.customer_id,null);assert.equal(cart.items.length,1);
  const variantId=cart.items[0].variant_id;
  await container.resolve('product').updateProductVariants(variantId,{manage_inventory:true,allow_backorder:false});
  const location=await container.resolve('stock_location').createStockLocations({name:'A2 fictional stock'});
  const inventory=container.resolve('inventory');
  const item=await inventory.createInventoryItems({sku:'a2-'+variantId,title:'A2 fictional inventory'});
  await inventory.createInventoryLevels({inventory_item_id:item.id,location_id:location.id,stocked_quantity:quantity});
  const link=container.resolve('link');
  await link.create({sales_channel:{sales_channel_id:cart.sales_channel_id},stock_location:{stock_location_id:location.id}});
  await link.create({product:{variant_id:variantId},inventory:{inventory_item_id:item.id},data:{required_quantity:1}});
  return {cart,inventory,item,location};
}
async function checkAvailability(container,cart){return getCartInventoryAvailability({container,cart});}
async function verifyReservation(container,database,fixture,stock){
  const levels=await stock.inventory.listInventoryLevels({inventory_item_id:stock.item.id,location_id:stock.location.id});
  assert.equal(levels.length,1);assert.equal(Number(levels[0].reserved_quantity),1);
  const orders=(await database.raw('SELECT order_id FROM order_cart WHERE cart_id=? AND deleted_at IS NULL',[fixture.cart_id])).rows;
  assert.equal(orders.length,1);
  const availability=await checkAvailability(container,stock.cart);
  assert.equal(availability.lines[0].available_quantity,1);
}
module.exports={prepareGuestStock,checkAvailability,verifyReservation};
