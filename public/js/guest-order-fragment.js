// Prepared helper; no storefront page loads it until the guest path is authorized.
(function (global) {
  'use strict';
  global.consumeGuestOrderFragment = function (location, history) {
    const fragment = location.hash;
    history.replaceState(history.state, '', location.pathname + location.search);
    const token = typeof fragment === 'string' && fragment.startsWith('#') ? fragment.slice(1) : '';
    return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
  };
})(globalThis);
