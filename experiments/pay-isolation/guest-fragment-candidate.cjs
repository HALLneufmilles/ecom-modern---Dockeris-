'use strict';
// Laboratory helper; no storefront page imports this file.
function consumeGuestFragment(location,history) {
  const fragment=location.hash;
  history.replaceState(history.state,'',location.pathname+location.search);
  const token=typeof fragment==='string'&&fragment.startsWith('#')?fragment.slice(1):'';
  return /^[A-Za-z0-9_-]{43}$/.test(token)?token:null;
}
module.exports={consumeGuestFragment};
