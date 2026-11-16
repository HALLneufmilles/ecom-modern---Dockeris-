'use strict';
const assert=require('node:assert/strict');
// The shared protected handler is now exercised unchanged by the isolated worker.
function guestCandidate(source) {
  const guard='AND s.deleted_at IS NULL AND cp.deleted_at IS NULL AND pc.deleted_at IS NULL AND c.deleted_at IS NULL';
  assert.equal(source.split(guard).length,2,'Association guard changed; review guest candidate');
  assert.ok(!source.includes('AND c.customer_id IS NOT NULL'),'Customer-only handler cannot validate the guest path');
  return source;
}
module.exports={guestCandidate};
